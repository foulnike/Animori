import { createApp, h, withDirectives } from 'vue'
import { expect, it, vi } from 'vitest'

import { tip } from '@/app/tip'

function mountTip() {
  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp({
    render: () => withDirectives(h('button', { type: 'button' }), [[tip, 'Название аниме']]),
  })
  app.mount(host)
  const button = host.querySelector('button')!
  const measure = Element.prototype.getBoundingClientRect
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    if (this === button) return new DOMRect(100, 350, 160, 240)
    if (this.classList.contains('am-tip')) return new DOMRect(0, 0, 130, 28)
    return measure.call(this)
  })
  vi.spyOn(document, 'elementFromPoint').mockReturnValue(button)
  vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(500)
  vi.spyOn(document.documentElement, 'clientHeight', 'get').mockReturnValue(600)
  vi.useFakeTimers()

  return {
    button,
    host,
    dispose() {
      app.unmount()
      host.remove()
      vi.useRealTimers()
      vi.restoreAllMocks()
    },
  }
}

it('показывает подсказку у курсора на высоком постере с учётом прокрутки страницы', () => {
  const { button, dispose } = mountTip()

  try {
    vi.spyOn(window, 'scrollY', 'get').mockReturnValue(320)
    button.dispatchEvent(new PointerEvent('pointerenter', { clientX: 180, clientY: 370 }))
    button.dispatchEvent(
      new PointerEvent('pointermove', { bubbles: true, clientX: 200, clientY: 400 }),
    )
    vi.runAllTimers()

    const node = document.querySelector<HTMLElement>('.am-tip')!
    expect(node.hidden).toBe(false)
    expect(node.style.left).toBe('135px')
    expect(node.style.top).toBe('734px')
  } finally {
    dispose()
  }
})

it('отменяет отложенный показ при прокрутке полки', () => {
  const { button, host, dispose } = mountTip()

  try {
    button.dispatchEvent(new PointerEvent('pointerenter', { clientX: 180, clientY: 370 }))
    host.dispatchEvent(new Event('scroll'))
    vi.runAllTimers()

    expect(document.querySelector('.am-tip:not([hidden])')).toBeNull()
  } finally {
    dispose()
  }
})

it('показывает подсказку над элементом с клавиатурным фокусом, если снизу тесно', () => {
  const { button, dispose } = mountTip()

  try {
    button.dispatchEvent(new FocusEvent('focus'))
    vi.runAllTimers()

    const node = document.querySelector<HTMLElement>('.am-tip')!
    expect(node.hidden).toBe(false)
    expect(node.classList.contains('am-tip--up')).toBe(true)
    expect(node.style.left).toBe('115px')
    expect(node.style.top).toBe('313px')
  } finally {
    dispose()
  }
})
