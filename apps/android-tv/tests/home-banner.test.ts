import { createApp, h, nextTick, type App } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import AppShell from '@/app/components/AppShell.vue'
import { startDpad } from '@/app/dpad'
import HomeScreen from '@/app/screens/HomeScreen.vue'
import { homeSlides } from '../../../packages/discovery/home-slides'
import { shelfFill } from '@/core/recs'
import { installMockBridge, resetMockBridge } from '@core-tests/bridge-module'

vi.mock('../../../packages/discovery/home-slides', () => ({ homeSlides: [], reserveSlides: [] }))
vi.mock('@/core/recs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/core/recs')>()),
  shelfFill: vi.fn(),
}))

function mountHome(ids: number[]): App {
  vi.mocked(shelfFill).mockResolvedValue([])
  homeSlides.length = 0
  for (const mediaId of ids) {
    homeSlides.push({
      mediaId,
      title: 'Тайтл ' + mediaId,
      description: 'Описание аниме',
      detailedDescription: 'Развёрнутое описание аниме',
      image: '/banner-' + mediaId + '.webp',
      poster: '/cover-' + mediaId + '.webp',
      tint: '#496273',
      focus: '50% 50%',
      artWidth: '65%',
      year: 2025,
      score: 8,
      format: 'MOVIE',
      length: '100 мин',
      genres: ['Экшен', 'Сверхъестественное', 'Психологическое', 'Повседневность'],
      tags: [],
    })
  }
  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp({ render: () => h(AppShell, null, { default: () => h(HomeScreen) }) })
  app.directive('tip', () => undefined)
  app.directive('seen', () => undefined)
  app.mount(host)
  return app
}

function button(selector: string): HTMLButtonElement {
  const element = document.querySelector<HTMLButtonElement>(selector)
  if (!element) throw new Error(`Кнопка ${selector} отсутствует`)
  return element
}

function place(element: HTMLElement, x: number, y: number, width: number, height: number): void {
  element.getBoundingClientRect = () => new DOMRect(x, y, width, height)
}

function press(key: string): void {
  document.activeElement?.dispatchEvent(
    new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
  )
}

function slideTitle(): string | null | undefined {
  return document.querySelector('#am-home-hero-title')?.textContent
}

let app: App | undefined
let stopDpad: (() => void) | undefined

beforeEach(() => {
  installMockBridge()
  window.history.replaceState(null, '', '#/home')
})

afterEach(() => {
  stopDpad?.()
  stopDpad = undefined
  app?.unmount()
  app = undefined
  document.body.replaceChildren()
  vi.useRealTimers()
  resetMockBridge()
})

it('позволяет скрыть несколько закладок, снять одну и сбросить подбор', async () => {
  app = mountHome([1])
  await vi.waitFor(() => expect(document.querySelector('.am-sift__open')).not.toBeNull())
  button('.am-sift__open').click()
  await nextTick()
  const options = Array.from(
    document.querySelectorAll<HTMLButtonElement>('.am-sheet .am-chip[aria-pressed]'),
  )
  const statuses = options.filter((item) =>
    ['Просмотренное', 'Запланированное', 'Брошенное', 'Отложенное'].includes(
      item.textContent!.trim(),
    ),
  )
  expect(statuses).toHaveLength(4)
  statuses[0]!.click()
  statuses[2]!.click()
  await nextTick()
  expect(statuses[0]!.getAttribute('aria-pressed')).toBe('true')
  button('.am-sheet__foot .am-btn--soft').click()
  await nextTick()
  expect(document.querySelector('.am-sift__num')?.textContent).toBe('2')
  button('.am-now .am-chip').click()
  await nextTick()
  expect(document.querySelector('.am-now')?.textContent).toContain('Скрыть брошенное')
  button('.am-now .am-btn--ghost').click()
  await nextTick()
  expect(document.querySelector('.am-now')).toBeNull()
})

describe('верхний баннер Android TV', () => {
  it('сохраняет фокус на пункте «Главная» при появлении полок', async () => {
    const rail = document.createElement('aside')
    rail.className = 'am-side'
    const item = document.createElement('button')
    item.textContent = 'Главная'
    rail.append(item)
    document.body.append(rail)
    item.focus()
    vi.mocked(shelfFill).mockClear()
    app = mountHome([1])
    stopDpad = startDpad()
    expect(document.activeElement).toBe(item)
    await vi.waitFor(() => expect(document.querySelector('.am-discovery')).not.toBeNull())
    expect(document.activeElement).toBe(item)
  })

  it('отменяет загрузку полок при быстром уходе', async () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] })
    vi.mocked(shelfFill).mockClear()
    app = mountHome([1])
    vi.advanceTimersToNextFrame()
    await nextTick()
    expect(shelfFill).not.toHaveBeenCalled()
    app.unmount()
    app = undefined
    vi.advanceTimersToNextFrame()
    await nextTick()
    expect(shelfFill).not.toHaveBeenCalled()
  })

  it('даёт выбрать стрелки пультом и циклически листает готовые слайды', async () => {
    app = mountHome([1, 3, 4])
    stopDpad = startDpad()
    await vi.waitFor(() => expect(slideTitle()).toBe('Тайтл 1'))

    const banner = button('.am-home-hero__open')
    const previous = button('button[aria-label="Предыдущий слайд"]')
    const next = button('button[aria-label="Следующий слайд"]')
    const menu = button('.am-side__item--on')
    place(banner, 100, 200, 800, 330)
    place(previous, 720, 220, 40, 40)
    place(next, 820, 220, 40, 40)
    place(menu, 10, 220, 40, 40)
    banner.focus()

    press('ArrowLeft')
    expect(document.activeElement).toBe(menu)
    press('ArrowRight')
    expect(document.activeElement).toBe(banner)
    press('ArrowRight')
    expect(document.activeElement).toBe(previous)
    press('ArrowRight')
    expect(document.activeElement).toBe(next)

    next.click()
    await nextTick()
    expect(slideTitle()).toBe('Тайтл 3')
    expect(document.activeElement).toBe(next)
    const dots = document.querySelectorAll('.am-home-hero__dots span')
    expect(dots).toHaveLength(3)
    expect(dots[1]?.classList.contains('am-home-hero__dot--on')).toBe(true)

    previous.click()
    await nextTick()
    expect(slideTitle()).toBe('Тайтл 1')
    previous.click()
    await nextTick()
    expect(slideTitle()).toBe('Тайтл 4')
    expect(window.location.hash).toBe('#/home')
    banner.click()
    expect(window.location.hash).toBe('#/media/4')
  })

  it('показывает баннер без кнопок листания, когда доступен только один слайд', async () => {
    app = mountHome([1])
    await vi.waitFor(() => expect(slideTitle()).toBe('Тайтл 1'))
    expect(document.querySelector('.am-home-hero__navigation')).toBeNull()
  })

  it('заново отсчитывает 15 секунд после ручного переключения', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    app = mountHome([1, 3, 4])
    await vi.waitFor(() => expect(slideTitle()).toBe('Тайтл 1'))
    await vi.advanceTimersByTimeAsync(10_000)
    button('button[aria-label="Следующий слайд"]').click()
    await nextTick()

    await vi.advanceTimersByTimeAsync(14_999)
    expect(slideTitle()).toBe('Тайтл 3')
    await vi.advanceTimersByTimeAsync(1)
    expect(slideTitle()).toBe('Тайтл 4')
  })
})
