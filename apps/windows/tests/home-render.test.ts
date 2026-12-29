import { afterEach, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, reactive, watch, withDirectives } from 'vue'

import {
  refreshMarks,
  refreshNames,
  useHomeArt,
} from '../../../packages/discovery/shelves/home-render'

afterEach(() => vi.unstubAllGlobals())

it('обновляет только изменённые строки, сохраняя заголовок при отсутствии перевода', async () => {
  const rows = reactive(
    [1, 2].map((mediaId) => ({ mediaId, title: 'Title', play: null as string | null })),
  )
  const changed = vi.fn()
  const untouched = vi.fn()
  watch(rows[0]!, changed)
  watch(rows[1]!, untouched)
  refreshMarks(rows, (id) => (id === 1 ? 'yes' : null))
  refreshNames(rows, new Set([1, 2]), (id) => (id === 1 ? 'Название' : null))
  await nextTick()
  refreshMarks(rows, (id) => (id === 1 ? 'yes' : null))
  await nextTick()
  expect(changed).toHaveBeenCalledTimes(1)
  expect(untouched).not.toHaveBeenCalled()
  expect(rows[0]).toMatchObject({ title: 'Название', play: 'yes' })
  expect(rows[1]?.title).toBe('Title')
})

it('готовит содержимое полки по приближению или фокусу и снимает наблюдение при уходе', async () => {
  type Notify = (entries: Pick<IntersectionObserverEntry, 'target' | 'isIntersecting'>[]) => void
  let notify!: Notify
  const unobserve = vi.fn()
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(cb: Notify) {
        notify = cb
      }
      observe() {}
      unobserve = unobserve
    },
  )
  const container = document.createElement('div')
  const app = createApp({
    setup() {
      const { ready, vNearShelf } = useHomeArt()
      return () =>
        ['taste', 'airing', 'feed'].map((key) =>
          withDirectives(h('section', ready.has(key) ? key : ''), [[vNearShelf, key]]),
        )
    },
  })
  app.mount(container)
  const [first, second, last] = container.querySelectorAll('section')
  const enter = (isIntersecting: boolean) => notify([{ target: first!, isIntersecting }])
  enter(false)
  await nextTick()
  expect(container.textContent).toBe('')
  enter(true)
  second!.dispatchEvent(new Event('focusin'))
  await nextTick()
  expect(container.textContent).toBe('tasteairing')
  expect(unobserve).toHaveBeenCalledTimes(2)
  app.unmount()
  expect(unobserve).toHaveBeenCalledWith(last)
})
