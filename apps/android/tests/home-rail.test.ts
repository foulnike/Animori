import { createApp, h, nextTick, ref } from 'vue'
import { expect, it, vi } from 'vitest'

import HomeRail from '@/app/components/HomeRail.vue'

it('переносит края полки в основной ряд и сохраняет порядок при смене списка', async () => {
  const host = document.body.appendChild(document.createElement('main'))
  const items = ref(['А', 'Б', 'В', 'Г', 'Д', 'Е'])
  const finite = ref(false)
  let viewport = 300
  let resize = () => {}
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        resize = callback
      }
      observe() {}
      disconnect() {}
    },
  )
  const app = createApp({
    render: () =>
      h(
        HomeRail,
        { items: items.value, label: 'Полка', finite: finite.value },
        {
          default: ({ item }: { item: string }) => h('li', item),
        },
      ),
  })
  const left = vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockImplementation(function (
    this: HTMLElement,
  ) {
    return this.parentElement ? Array.from(this.parentElement.children).indexOf(this) * 110 : 0
  })
  const width = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(100)
  try {
    app.mount(host)
    const rail = host.querySelector('ul')!
    Object.defineProperty(rail, 'clientWidth', { get: () => viewport })
    resize()
    await nextTick()
    const first = rail.scrollLeft
    expect(first).toBe(450)
    expect(rail.children[5]?.textContent).toBe('А')
    expect((rail.children[5] as HTMLElement).style.getPropertyValue('--rail-depth')).toBe('0.000')
    expect(rail.children[4]?.textContent).toBe('Е')
    rail.scrollLeft = first - 110
    rail.dispatchEvent(new Event('scrollend'))
    expect(rail.scrollLeft).toBe(first + 5 * 110)
    rail.scrollLeft = first + 6 * 110
    rail.dispatchEvent(new Event('scrollend'))
    expect(rail.scrollLeft).toBe(first)
    // На широком экране одновременно видны оба края короткой полки.
    viewport = 600
    resize()
    await nextTick()
    expect(rail.children).toHaveLength(6)
    expect(rail.classList.contains('am-phone-shelf--loop')).toBe(false)
    viewport = 300
    resize()
    await nextTick()
    expect(rail.classList.contains('am-phone-shelf--loop')).toBe(true)
    finite.value = true
    await nextTick()
    expect(rail.children).toHaveLength(6)
    expect(rail.scrollLeft).toBe(0)
    finite.value = false
    items.value = ['А', 'Б', 'В', 'Г', 'Д']
    await nextTick()
    expect(rail.children).toHaveLength(5)
    expect(rail.scrollLeft).toBe(0)
    items.value = ['А', 'Б', 'В']
    await nextTick()
    expect(rail.children).toHaveLength(3)
    expect(rail.querySelector('[aria-hidden]')).toBeNull()
    items.value = []
    await nextTick()
    expect(rail.children).toHaveLength(0)
    items.value = ['Один']
    await nextTick()
    expect(rail.children).toHaveLength(1)
    expect(rail.scrollLeft).toBe(0)
  } finally {
    app.unmount()
    host.remove()
    width.mockRestore()
    left.mockRestore()
    vi.unstubAllGlobals()
  }
})
