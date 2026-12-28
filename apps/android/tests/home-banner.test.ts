import { createApp, h, nextTick, type App } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import AppShell from '@/app/components/AppShell.vue'
import HomeScreen from '@/app/screens/HomeScreen.vue'
import { homeSlides } from '../../../packages/discovery/home-slides'
import { shelfFill } from '@/core/recs'
import { installMockBridge, resetMockBridge } from '@core-tests/bridge-module'

vi.mock('../../../packages/discovery/home-slides', () => ({ homeSlides: [], reserveSlides: [] }))
vi.mock('@/core/db', () => ({
  dbGet: vi.fn(async () => null),
  dbSet: vi.fn(async () => undefined),
}))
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

function element<T extends Element = HTMLElement>(
  selector: string,
  root: ParentNode = document,
): T {
  const match = root.querySelector<T>(selector)
  if (!match) throw new Error(`Элемент ${selector} отсутствует`)
  return match
}

function slideTitle(): string | null | undefined {
  return document.querySelector('#am-home-hero-title')?.textContent
}

function swipe(slide: HTMLElement, startX: number, endX: number): void {
  const start = new Touch({ identifier: 0, target: slide, clientX: startX, clientY: 100 })
  const end = new Touch({ identifier: 0, target: slide, clientX: endX, clientY: 100 })
  slide.dispatchEvent(
    new TouchEvent('touchstart', { bubbles: true, touches: [start], changedTouches: [start] }),
  )
  slide.dispatchEvent(new TouchEvent('touchend', { bubbles: true, changedTouches: [end] }))
}

let app: App | undefined

beforeEach(() => {
  installMockBridge()
  window.history.replaceState(null, '', '#/home')
})

afterEach(() => {
  app?.unmount()
  app = undefined
  document.body.replaceChildren()
  vi.useRealTimers()
  resetMockBridge()
})

describe('верхний баннер телефона', () => {
  it('показывает постер, описание и индикатор слайда с навигацией свайпом', async () => {
    app = mountHome([1, 3, 4])
    await vi.waitFor(() => expect(slideTitle()).toBe('Тайтл 1'))

    const hero = element('.am-home-hero')
    const slide = element('.am-home-hero__slide', hero)
    const body = element('.am-home-hero__body', slide)
    expect(element('.am-home-hero__poster', hero).getAttribute('src')).toBe('/cover-1.webp')
    expect(element('.am-home-hero__description', slide).parentElement).toBe(slide)
    expect(element('.am-home-hero__description', slide).textContent).toBe('Описание аниме')
    expect(element('.am-home-hero__genres', slide).parentElement).toBe(body)
    expect(
      [...slide.querySelectorAll('.am-home-hero__genres li')].map((item) => item.textContent),
    ).toEqual(['Экшен', 'Сверхъестественное', 'Психологическое', 'Повседневность'])
    expect(element('.am-home-hero__facts', body).textContent).toContain('100 мин')
    const dots = element('.am-home-hero__dots', slide)
    expect(dots.parentElement).toBe(slide)
    expect(dots.style.getPropertyValue('--am-hero-duration')).toBe('15000ms')
    expect(dots.getAttribute('aria-label')).toBe('Слайд 1 из 3')
    expect(dots.querySelectorAll('.am-home-hero__dot')).toHaveLength(3)
    expect(slide.querySelectorAll('button')).toHaveLength(1)

    swipe(slide, 130, 230)
    await nextTick()
    expect(slideTitle()).toBe('Тайтл 4')
    expect(dots.getAttribute('aria-label')).toBe('Слайд 3 из 3')
    expect(dots.lastElementChild?.classList.contains('am-home-hero__dot--on')).toBe(true)
    expect(element('.am-home-hero__poster', hero).getAttribute('src')).toBe('/cover-4.webp')
    expect(window.location.hash).toBe('#/home')

    element('.am-home-hero__open', hero).click()
    expect(window.location.hash).toBe('#/media/4')
  })

  it('после свайпа заново отсчитывает 15 секунд', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    app = mountHome([1, 3, 4])
    await vi.waitFor(() => expect(slideTitle()).toBe('Тайтл 1'))
    await vi.advanceTimersByTimeAsync(10_000)

    swipe(element('.am-home-hero__slide'), 230, 130)
    element('.am-home-hero__open').dispatchEvent(
      new MouseEvent('click', { bubbles: true, detail: 1 }),
    )
    await nextTick()
    expect(slideTitle()).toBe('Тайтл 3')
    expect(window.location.hash).toBe('#/home')

    await vi.advanceTimersByTimeAsync(14_999)
    expect(slideTitle()).toBe('Тайтл 3')
    await vi.advanceTimersByTimeAsync(1)
    expect(slideTitle()).toBe('Тайтл 4')
  })
})

it('выбирает день календаря напрямую', async () => {
  app = mountHome([1])
  const calendar = element('.am-cal')
  const days = calendar.querySelectorAll<HTMLButtonElement>('.am-cal__day')
  const otherDay = element<HTMLButtonElement>('.am-cal__day[aria-pressed="false"]', calendar)
  expect(days).toHaveLength(15)
  expect(days[7]?.classList.contains('am-cal__day--today')).toBe(true)
  expect(calendar.querySelector('.am-cal__bar [role="group"]')).not.toBeNull()

  otherDay.click()
  await nextTick()
  expect(otherDay.getAttribute('aria-pressed')).toBe('true')
  expect(calendar.querySelectorAll('.am-cal__day[aria-pressed="true"]')).toHaveLength(1)
})
