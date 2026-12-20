import seed from '@/core/kodik-v1.json'
import { parseKodikIndex, watchKodikStatus } from '@/core/kodik-index'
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
    requestPlayable(
      ids.map((mediaId) => ({ mediaId, malId: mediaId + 1000000, titles: ['Тайтл'] })),
    )
    expect(results.at(-1)).toEqual(['checking', 'checking', 'checking'])
    expect(ids.map(peekPlayable)).toEqual([null, null, null])

    await vi.advanceTimersByTimeAsync(1000)
    expect(askPresence).toHaveBeenCalledOnce()
    answer.resolve(
      new Map([
        [101, true],
        [102, false],
      ]),
    )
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

it('свежий индекс отвечает без очереди, спустя 72 часа нужна проверка', () => {
  vi.useFakeTimers()
  try {
    vi.setSystemTime(seed.builtAt + 1000)
    const ask = { mediaId: 900000, malId: seed.ids[0]!, titles: ['A'] }
    expect(requestPlayable([ask])).toBe(0)
    expect(peekPlayableMark(ask.mediaId)).toBe('yes')
    vi.setSystemTime(seed.builtAt + 3 * 86400000)
    expect(requestPlayable([ask])).toBe(1)
    expect(peekPlayableMark(ask.mediaId)).toBe('checking')
  } finally {
    forgetPlayable()
    vi.clearAllTimers()
    vi.useRealTimers()
  }
})

it('не принимает обрезанный индекс, дубли и метку из будущего', () => {
  const valid = { ...seed, builtAt: Date.now() }
  expect(parseKodikIndex(JSON.stringify(valid))?.ids).toEqual(seed.ids)
  expect(parseKodikIndex(JSON.stringify({ ...valid, ids: [1] }))).toBeNull()
  expect(parseKodikIndex(JSON.stringify({ ...valid, ids: [...seed.ids, 1] }))).toBeNull()
  expect(parseKodikIndex(JSON.stringify({ ...valid, builtAt: Date.now() + 86400000 }))).toBeNull()
})

it('показывает размер активного индекса и меняет статус через 72 часа без переоткрытия', () => {
  vi.useFakeTimers()
  vi.setSystemTime(seed.builtAt + 3 * 86400000 - 1000)
  const show = vi.fn()
  const stop = watchKodikStatus(show)
  try {
    expect(show).toHaveBeenLastCalledWith({
      text: expect.stringContaining(seed.ids.length.toLocaleString('ru-RU') + ' ID · актуален'),
      stale: false,
    })
    vi.advanceTimersByTime(1000)
    expect(show).toHaveBeenLastCalledWith({ text: expect.stringContaining('устарел'), stale: true })
  } finally {
    stop()
    vi.useRealTimers()
  }
})
