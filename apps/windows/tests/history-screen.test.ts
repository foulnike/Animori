import { createApp, nextTick } from 'vue'
import { expect, it, vi } from 'vitest'

import { fetchEpisodePreviews } from '@/api/episode-previews'
import HistoryScreen from '@/app/screens/HistoryScreen.vue'
import {
  flushWatchKeep,
  peekHistory,
  peekSpot,
  rememberSpot,
  spotKey,
  whenWatchReady,
} from '@/app/screens/player-keep'
import { historyWord } from '@/app/search-keep'
import { forgetVideoSources, registerVideoSource } from '@/core/video'
import { installMockBridge, resetMockBridge } from '@core-tests/bridge-module'

vi.mock('@/core/media-looks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/core/media-looks')>()),
  warmLooks: vi.fn().mockResolvedValue(0),
}))
vi.mock('@/core/media-title', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/core/media-title')>()),
  prefetchRussianNames: vi.fn().mockResolvedValue(undefined),
}))
vi.mock('@/api/episode-previews', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/episode-previews')>()),
  fetchEpisodePreviews: vi.fn(),
}))
vi.mock('@/api/video-sources', () => ({ setupVideoSources: vi.fn() }))

it('показывает кадры по источнику и серии, фильтрует историю и подтверждает очистку', async () => {
  installMockBridge()
  await whenWatchReady()
  const first = spotKey(1, 'kodik:1', 2)
  const second = spotKey(1, 'aniliberty:2', 4)
  const kodikFrame = 'https://img.example/kodik-episode-2.jpg'
  const anilibertyFrame = 'https://img.example/aniliberty-episode-4.jpg'
  const fallbackFrame = 'https://img.example/anilist-episode-4.jpg'
  vi.mocked(fetchEpisodePreviews).mockResolvedValue(
    new Map([
      [
        1,
        {
          id: 1,
          idMal: 10,
          episodes: 12,
          streamingEpisodes: [{ title: 'Episode 4', thumbnail: fallbackFrame }],
        },
      ],
    ]),
  )
  const kodikEpisodes = vi.fn(async () => [
    { number: 1, preview: 'https://img.example/kodik-episode-1.jpg' },
    { number: 2, preview: kodikFrame },
  ])
  let releaseFrame!: (items: { number: number; preview: string }[]) => void
  const anilibertyEpisodes = vi.fn(
    () =>
      new Promise<{ number: number; preview: string }[]>((resolve) => {
        releaseFrame = resolve
      }),
  )
  registerVideoSource({
    id: 'kodik',
    label: 'Kodik',
    listEpisodes: kodikEpisodes,
    listVoices: async () => [],
    resolve: async () => null,
  })
  registerVideoSource({
    id: 'aniliberty',
    label: 'AniLiberty',
    listEpisodes: anilibertyEpisodes,
    listVoices: async () => [],
    resolve: async () => null,
  })
  vi.setSystemTime(new Date(2026, 0, 20, 12))
  const cover = 'https://img.example/poster.jpg'
  rememberSpot(first, 600, 1200, { title: 'Первый тайтл', cover, voiceLabel: 'AniStar' })
  vi.setSystemTime(new Date(2026, 0, 21, 12))
  rememberSpot(second, 900, 1200, { title: 'Первый тайтл', cover, voiceLabel: 'AniLiberty' })

  const host = document.createElement('main')
  document.body.append(host)
  const app = createApp(HistoryScreen)
  app.directive('tip', () => undefined)
  app.directive('settle-layout', () => undefined)
  app.directive('seen', { mounted: (_element, binding) => binding.value() })
  app.mount(host)

  try {
    const images = () => [...host.querySelectorAll<HTMLImageElement>('.am-hist__art img')]
    const firstPlaceholder = () => host.querySelector('.am-hist__row .am-episode-artwork__play')
    await vi.waitFor(() => expect(anilibertyEpisodes).toHaveBeenCalled())
    expect(firstPlaceholder()).not.toBeNull()
    expect(images().some((img) => img.src === cover)).toBe(false)

    releaseFrame([{ number: 4, preview: anilibertyFrame }])
    await vi.waitFor(() =>
      expect(images().map((img) => img.src)).toEqual([anilibertyFrame, kodikFrame]),
    )
    expect(kodikEpisodes).toHaveBeenCalledWith(expect.objectContaining({ shikimoriId: 10 }), '1')
    expect(anilibertyEpisodes).toHaveBeenCalledWith(expect.objectContaining({ anilistId: 1 }), '2')
    expect(fetchEpisodePreviews).toHaveBeenCalledExactlyOnceWith([1])
    images()[0]!.dispatchEvent(new Event('error'))
    await vi.waitFor(() =>
      expect(images().map((img) => img.src)).toEqual([fallbackFrame, kodikFrame]),
    )
    images()[0]!.dispatchEvent(new Event('error'))
    await vi.waitFor(() => expect(images().map((img) => img.src)).toEqual([kodikFrame]))
    expect(firstPlaceholder()).not.toBeNull()
    const dates = [...host.querySelectorAll('.am-hist__date')].map((date) => date.textContent)
    expect(dates).toEqual(['Сегодня', 'Вчера'])

    const input = host.querySelector<HTMLInputElement>('[aria-label="Поиск по истории"] input')!
    input.value = 'aniliberty'
    input.dispatchEvent(new Event('input'))
    await nextTick()
    expect(host.querySelectorAll('.am-hist__row')).toHaveLength(1)
    expect(host.querySelector('.am-hist__facts')?.textContent).toBe('Серия 4 · AniLiberty')
    expect(host.querySelector('.am-hist__timing')?.textContent).toBe('15:00 / 20:00')

    host.querySelector<HTMLButtonElement>('[aria-label="Очистить поиск"]')!.click()
    await nextTick()
    expect(document.activeElement).toBe(input)
    expect(host.querySelectorAll('.am-hist__row')).toHaveLength(2)

    host.querySelector<HTMLButtonElement>('.am-hist__drop')!.click()
    await nextTick()
    expect(peekHistory()).toHaveLength(1)
    expect(peekSpot(second)).toBe(900)

    host.querySelector<HTMLButtonElement>('.am-hist__toolbar .am-hist__button')!.click()
    await nextTick()
    expect(document.querySelector('[role="dialog"][aria-label="Очистить историю?"]')).not.toBeNull()
    expect(document.activeElement).toBe(document.querySelector('[data-initial-focus]'))
    expect(peekHistory()).toHaveLength(1)

    document.querySelector<HTMLButtonElement>('.am-hist__danger')!.click()
    await nextTick()
    expect(peekHistory()).toHaveLength(0)
    expect(peekSpot(first)).toBe(0)
    expect(peekSpot(second)).toBe(0)
  } finally {
    app.unmount()
    host.remove()
    historyWord.value = ''
    await flushWatchKeep()
    vi.useRealTimers()
    forgetVideoSources()
    resetMockBridge()
  }
})
