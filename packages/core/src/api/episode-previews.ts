import { isFresh, LIFE_CARD_AIRING } from '../core/cache-life'
import { dbGetMany, dbSet } from '../core/db'
import type { MediaCacheRecord } from '../core/types'
import { Logger } from '../utils/logger'
import { anilistQuery } from './anilist'

export interface EpisodePreviews {
  id: number
  idMal: number | null
  episodes: number | null
  streamingEpisodes: Array<{ title: string | null; thumbnail: string | null } | null> | null
}

const QUERY = `query ($ids: [Int!]!) {
  Page(perPage: 25) {
    media(id_in: $ids, type: ANIME) {
      id
      idMal
      episodes
      streamingEpisodes { title thumbnail }
    }
  }
}`

function cacheKey(id: number): string {
  return `SHOT1_EP_${id}`
}

/** До 25 тайтлов за запрос. */
export async function fetchEpisodePreviews(ids: readonly number[]) {
  const found = new Map<number, EpisodePreviews>()
  const cached = await dbGetMany<MediaCacheRecord<EpisodePreviews>>('mediaCache', ids.map(cacheKey))
  const missing = ids.filter((id) => {
    const key = cacheKey(id)
    const record = cached?.get(key)
    if (!record) return true
    found.set(id, record.data)
    return !isFresh(key, record.ts, LIFE_CARD_AIRING)
  })

  if (missing.length === 0) return found

  try {
    const reply = await anilistQuery<{
      Page?: { media?: Array<EpisodePreviews | null> | null } | null
    }>(QUERY, { ids: missing })
    for (const row of reply.data?.Page?.media ?? []) {
      if (!row || !missing.includes(row.id)) continue
      found.set(row.id, row)
      if (Array.isArray(row.streamingEpisodes) || !reply.errors) {
        void dbSet('mediaCache', { key: cacheKey(row.id), data: row, ts: Date.now() })
      }
    }
  } catch (error) {
    Logger('WARN', 'Не удалось получить превью серий AniList', error)
  }
  return found
}

/** Порядок в streamingEpisodes ненадёжен: озвучки могут дублировать одну серию. */
export function exactEpisodePreview(
  media: EpisodePreviews | undefined,
  episode: number,
): string | null {
  let singlePreview: string | null = null
  for (const item of media?.streamingEpisodes ?? []) {
    const thumbnail = item?.thumbnail?.trim().replace(/^http:\/\//i, 'https://')
    if (!thumbnail?.startsWith('https://')) continue

    const match = /^(?:Episode|Ep\.?)\s+#?(\d+(?:\.\d+)?)\b/i.exec(item?.title?.trim() ?? '')
    if (match && Number(match[1]) === episode) return thumbnail
    if (!match && media?.episodes === 1 && episode === 1) singlePreview ??= thumbnail
  }
  return singlePreview
}
