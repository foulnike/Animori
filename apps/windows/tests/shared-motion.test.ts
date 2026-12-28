import { createApp, h, nextTick, ref, withDirectives, type App, type Component } from 'vue'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { usePosterMotion, vPosterArrival } from '../../../packages/discovery/poster-motion'
import { vFlow } from '../../../packages/discovery/selection-motion'

const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'animate')
const effects = vi.fn((_frames: Keyframe[]) => ({
  cancel: vi.fn(),
  onfinish: null as null | (() => void),
}))
let app: App
let host: HTMLElement
let reduce = false

function mount(component: Component) {
  app = createApp(component)
  app.mount(host)
}

beforeEach(() => {
  reduce = false
  host = document.createElement('div')
  document.body.append(host)
  const media = window.matchMedia('(prefers-reduced-motion: reduce)')
  Object.defineProperty(media, 'matches', { configurable: true, get: () => reduce })
  vi.spyOn(window, 'matchMedia').mockReturnValue(media)
  Object.defineProperty(HTMLElement.prototype, 'animate', { configurable: true, value: effects })
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement,
  ) {
    return new DOMRect(Number(this.dataset.x ?? 0), 50, 80, 120)
  })
})

afterEach(() => {
  app.unmount()
  host.remove()
  vi.restoreAllMocks()
  effects.mockClear()
  if (original) Object.defineProperty(HTMLElement.prototype, 'animate', original)
  else Reflect.deleteProperty(HTMLElement.prototype, 'animate')
})

it('перенацеливает одну подсветку, не перемещая кнопки', async () => {
  const active = ref(0)
  mount({
    render: () =>
      withDirectives(
        h(
          'nav',
          [0, 1, 2].map((n) =>
            h('button', { 'data-x': 100 * n, 'aria-pressed': active.value === n }, String(n)),
          ),
        ),
        [[vFlow]],
      ),
  })
  expect(effects).not.toHaveBeenCalled()
  active.value = 1
  await nextTick()
  expect(effects.mock.calls[0]?.[0][0]?.transform).toContain('-100px')
  expect(host.querySelectorAll('[data-am-moving]')).toHaveLength(1)
  active.value = 2
  await nextTick()
  expect(effects.mock.results[0]?.value.cancel).toHaveBeenCalled()
  expect(host.querySelectorAll('.am-flow-marker')).toHaveLength(1)
  effects.mock.results[1]?.value.onfinish()
  expect(host.querySelector('[data-am-moving], .am-flow-marker')).toBeNull()
  reduce = true
  active.value = 1
  await nextTick()
  expect(effects).toHaveBeenCalledTimes(2)
})

function openCard() {
  const route = ref({ name: 'home', params: { id: '' } })
  const ready = ref(false)
  mount({
    setup() {
      usePosterMotion(route)
      return () =>
        route.value.name === 'home'
          ? h(
              'div',
              [10, 200].map((x) =>
                h(
                  'button',
                  {
                    onClick: () => {
                      route.value = { name: 'media', params: { id: '3' } }
                    },
                  },
                  h(
                    'span',
                    { class: 'am-tile__art', 'data-x': x },
                    h('img', { src: 'poster.png' }),
                  ),
                ),
              ),
            )
          : h('section', { class: 'am-page' }, [
              withDirectives(
                h(
                  'div',
                  { key: String(ready.value), class: 'am-hero' },
                  h('span', { class: 'am-hero__cover', 'data-x': 40 }),
                ),
                [[vPosterArrival, 3, undefined, { preview: !ready.value }]],
              ),
            ])
    },
  })
  const image = host.querySelectorAll('img')[1]!
  Object.defineProperties(image, { naturalWidth: { value: 300 }, complete: { value: true } })
  image.click()
  return { route, ready }
}

it('берёт нажатую копию постера и убирает слой при переходе назад', async () => {
  const { route, ready } = openCard()
  await nextTick()
  expect(document.querySelector<HTMLElement>('.am-travelling-poster')?.style.left).toBe('200px')
  ready.value = true
  await nextTick()
  await new Promise(requestAnimationFrame)
  expect(host.querySelector('[data-am-landing]')).toBeTruthy()
  expect(effects.mock.calls.at(-1)?.[0][1]?.transform).toContain('-160px')
  route.value = { name: 'home', params: { id: '' } }
  expect(
    document.querySelector('[data-am-flight], .am-travelling-poster, [data-am-landing]'),
  ).toBeNull()
})

it('не создаёт слой переноса в режиме уменьшенного движения', async () => {
  reduce = true
  openCard()
  await nextTick()
  expect(document.querySelector('.am-travelling-poster')).toBeNull()
  expect(effects).not.toHaveBeenCalled()
})

it('на ТВ ведёт подсветку за фокусом пульта без смены раздела', async () => {
  host.classList.add('am-tv-ui')
  mount({
    render: () =>
      withDirectives(
        h(
          'nav',
          { class: 'am-side__menu' },
          [0, 1].map((n) =>
            h(
              'button',
              { class: n === 0 ? 'am-side__item--on' : '' },
              h('span', { class: 'am-side__icon', 'data-x': 100 * n }),
            ),
          ),
        ),
        [[vFlow]],
      ),
  })
  const buttons = host.querySelectorAll('button')
  buttons[0]!.focus()
  buttons[1]!.focus()
  await nextTick()
  expect(document.activeElement).toBe(buttons[1])
  expect(buttons[1]!.querySelector('[data-am-moving]')).toBeTruthy()
  expect(buttons[0]!.classList.contains('am-side__item--on')).toBe(true)
})

it('после долгой загрузки заменяет временный постер обложкой карточки', async () => {
  const { ready } = openCard()
  await nextTick()
  await new Promise(requestAnimationFrame)
  expect(effects).toHaveBeenCalledTimes(1)
  ready.value = true
  await nextTick()
  await new Promise(requestAnimationFrame)
  expect(effects.mock.results[0]?.value.cancel).toHaveBeenCalled()
  effects.mock.results[1]?.value.onfinish()
  expect(host.querySelector('[data-am-landing]')).toBeNull()
  effects.mock.results[2]?.value.onfinish()
  expect(document.querySelector('[data-am-flight], .am-travelling-poster')).toBeNull()
})

async function returnFromCard(destination = 'home') {
  const { route, ready } = openCard()
  ready.value = true
  await nextTick()
  const hero = host.querySelector('.am-hero__cover')!
  const img = new Image()
  img.src = 'full-size.png'
  Object.defineProperties(img, { complete: { value: true }, naturalWidth: { value: 600 } })
  hero.appendChild(img)
  route.value = { name: destination, params: { id: '' } }
  await nextTick()
}
it.each(['home', 'settings'])(
  'не запускает обратный перелёт при выходе из карточки в %s',
  async (screen) => {
    await returnFromCard(screen)
    await new Promise(requestAnimationFrame)
    expect(
      document.querySelector('[data-am-flight], .am-travelling-poster, [data-am-landing]'),
    ).toBeNull()
  },
)
