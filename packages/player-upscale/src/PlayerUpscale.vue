<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'

import {
  attachUpscale,
  type UpscaleEngine,
  type UpscaleLimit,
  type UpscaleRenderer,
} from './player-upscale'

const props = defineProps<{ video: HTMLVideoElement; limit: UpscaleLimit; engine: UpscaleEngine }>()
const emit = defineEmits<{ failed: [error: unknown] }>()
const canvas = ref<HTMLCanvasElement | null>(null)
let stop: (() => void) | undefined
let generation = 0

async function start(): Promise<void> {
  const current = ++generation
  stop?.()
  stop = undefined
  const target = canvas.value
  if (!target) return
  let output: UpscaleRenderer | undefined
  const failed = (error: unknown) => {
    if (generation === current) emit('failed', error)
  }
  try {
    if (props.engine === 'anime4k') {
      if (!navigator.gpu) throw new Error('WebGPU недоступен')
      const { makeAnime4k } = await import('./player-anime4k')
      if (generation !== current) return
      output = await makeAnime4k(target, failed)
      if (generation !== current) {
        output.stop()
        return
      }
    }
    stop = attachUpscale(props.video, target, props.limit, failed, output)
  } catch (error) {
    output?.stop()
    failed(error)
  }
}

onMounted(start)
onBeforeUnmount(() => {
  generation++
  stop?.()
})
</script>

<template>
  <canvas ref="canvas" class="am-play-upscale" aria-hidden="true" />
</template>

<style scoped>
.am-play-upscale {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: contain;
  visibility: hidden;
  pointer-events: none;
}

.am-play-upscale[data-upscale-ready] {
  visibility: visible;
}
</style>
