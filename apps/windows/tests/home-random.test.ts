import { beforeEach, expect, it, vi } from 'vitest'

import type { MediaBrief } from '@/api/anilist-media'

const playable = vi.hoisted(() => ({
  peekPlayable: vi.fn<(id: number) => 'yes' | 'no' | null>(),
  primePlayable: vi.fn<() => Promise<number>>(),
  warmPlayable: vi.fn<(asks: readonly { mediaId: number }[]) => Promise<number>>(),
}))
vi.mock('@/core/playable', () => playable)
vi.mock('@/api/video-sources', () => ({ setupVideoSources: vi.fn() }))

function brief(mediaId: number, patch: Partial<MediaBrief> = {}): MediaBrief {
  return {
    mediaId,
    malId: mediaId,
    type: 'ANIME',
    format: 'TV',
    status: 'FINISHED',
    episodes: 12,
    chapters: null,
    duration: null,
    seasonYear: 2025,
    averageScore: null,
    isAdult: false,
    tags: null,
    romaji: `Anime ${mediaId}`,
    english: null,
    native: null,
    cover: null,
    color: null,
    airingEpisode: null,
    airingAt: null,
    ownEntry: null,
    ...patch,
  }
}

beforeEach(() => {
  vi.resetModules()
  vi.resetAllMocks()
})

it('выбирает подтверждённый тайтл, учитывает 18+ и не повторяет предыдущий выбор', async () => {
  const { rollPlayableAnime } = await import('../src/app/screens/home-random')
  const { settings } = await import('@/core/settings')
  settings.adultMode = 'full'
  settings.showAdult = false
  playable.peekPlayable.mockImplementation((id) => (id >= 2 ? 'yes' : 'no'))
  const pool = [
    brief(1),
    brief(2),
    brief(3),
    brief(4, { isAdult: true }),
    brief(5, { status: 'NOT_YET_RELEASED' }),
  ]

  const first = await rollPlayableAnime(pool)
  expect([2, 3]).toContain(first)
  expect(await rollPlayableAnime(pool)).toBe(first === 2 ? 3 : 2)
  expect(playable.warmPlayable).not.toHaveBeenCalled()
})

it('ждёт подтверждения от источников, когда у тайтлов пока нет меток', async () => {
  const { rollPlayableAnime } = await import('../src/app/screens/home-random')
  playable.peekPlayable.mockReturnValue(null)
  playable.primePlayable.mockResolvedValue(0)
  playable.warmPlayable.mockImplementation(async () => {
    playable.peekPlayable.mockImplementation((id) => (id === 2 ? 'yes' : null))
    return 1
  })

  expect(await rollPlayableAnime([brief(1), brief(2)])).toBe(2)
  expect(playable.warmPlayable).toHaveBeenCalledTimes(1)
  expect(await rollPlayableAnime([brief(1)])).toBeNull()
})
