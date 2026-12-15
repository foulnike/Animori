import { createApp, h, nextTick } from 'vue'
import { expect, it, vi } from 'vitest'

import PickBox from '@/app/components/PickBox.vue'
import { moveFocus } from '@/app/screens/player-input'

it('ведёт стрелками по двум колонкам серий и возвращает фокус к управлению', () => {
  const root = document.createElement('div')
  root.innerHTML = `
    <div data-zone="bar"><button type="button">Воспроизвести</button></div>
    <div data-zone="voices"><button type="button">Озвучка</button></div>
    <ul data-zone="episodes" style="--am-episode-columns: 2">
      <li><button type="button">1</button></li>
      <li><button type="button">2</button></li>
      <li><button type="button">3</button></li>
      <li><button type="button">4</button></li>
    </ul>
  `
  document.body.append(root)

  try {
    const buttons = root.querySelectorAll<HTMLButtonElement>('[data-zone="episodes"] button')
    buttons[0]!.focus()
    moveFocus(root, 'focusRight')
    expect(document.activeElement).toBe(buttons[1])
    moveFocus(root, 'focusDown')
    expect(document.activeElement).toBe(buttons[3])
    moveFocus(root, 'focusLeft')
    expect(document.activeElement).toBe(buttons[2])
    moveFocus(root, 'focusUp')
    expect(document.activeElement).toBe(buttons[0])
    moveFocus(root, 'focusUp')
    expect(document.activeElement).toBe(root.querySelector('[data-zone="voices"] button'))
  } finally {
    root.remove()
  }
})

it('показывает длинный список озвучек над кнопкой у нижнего края окна', async () => {
  const host = document.createElement('div')
  document.body.append(host)
  const voices = Array.from({ length: 20 }, (_, at) => ({
    key: String(at),
    title: `Озвучка ${at}`,
    detail: 'Kodik · Серий: 12',
  }))
  const select = vi.fn()
  const app = createApp({
    render: () =>
      h(PickBox, {
        modelValue: '14',
        items: voices,
        label: 'Озвучка',
        fitViewport: true,
        'onUpdate:modelValue': select,
      }),
  })

  const measure = Element.prototype.getBoundingClientRect
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    if (this.classList.contains('am-roll__hit')) return new DOMRect(80, 450, 260, 36)
    if (this.classList.contains('am-roll__drop')) return new DOMRect(80, 123, 260, 320)
    if (this.classList.contains('am-roll__line')) return new DOMRect(80, 850, 260, 42)
    return measure.call(this)
  })
  vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(840)
  vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(540)
  app.mount(host)

  try {
    const trigger = host.querySelector<HTMLButtonElement>('[role="combobox"]')!
    trigger.focus()
    trigger.click()
    await nextTick()
    await nextTick()
    await nextTick()
    const list = host.querySelector<HTMLElement>('[role="listbox"]')!
    expect(list.classList.contains('am-roll__drop--up')).toBe(true)
    expect(list.style.maxHeight).toBe('320px')
    expect(list.scrollTop).toBeGreaterThan(0)
    expect(trigger.getAttribute('aria-activedescendant')).toBe(
      list.children[14]?.firstElementChild?.id,
    )

    trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true }))
    trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }))
    await nextTick()
    expect(select).toHaveBeenCalledWith('15')
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(trigger)
  } finally {
    app.unmount()
    host.remove()
    vi.restoreAllMocks()
  }
})
