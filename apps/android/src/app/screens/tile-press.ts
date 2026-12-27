import { onScopeDispose, provide } from 'vue'
import type { HomeEntry } from '../../../../../packages/discovery/shelves/home-entry'
import { homePressKey, type HomePress } from '../../../../../packages/discovery/shelves/home-press'

export interface PressTile extends HomeEntry {
  canHide: boolean
}

const HOLD_MS = 480
const HOLD_SHIFT = 12

export function useTilePress(show: (tile: PressTile) => void): HomePress {
  let timer: number | undefined
  let start: PointerEvent | null = null
  let held: EventTarget | null = null

  function cancel() {
    window.clearTimeout(timer)
    start = null
  }

  onScopeDispose(cancel)

  const events: HomePress = (row, canHide = false) => {
    const open = () =>
      show({ mediaId: row.mediaId, title: row.title, adult: row.adult, look: row.look, canHide })
    return {
      pointerdown(event) {
        cancel()
        held = null
        if (event.pointerType === 'mouse' || !event.isPrimary) return
        start = event
        const target = event.currentTarget
        timer = window.setTimeout(() => {
          start = null
          held = target
          open()
        }, HOLD_MS)
      },
      pointermove(event) {
        if (!start) return
        if (
          Math.abs(event.clientX - start.clientX) > HOLD_SHIFT ||
          Math.abs(event.clientY - start.clientY) > HOLD_SHIFT
        )
          cancel()
      },
      pointerup: cancel,
      pointercancel: cancel,
      pointerleave: cancel,
      contextmenu(event) {
        event.preventDefault()
        if (event.pointerType === 'touch' || held === event.currentTarget) return
        cancel()
        open()
      },
      // Перехватываем клик до обработчика постера или кнопки запуска серии.
      clickCapture(event) {
        if (held !== event.currentTarget) return
        held = null
        event.preventDefault()
        event.stopImmediatePropagation()
      },
    }
  }
  provide(homePressKey, events)
  return events
}
