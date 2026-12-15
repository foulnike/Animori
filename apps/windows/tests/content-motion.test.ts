import { createApp, h, nextTick, ref, withDirectives } from 'vue'
import { expect, it, vi } from 'vitest'

import { settleLayout, startPhotoReveal } from '@/app/content-motion'

it.each([
  { reduce: false, moveOnly: false },
  { reduce: false, moveOnly: true },
  { reduce: true, moveOnly: false },
])(
  'анимирует сдвиг соседнего блока с учётом настроек ($reduce, $moveOnly)',
  async ({ reduce, moveOnly }) => {
    const ready = ref(false)
    const host = document.createElement('div')
    const effects = vi.fn(function (_points: Keyframe[]) {
      return { cancel: vi.fn(), onfinish: null }
    })
    const animate = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'animate')
    Object.defineProperty(HTMLElement.prototype, 'animate', { configurable: true, value: effects })
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    Object.defineProperty(media, 'matches', { value: reduce })
    const query = vi.spyOn(window, 'matchMedia').mockReturnValue(media)
    const layout = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockImplementation(function (this: HTMLElement) {
        const top = this.dataset.widget === 'following' && ready.value ? 120 : 0
        return new DOMRect(0, top, 300, 100)
      })

    const app = createApp({
      render: () =>
        withDirectives(
          h('div', [
            ready.value && h('section', { key: 'franchise', 'data-widget': 'franchise' }),
            h('section', { key: 'following', 'data-widget': 'following' }),
          ]),
          [[settleLayout, undefined, undefined, { 'move-only': moveOnly }]],
        ),
    })
    try {
      app.mount(host)
      expect(effects).not.toHaveBeenCalled()
      ready.value = true
      await nextTick()
      // Наблюдатель получает мутацию, затем раскладка снимается перед кадром.
      await new Promise<void>((resolve) => setTimeout(resolve, 50))

      if (reduce) {
        expect(effects).not.toHaveBeenCalled()
      } else {
        expect(effects).toHaveBeenCalledTimes(moveOnly ? 1 : 2)
        if (!moveOnly) {
          expect(effects.mock.contexts[0]).toBe(host.querySelector('[data-widget=franchise]'))
          expect(effects.mock.calls[0]?.[0][0]).toEqual({ opacity: 0 })
        }
        expect(effects.mock.contexts.at(-1)).toBe(host.querySelector('[data-widget=following]'))
        expect(effects.mock.calls.at(-1)?.[0]).toEqual([
          { translate: '0px -120px' },
          { translate: '0px 0px' },
        ])
      }
    } finally {
      app.unmount()
      query.mockRestore()
      layout.mockRestore()
      if (animate) Object.defineProperty(HTMLElement.prototype, 'animate', animate)
      else Reflect.deleteProperty(HTMLElement.prototype, 'animate')
    }
  },
)

it('проявляет только первую картинку после заметного ожидания на экране', async () => {
  type Entry = Pick<IntersectionObserverEntry, 'target' | 'isIntersecting' | 'time'>
  const pending = new Set<Element>()
  let intersect: ((entries: Entry[]) => void) | undefined
  const observer = {
    observe: (image: Element) => pending.add(image),
    unobserve: (image: Element) => pending.delete(image),
    disconnect: () => pending.clear(),
  }
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(callback: (entries: Entry[]) => void) {
        intersect = callback
        Object.assign(this, observer)
      }
    },
  )
  const clock = vi.spyOn(performance, 'now').mockReturnValue(350)
  const host = document.createElement('div')
  document.body.append(host)
  const stop = startPhotoReveal()

  function poster(cached = false) {
    const image = document.createElement('img')
    const animate = vi.fn()
    image.className = 'am-poster'
    image.animate = animate
    Object.defineProperties(image, {
      complete: { configurable: true, value: cached },
      naturalWidth: { configurable: true, value: cached ? 100 : 0 },
    })
    host.append(image)
    return {
      image,
      animate,
      load: () => {
        Object.defineProperty(image, 'naturalWidth', { value: 100 })
        image.dispatchEvent(new Event('load'))
      },
    }
  }

  try {
    const cached = poster(true)
    const quick = poster()
    const slow = poster()
    const offscreen = poster()
    await vi.waitFor(() => expect(pending.size).toBe(3))
    expect(pending.has(cached.image)).toBe(false)

    intersect?.([
      { target: quick.image, isIntersecting: true, time: 300 },
      { target: slow.image, isIntersecting: true, time: 100 },
    ])
    cached.load()
    quick.load()
    slow.load()
    slow.load()
    offscreen.load()

    expect(cached.animate).not.toHaveBeenCalled()
    expect(quick.animate).not.toHaveBeenCalled()
    expect(offscreen.animate).not.toHaveBeenCalled()
    expect(slow.animate).toHaveBeenCalledTimes(1)
  } finally {
    stop?.()
    host.remove()
    clock.mockRestore()
    vi.unstubAllGlobals()
  }
})
