import { createApp, nextTick } from 'vue'
import { expect, it, vi } from 'vitest'

import { runBackStop } from '@/app/back-stop'
import { currentRoute, navigate } from '@/app/router'
import PlayerScreen from '@/app/screens/PlayerScreen.vue'
import { pipOn } from '@/app/pip'
import { forgetVideoSources, registerVideoSource } from '@/core/video'
import { installMockBridge, resetMockBridge } from '@core-tests/bridge-module'

const playback = vi.hoisted(() => ({ open: vi.fn(), close: vi.fn() }))
vi.mock('@/app/screens/player-hls', () => ({ attachPlayback: () => playback }))
vi.mock('@/api/video-sources', () => ({ setupVideoSources: vi.fn() }))
vi.mock('@/api/anilist-media', () => ({
  fetchMediaCard: async (mediaId: number) => ({ mediaId, malId: mediaId, romaji: 'Аниме' }),
}))
vi.mock('@/core/media-title', () => ({
  peekRussianName: () => null,
  prefetchRussianNames: async () => {},
}))

it('открывает сразу альбомный плеер, даёт сменить недоступную озвучку и возвращает портрет при выходе', async () => {
  installMockBridge()
  const orient = { set: vi.fn(), immersive: vi.fn() }
  const pip = { supports: () => true, enter: vi.fn() }
  vi.stubGlobal('AnimoriOrient', orient)
  vi.stubGlobal('AnimoriPip', pip)
  const track = { height: 720, url: 'https://test.example/1.m3u8' }
  const still = 'https://test.example/1.jpg'
  registerVideoSource({
    id: 'kodik',
    label: 'Kodik',
    listVoices: async () => [
      { id: 'a', label: 'Первая', episodes: 1 },
      { id: 'b', label: 'Вторая', episodes: 1 },
    ],
    listEpisodes: async () => [{ number: 1, preview: still }],
    resolve: async (_, voice) =>
      voice === 'a'
        ? null
        : { source: 'kodik', preferred: track, tracks: [track], expiresAt: null },
  })

  navigate('player', { id: '74' }, { replace: true })
  const host = document.createElement('main')
  host.id = 'app'
  document.body.append(host)
  const app = createApp(PlayerScreen)
  app.mount(host)

  try {
    expect(orient.set).toHaveBeenCalledExactlyOnceWith('landscape')
    expect(orient.immersive).toHaveBeenCalledExactlyOnceWith(true)
    expect(host.inert).toBe(true)
    expect(document.body.style.overflow).toBe('hidden')
    expect(document.querySelector('body > .am-play video')).not.toBeNull()
    expect(document.querySelector('.am-play__side')).toBeNull()

    await vi.waitFor(() => expect(document.querySelector('.am-play__act')).not.toBeNull())
    const list = document.querySelector<HTMLButtonElement>('[aria-label="Озвучка и серии"]')!
    expect(list.closest<HTMLElement>('.am-play__deck')!.style.display).not.toBe('none')
    list.click()
    await nextTick()
    expect(document.querySelector('[data-part="episodes"] img')?.getAttribute('src')).toBe(still)
    document.querySelectorAll<HTMLButtonElement>('[data-part="voices"] button')[1]!.click()
    await vi.waitFor(() => expect(playback.open).toHaveBeenCalledWith(track.url, 0, true))
    expect(document.querySelector('.am-play__veil')).toBeNull()
    expect(list.getAttribute('aria-expanded')).toBe('true')

    expect(runBackStop()).toBe(true)
    await nextTick()
    expect(list.getAttribute('aria-expanded')).toBe('false')
    expect(document.querySelector('[aria-label="Свернуть кадр"]')).toBeNull()
    expect(currentRoute.value.name).toBe('player')

    document.querySelector<HTMLButtonElement>('[aria-label="Маленькое окно"]')!.click()
    expect(pip.enter).toHaveBeenCalledOnce()
    pipOn.value = true
    await nextTick()
    expect(document.querySelector('.am-play--pip')).not.toBeNull()
    pipOn.value = false
    await nextTick()
    expect(orient.set).toHaveBeenLastCalledWith('landscape')
    expect(orient.immersive).toHaveBeenLastCalledWith(true)

    expect(runBackStop()).toBe(true)
    expect(currentRoute.value).toEqual({ name: 'media', params: { id: '74' } })
  } finally {
    app.unmount()
    host.remove()
    vi.unstubAllGlobals()
    forgetVideoSources()
    resetMockBridge()
  }
  expect(host.inert).toBe(false)
  expect(document.body.style.overflow).toBe('')
  expect(orient.set).toHaveBeenLastCalledWith('portrait')
  expect(orient.immersive).toHaveBeenLastCalledWith(false)
  expect(runBackStop()).toBe(false)
})
