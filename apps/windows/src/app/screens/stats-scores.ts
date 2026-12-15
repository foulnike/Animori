import { computed, ref, shallowRef, watch, type Ref } from 'vue'

import type { TitleRatings } from '@/core/ratings'
import type { SnapshotEntry } from '@/core/snapshot'
import { Logger } from '@/utils/logger'

import { fillAniListScores, fillShikiScores } from './stats-data'
import { compareScores } from './stats-insights'

export const ratingSources = [
  { key: 'anilist', title: 'AniList', tip: 'Рейтинг AniList' },
  { key: 'mal', title: 'MAL', tip: 'Рейтинг MyAnimeList из данных Шикимори' },
  { key: 'shikimori', title: 'Шикимори', tip: 'Средняя оценка пользователей Шикимори' },
] as const

export type RatingSource = (typeof ratingSources)[number]['key']

export function useStatsScores(
  entries: Ref<SnapshotEntry[]>,
  names: Ref<ReadonlyMap<number, string>>,
  looksChange: () => void,
) {
  const source = ref<RatingSource>('anilist')
  const sourceTitle = computed(
    () => ratingSources.find((item) => item.key === source.value)?.title ?? '',
  )
  const remote = computed(() => source.value !== 'anilist')
  const rated = computed(() => entries.value.filter((entry) => entry.score10 > 0))
  const ids = computed(() => rated.value.map((entry) => entry.mediaId).join(','))
  const aniList = shallowRef<ReadonlyMap<number, number>>(new Map())
  const shiki = shallowRef<ReadonlyMap<number, TitleRatings>>(new Map())
  const pending = ref(false)
  const failed = ref(false)
  const retry = ref(0)

  watch(
    [ids, remote, retry],
    async (_values, _previous, onCleanup) => {
      let active = true
      onCleanup(() => {
        active = false
      })
      const current = rated.value
      pending.value = current.length > 0
      failed.value = false
      if (!pending.value) return

      try {
        if (remote.value) {
          await fillShikiScores(
            current,
            (found) => {
              shiki.value = new Map(found)
            },
            () => active,
          )
        } else {
          await fillAniListScores(
            current.map((entry) => entry.mediaId),
            (found) => {
              aniList.value = new Map(found)
              looksChange()
            },
            () => active,
          )
        }
      } catch (error) {
        if (active) failed.value = true
        Logger('WARN', 'Статистика: не удалось загрузить оценки', error)
      } finally {
        if (active) pending.value = false
      }
    },
    { immediate: true },
  )

  const pairs = computed(() => {
    const key = source.value
    if (key === 'anilist') return compareScores(rated.value, aniList.value, names.value)
    const scores = new Map<number, number>()
    for (const [id, ratings] of shiki.value) {
      const score = ratings[key]
      if (score !== null) scores.set(id, score)
    }
    return compareScores(rated.value, scores, names.value)
  })

  return { source, sourceTitle, pairs, pending, failed, retry }
}
