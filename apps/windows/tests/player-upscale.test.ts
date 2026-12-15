import { describe, expect, it } from 'vitest'
import { ref } from 'vue'

import { pickTrack, type VideoStream } from '@/core/video'

import {
  qualityHeights,
  upscaleLimitFor,
  upscaleSize,
} from '../../../packages/player-upscale/src/player-upscale'
import { usePlayerQuality } from '../../../packages/player-upscale/src/use-player-quality'

describe('масштабирование видео', () => {
  it('объединяет варианты потока и вывода без дублей', () => {
    expect(qualityHeights([480, 1080, 720, 1080])).toEqual([2160, 1440, 1080, 720, 480])
    expect(qualityHeights([1440])).toEqual([2160, 1440])
    expect(qualityHeights([2160])).toEqual([2160])
    expect(qualityHeights([])).toEqual([])
  })

  it('включает обработку только для выбранного разрешения выше текущего потока', () => {
    expect(upscaleLimitFor(1080, 720)).toBe(1080)
    expect(upscaleLimitFor(2160, 1080)).toBe(2160)
    expect(upscaleLimitFor(1080, 1080)).toBeNull()
    expect(upscaleLimitFor(1080, 1440)).toBeNull()
    expect(upscaleLimitFor(1080, 0)).toBeNull()
    expect(upscaleLimitFor(720, 480)).toBeNull()
  })

  it('предпочитает исходное качество и возвращается к нему, если оба фильтра не работают', () => {
    const native = { height: 1080, url: 'https://example.test/1080.m3u8' }
    const lower = { height: 720, url: 'https://example.test/720.m3u8' }
    const height = ref(720)
    const stream = ref<VideoStream>({
      source: 'kodik',
      tracks: [native, lower],
      preferred: lower,
      expiresAt: null,
    })
    const quality = usePlayerQuality(height, stream, (next) => {
      height.value = next
      stream.value.preferred = pickTrack(stream.value.tracks, next)!
    })

    quality.pickQuality(1080)
    expect(stream.value.preferred.height).toBe(1080)
    expect(quality.upscale.value).toBeNull()
    quality.pickQuality(2160)
    expect(stream.value.preferred.height).toBe(1080)
    expect(quality.upscale.value).toBe(2160)
    expect(quality.upscaleEngine.value).toBe('anime4k')
    quality.upscaleFailed(new Error('WebGPU недоступен'))
    expect(quality.upscaleEngine.value).toBe('webgl')
    quality.upscaleFailed(new Error('WebGL недоступен'))
    expect(quality.upscale.value).toBeNull()
    expect(quality.qualityNow.value).toBe(1080)
  })

  it('ограничивает вывод выбранным разрешением и физическим размером кадра', () => {
    expect(upscaleSize(1920, 1080, 3840, 2160, 1440)).toEqual({ width: 2560, height: 1440 })
    expect(upscaleSize(1920, 1080, 2560, 1440, 2160)).toEqual({ width: 2560, height: 1440 })
    expect(upscaleSize(1920, 1080, 5120, 2880, 2160)).toEqual({ width: 3840, height: 2160 })
  })

  it('сохраняет пропорции кадра и пропускает вывод в исходном размере или меньше', () => {
    expect(upscaleSize(1440, 1080, 3840, 2160, 2160)).toEqual({ width: 2880, height: 2160 })
    expect(upscaleSize(2560, 1440, 2560, 1440, 2160)).toBeNull()
    expect(upscaleSize(1920, 1080, 1600, 900, 2160)).toBeNull()
    expect(upscaleSize(0, 0, 2560, 1440, 2160)).toBeNull()
  })

  it('поднимает 720p до 1080p в пределах окна и пропускает исходные 1080p', () => {
    expect(upscaleSize(1280, 720, 2560, 1440, 1080)).toEqual({ width: 1920, height: 1080 })
    expect(upscaleSize(1280, 720, 1600, 900, 1080)).toEqual({ width: 1600, height: 900 })
    expect(upscaleSize(1920, 1080, 2560, 1440, 1080)).toBeNull()
  })
})
