import { computed, shallowReactive, shallowRef, watch, type Ref } from 'vue'
import type { VideoEpisode } from '@/core/video'
import { Logger } from '@/utils/logger'
import {
  exactEpisodePreview,
  fetchEpisodePreviews,
  type EpisodePreviews,
} from '@/api/episode-previews'

export function useEpisodeQueue(
  mediaId: Readonly<Ref<number>>,
  episodes: Readonly<Ref<VideoEpisode[]>>,
  opened: () => boolean,
) {
  const failedPreviews = shallowReactive(new Set<string>())
  const fallbackPreviews = shallowRef<EpisodePreviews>()
  const missingPreviewMediaId = computed(() =>
    opened() && episodes.value.some((item) => !item.preview || failedPreviews.has(item.preview))
      ? mediaId.value
      : 0,
  )

  watch(
    missingPreviewMediaId,
    async (id, _, invalidate) => {
      if (!id || fallbackPreviews.value?.id === id) return
      let active = true
      invalidate(() => {
        active = false
      })
      try {
        const previews = await fetchEpisodePreviews([id])
        if (active && mediaId.value === id) fallbackPreviews.value = previews.get(id)
      } catch (error) {
        Logger('WARN', 'Плеер: кадры серий AniList недоступны', error)
      }
    },
    { immediate: true },
  )

  const queue = computed(() => {
    const fallback =
      fallbackPreviews.value?.id === mediaId.value ? fallbackPreviews.value : undefined
    return episodes.value.map((item) => ({
      ...item,
      still:
        [item.preview, exactEpisodePreview(fallback, item.number)].find(
          (url) => url && !failedPreviews.has(url),
        ) ?? null,
    }))
  })

  watch(mediaId, () => failedPreviews.clear())
  return { queue, failedPreviews }
}
