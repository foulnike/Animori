import type { ObjectDirective } from 'vue'

const MOTION = '(prefers-reduced-motion: reduce)'
const TIMING = { duration: 250, easing: 'cubic-bezier(.22, .7, .3, 1)' }
const PHOTO_WAIT = 150
const PHOTO =
  'img.am-poster, .am-poster img, img.am-shots__art, img.am-shots__reelart, .am-play__thumb img'

interface Position {
  x: number
  y: number
  visible: boolean
}

function positions(root: HTMLElement): Map<HTMLElement, Position> {
  const origin = root.getBoundingClientRect()
  const result = new Map<HTMLElement, Position>()
  for (const child of root.children) {
    if (!(child instanceof HTMLElement)) continue
    const box = child.getBoundingClientRect()
    if (!box.width || !box.height) continue
    result.set(child, {
      x: box.left - origin.left + root.scrollLeft,
      y: box.top - origin.top + root.scrollTop,
      visible:
        box.bottom > 0 &&
        box.top < window.innerHeight &&
        box.right > 0 &&
        box.left < window.innerWidth,
    })
  }
  return result
}

function fade(element: HTMLElement): Animation {
  return element.animate([{ opacity: 0 }, { opacity: getComputedStyle(element).opacity }], TIMING)
}

function observeLayout(root: HTMLElement, fadeNew: boolean): () => void {
  const motion = window.matchMedia(MOTION)
  let before = positions(root)
  let viewportWidth = window.innerWidth
  let viewportHeight = window.innerHeight
  let frame = 0
  const moving = new Map<HTMLElement, Animation>()

  function clear(): void {
    moving.forEach((effect) => effect.cancel())
    moving.clear()
  }

  function reset(): void {
    clear()
    before = positions(root)
    viewportWidth = window.innerWidth
    viewportHeight = window.innerHeight
  }

  function update(): void {
    frame = 0
    if (
      motion.matches ||
      viewportWidth !== window.innerWidth ||
      viewportHeight !== window.innerHeight
    ) {
      reset()
      return
    }

    // Учитываем смещение из ещё не законченного движения, если следом приехала новая порция данных.
    const inFlight = moving.size ? positions(root) : undefined
    clear()
    const after = positions(root)
    const resizingGrid = root
      .getAnimations?.()
      .some(
        (animation) =>
          'transitionProperty' in animation &&
          animation.transitionProperty === 'grid-template-columns',
      )
    for (const [element, target] of after) {
      const source = before.get(element)
      if (!target.visible && !source?.visible) continue

      if (!source) {
        if (fadeNew) fade(element)
        continue
      }
      if (resizingGrid) continue

      const current = inFlight?.get(element) ?? target
      const dx = source.x - target.x + current.x - target.x
      const dy = source.y - target.y + current.y - target.y
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue

      const effect = element.animate(
        [{ translate: `${dx}px ${dy}px` }, { translate: '0px 0px' }],
        TIMING,
      )
      moving.set(element, effect)
      effect.onfinish = () => {
        if (moving.get(element) === effect) moving.delete(element)
      }
    }
    before = after
  }

  const observer = new MutationObserver(() => {
    if (!frame) frame = requestAnimationFrame(update)
  })
  observer.observe(root, { childList: true, subtree: true, characterData: true })

  function onGridSettled(event: TransitionEvent): void {
    if (event.target === root && event.propertyName === 'grid-template-columns') reset()
  }

  root.addEventListener('transitionend', onGridSettled)
  window.addEventListener('resize', reset)
  motion.addEventListener('change', reset)
  return () => {
    observer.disconnect()
    cancelAnimationFrame(frame)
    clear()
    root.removeEventListener('transitionend', onGridSettled)
    window.removeEventListener('resize', reset)
    motion.removeEventListener('change', reset)
  }
}

const stopObserving = new WeakMap<HTMLElement, () => void>()

export const settleLayout: ObjectDirective<HTMLElement> = {
  mounted(element, { modifiers }) {
    if (typeof element.animate !== 'function') return
    stopObserving.set(element, observeLayout(element, !modifiers['move-only']))
  },
  beforeUnmount(element) {
    stopObserving.get(element)?.()
    stopObserving.delete(element)
  },
}

/** Проявляем только изображение, которое уже было видно в ожидании загрузки. */
export function startPhotoReveal(): (() => void) | undefined {
  if (typeof IntersectionObserver === 'undefined') return

  const motion = window.matchMedia(MOTION)
  const waitingSince = new WeakMap<HTMLImageElement, number>()
  const shown = new WeakSet<HTMLImageElement>()

  const visible = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting, time } of entries) {
      if (!(target instanceof HTMLImageElement)) continue
      if (target.complete) stop(target)
      else if (isIntersecting) waitingSince.set(target, time)
      else waitingSince.delete(target)
    }
  })

  function stop(image: HTMLImageElement): void {
    visible.unobserve(image)
    waitingSince.delete(image)
  }

  function track(image: HTMLImageElement): void {
    if (image.hasAttribute('data-artwork-layer') || !image.matches(PHOTO)) return
    stop(image)
    if (!image.isConnected) return
    if (image.naturalWidth) shown.add(image)
    if (!image.complete && !shown.has(image) && !motion.matches) visible.observe(image)
  }

  function visitImages(node: Node, visit: (image: HTMLImageElement) => void): void {
    if (node instanceof HTMLImageElement) visit(node)
    else if (node instanceof Element) node.querySelectorAll<HTMLImageElement>('img').forEach(visit)
  }

  const changes = new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === 'attributes' && record.target instanceof HTMLImageElement) {
        track(record.target)
      }
      record.removedNodes.forEach((node) => visitImages(node, stop))
      record.addedNodes.forEach((node) => visitImages(node, track))
    }
  })

  function loaded({ target, type }: Event): void {
    if (!(target instanceof HTMLImageElement)) return
    const since = waitingSince.get(target)
    stop(target)
    if (
      type !== 'load' ||
      !target.naturalWidth ||
      target.hasAttribute('data-artwork-layer') ||
      !target.matches(PHOTO)
    )
      return

    const first = !shown.has(target)
    shown.add(target)
    if (
      first &&
      since !== undefined &&
      performance.now() - since >= PHOTO_WAIT &&
      !motion.matches &&
      typeof target.animate === 'function'
    )
      fade(target)
  }

  changes.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['src', 'srcset'],
  })
  document.addEventListener('load', loaded, true)
  document.addEventListener('error', loaded, true)
  return () => {
    changes.disconnect()
    visible.disconnect()
    document.removeEventListener('load', loaded, true)
    document.removeEventListener('error', loaded, true)
  }
}
