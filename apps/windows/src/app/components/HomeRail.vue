<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, onUpdated, ref, watch } from 'vue'

const props = withDefaults(
  defineProps<{ label: string; resetKey?: string | number; rows?: number; itemCount?: number }>(),
  {
    resetKey: undefined,
    rows: 1,
    itemCount: 0,
  },
)
const track = ref<HTMLUListElement | null>(null)
const canBack = ref(false)
const canForward = ref(false)
const pageColumns = ref(1)
const scrollableGrid = computed(() => props.itemCount > pageColumns.value * props.rows)
let pageWidth = 0
let observer: ResizeObserver | undefined

function sync(): void {
  const rail = track.value
  if (!rail) return
  canBack.value = rail.scrollLeft > 1
  canForward.value = rail.scrollWidth - rail.clientWidth - rail.scrollLeft > 1
}

function measure(): void {
  const rail = track.value
  const first = rail?.firstElementChild
  if (props.rows > 1 && rail && first) {
    const style = getComputedStyle(rail)
    const gap = Number.parseFloat(style.columnGap) || 0
    const inset = Number.parseFloat(style.paddingLeft) + Number.parseFloat(style.paddingRight)
    const stride = first.getBoundingClientRect().width + gap
    if (stride > 0) {
      pageColumns.value = Math.max(1, Math.floor((rail.clientWidth - inset + gap) / stride))
      pageWidth = pageColumns.value * stride
    }
  }
  sync()
}

function cell(index: number) {
  if (scrollableGrid.value) {
    return {
      gridColumn: 1 + Math.floor(index / props.rows),
      gridRow: 1 + (index % props.rows),
    }
  }
  return {
    gridColumn: 1 + (index % pageColumns.value),
    gridRow: 1 + Math.floor(index / pageColumns.value),
  }
}

function endCell(count: number) {
  // The pagination marker shares the last occupied column, without widening the shelf.
  return {
    gridColumn: Math.max(
      1,
      scrollableGrid.value ? Math.ceil(count / props.rows) : Math.min(count, pageColumns.value),
    ),
    gridRow: 1,
  }
}

function page(direction: -1 | 1): void {
  const rail = track.value
  if (!rail || !(direction === -1 ? canBack.value : canForward.value)) return

  const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ? 'instant'
    : 'smooth'
  if (props.rows > 1 && pageWidth > 0) {
    const page =
      direction > 0
        ? Math.floor((rail.scrollLeft + 1) / pageWidth) + 1
        : Math.ceil((rail.scrollLeft - 1) / pageWidth) - 1
    rail.scrollTo({ left: page * pageWidth, behavior })
    return
  }
  const first = rail.children[0]?.getBoundingClientRect()
  const next = rail.children[1]?.getBoundingClientRect()
  if (!first || !next || next.left <= first.left) {
    rail.scrollBy({ left: direction * rail.clientWidth, behavior })
    return
  }

  const stride = next.left - first.left
  const columnsPerPage = Math.max(1, Math.floor((rail.clientWidth - first.width) / stride) + 1)
  const index = Math.round(rail.scrollLeft / stride) + direction * columnsPerPage
  rail.scrollTo({ left: index * stride, behavior })
}

watch(
  () => props.resetKey,
  () => {
    if (track.value) track.value.scrollLeft = 0
    sync()
  },
  { flush: 'post' },
)

onMounted(() => {
  measure()
  if (track.value && typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(measure)
    observer.observe(track.value)
  }
})

onUpdated(measure)
onBeforeUnmount(() => observer?.disconnect())
</script>

<template>
  <div class="am-home-rail">
    <button
      class="am-home-rail__arrow am-home-rail__arrow--back"
      type="button"
      :aria-label="`Листать влево — ${label}`"
      :aria-disabled="!canBack"
      :tabindex="canBack ? 0 : -1"
      @click="page(-1)"
    ></button>
    <ul
      ref="track"
      v-settle-layout.move-only
      class="am-rail am-home-rail__track"
      :aria-label="label"
      @scroll.passive="sync"
    >
      <slot :cell="cell" :end-cell="endCell" />
    </ul>
    <button
      class="am-home-rail__arrow am-home-rail__arrow--forward"
      type="button"
      :aria-label="`Листать вправо — ${label}`"
      :aria-disabled="!canForward"
      :tabindex="canForward ? 0 : -1"
      @click="page(1)"
    ></button>
  </div>
</template>

<style scoped>
.am-home-rail {
  position: relative;
  min-width: 0;
}

.am-home-rail__track {
  grid-auto-columns: var(--am-home-rail-columns, var(--am-tile));
  gap: var(--am-home-rail-gap, 14px);
  padding: var(--am-home-rail-pad, 14px 6px 16px);
  scrollbar-width: none;
}

.am-home-rail__arrow {
  position: absolute;
  z-index: 4;
  inset-block: 0;
  display: grid;
  width: clamp(36px, 4vw, 52px);
  padding: 0;
  border: 0;
  background: linear-gradient(
    var(--am-home-rail-arrow-fade),
    color-mix(in srgb, var(--am-panel) 86%, transparent),
    color-mix(in srgb, var(--am-panel) 58%, transparent) 55%,
    transparent
  );
  color: var(--am-text);
  cursor: pointer;
  opacity: 0;
  place-items: center;
  pointer-events: none;
  transition:
    opacity var(--am-fast) var(--am-ease),
    color var(--am-fast) var(--am-ease);
}

.am-home-rail__arrow--back {
  --am-home-rail-arrow-fade: to right;

  left: 0;
}

.am-home-rail__arrow--forward {
  --am-home-rail-arrow-fade: to left;

  right: 0;
}

.am-home-rail:hover .am-home-rail__arrow:not([aria-disabled='true']),
.am-home-rail__arrow:focus-visible {
  opacity: 1;
  pointer-events: auto;
}

.am-home-rail__arrow:focus-visible {
  outline-offset: -3px;
}

.am-home-rail__arrow::before {
  width: 9px;
  height: 9px;
  border-top: 2px solid currentcolor;
  border-right: 2px solid currentcolor;
  content: '';
  transform: translateX(-2px) rotate(45deg);
}

.am-home-rail__arrow--back::before {
  transform: translateX(2px) rotate(-135deg);
}

.am-home-rail__arrow:hover {
  color: var(--am-accent);
}

.am-home-rail__arrow[aria-disabled='true'] {
  opacity: 0.4;
  pointer-events: none;
}

.am-home-rail__arrow[aria-disabled='true']:not(:focus-visible) {
  visibility: hidden;
}
</style>
