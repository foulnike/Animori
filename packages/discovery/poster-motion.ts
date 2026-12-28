import { onBeforeUnmount, onMounted, watch, type ObjectDirective, type Ref } from 'vue'
import './poster-motion.css'

interface Source {
  src: string
  rect: DOMRect
  radius: string
}
interface Route {
  name: string
  params: { id?: string }
}

function reduced() {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
}

// Снимаем геометрию до размонтирования полки. Один тайтл может быть виден
// сразу в нескольких местах, в том числе в повторяющихся рядах карусели.
const artSelector =
  '.am-tile__art, .am-row__art, .am-part__art, .am-ps-work__art, .am-home-hero__poster, .am-face__frame, [data-poster] > img'

function sourceAt(target: EventTarget | null): Source | undefined {
  if (!(target instanceof Element)) return
  const button = target.closest('button')
  if (!button) return
  const art = button.matches('.am-home-hero__open')
    ? button.parentElement?.querySelector<HTMLElement>('.am-home-hero__poster')
    : button.querySelector<HTMLElement>(artSelector)
  if (!art) return
  const image =
    art instanceof HTMLImageElement
      ? art
      : (art.querySelector<HTMLImageElement>(
          '.am-artwork__image--shown, .am-tile__img, .am-face__art',
        ) ?? art.querySelector('img'))
  if (!image?.complete || !image.naturalWidth) return
  const rect = art.getBoundingClientRect()
  if (
    !rect.width ||
    !rect.height ||
    rect.bottom <= 0 ||
    rect.top >= innerHeight ||
    rect.right <= 0 ||
    rect.left >= innerWidth
  )
    return
  return {
    src: image.currentSrc || image.src,
    rect,
    radius: getComputedStyle(art).borderRadius,
  }
}

const previewCleanup = new WeakMap<HTMLElement, () => void>()
let arrive: ((hero: HTMLElement, id: number, preview: boolean) => void) | undefined
export const vPosterArrival: ObjectDirective<HTMLElement, number> = {
  mounted(el, binding) {
    arrive?.(el, binding.value, !!binding.modifiers.preview)
  },
  unmounted(el) {
    // При ошибке вместо шапки придёт сообщение. При успешной загрузке
    // настоящая обложка уже заменит временную к концу текущего обновления.
    queueMicrotask(() => previewCleanup.get(el)?.())
  },
  updated(el, binding) {
    if (binding.oldValue !== binding.value) arrive?.(el, binding.value, !!binding.modifiers.preview)
  },
}

function fly(source: Source, id: number) {
  const root = document.documentElement
  const tv = !!document.querySelector('.am-tv-ui')
  const ghost = new Image()
  ghost.className = 'am-travelling-poster'
  ghost.alt = ''
  ghost.onerror = stop
  ghost.src = source.src
  const start = source.rect
  Object.assign(ghost.style, {
    width: start.width + 'px',
    height: start.height + 'px',
    left: start.left + 'px',
    top: start.top + 'px',
    borderRadius: source.radius,
  })
  let frame = 0
  let timer = 0
  let animation: Animation | undefined
  let cover: HTMLElement | null = null
  let page: HTMLElement | null = null
  let placeholder: HTMLElement | undefined
  const events = ['resize', 'wheel', 'touchmove', 'pointerdown', 'keydown']
  let stopped = false
  function stop() {
    if (stopped) return
    stopped = true
    cancelAnimationFrame(frame)
    clearTimeout(timer)
    animation?.cancel()
    if (placeholder) previewCleanup.delete(placeholder)
    ghost.remove()
    cover?.removeAttribute('data-am-landing')
    page?.removeAttribute('data-am-arriving')
    root.removeAttribute('data-am-flight')
    events.forEach((event) => window.removeEventListener(event, stop, true))
    arrive = undefined
  }

  root.setAttribute('data-am-flight', '')
  document.body.append(ghost)
  events.forEach((event) => window.addEventListener(event, stop, { capture: true, passive: true }))
  // Не блокируем экран при ошибке сети или долгом холодном старте.
  timer = window.setTimeout(stop, 1800)
  arrive = (hero, mediaId, preview) => {
    if (mediaId !== id) return
    if (placeholder) previewCleanup.delete(placeholder)
    if (preview) {
      placeholder = hero
      previewCleanup.set(hero, stop)
    } else {
      placeholder = undefined
      arrive = undefined
    }
    cancelAnimationFrame(frame)
    cover?.removeAttribute('data-am-landing')
    cover = hero.querySelector('.am-hero__cover')
    page = hero.closest('.am-page')
    if (!cover || !page) return stop()
    cover.setAttribute('data-am-landing', '')
    if (!preview) page.setAttribute('data-am-arriving', '')
    clearTimeout(timer)
    timer = window.setTimeout(stop, preview ? 6000 : 1500)
    // Дожидаемся восстановления прокрутки AppShell и раскладки заголовка.
    frame = requestAnimationFrame(() => land(preview))
  }
  function land(preview: boolean) {
    if (!cover?.isConnected || reduced()) return stop()
    const end = cover.getBoundingClientRect()
    if (
      !end.width ||
      !end.height ||
      end.bottom <= 0 ||
      end.top >= innerHeight ||
      end.right <= 0 ||
      end.left >= innerWidth
    )
      return stop()
    const transform = `translate3d(${end.left - start.left}px,${end.top - start.top}px,0) scale(${end.width / start.width},${end.height / start.height})`
    // Если данные ещё в пути, сначала летим к месту обложки в каркасе.
    // При приходе данных продолжаем с текущего кадра, без скачка к исходной плитке.
    const current = getComputedStyle(ghost).transform
    const baseDuration = tv ? 315 : 415
    const duration = animation ? (animation.playState === 'finished' ? 170 : 280) : baseDuration
    animation?.cancel()
    animation = ghost.animate(
      [
        { transform: current || 'none', borderRadius: source.radius },
        { transform, borderRadius: getComputedStyle(cover).borderRadius },
      ],
      { duration, easing: 'cubic-bezier(.22,.74,.18,1)', fill: 'forwards' },
    )
    if (preview) return
    animation.onfinish = () => {
      if (stopped || !cover?.isConnected) return stop()
      cover.removeAttribute('data-am-landing')
      // В карточке может быть другой URL обложки. Сохраняем миниатюру
      // до появления нового изображения, затем мягко убираем её.
      const fade = () => {
        if (!ghost.isConnected) return
        ghost.animate([{ opacity: 1 }, { opacity: 0 }], {
          duration: 160,
          fill: 'forwards',
        }).onfinish = stop
      }
      const img = cover instanceof HTMLImageElement ? cover : cover.querySelector('img')
      if (img?.decode) void img.decode().then(fade, fade)
      else fade()
    }
  }
  return stop
}

export function usePosterMotion(route: Readonly<Ref<Route>>) {
  let candidate: Source | undefined
  let cancel: (() => void) | undefined
  let expires = 0
  function capture(event: MouseEvent) {
    candidate = undefined
    if (!document.body.animate) return
    candidate = sourceAt(event.target)
    if (candidate) {
      clearTimeout(expires)
      expires = window.setTimeout(() => {
        candidate = undefined
      }, 500)
    }
  }
  watch(
    route,
    (next) => {
      cancel?.()
      cancel = undefined
      const source = candidate
      candidate = undefined
      const id = Number(next.params.id)
      if (source && next.name === 'media' && id > 0 && !reduced()) cancel = fly(source, id)
    },
    { flush: 'sync' },
  )
  onMounted(() => document.addEventListener('click', capture, true))
  onBeforeUnmount(() => {
    document.removeEventListener('click', capture, true)
    clearTimeout(expires)
    cancel?.()
  })
}
