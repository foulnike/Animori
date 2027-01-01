// Кадры и ролики тайтла: галерея Шикимори, а когда её нет — кадры серий AniList. У AniList
// streamingEpisodes — кадры серий Crunchyroll, не галерея: запасной источник.

import { isFresh, LIFE_SHOTS } from '../core/cache-life'
import { dbGet, dbSet } from '../core/db'
import type { MediaCacheRecord, MediaClip, MediaShots, MediaShot } from '../core/types'
import { Logger } from '../utils/logger'
import { fetchEpisodePreviews } from './episode-previews'
import { once } from './rate-limit'
import { fetchShiki } from './shikimori'

/** Ключ записи на складе: номер AniList — он есть всегда, MAL разрешается не у всех тайтлов. */
const CACHE_PREFIX = 'SHOT1_'

/** Номер вида записи: поднимается при смене строения, срок у записи месяц. */
const SHAPE = 1

/** Кадр в ответе Шикимори: путь относительный, домен даёт ответившее зеркало. */
interface ShotReply {
  original?: string | null
  preview?: string | null
}

/** Ролик в ответе Шикимори. Адреса приходят по http, встраиваемый — тоже. */
interface ClipReply {
  kind?: string | null
  name?: string | null
  url?: string | null
  player_url?: string | null
  image_url?: string | null
}

/** Обходы за кадрами одного тайтла: второй вызов ждёт первый, а не идёт рядом. */
const pendingShots = new Map<number, Promise<MediaShots | null>>()

/** Адрес по https: окно живёт на защищённом источнике, незащищённая вставка не пройдёт. */
function httpsOrNull(url: string | null | undefined): string | null {
  if (typeof url !== 'string' || url.trim() === '') return null
  return url.startsWith('http://') ? 'https://' + url.slice(7) : url
}

/** Строка или null: пустая строка равносильна отсутствию значения. */
function textOrNull(value: string | null | undefined): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value : null
}

/** Абсолютный адрес картинки: путь от зеркала плюс домен ответившего (зеркал два). */
function shotUrl(domain: string | null, path: string | null | undefined): string | null {
  const clean = textOrNull(path)
  if (clean === null) return null

  // Абсолютный адрес источник вправе отдать и сам — тогда домен не нужен.
  if (clean.startsWith('http://') || clean.startsWith('https://')) return httpsOrNull(clean)
  if (domain === null) return null

  return `https://${domain}${clean.startsWith('/') ? '' : '/'}${clean}`
}

/** Кадры из ответа Шикимори. Без домена ответа кадры не собираются вовсе. */
function readShots(reply: ShotReply[] | null, domain: string | null): MediaShot[] {
  if (!Array.isArray(reply) || domain === null) return []

  const shots: MediaShot[] = []
  for (const item of reply) {
    const original = shotUrl(domain, item?.original)
    if (original === null) continue

    // Уменьшенного может не быть: тогда в сетке стоит полный кадр.
    shots.push({ original, preview: shotUrl(domain, item?.preview) ?? original })
  }

  return shots
}

/** Ролики из ответа Шикимори. Без ссылки наружу ролик бесполезен и отброшен. */
function readClips(reply: ClipReply[] | null): MediaClip[] {
  if (!Array.isArray(reply)) return []

  const clips: MediaClip[] = []
  for (const item of reply) {
    const url = httpsOrNull(item?.url)
    if (url === null) continue

    clips.push({
      kind: textOrNull(item?.kind) ?? 'other',
      name: textOrNull(item?.name) ?? 'Ролик',
      url,
      embed: httpsOrNull(item?.player_url),
      thumb: httpsOrNull(item?.image_url),
    })
  }

  return clips
}

/** Запасные кадры: серии AniList. Пустой список — не отказ, а ответ. */
async function fetchEpisodeShots(mediaId: number): Promise<MediaShot[] | null> {
  const list = (await fetchEpisodePreviews([mediaId])).get(mediaId)?.streamingEpisodes

  if (!Array.isArray(list)) return null

  const shots: MediaShot[] = []
  for (const item of list) {
    const url = httpsOrNull(item?.thumbnail)
    if (url !== null) shots.push({ original: url, preview: url })
  }
  return shots
}

/** Только галерея Шикимори, без запроса роликов. Её делят карточка и «Недавние серии». */
export async function fetchTitleScreenshots(malId: number): Promise<MediaShot[] | null> {
  const key = `SHOT1_GALLERY_${malId}`
  return once(key, async () => {
    const cached = await dbGet<MediaCacheRecord<MediaShot[]>>('mediaCache', key)
    if (cached && isFresh(key, cached.ts, LIFE_SHOTS)) return cached.data

    const reply = await fetchShiki<ShotReply[]>(`/api/animes/${malId}/screenshots`)
    if (!Array.isArray(reply.data) || !reply.domain) return null

    const shots = readShots(reply.data, reply.domain)
    void dbSet('mediaCache', { key, data: shots, ts: Date.now() })
    return shots
  })
}

/** Что удалось добыть у Шикимори, или null, если оба зеркала промолчали. */
async function fetchShikiShots(
  malId: number,
): Promise<{ shots: MediaShot[]; clips: MediaClip[] } | null> {
  const [shots, clipsReply] = await Promise.all([
    fetchTitleScreenshots(malId),
    fetchShiki<ClipReply[]>(`/api/animes/${malId}/videos`),
  ])

  // Оба ответа пусты — это отказ, а не «кадров нет»: такую пустоту нельзя класть на склад.
  if (shots === null && clipsReply.data === null) return null

  return {
    shots: shots ?? [],
    clips: readClips(clipsReply.data),
  }
}

/** @param mediaId Номер AniList: по нему ключ записи и запасные кадры. @param malId Номер
 * MyAnimeList или null, если его не удалось разрешить. */
export async function fetchMediaShots(
  mediaId: number,
  malId: number | null,
  preview?: (data: MediaShots) => void,
): Promise<MediaShots | null> {
  if (mediaId <= 0) return null

  const pending = pendingShots.get(mediaId)
  if (pending) return pending

  const task = fetchMediaShotsAttempt(mediaId, malId, preview)
  pendingShots.set(mediaId, task)
  try {
    return await task
  } finally {
    pendingShots.delete(mediaId)
  }
}

async function fetchMediaShotsAttempt(
  mediaId: number,
  malId: number | null,
  preview?: (data: MediaShots) => void,
): Promise<MediaShots | null> {
  const key = `${CACHE_PREFIX}${mediaId}#${SHAPE}`

  try {
    const stored = await dbGet<MediaCacheRecord<MediaShots>>('mediaCache', key)
    if (stored && isFresh(key, stored.ts, LIFE_SHOTS)) return stored.data
    if (
      stored &&
      isFresh(key, stored.ts, LIFE_SHOTS * 3) &&
      Array.isArray(stored.data?.shots) &&
      Array.isArray(stored.data?.clips)
    )
      preview?.(stored.data)
  } catch (e) {
    Logger('WARN', `Кадры ${mediaId}: склад не прочитался`, e)
  }

  let shots: MediaShot[] = []
  let clips: MediaClip[] = []
  let answered = false

  if (malId !== null && malId > 0) {
    const shiki = await fetchShikiShots(malId)
    if (shiki !== null) {
      answered = true
      shots = shiki.shots
      clips = shiki.clips
    }
  }

  // Запасной источник спрашивается только за пустой галереей: это отдельный запрос к AniList.
  if (shots.length === 0) {
    const fallback = await fetchEpisodeShots(mediaId)
    if (fallback !== null) {
      answered = true
      shots = fallback
    }
  }

  // Ни один источник не ответил — не запоминаем ничего.
  if (!answered) return null

  const data: MediaShots = { shots, clips }
  void dbSet('mediaCache', { key, data, ts: Date.now() })
  return data
}
