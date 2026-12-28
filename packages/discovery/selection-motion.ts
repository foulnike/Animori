import type { ObjectDirective } from 'vue'
import './selection-motion.css'

const selected = [
  '[aria-current="page"]',
  '[aria-pressed="true"]',
  '[aria-selected="true"]',
  '[aria-checked="true"]',
  '.am-side__item--on',
  '.am-seg__btn--on',
  '.am-skins__btn--on',
  '.am-family__btn--on',
]
  .map((s) => ':scope > button' + s)
  .join(',')

function connect(group: HTMLElement) {
  const tvRail = group.matches('.am-tv-ui .am-side__menu')
  const current = () =>
    (tvRail && group.querySelector<HTMLElement>(':scope > button:focus')) ||
    group.querySelector<HTMLElement>(selected)
  let last = current()
  let marker: HTMLElement | undefined
  let clear: (() => void) | undefined
  group.setAttribute('data-am-flow', '')

  function update() {
    const next = current()
    if (next === last) return
    const prev = last
    last = next
    const from = marker?.getBoundingClientRect()
    clear?.()
    if (
      !next ||
      !prev ||
      !group.contains(prev) ||
      !group.animate ||
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    )
      return

    // Сами кнопки остаются неподвижными, включая их область нажатия и фокус.
    const anchor = (button: HTMLElement) =>
      button.querySelector<HTMLElement>('.am-side__badge, .am-side__icon') ?? button
    const to = anchor(next)
    const box = to.getBoundingClientRect()
    const old = from ?? anchor(prev).getBoundingClientRect()
    if (!old.width || !box.width || !box.height || !old.height) return
    const parent = group.getBoundingClientRect()
    const style = getComputedStyle(to, tvRail ? '::before' : null)
    const pad = tvRail ? 11 : 0
    const width = box.width + pad * 2
    const height = box.height + pad * 2
    const dx = old.left + old.width / 2 - box.left - box.width / 2
    const dy = old.top + old.height / 2 - box.top - box.height / 2
    const chip = document.createElement('span')
    chip.className = 'am-flow-marker'
    chip.setAttribute('aria-hidden', 'true')
    Object.assign(chip.style, {
      left: box.left - parent.left + group.scrollLeft - group.clientLeft - pad + 'px',
      top: box.top - parent.top + group.scrollTop - group.clientTop - pad + 'px',
      width: width + 'px',
      height: height + 'px',
      backgroundColor: style.backgroundColor,
      backgroundImage: style.backgroundImage,
      borderRadius: style.borderRadius,
      borderStyle: style.borderStyle,
      borderColor: style.borderColor,
      borderWidth: style.borderWidth,
    })
    marker = chip
    to.setAttribute('data-am-moving', '')
    group.append(chip)
    const sx = (old.width + (from ? 0 : pad * 2)) / width
    const sy = (old.height + (from ? 0 : pad * 2)) / height
    // Слегка вытягиваем пятно только по оси движения. Смещение и масштаб
    // предыдущего кадра сохраняются даже при повторном нажатии до остановки.
    const horizontal = Math.abs(dx) >= Math.abs(dy)
    const stretch = Math.min(0.18, Math.hypot(dx, dy) / 650)
    const mx = (sx + 1) / 2 + (horizontal ? stretch : 0)
    const my = (sy + 1) / 2 + (horizontal ? 0 : stretch)
    const animation = chip.animate(
      [
        { transform: `translate3d(${dx}px,${dy}px,0) scale(${sx},${sy})` },
        { transform: `translate3d(${dx / 2}px,${dy / 2}px,0) scale(${mx},${my})` },
        { transform: 'translate3d(0,0,0) scale(1,1)' },
      ],
      { duration: tvRail ? 155 : 260, easing: 'cubic-bezier(.22,.78,.2,1)' },
    )
    const finish = () => {
      if (marker !== chip) return
      marker = undefined
      clear = undefined
      to.removeAttribute('data-am-moving')
      chip.remove()
    }
    animation.onfinish = animation.oncancel = finish
    clear = () => {
      animation.cancel()
      finish()
    }
  }
  // При смене фокуса сначала приходит focusout старой кнопки.
  const focus = () =>
    queueMicrotask(() => {
      if (group.isConnected) update()
    })
  if (tvRail) {
    group.addEventListener('focusin', focus)
    group.addEventListener('focusout', focus)
  }
  return {
    update,
    dispose() {
      group.removeEventListener('focusin', focus)
      group.removeEventListener('focusout', focus)
      clear?.()
      group.removeAttribute('data-am-flow')
    },
  }
}
const groups = new WeakMap<HTMLElement, ReturnType<typeof connect>>()
export const vFlow: ObjectDirective<HTMLElement> = {
  mounted(el) {
    groups.set(el, connect(el))
  },
  updated(el) {
    groups.get(el)?.update()
  },
  beforeUnmount(el) {
    groups.get(el)?.dispose()
    groups.delete(el)
  },
}
