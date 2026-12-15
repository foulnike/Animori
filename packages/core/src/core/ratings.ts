// Оценки Шикимори и MAL: память, склад, затем сеть — устройство зеркалит studio-logos.ts.
// Карточка берётся через api/shikimori-media.ts; свой ключ склада `RATE1_`, у названий — `RU4_`.

import { dbGet, dbGetMany, dbSet } from './db'
import { fetchShikiAnime } from '../api/shikimori-media'
import { fetchShikiGraphql } from '../api/shikimori'
import { Logger } from '../utils/logger'
import type { MediaCacheRecord } from './types'

/** Префикс ключа на складе. Цифра — версия формы записи. */
const KEY_PREFIX = 'RATE1_'

/** Пара оценок площадок для героя, шкала 0..10. */
export interface TitleRatings {
  /** Собственная средняя Шикимори из распределения голосов. */
  shikimori: number | null
  /** Оценка MAL из зеркала Шикимори. */
  mal: number | null
}

const memory = new Map<number, TitleRatings | null>()

/** Чьи ключи уже искали на складе: отсутствие там — повод спросить сеть. */
const asked = new Set<number>()

/** Незавершённые добычи по номеру тайтла. */
const pending = new Map<number, Promise<TitleRatings | null>>()

/** Средняя по распределению голосов Шикимори; мусорные ключи отбрасываются. */
function shikiAverage(stats: ReadonlyArray<{ mark: number; count: number }>): number | null {
  let sum = 0
  let votes = 0
  for (const { mark, count } of stats) {
    if (!Number.isFinite(mark) || mark < 1 || mark > 10) continue
    if (!Number.isFinite(count) || count <= 0) continue
    sum += mark * count
    votes += count
  }
  return votes > 0 ? sum / votes : null
}

function malScore(raw: unknown): number | null {
  const score = Number(raw)
  return Number.isFinite(score) && score > 0 && score <= 10 ? score : null
}

async function readCache(mediaId: number): Promise<TitleRatings | null> {
  asked.add(mediaId)
  const record = await dbGet<MediaCacheRecord<TitleRatings>>('mediaCache', KEY_PREFIX + mediaId)
  const data = record?.data
  return data && typeof data === 'object' ? data : null
}

/** Адрес всегда анимешный: раздела манги у нас больше нет. */
async function load(mediaId: number, malId: number): Promise<TitleRatings | null> {
  if (!asked.has(mediaId)) {
    const cached = await readCache(mediaId)
    if (cached) {
      memory.set(mediaId, cached)
      return cached
    }
  }

  const reply = await fetchShikiAnime(malId)

  if (!reply.data) {
    memory.set(mediaId, null)
    return null
  }

  const ratings: TitleRatings = {
    shikimori: Array.isArray(reply.data.rates_scores_stats)
      ? shikiAverage(
          reply.data.rates_scores_stats.map(({ name, value }) => ({
            mark: Number.parseInt(String(name), 10),
            count: Number(value),
          })),
        )
      : null,
    mal: malScore(reply.data.score),
  }

  memory.set(mediaId, ratings)
  await dbSet('mediaCache', { key: KEY_PREFIX + mediaId, data: ratings, ts: Date.now() })
  return ratings
}

/** Оценки, которые уже были сохранены при открытии карточек или статистики. */
export async function readCachedTitleRatings(
  ids: readonly number[],
): Promise<Map<number, TitleRatings>> {
  const cached = await dbGetMany<MediaCacheRecord<TitleRatings>>(
    'mediaCache',
    ids.map((id) => KEY_PREFIX + id),
  )
  const results = new Map<number, TitleRatings>()
  for (const id of ids) {
    const ratings = memory.get(id) ?? cached?.get(KEY_PREFIX + id)?.data
    if (ratings && typeof ratings === 'object') results.set(id, ratings)
  }
  return results
}

type RatingsReply = {
  animes?: Array<{
    id: string
    score: number | null
    scoresStats: Array<{ score: number; count: number }> | null
  }>
}

/** Статистика запрашивает до 50 тайтлов за раз. Обе площадки приходят одним ответом. */
export async function fetchTitleRatingsBatch(
  malIds: ReadonlyMap<number, number>,
): Promise<Map<number, TitleRatings>> {
  if (malIds.size === 0) return new Map()
  const ids = [...new Set(malIds.values())]
  const reply = await fetchShikiGraphql<RatingsReply>(
    `query($ids: String!, $limit: Int!) {
      animes(ids: $ids, limit: $limit, censored: false) { id score scoresStats { score count } }
    }`,
    { ids: ids.join(','), limit: ids.length },
    `оценки: ${ids.length}`,
  )
  if (!Array.isArray(reply.data?.animes)) throw new Error('Шикимори не вернул оценки')

  const byMal = new Map<number, TitleRatings>()
  for (const row of reply.data.animes) {
    if (!row) continue
    byMal.set(Number(row.id), {
      mal: malScore(row.score),
      shikimori: Array.isArray(row.scoresStats)
        ? shikiAverage(row.scoresStats.map(({ score, count }) => ({ mark: score, count })))
        : null,
    })
  }

  const resolved = new Map<number, TitleRatings>()
  const writes: Promise<void>[] = []
  for (const [mediaId, malId] of malIds) {
    const ratings = byMal.get(malId)
    if (!ratings) continue
    resolved.set(mediaId, ratings)
    memory.set(mediaId, ratings)
    writes.push(dbSet('mediaCache', { key: KEY_PREFIX + mediaId, data: ratings, ts: Date.now() }))
  }
  await Promise.all(writes)
  return resolved
}

/** Оценки площадок одного тайтла или `null`. Ошибки глушатся: нет рейтинга — не поломка. */
export async function getTitleRatings(
  mediaId: number,
  malId: number | null,
): Promise<TitleRatings | null> {
  if (malId === null) return null
  if (memory.has(mediaId)) return memory.get(mediaId) ?? null

  const inFlight = pending.get(mediaId)
  if (inFlight) return await inFlight

  const task = load(mediaId, malId).catch((e) => {
    Logger('WARN', `Оценки площадок: тайтл ${mediaId} мимо`, e)
    return null
  })

  pending.set(mediaId, task)

  try {
    return await task
  } finally {
    pending.delete(mediaId)
  }
}
