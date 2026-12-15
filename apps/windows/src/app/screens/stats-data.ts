import { fetchMalIds, readCachedMediaCards } from '@/api/anilist-media'
import { anilistQuery } from '@/api/anilist'
import { once } from '@/api/rate-limit'
import { DAY_MS, isFresh } from '@/core/cache-life'
import { dbGetMany, dbSet } from '@/core/db'
import { hydrateLooks, lookKnown, peekLook, warmLooks } from '@/core/media-looks'
import { fetchTitleRatingsBatch, readCachedTitleRatings, type TitleRatings } from '@/core/ratings'
import type { SnapshotEntry } from '@/core/snapshot'
import type { MediaCacheRecord } from '@/core/types'

const PAGE_SIZE = 50
const METADATA_LIFE = 30 * DAY_MS
const metadataKey = (id: number) => `STAT1_${id}`

interface StatsStudio {
  id: number
  name: string
}

export interface StatsMetadata {
  genres: string[]
  studios: StatsStudio[]
}

interface MetadataReply {
  Page?: {
    media?: Array<{
      id: number
      genres?: string[] | null
      studios?: { nodes?: Array<StatsStudio & { isAnimationStudio: boolean }> | null } | null
    } | null> | null
  } | null
}

async function fetchMetadata(ids: number[]): Promise<Map<number, StatsMetadata>> {
  const key = `stats-media:${ids.join(',')}`
  return once(key, async () => {
    const reply = await anilistQuery<MetadataReply>(
      `query ($ids: [Int], $limit: Int!) {
        Page(page: 1, perPage: $limit) {
          media(id_in: $ids, type: ANIME) {
            id
            genres
            studios(isMain: true) { nodes { id name isAnimationStudio } }
          }
        }
      }`,
      { ids, limit: ids.length },
    )
    if (!Array.isArray(reply.data?.Page?.media)) throw new Error('AniList не вернул метаданные')

    const found = new Map<number, StatsMetadata>()
    for (const media of reply.data.Page.media) {
      if (!media || !ids.includes(media.id)) continue
      found.set(media.id, {
        genres: media.genres ?? [],
        studios: (media.studios?.nodes ?? [])
          .filter((studio) => studio?.isAnimationStudio && studio.name)
          .map(({ id, name }) => ({ id, name })),
      })
    }
    await Promise.all(
      [...found].map(([id, data]) =>
        dbSet('mediaCache', { key: metadataKey(id), data, ts: Date.now() }),
      ),
    )
    return found
  })
}

export async function fillStatsMetadata(
  ids: number[],
  publish: (found: ReadonlyMap<number, StatsMetadata>) => void,
  active: () => boolean,
): Promise<void> {
  const [stored, cards] = await Promise.all([
    dbGetMany<MediaCacheRecord<StatsMetadata>>('mediaCache', ids.map(metadataKey)),
    readCachedMediaCards(ids),
  ])
  const found = new Map<number, StatsMetadata>()
  for (const id of ids) {
    const key = metadataKey(id)
    const record = stored?.get(key)
    if (record?.data && isFresh(key, record.ts, METADATA_LIFE)) {
      found.set(id, record.data)
      continue
    }
    const card = cards.get(id)
    if (Array.isArray(card?.genres) && Array.isArray(card.studios)) {
      found.set(id, {
        genres: card.genres,
        studios: card.studios
          .filter((studio) => studio.main)
          .map(({ studioId, name }) => ({ id: studioId, name })),
      })
    }
  }
  if (!active()) return
  publish(found)
  const pending = ids.filter((id) => !found.has(id))
  for (let at = 0; at < pending.length && active(); at += PAGE_SIZE) {
    const chunk = await fetchMetadata(pending.slice(at, at + PAGE_SIZE))
    for (const [id, details] of chunk) found.set(id, details)
    if (active()) publish(found)
  }
}

export async function fillAniListScores(
  ids: number[],
  publish: (found: ReadonlyMap<number, number>) => void,
  active: () => boolean,
): Promise<void> {
  const [cards] = await Promise.all([readCachedMediaCards(ids), hydrateLooks(ids)])
  if (!active()) return

  function report(): void {
    const scores = new Map<number, number>()
    for (const id of ids) {
      const score = cards.get(id)?.averageScore ?? peekLook(id)?.averageScore
      if (score && score <= 100) scores.set(id, score / 10)
    }
    publish(scores)
  }

  report()
  const pending = ids.filter((id) => !cards.has(id) && !lookKnown(id))
  for (let at = 0; at < pending.length && active(); at += PAGE_SIZE) {
    const chunk = pending.slice(at, at + PAGE_SIZE)
    await warmLooks(chunk)
    if (!active()) return
    report()
    if (chunk.some((id) => !lookKnown(id))) throw new Error('AniList не вернул оценки')
  }
}

export async function fillShikiScores(
  entries: SnapshotEntry[],
  publish: (found: ReadonlyMap<number, TitleRatings>) => void,
  active: () => boolean,
): Promise<void> {
  const found = await readCachedTitleRatings(entries.map((entry) => entry.mediaId))
  if (!active()) return
  publish(found)

  const pending = entries.filter((entry) => !found.has(entry.mediaId))
  for (let at = 0; at < pending.length && active(); at += PAGE_SIZE) {
    const chunk = pending.slice(at, at + PAGE_SIZE)
    const ids = await fetchMalIds(chunk.map((entry) => entry.mediaId))
    if (!active()) return
    const results = await once(`stats-ratings:${[...ids.keys()].join(',')}`, () =>
      fetchTitleRatingsBatch(ids),
    )
    for (const [id, ratings] of results) found.set(id, ratings)
    if (active()) publish(found)
  }
}
