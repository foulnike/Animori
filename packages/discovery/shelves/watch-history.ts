import { adultAllowed } from '@/core/adult'
import { getEntry } from '@/core/collection'
import { peekLook, peekRestricted } from '@/core/media-looks'
import { peekRussianName } from '@/core/media-title'
import { getVideoSource, type VideoRequest } from '@/core/video'

import { navigate } from '@/app/router'
import { peekSpot, resumeWatch, spotKey, type WatchRow } from '@/app/screens/player-keep'

export function watchAllowed(row: WatchRow): boolean {
  const entry = getEntry(row.mediaId)
  return adultAllowed(
    entry?.isAdult === true,
    peekRestricted(row.mediaId) && entry?.isAdult !== true,
  )
}

export function watchProgress(row: WatchRow): number | null {
  return row.full > 0 ? Math.min(1, Math.max(0, row.at / row.full)) : null
}

/** Время в серии: 7:05 или 1:07:05. */
export function watchClockText(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds))
  const hours = Math.floor(whole / 3600)
  const minutes = String(Math.floor((whole % 3600) / 60))
  const rest = String(whole % 60).padStart(2, '0')

  return hours > 0 ? `${hours}:${minutes.padStart(2, '0')}:${rest}` : `${minutes}:${rest}`
}

export function watchResumeText(row: WatchRow): string {
  return watchClockText(peekSpot(spotKey(row.mediaId, row.voiceKey, row.episode)))
}

export function watchTitle(row: WatchRow): string {
  return (
    peekRussianName(row.mediaId) ??
    (row.title || peekLook(row.mediaId)?.romaji || `Аниме #${row.mediaId}`)
  )
}

export async function watchSourceArtwork(
  row: WatchRow,
  malId: number | null,
): Promise<{ preview: string | null; voiceLabel: string } | null> {
  const separator = row.voiceKey.indexOf(':')
  if (separator <= 0) return null
  const sourceId = row.voiceKey.slice(0, separator)
  const voiceId = row.voiceKey.slice(separator + 1)
  if (!voiceId || (sourceId !== 'kodik' && sourceId !== 'aniliberty')) return null
  const source = getVideoSource(sourceId)
  if (source === null) return null

  const req: VideoRequest = {
    anilistId: row.mediaId,
    malId,
    shikimoriId: malId,
    titles: row.title ? [row.title] : [],
  }
  const episodes = await source.listEpisodes(req, voiceId)
  const preview = episodes.find((item) => item.number === row.episode)?.preview ?? null
  let voiceLabel = row.voiceLabel.trim()
  if (!voiceLabel) {
    voiceLabel =
      sourceId === 'aniliberty'
        ? source.label
        : ((await source.listVoices(req).catch(() => [])).find((voice) => voice.id === voiceId)
            ?.label ?? '')
  }
  return { preview, voiceLabel }
}

export function openWatch(row: WatchRow): void {
  resumeWatch(row)
  navigate('player', { id: String(row.mediaId) })
}
