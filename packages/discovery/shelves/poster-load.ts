import type { ObjectDirective } from 'vue'

// Один наблюдатель на экран. На ТВ ограничиваем и загрузку, и декодирование.
type Job = { url: string; tv: boolean; visible: boolean; started: boolean; release?: () => void }
const jobs = new WeakMap<HTMLImageElement, Job>()
const pending = new Set<HTMLImageElement>()
let observer: IntersectionObserver | undefined
let running = 0
function start(image: HTMLImageElement, job: Job) {
  job.started = true
  pending.delete(image)
  observer?.unobserve(image)
  image.setAttribute('fetchpriority', job.visible ? 'high' : 'low')
  if (job.tv) {
    running++
    let done = false
    const loaded = () => {
      if (image.decode) void image.decode().then(finish, finish)
      else finish()
    }
    function finish() {
      if (done) return
      done = true
      clearTimeout(timer)
      image.removeEventListener('load', loaded)
      image.removeEventListener('error', finish)
      running--
      drain()
    }
    const timer = setTimeout(finish, 6000)
    image.addEventListener('load', loaded)
    image.addEventListener('error', finish)
    job.release = finish
  }
  if (job.tv) image.src = job.url
  else image.loading = 'eager'
}
function drain() {
  for (const visible of [true, false]) {
    for (const image of pending) {
      if (running >= 4) return
      const job = jobs.get(image)
      if (job && job.visible === visible) start(image, job)
    }
  }
}
function stop(image: HTMLImageElement) {
  observer?.unobserve(image)
  pending.delete(image)
  jobs.get(image)?.release?.()
  jobs.delete(image)
}
function observe(image: HTMLImageElement, url: string, tv: boolean) {
  if (!url || jobs.get(image)?.url === url) return
  stop(image)
  const job = { url, tv, visible: false, started: false }
  jobs.set(image, job)
  if (!tv || typeof IntersectionObserver === 'undefined') {
    image.loading = 'lazy'
    image.src = url
    if (typeof IntersectionObserver === 'undefined') return
  }
  observer ??= new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const img = entry.target as HTMLImageElement
        const task = jobs.get(img)
        if (!task || task.started) continue
        if (!entry.isIntersecting) {
          pending.delete(img)
          continue
        }
        const box = entry.boundingClientRect
        task.visible =
          box.bottom > 0 &&
          box.top < window.innerHeight &&
          box.right > 0 &&
          box.left < window.innerWidth
        if (task.tv) pending.add(img)
        else start(img, task)
      }
      drain()
    },
    { rootMargin: '480px 160px', threshold: [0, 0.5, 1] },
  )
  observer.observe(image)
}
export const vPosterLoad: ObjectDirective<HTMLImageElement, string> = {
  mounted: (el, binding) => observe(el, binding.value, !!binding.modifiers.tv),
  updated: (el, binding) => observe(el, binding.value, !!binding.modifiers.tv),
  beforeUnmount: stop,
}
