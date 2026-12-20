<script setup lang="ts" generic="T">
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue'

const props = defineProps<{
  label: string
  items: readonly T[]
  resetKey?: string | number
  flat?: boolean
  finite?: boolean
}>()
const track = ref<HTMLUListElement | null>(null)
const count = computed(() => props.items.length)
const edge = ref(0)
const wrap = (index: number) => ((index % count.value) + count.value) % count.value

// По краям оставляем запас для инерции. Весь каталог дублировать не нужно.
const cells = computed(() =>
  Array.from({ length: count.value ? count.value + 2 * edge.value : 0 }, (_, i) => {
    const position = i - edge.value
    return {
      key: position < 0 || position >= count.value ? 'edge-' + position : position,
      item: props.items[wrap(position)]!,
    }
  }),
)

let observer: ResizeObserver | undefined
let frame = 0
let settleTimer = 0
let index = 0
let stride = 0
let start = 0
let lastVisible: HTMLElement[] = []
let touching = false

function measure(): void {
  const el = track.value
  if (!count.value) {
    edge.value = 0
    lastVisible = []
    return
  }
  const first = el?.firstElementChild as HTMLElement | null
  if (!el || !first || !el.clientWidth || !first.offsetWidth) return
  // Две копии одной обложки не должны попадать даже на противоположные края при свайпе.
  const last = el.lastElementChild as HTMLElement
  const step = (last.offsetLeft - first.offsetLeft) / Math.max(1, el.children.length - 1)
  const canLoop =
    !props.finite &&
    count.value >= 6 &&
    count.value * step >= el.clientWidth + first.offsetWidth + 2
  const padding = canLoop ? Math.ceil(el.clientWidth / first.offsetWidth) + 2 : 0
  if (padding !== edge.value) {
    edge.value = padding
    return
  }
  if (!padding) {
    el.scrollLeft = 0
    for (const cell of lastVisible) {
      cell.style.removeProperty('--rail-offset')
      cell.style.removeProperty('--rail-depth')
    }
    stride = 0
    lastVisible = []
    return
  }
  if (el.children.length !== count.value + padding * 2) return
  for (let i = 0; i < padding; i++) {
    for (const cell of [el.children[i]!, el.children[el.children.length - 1 - i]!]) {
      cell.setAttribute('aria-hidden', 'true')
      cell.toggleAttribute('data-stop', i === 1)
      cell
        .querySelectorAll('button,a[href]')
        .forEach((button) => button.setAttribute('tabindex', '-1'))
    }
  }
  stride = step
  if (stride <= 0) return
  start = first.offsetLeft + (first.offsetWidth - el.clientWidth) / 2 + padding * stride
  el.scrollLeft = start + index * stride
  paint()
}

function paint(): void {
  const el = track.value
  if (!el || !edge.value || !count.value || stride <= 0 || !el.children.length) return
  const progress = (el.scrollLeft - start) / stride
  index = wrap(Math.round(progress))
  if (props.flat) return
  const center = progress + edge.value
  const radius = Math.ceil(el.clientWidth / (2 * stride)) + 1
  const visible: HTMLElement[] = []
  for (let i = Math.max(0, Math.floor(center) - radius); i <= Math.ceil(center) + radius; i++) {
    const cell = el.children[i] as HTMLElement | undefined
    if (!cell) continue
    const offset = Math.max(-1, Math.min(1, i - center))
    cell.style.setProperty('--rail-offset', Math.sin((offset * Math.PI) / 2).toFixed(3))
    // Плавно замедляем изменение масштаба у центра и на краях.
    const distance = Math.abs(offset)
    const depth = distance * distance * (3 - 2 * distance)
    cell.style.setProperty('--rail-depth', depth.toFixed(3))
    visible.push(cell)
  }
  for (const cell of lastVisible) {
    if (!visible.includes(cell)) {
      cell.style.removeProperty('--rail-offset')
      cell.style.removeProperty('--rail-depth')
    }
  }
  lastVisible = visible
}

// Перенос между одинаковыми элементами только после остановки, не прерывая свайп.
function settle(): void {
  const el = track.value
  if (!el || touching || !count.value || !edge.value || stride <= 0) return
  const nearest = Math.round((el.scrollLeft - start) / stride)
  index = wrap(nearest)
  if (nearest < 0 || nearest >= count.value) {
    el.scrollLeft = start + index * stride
    paint()
  }
}
function scheduleSettle(): void {
  clearTimeout(settleTimer)
  settleTimer = window.setTimeout(settle, 140)
}
function onScroll(): void {
  if (!frame)
    frame = requestAnimationFrame(() => {
      frame = 0
      paint()
    })
  scheduleSettle()
}
function release(): void {
  touching = false
  scheduleSettle()
}

watch(
  [count, () => props.resetKey, () => props.finite],
  ([size, key], [, previous]) => {
    if (key !== previous || index >= size) index = 0
    measure()
  },
  { flush: 'post' },
)
watch(edge, measure, { flush: 'post' })
onMounted(() => {
  measure()
  if (typeof ResizeObserver !== 'undefined' && track.value) {
    let width = track.value.clientWidth
    observer = new ResizeObserver(() => {
      if (!track.value || width === track.value.clientWidth) return
      width = track.value.clientWidth
      measure()
    })
    observer.observe(track.value)
  }
})
onBeforeUnmount(() => {
  observer?.disconnect()
  clearTimeout(settleTimer)
  if (frame) cancelAnimationFrame(frame)
})
</script>

<template>
  <ul
    ref="track"
    class="am-phone-shelf"
    :class="{
      'am-phone-shelf--loop': edge,
      'am-phone-shelf--depth': !flat && edge,
    }"
    :aria-label="label"
    data-am-row
    @scroll.passive="onScroll"
    @scrollend="settle"
    @touchstart.passive="touching = true"
    @touchend.passive="release"
    @touchcancel="release"
  >
    <slot v-for="cell in cells" :key="cell.key" :item="cell.item" />
  </ul>
</template>

<style scoped>
.am-phone-shelf {
  position: relative;
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: var(--am-home-rail-columns, var(--am-home-poster));
  align-items: start;
  min-width: 0;
  gap: var(--am-home-rail-gap, var(--am-home-poster-gap));
  margin: 0;
  padding: var(--am-home-rail-pad, 12px 2px 10px);
  list-style: none;
  overflow: auto hidden;
  overscroll-behavior-inline: contain;
  overflow-anchor: none;
  scrollbar-width: none;
  scroll-snap-type: x mandatory;
}
.am-phone-shelf--loop::-webkit-scrollbar {
  display: none;
  width: 0;
  height: 0;
}
.am-phone-shelf > :deep(li) {
  scroll-snap-align: start;
}
.am-phone-shelf--loop > :deep(li) {
  scroll-snap-align: center;
}
.am-phone-shelf > :deep(li[data-stop]) {
  scroll-snap-stop: always;
}
.am-phone-shelf--depth > :deep(li) {
  transform-origin: center;
  backface-visibility: hidden;
  transform: perspective(700px) rotateY(calc(var(--rail-offset, 0) * -12deg))
    scale(calc(1.055 - var(--rail-depth, 1) * 0.17));
  opacity: calc(1 - var(--rail-depth, 1) * 0.13);
}
@media (prefers-reduced-motion: reduce) {
  .am-phone-shelf--depth > :deep(li) {
    transform: none;
  }
}
</style>
