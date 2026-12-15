import { expect, it, vi } from 'vitest'

import {
  forgetPlayable,
  markFirstPaint,
  onPlayableChange,
  peekPlayable,
  peekPlayableMark,
  requestPlayable,
  type PlayMark,
} from '@/core/playable'
import { forgetVideoSources, registerVideoSource, type PresenceMap } from '@/core/video'

vi.mock('@/core/db', () => ({ dbSet: vi.fn().mockResolvedValue(undefined) }))

it('показывает очередь отдельно от ответа и снимает индикатор при молчании источника', async () => {
  vi.useFakeTimers()
  const ids = [101, 102, 103]
  const results: (PlayMark | null)[][] = []
  const stop = onPlayableChange(() => results.push(ids.map(peekPlayableMark)))

  try {
    const answer = Promise.withResolvers<PresenceMap>()
    const askPresence = vi.fn(() => answer.promise)
    registerVideoSource({
      id: 'kodik',
      label: 'Тестовый источник',
      presenceCost: 'batch',
      askPresence,
      listVoices: async () => [],
      listEpisodes: async () => [],
      resolve: async () => null,
    })
    markFirstPaint()

    expect(ids.map(peekPlayableMark)).toEqual([null, null, null])
    requestPlayable(ids.map((mediaId) => ({ mediaId, malId: mediaId, titles: ['Тайтл'] })))
    expect(results.at(-1)).toEqual(['checking', 'checking', 'checking'])
    expect(ids.map(peekPlayable)).toEqual([null, null, null])

    await vi.advanceTimersByTimeAsync(1000)
    expect(askPresence).toHaveBeenCalledOnce()
    answer.resolve(new Map([[101, true], [102, false]]))
    await vi.advanceTimersByTimeAsync(300)

    expect(ids.map(peekPlayableMark)).toEqual(['yes', 'no', null])
    expect(results.at(-1)).toEqual(['yes', 'no', null])
  } finally {
    stop()
    forgetVideoSources()
    forgetPlayable()
    vi.clearAllTimers()
    vi.useRealTimers()
  }
})
