<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { createInkFlow, type InkPalette } from '../../discovery/shelves/home-ink'

const props = defineProps<{ tv: boolean }>()
const surface = ref<HTMLCanvasElement>()
const palette: InkPalette = [
  [65, 102, 182],
  [110, 74, 164],
  [178, 194, 249],
]
let stop: (() => void) | undefined
onMounted(() => {
  const canvas = surface.value
  if (!canvas || !window.CanvasRenderingContext2D) return
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const w = (canvas.width = props.tv ? 168 : 336)
  const h = (canvas.height = props.tv ? 76 : 152)
  const ink = createInkFlow(w, h)
  const frame = ctx.createImageData(w, h)
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
  let remaining = 118
  let last = 0
  let id = 0
  const paint = (now: number) => {
    if (remaining || now - last >= (props.tv ? 80 : 42)) {
      last = now
      const steps = remaining ? Math.min(remaining, 12) : 1
      for (let i = 0; i < steps; i++) ink.advance()
      remaining = Math.max(0, remaining - steps)
      ink.paint(frame.data, palette)
      ctx.putImageData(frame, 0, 0)
    }
    if (remaining || !motion.matches) id = requestAnimationFrame(paint)
  }
  function update() {
    cancelAnimationFrame(id)
    if (!document.hidden) id = requestAnimationFrame(paint)
  }
  update()
  document.addEventListener('visibilitychange', update)
  motion.addEventListener('change', update)
  stop = () => {
    cancelAnimationFrame(id)
    motion.removeEventListener('change', update)
    document.removeEventListener('visibilitychange', update)
  }
})
onBeforeUnmount(() => stop?.())
</script>
<template><canvas ref="surface" aria-hidden="true" /></template>
