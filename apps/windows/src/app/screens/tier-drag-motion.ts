type Positions = Map<string, DOMRect>

const MOVING_ITEMS = '[data-tier-motion]'
const DURATION = 200
const EASING = 'cubic-bezier(.22, .7, .3, 1)'

function motionKey(element: HTMLElement): string {
  return element.dataset.tierMotion ?? ''
}

export function captureTierPositions(root: HTMLElement): Positions {
  return new Map(
    Array.from(root.querySelectorAll<HTMLElement>(MOVING_ITEMS), (element) => [
      motionKey(element),
      element.getBoundingClientRect(),
    ]),
  )
}

export function useTierMotion() {
  const animations = new Map<HTMLElement, Animation>()

  function clear(): void {
    animations.forEach((animation) => animation.cancel())
    animations.clear()
  }

  function play(root: HTMLElement, from: Positions, draggedKey?: string, landing?: DOMRect): void {
    clear()
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    const items = Array.from(root.querySelectorAll<HTMLElement>(MOVING_ITEMS), (element) => {
      const key = motionKey(element)
      const end = element.getBoundingClientRect()
      const start = key === draggedKey ? landing : from.get(key)
      return { key, element, start, end }
    })
    const shifts = new Map<string, { x: number; y: number }>()
    for (const { key, element, start, end } of items) {
      if (!start || !end.width || !end.height) continue
      const row = element.parentElement?.closest<HTMLElement>('[data-tier-motion]')
      const parent = row && shifts.get(motionKey(row))
      const x = start.left - end.left - (parent ? parent.x : 0)
      const y = start.top - end.top - (parent ? parent.y : 0)
      shifts.set(key, { x, y })

      const landsHere = key === draggedKey
      if (!landsHere && Math.abs(x) < 0.5 && Math.abs(y) < 0.5) continue
      const scale = landsHere
        ? ` scale(${start.width / end.width}, ${start.height / end.height})`
        : ''
      const animation = element.animate(
        [
          {
            transform: `translate(${x}px, ${y}px)${scale}`,
            transformOrigin: 'top left',
            ...(landsHere && { zIndex: '2' }),
          },
          { transform: 'none', transformOrigin: 'top left', ...(landsHere && { zIndex: '2' }) },
        ],
        { duration: DURATION, easing: EASING },
      )
      animations.set(element, animation)
      animation.onfinish = () => animations.delete(element)
    }
  }

  return { play, clear }
}
