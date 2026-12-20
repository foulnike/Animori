import { expect, it, vi } from 'vitest'
import { startTapFeedback } from '@/app/tap-feedback'

it('тонкая рамка появляется на кнопке и обложке, ссылки и недавние серии реагируют без рамки', () => {
  const host = document.body.appendChild(document.createElement('section'))
  host.innerHTML = `
    <button>Далее</button>
    <button class="am-modal__link">Условия</button>
    <button class="am-recent__hit">Серия</button>
    <button><span class="am-tile__art"></span></button>
    <button disabled>Недоступно</button>`
  startTapFeedback()
  const touch = (element: Element) => {
    const animate = vi.fn()
    Object.defineProperty(element, 'animate', { value: animate })
    element.dispatchEvent(
      new PointerEvent('pointerdown', { pointerType: 'touch', isPrimary: true, bubbles: true }),
    )
    return animate.mock.calls[0]?.[0][1]
  }
  try {
    expect(touch(host.children[0]!).outline).toContain('1px')
    expect(touch(host.children[1]!).outline).toBeUndefined()
    expect(touch(host.children[2]!).opacity).toBeLessThan(1)
    expect(touch(host.querySelector('span')!).outline).toContain('1px')
    expect(touch(host.children[4]!)).toBeUndefined()
  } finally {
    host.remove()
  }
})
