import type { Directive } from 'vue'

const SHOW_DELAY_MS = 240
const AIM_GAP = 9
const POINTER_GAP = 14
const EDGE_PAD = 10

const words = new WeakMap<Element, string>()

let plate: HTMLElement | null = null
let target: Element | null = null
let pointer: { x: number; y: number } | null = null
let timer = 0
let watching = false

/** Общая плашка в body, чтобы прокрутка полок и обрезка постеров её не скрывали. */
function plateNode(): HTMLElement {
  if (plate !== null) return plate

  const node = document.createElement('div')
  node.className = 'am-tip'
  node.setAttribute('role', 'tooltip')
  node.hidden = true
  document.body.appendChild(node)

  plate = node
  return node
}

function textOf(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

/** При наведении плашка рядом с курсором, при фокусе — рядом с элементом. */
function place(node: HTMLElement, aim: Element): void {
  const box = aim.getBoundingClientRect()
  const own = node.getBoundingClientRect()
  const { clientWidth, clientHeight } = document.documentElement
  const gap = pointer === null ? AIM_GAP : POINTER_GAP
  const below = (pointer?.y ?? box.bottom) + gap
  const above = (pointer?.y ?? box.top) - gap - own.height
  const maxTop = Math.max(EDGE_PAD, clientHeight - own.height - EDGE_PAD)
  const up = below > maxTop && above >= EDGE_PAD

  node.classList.toggle('am-tip--up', up)
  node.classList.toggle('am-tip--down', !up)

  const wanted = (pointer?.x ?? box.left + box.width / 2) - own.width / 2
  const maxLeft = Math.max(EDGE_PAD, clientWidth - own.width - EDGE_PAD)
  const left = Math.min(Math.max(wanted, EDGE_PAD), maxLeft)
  const top = Math.min(Math.max(up ? above : below, EDGE_PAD), maxTop)
  node.style.left = `${Math.round(left)}px`
  node.style.top = `${Math.round(top)}px`
}

function show(aim: Element): void {
  const text = words.get(aim)
  if (!text || !aim.isConnected) return
  if (pointer !== null && !aim.contains(document.elementFromPoint(pointer.x, pointer.y))) return

  const node = plateNode()
  node.textContent = text
  node.style.left = '0'
  node.style.top = '0'
  node.hidden = false
  place(node, aim)
}

function hide(): void {
  window.clearTimeout(timer)
  timer = 0
  target = null
  pointer = null
  if (plate !== null) plate.hidden = true
}

function onKey(e: KeyboardEvent): void {
  if (e.key === 'Escape') hide()
}

function onMove(e: PointerEvent): void {
  if (pointer !== null) pointer = { x: e.clientX, y: e.clientY }
}

/** Ловим прокрутку окна и вложенных полок, в том числе до первого показа. */
function watchWindow(): void {
  if (watching) return
  watching = true

  window.addEventListener('scroll', hide, true)
  window.addEventListener('resize', hide)
  window.addEventListener('keydown', onKey, true)
  window.addEventListener('pointermove', onMove, { capture: true, passive: true })
}

function onEnter(e: Event): void {
  const aim = e.currentTarget
  if (!(aim instanceof Element) || !words.get(aim)) return
  if (e instanceof PointerEvent ? e.pointerType === 'touch' : !aim.matches(':focus-visible')) {
    return
  }

  hide()
  target = aim
  if (e instanceof PointerEvent) pointer = { x: e.clientX, y: e.clientY }
  watchWindow()
  timer = window.setTimeout(() => {
    timer = 0
    show(aim)
  }, SHOW_DELAY_MS)
}

function onLeave(e: Event): void {
  if (target === e.currentTarget) hide()
}

/** Пустая строка и null отключают подпись. */
export const tip: Directive<HTMLElement, string | null | undefined> = {
  mounted(el, binding) {
    words.set(el, textOf(binding.value))

    el.addEventListener('pointerenter', onEnter)
    el.addEventListener('pointerleave', onLeave)
    el.addEventListener('pointerdown', onLeave)
    el.addEventListener('focus', onEnter)
    el.addEventListener('blur', onLeave)
  },

  updated(el, binding) {
    const text = textOf(binding.value)
    if (text === words.get(el)) return

    words.set(el, text)
    if (target !== el) return
    if (text === '') hide()
    else if (plate?.hidden === false) show(el)
  },

  unmounted(el) {
    words.delete(el)
    if (target === el) hide()
    el.removeEventListener('pointerenter', onEnter)
    el.removeEventListener('pointerleave', onLeave)
    el.removeEventListener('pointerdown', onLeave)
    el.removeEventListener('focus', onEnter)
    el.removeEventListener('blur', onLeave)
  },
}

/** Убирает подпись под припаркованным указателем при навигации с клавиатуры или пульта. */
export function hideStaleTip(): void {
  const active = document.activeElement
  if (target !== null && active?.contains(target)) return
  hide()
}
