import { preloadCard } from '@/api/anilist-media'
import { onBeforeUnmount } from 'vue'

let current: AbortController | undefined
export function useCardIntent(getId: () => number | undefined, delay: number) {
  let intent: AbortController | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  function cancel() {
    clearTimeout(timer)
    intent?.abort()
    intent = undefined
  }
  function start() {
    cancel()
    const id = getId()
    if (!id) return
    current?.abort()
    const task = new AbortController()
    current = intent = task
    const warm = () => {
      if (!task.signal.aborted && getId() === id)
        void preloadCard(id, task.signal).catch(() => undefined)
    }
    if (delay) timer = setTimeout(warm, delay)
    else warm()
  }
  onBeforeUnmount(cancel)
  return { start, cancel }
}
