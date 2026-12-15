<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'

import { appearance, visualTheme } from '../appearance'
import { createInkFlow, type InkPalette } from './home-ink'

const props = defineProps<{ compact?: boolean }>()

const STANDARD_DARK: InkPalette = [
  [70, 94, 177],
  [105, 79, 154],
  [166, 164, 225],
]
const STANDARD_LIGHT: InkPalette = [
  [78, 84, 152],
  [98, 64, 124],
  [132, 143, 200],
]
const LAIN_DARK: InkPalette = [
  [43, 107, 151],
  [140, 62, 92],
  [146, 205, 222],
]
const LAIN_LIGHT: InkPalette = [
  [32, 90, 110],
  [133, 58, 77],
  [96, 154, 166],
]
const FRAME_INTERVAL = 1000 / 28
const INITIAL_STEPS = 118

const canvas = ref<HTMLCanvasElement | null>(null)
let context: CanvasRenderingContext2D | null = null
let frame: ImageData | null = null
let flow: ReturnType<typeof createInkFlow> | null = null
let size: { width: number; height: number } | null = null
let remaining = 0
let dirty = true
let visible = false
let animation = 0
let lastDraw = 0
let motion: MediaQueryList | null = null
let resizeObserver: ResizeObserver | null = null
let intersectionObserver: IntersectionObserver | null = null

function resize(): void {
  const element = canvas.value
  if (!element || !element.clientWidth || !element.clientHeight) return

  const ratio = element.clientWidth / element.clientHeight
  const width = props.compact
    ? Math.min(340, Math.max(144, Math.round(ratio * 78)))
    : Math.min(740, Math.max(192, Math.round(ratio * 133)))
  const height = Math.min(155, Math.max(64, Math.round(width / ratio)))
  size = { width, height }
  schedule()
}

function sizeChanged(): boolean {
  return size !== null && (!frame || size.width !== frame.width || size.height !== frame.height)
}

function schedule(): void {
  if (
    !visible ||
    document.hidden ||
    !context ||
    !size ||
    (motion?.matches && !sizeChanged() && !remaining && !dirty)
  ) {
    if (animation) cancelAnimationFrame(animation)
    animation = 0
    return
  }
  if (!animation) animation = requestAnimationFrame(draw)
}

function palette(): InkPalette {
  const light = appearance.value === 'light'
  if (visualTheme.value === 'lain') return light ? LAIN_LIGHT : LAIN_DARK
  return light ? STANDARD_LIGHT : STANDARD_DARK
}

function draw(time: number): void {
  animation = 0
  if (!context || !size) return

  if (sizeChanged()) {
    flow = createInkFlow(size.width, size.height)
    frame = context.createImageData(size.width, size.height)
    remaining = INITIAL_STEPS
    dirty = true
  }
  if (!frame || !flow) return

  if (remaining > 0) {
    // Собираем первый рисунок постепенно, без длинной блокировки главного экрана.
    const deadline = performance.now() + 5
    do {
      flow.advance()
      remaining--
    } while (remaining > 0 && performance.now() < deadline)
  } else if (!motion?.matches && time - lastDraw >= FRAME_INTERVAL) {
    flow.advance()
    dirty = true
  }

  if (!remaining && dirty) {
    const element = context.canvas
    if (element.width !== frame.width || element.height !== frame.height) {
      element.width = frame.width
      element.height = frame.height
    }
    flow.paint(frame.data, palette())
    context.putImageData(frame, 0, 0)
    lastDraw = time - ((time - lastDraw) % FRAME_INTERVAL)
    dirty = false
  }
  schedule()
}

watch([appearance, visualTheme], () => {
  dirty = true
  schedule()
})

onMounted(() => {
  const element = canvas.value
  if (!element) return
  context = element.getContext('2d')
  if (!context) return

  motion = window.matchMedia('(prefers-reduced-motion: reduce)')
  motion.addEventListener('change', schedule)
  document.addEventListener('visibilitychange', schedule)

  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(resize)
    resizeObserver.observe(element)
  } else {
    window.addEventListener('resize', resize)
  }

  if (typeof IntersectionObserver !== 'undefined') {
    intersectionObserver = new IntersectionObserver((entries) => {
      visible = entries.some((entry) => entry.isIntersecting)
      schedule()
    })
    intersectionObserver.observe(element)
  } else {
    visible = true
  }
  resize()
})

onBeforeUnmount(() => {
  visible = false
  context = null
  schedule()
  resizeObserver?.disconnect()
  intersectionObserver?.disconnect()
  motion?.removeEventListener('change', schedule)
  document.removeEventListener('visibilitychange', schedule)
  window.removeEventListener('resize', resize)
})
</script>

<template>
  <div class="am-ink" :class="{ 'am-ink--compact': compact }" aria-hidden="true">
    <canvas ref="canvas" />
  </div>
</template>

<style scoped>
.am-ink {
  --am-ink-bg: 7 10 16;

  position: absolute;
  inset: 0;
  z-index: 0;
  pointer-events: none;
  mask-image:
    linear-gradient(transparent, #000 5%, #000 95%, transparent),
    linear-gradient(90deg, transparent, #000 4%, #000 96%, transparent);
  mask-composite: intersect;
}

.am-ink canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  opacity: 0.88;
}

.am-ink::after {
  position: absolute;
  inset: 0;
  background: linear-gradient(
    90deg,
    rgb(var(--am-ink-bg) / 0.56),
    rgb(var(--am-ink-bg) / 0.33) 28%,
    transparent 48%,
    rgb(var(--am-ink-bg) / 0.32) 72%,
    rgb(var(--am-ink-bg) / 0.4)
  );
  content: '';
}

html[data-am-skin='light'] .am-ink {
  --am-ink-bg: 242 245 251;
}

html[data-am-skin='amoled'] .am-ink {
  --am-ink-bg: 0 0 0;
}

html[data-am-family='lain'][data-am-skin='dark'] .am-ink {
  --am-ink-bg: 5 7 11;
}

html[data-am-family='lain'][data-am-skin='light'] .am-ink {
  --am-ink-bg: 203 217 218;
}

.am-ink--compact {
  mask-image: none;
}

.am-ink--compact::after {
  background: linear-gradient(
    90deg,
    var(--am-panel) 0%,
    color-mix(in srgb, var(--am-panel) 84%, transparent) 40%,
    color-mix(in srgb, var(--am-panel) 16%, transparent) 85%
  );
}

@media (max-width: 1239px) {
  .am-ink:not(.am-ink--compact)::after {
    background: linear-gradient(rgb(var(--am-ink-bg) / 0.55), rgb(var(--am-ink-bg) / 0.28));
  }
}
</style>
