import { computed, ref, type Ref } from 'vue'

import type { VideoStream } from '@/core/video'
import { Logger } from '@/utils/logger'

import { qualityHeights, upscaleLimitFor, type UpscaleEngine } from './player-upscale'

export function qualityLabel(value: number): string {
  if (value === 2160) return '4K'
  return value > 0 ? `${value}p` : 'Качество'
}

export function usePlayerQuality(
  height: Readonly<Ref<number>>,
  stream: Readonly<Ref<VideoStream | null>>,
  pickHeight: (height: number) => void,
) {
  const upscaleEngine = ref<UpscaleEngine | null>('anime4k')
  const qualityOptions = computed(() =>
    qualityHeights(stream.value?.tracks.map((track) => track.height) ?? []),
  )
  const sourceHeight = computed(() => stream.value?.preferred.height ?? 0)
  const upscale = computed(() =>
    upscaleEngine.value ? upscaleLimitFor(height.value, sourceHeight.value) : null,
  )
  const qualityNow = computed(() => upscale.value ?? sourceHeight.value)

  function pickQuality(next: number): void {
    upscaleEngine.value ??= 'anime4k'
    pickHeight(next)
  }

  function upscaleFailed(error: unknown): void {
    Logger('WARN', `Плеер: сбой апскейла (${upscaleEngine.value})`, error)
    upscaleEngine.value = upscaleEngine.value === 'anime4k' ? 'webgl' : null
  }

  return { qualityOptions, qualityNow, upscale, upscaleEngine, pickQuality, upscaleFailed }
}
