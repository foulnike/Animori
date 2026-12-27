import { createApp, h } from 'vue'
import { expect, it, vi } from 'vitest'
import { useTilePress } from '@/app/screens/tile-press'
import HomeDiscoveryTile from '../../../packages/discovery/shelves/HomeDiscoveryTile.vue'

it('удержание открывает меню, не запуская карточку, прокрутка отменяет удержание', () => {
  vi.useFakeTimers()
  const menu = vi.fn()
  const open = vi.fn()
  const row = {
    mediaId: 42,
    title: 'Тест',
    facts: '',
    cover: null,
    color: null,
    score: null,
    listStatus: null,
    own: null,
    repeat: 0,
    note: null,
    done: 0,
    ongoing: false,
    soon: false,
    play: null,
    adult: false,
    regulated: false,
  }
  const look = { romaji: 'Test', english: null, isAdult: false, episodes: 12 }
  const host = document.createElement('ul')
  const app = createApp({
    setup() {
      useTilePress(menu)
      return () => h(HomeDiscoveryTile, { row, look, rank: 1, onOpen: open })
    },
  })
  app.directive('tip', {})
  app.mount(host)
  try {
    const button = host.querySelector('button')!
    const touch = (type: string, clientX = 0) =>
      button.dispatchEvent(
        new PointerEvent(type, { bubbles: true, pointerType: 'touch', isPrimary: true, clientX }),
      )
    touch('pointerdown')
    touch('pointermove', 30)
    vi.advanceTimersByTime(600)
    expect(menu).not.toHaveBeenCalled()
    touch('pointerdown')
    vi.advanceTimersByTime(480)
    touch('pointerup')
    button.click()
    expect(menu).toHaveBeenCalledWith(
      expect.objectContaining({ mediaId: 42, look, canHide: false }),
    )
    expect(open).not.toHaveBeenCalled()
    touch('pointerdown')
    touch('pointerup')
    button.click()
    expect(open).toHaveBeenCalledWith(42)
    expect(menu).toHaveBeenCalledTimes(1)
  } finally {
    app.unmount()
    vi.useRealTimers()
  }
})
