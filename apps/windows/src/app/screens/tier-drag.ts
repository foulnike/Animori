import { onBeforeUpdate, onScopeDispose, onUpdated, shallowRef, type Ref } from 'vue'

import { captureTierPositions, useTierMotion } from './tier-drag-motion'
import { TIER_TABLE, type TierDestination, type TierItem } from './tier-lists'

interface DropTarget {
  zone: TierDestination
  anchor?: number
  after?: boolean
}

type DragItem = { kind: 'title'; title: TierItem } | { kind: 'tier'; id: string }

interface PointerDrag {
  pointer: number
  element: HTMLElement
  item: DragItem
  originX: number
  originY: number
}

const DRAG_DISTANCE = 6
const SCROLL_EDGE = 72
const MAX_SCROLL = 22

function posterTarget(row: HTMLElement, zone: TierDestination, x: number, y: number): DropTarget {
  const slots = Array.from(
    row.querySelectorAll<HTMLElement>('[data-tier-poster-slot]'),
    (slot) => ({
      id: Number(slot.dataset.tierPosterSlot),
      box: slot.getBoundingClientRect(),
    }),
  )
  if (!slots.length) return { zone }

  const hit = slots.find(
    ({ box }) => x >= box.left && x <= box.right && y >= box.top && y <= box.bottom,
  )

  // Wrapped posters are read left to right on the line closest to the pointer.
  const line = slots.find(({ box }) => y <= box.bottom + 3)?.box.top ?? slots.at(-1)?.box.top
  const onLine = slots.filter(({ box }) => box.top === line)
  if (hit && x <= hit.box.left + hit.box.width / 2) return { zone, anchor: hit.id }
  if (hit) return { zone, anchor: hit.id, after: true }
  const next = onLine.find(({ box }) => x <= box.left + box.width / 2)
  return next ? { zone, anchor: next.id } : { zone, anchor: onLine.at(-1)?.id, after: true }
}

export function useTierDrag(
  root: Ref<HTMLElement | null>,
  drop: (item: DragItem, destination: DropTarget) => void,
) {
  const dragged = shallowRef<DragItem>()
  const target = shallowRef<DropTarget>()
  const motion = useTierMotion()
  let session: PointerDrag | undefined
  let preview: { element: HTMLElement; left: number; top: number } | undefined
  let landing: { key: string; box: DOMRect } | undefined
  let positions: ReturnType<typeof captureTierPositions> | undefined
  let relayout = false
  let pointerX = 0
  let pointerY = 0
  let frame = 0
  let suppressClick = false

  onBeforeUpdate(() => {
    if (relayout && root.value) positions = captureTierPositions(root.value)
  })
  onUpdated(() => {
    if (!relayout) return
    const key = landing?.key ?? preview?.element.dataset.tierMotion
    if (positions && root.value) motion.play(root.value, positions, key, landing?.box)
    relayout = false
    positions = undefined
    landing = undefined
  })

  function setTarget(next?: DropTarget): void {
    const current = target.value
    if (
      next?.zone === current?.zone &&
      next?.anchor === current?.anchor &&
      next?.after === current?.after
    )
      return
    relayout = true
    target.value = next
  }

  function markTarget(drag: PointerDrag): void {
    const node = document.elementFromPoint(pointerX, pointerY)
    if (!node || !root.value?.contains(node)) {
      setTarget()
      return
    }

    if (node.closest('[data-tier-shelf]')) {
      setTarget(drag.item.kind === 'title' ? { zone: null } : undefined)
      return
    }

    const table = node.closest<HTMLElement>('[data-tier-table]')
    if (table) {
      if (drag.item.kind === 'title') markPosterTarget(table, TIER_TABLE, drag.item.title.id)
      else setTarget()
      return
    }

    const board = node.closest('[data-tier-rows]')
    if (!board) {
      setTarget()
      return
    }
    const rows = Array.from(board.querySelectorAll<HTMLElement>('[data-tier-drop]'), (row) => ({
      row,
      box: row.getBoundingClientRect(),
    }))
    const hit = rows.find(({ box }) => pointerY <= box.bottom + 3) ?? rows.at(-1)
    const tier = hit?.row.dataset.tierDrop
    if (!hit || !tier) {
      setTarget()
      return
    }
    if (drag.item.kind === 'tier') {
      // The moving slot owns its hit area even while its neighbours are animating.
      if (tier !== drag.item.id)
        setTarget({ zone: tier, after: pointerY > hit.box.top + hit.box.height / 2 })
      return
    }
    if (pointerY < hit.box.top - 3) {
      setTarget()
      return
    }
    markPosterTarget(hit.row, tier, drag.item.title.id)
  }

  function markPosterTarget(element: HTMLElement, zone: TierDestination, id: number): void {
    const next = posterTarget(element, zone, pointerX, pointerY)
    if (next.anchor !== id) setTarget(next)
  }

  function scrollFrame(): void {
    frame = 0
    const drag = session
    if (!drag || !preview) return

    const top = document.querySelector('.am-top')?.getBoundingClientRect().bottom ?? 0
    const up = Math.max(0, top + SCROLL_EDGE - pointerY)
    const down = Math.max(0, pointerY - (window.innerHeight - SCROLL_EDGE))
    const speed = Math.max(
      -MAX_SCROLL,
      Math.min(MAX_SCROLL, ((down - up) / SCROLL_EDGE) * MAX_SCROLL),
    )
    if (speed) {
      const previousY = window.scrollY
      window.scrollBy({ top: speed, behavior: 'instant' })
      if (window.scrollY !== previousY) markTarget(drag)
    }
    frame = requestAnimationFrame(scrollFrame)
  }

  function startDrag(event: PointerEvent, item: DragItem): void {
    if (session || event.button !== 0 || !event.isPrimary || event.pointerType === 'touch') return
    const handle = event.currentTarget
    if (!(handle instanceof HTMLElement)) return
    const element = handle.closest<HTMLElement>('[data-tier-motion]')
    if (!element) return
    session = {
      pointer: event.pointerId,
      element,
      item,
      originX: event.clientX,
      originY: event.clientY,
    }
    window.addEventListener('pointermove', moveDrag, true)
    window.addEventListener('pointerup', finishDrag, true)
    window.addEventListener('pointercancel', cancelDrag, true)
    window.addEventListener('blur', stopDrag)
    window.addEventListener('keydown', cancelOnEscape)
  }

  function lift(drag: PointerDrag): void {
    const { element, item } = drag
    const rect = element.getBoundingClientRect()
    const clone = element.cloneNode(true) as HTMLElement
    clone.inert = true
    clone.setAttribute('aria-hidden', 'true')
    clone.classList.add('am-tier-drag-preview')
    Object.assign(clone.style, { width: rect.width + 'px', height: rect.height + 'px' })
    if (item.kind === 'tier') {
      clone.style.gridTemplateColumns = getComputedStyle(element).gridTemplateColumns
      clone.style.setProperty(
        '--tier-poster',
        (element.querySelector('.am-tier-poster')?.getBoundingClientRect().width ?? 0) + 'px',
      )
    }
    clone.style.setProperty('--tier-radius', '6px')
    document.body.append(clone)
    preview = {
      element: clone,
      left: item.kind === 'tier' ? rect.left : rect.left - drag.originX,
      top: rect.top - drag.originY,
    }
    root.value?.setPointerCapture(drag.pointer)
    relayout = true
    dragged.value = item
  }

  function moveDrag(event: PointerEvent): void {
    const drag = session
    if (!drag || drag.pointer !== event.pointerId) return
    if (!(event.buttons & 1)) {
      stopDrag()
      return
    }

    pointerX = event.clientX
    pointerY = event.clientY
    if (!preview && Math.hypot(pointerX - drag.originX, pointerY - drag.originY) < DRAG_DISTANCE)
      return

    event.preventDefault()
    suppressClick = true
    if (!preview) lift(drag)
    movePreview(drag)
    markTarget(drag)
    if (!frame) frame = requestAnimationFrame(scrollFrame)
  }

  function movePreview(drag: PointerDrag): void {
    if (!preview) return
    const x = preview.left + (drag.item.kind === 'title' ? pointerX : 0)
    preview.element.style.transform = 'translate(' + x + 'px, ' + (preview.top + pointerY) + 'px)'
  }

  function stopDrag(): void {
    const drag = session
    session = undefined
    window.removeEventListener('pointermove', moveDrag, true)
    window.removeEventListener('pointerup', finishDrag, true)
    window.removeEventListener('pointercancel', cancelDrag, true)
    window.removeEventListener('blur', stopDrag)
    window.removeEventListener('keydown', cancelOnEscape)
    if (drag && root.value?.hasPointerCapture(drag.pointer))
      root.value.releasePointerCapture(drag.pointer)
    if (frame) cancelAnimationFrame(frame)
    frame = 0
    if (preview) {
      const { element } = preview
      landing = { key: element.dataset.tierMotion ?? '', box: element.getBoundingClientRect() }
      element.remove()
      preview = undefined
      relayout = true
    }
    dragged.value = undefined
    target.value = undefined
  }

  function finishDrag(event: PointerEvent): void {
    const drag = session
    if (!drag || drag.pointer !== event.pointerId) return
    if (preview) {
      const moved = pointerX !== event.clientX || pointerY !== event.clientY
      pointerX = event.clientX
      pointerY = event.clientY
      movePreview(drag)
      if (moved) markTarget(drag)
      if (target.value) drop(drag.item, target.value)
    }
    stopDrag()
  }

  function cancelDrag(event: PointerEvent): void {
    if (session?.pointer === event.pointerId) stopDrag()
  }

  function cancelOnEscape(event: KeyboardEvent): void {
    if (event.key === 'Escape') stopDrag()
  }

  function resetClick(): void {
    if (!session) suppressClick = false
  }

  function guardClick(event: MouseEvent): void {
    if (!suppressClick || !event.detail) return
    suppressClick = false
    event.preventDefault()
    event.stopPropagation()
  }

  onScopeDispose(() => {
    stopDrag()
    motion.clear()
  })
  return { dragged, target, startDrag, stopDrag, resetClick, guardClick }
}
