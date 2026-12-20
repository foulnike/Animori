import type { MediaBrief } from '@/api/anilist-media'
import { setupVideoSources } from '@/api/video-sources'
import { keepAllowed } from '@/core/adult'
import { SOON_STATUS } from '@/core/media-looks'
import { peekPlayable, primePlayable, warmPlayable } from '@/core/playable'

import { toPlayAsk } from '../tile-row'

const PROBE_LIMIT = 12

let lastChoice: number | null = null

/** Случайный тайтл из каталога, доступность которого подтвердил источник видео. */
export async function rollPlayableAnime(briefs: readonly MediaBrief[]): Promise<number | null> {
  const allowed = keepAllowed(
    briefs,
    (brief) => brief.isAdult,
    (brief) => brief.tags,
  )
  const pool = [...new Map(allowed.map((brief) => [brief.mediaId, brief])).values()]
    .filter((brief) => brief.status !== SOON_STATUS)
    .map((brief) => ({ brief, order: Math.random() }))
    .sort((a, b) => a.order - b.order)
    .map(({ brief }) => brief)

  const alternatives = pool.filter(({ mediaId }) => mediaId !== lastChoice)
  const choices = alternatives.length > 0 ? alternatives : pool
  const confirmed = ({ mediaId }: MediaBrief): boolean => peekPlayable(mediaId) === 'yes'

  let choice = choices.find(confirmed)
  if (!choice) {
    await primePlayable(pool.map(({ mediaId }) => mediaId))
    choice = choices.find(confirmed)
  }
  if (!choice) {
    const probes = choices.filter(({ mediaId }) => peekPlayable(mediaId) === null)
    if (probes.length > 0) {
      setupVideoSources()
      await warmPlayable(probes.slice(0, PROBE_LIMIT).map(toPlayAsk))
    }
    choice = choices.find(confirmed) ?? pool.find(confirmed)
  }

  if (choice) lastChoice = choice.mediaId
  return choice?.mediaId ?? null
}
