import { onScopeDispose, shallowReactive } from 'vue'

import {
  exactEpisodePreview,
  fetchEpisodePreviews,
  type EpisodePreviews,
} from '@/api/episode-previews'
import { setupVideoSources } from '@/api/video-sources'
import { datasetMalId } from '@/core/dataset-names'
import { Logger } from '@/utils/logger'

import { spotKey, type WatchRow } from '@/app/screens/player-keep'
import { watchSourceArtwork } from './watch-history'

interface Artwork {
  provider?: string | null
  anilist?: string | null
  voiceLabel?: string
}

const PREVIEW_BATCH = 25

function artworkKey(row: WatchRow): string {
  return spotKey(row.mediaId, row.voiceKey, row.episode)
}

export function useWatchArtwork() {
  const artwork = shallowReactive(new Map<string, Artwork>())
  const broken = shallowReactive(new Set<string>())
  const requested = new Set<string>()
  const queued: WatchRow[] = []
  const metadata = new Map<number, Promise<EpisodePreviews | undefined>>()
  let active = true

  onScopeDispose(() => {
    active = false
    queued.length = 0
  })

  async function load(row: WatchRow): Promise<void> {
    const key = artworkKey(row)
    const previews = metadata.get(row.mediaId)
    const localMalId = datasetMalId(row.mediaId)
    const malId =
      localMalId ?? (row.voiceKey.startsWith('kodik:') ? ((await previews)?.idMal ?? null) : null)
    if (!active) return

    const source = await watchSourceArtwork(row, malId).catch((error: unknown) => {
      Logger(
        'WARN',
        `Кадр из источника для ${row.mediaId}, серия ${row.episode}, недоступен`,
        error,
      )
      return null
    })
    if (!active) return

    const provider = { provider: source?.preview, voiceLabel: source?.voiceLabel }
    artwork.set(key, provider)
    const fallback = exactEpisodePreview(await previews, row.episode)
    if (active) artwork.set(key, { ...provider, anilist: fallback })
  }

  function flush(): void {
    if (!active) return
    const batch = queued.splice(0)
    setupVideoSources()
    const missing = [...new Set(batch.map((row) => row.mediaId))].filter((id) => !metadata.has(id))
    for (let from = 0; from < missing.length; from += PREVIEW_BATCH) {
      const ids = missing.slice(from, from + PREVIEW_BATCH)
      const previews = fetchEpisodePreviews(ids).catch((error: unknown) => {
        Logger('WARN', 'Превью серий AniList недоступны', error)
        return null
      })
      for (const id of ids)
        metadata.set(
          id,
          previews.then((items) => items?.get(id)),
        )
    }
    for (const row of batch) void load(row)
  }

  /** Записи, попавшие в область показа одновременно, делят запрос метаданных AniList. */
  function requestArtwork(row: WatchRow): void {
    const key = artworkKey(row)
    if (!active || requested.has(key)) return
    requested.add(key)
    queued.push(row)
    if (queued.length === 1) queueMicrotask(flush)
  }

  function previewFor(row: WatchRow): string | null {
    const art = artwork.get(artworkKey(row))
    return [art?.provider, art?.anilist].find((url) => url && !broken.has(url)) ?? null
  }

  function voiceFor(row: WatchRow): string {
    return row.voiceLabel.trim() || artwork.get(artworkKey(row))?.voiceLabel || ''
  }

  function markBroken(url: string): void {
    broken.add(url)
  }

  return { requestArtwork, previewFor, voiceFor, markBroken }
}
