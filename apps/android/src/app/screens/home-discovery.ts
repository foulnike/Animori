import { onScopeDispose, ref } from 'vue'

import type { MediaBrief } from '@/api/anilist-media'
import { setupVideoSources } from '@/api/video-sources'
import { watchCollection } from '@/core/collection'
import { SOON_STATUS } from '@/core/media-looks'
import { peekRussianName, prefetchRussianNames } from '@/core/media-title'
import { onPlayableChange, primePlayable, requestPlayable } from '@/core/playable'
import { Logger } from '@/utils/logger'

import { toPlayAsk, toTileRow } from '../tile-row'

export function useHomeDiscovery() {
  const revision = ref(0)
  const update = () => {
    revision.value++
  }
  const stopCollection = watchCollection(update)
  const stopPlayable = onPlayableChange(update)
  const seenIds = new Set<number>()
  const waiting: MediaBrief[] = []
  let timer: ReturnType<typeof setTimeout> | undefined
  let active = true

  async function check(items: readonly MediaBrief[]): Promise<void> {
    const released = items.filter((brief) => brief.status !== SOON_STATUS)
    if (released.length === 0) return
    try {
      await primePlayable(released.map((brief) => brief.mediaId))
      if (!active) return
      setupVideoSources()
      requestPlayable(released.map(toPlayAsk))
      update()
    } catch (error) {
      Logger('WARN', 'Главная: проверка наличия серий', error)
    }
  }

  function seen(brief: MediaBrief): void {
    if (seenIds.has(brief.mediaId)) return
    seenIds.add(brief.mediaId)
    waiting.push(brief)
    timer ??= setTimeout(() => {
      timer = undefined
      const batch = waiting.splice(0)
      const titles = batch.filter((item) => peekRussianName(item.mediaId) === null)
      if (titles.length > 0) {
        void prefetchRussianNames(titles.map((item) => item.mediaId))
          .then(update)
          .catch((error) => {
            Logger('WARN', 'Главная: русские названия подборок', error)
          })
      }
      void check(batch)
    }, 120)
  }

  function row(brief: MediaBrief) {
    void revision.value
    return toTileRow(brief)
  }

  onScopeDispose(() => {
    active = false
    clearTimeout(timer)
    stopCollection()
    stopPlayable()
  })

  return { check, revision, row, seen }
}
