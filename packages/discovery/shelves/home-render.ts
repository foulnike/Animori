import { shallowReactive, toRaw, type ObjectDirective } from 'vue'

interface HomeRow {
  mediaId: number
  title: string
  play: string | null
}

// Сравниваем снимки без создания прокси. Записи идут через Vue только для изменённых плиток.
export function refreshMarks<T extends HomeRow>(rows: T[], read: (id: number) => T['play']): void {
  toRaw(rows).forEach((row, i) => {
    const next = read(row.mediaId)
    if (row.play !== next) rows[i]!.play = next
  })
}

export function refreshNames(
  rows: HomeRow[],
  ids: Set<number>,
  read: (id: number) => string | null,
): void {
  toRaw(rows).forEach((row, i) => {
    if (!ids.has(row.mediaId)) return
    const name = read(row.mediaId)
    if (name && row.title !== name) rows[i]!.title = name
  })
}

// Наблюдаем секцию целиком, чтобы при горизонтальной прокрутке соседние постеры уже были готовы.
export function useHomeArt() {
  const ready = shallowReactive(new Set<string>())
  const pending = new Map<Element, string>()
  let observer: IntersectionObserver | undefined
  function remove(el: Element) {
    observer?.unobserve(el)
    pending.delete(el)
    el.removeEventListener('focusin', focus)
  }
  function show(el: Element) {
    const key = pending.get(el)
    if (key === undefined) return
    remove(el)
    ready.add(key)
  }
  function focus(event: Event) {
    show(event.currentTarget as Element)
  }
  const vNearShelf: ObjectDirective<HTMLElement, string> = {
    mounted(el, { value }) {
      if (ready.has(value)) return
      if (typeof IntersectionObserver === 'undefined') {
        ready.add(value)
        return
      }
      observer ??= new IntersectionObserver(
        (entries) => {
          for (const entry of entries) if (entry.isIntersecting) show(entry.target)
        },
        { rootMargin: '100% 0px' },
      )
      pending.set(el, value)
      el.addEventListener('focusin', focus)
      observer.observe(el)
    },
    beforeUnmount: remove,
  }
  return { ready, vNearShelf }
}
