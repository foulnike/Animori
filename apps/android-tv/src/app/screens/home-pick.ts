import { computed, ref } from 'vue'

import { emptyPick, type CatalogPick } from '@/api/anilist-catalog'
import { filterEntries } from '@/core/collection-view'

import { homePick as catalogPick } from './home-keep'

export const lastStudio = ref<number>()

export const HIDE_STATUS_CHOICES = [
  { key: 'COMPLETED', label: 'Просмотренное', chip: 'Скрыть просмотренное' },
  { key: 'PLANNING', label: 'Запланированное', chip: 'Скрыть запланированное' },
  { key: 'DROPPED', label: 'Брошенное', chip: 'Скрыть брошенное' },
  { key: 'PAUSED', label: 'Отложенное', chip: 'Скрыть отложенное' },
] as const

type HiddenStatus = (typeof HIDE_STATUS_CHOICES)[number]['key']

export interface HomePick extends CatalogPick {
  hiddenStatuses: HiddenStatus[]
}

const hiddenStatuses = ref<HiddenStatus[]>([])

export const homePick = computed<HomePick>({
  get: () => ({ ...catalogPick.value, hiddenStatuses: hiddenStatuses.value }),
  set: ({ hiddenStatuses: selected, ...catalog }) => {
    catalogPick.value = catalog
    hiddenStatuses.value = selected
  },
})

export function emptyHomePick(): HomePick {
  return { ...emptyPick(), hiddenStatuses: [] }
}

export function countHomePick(pick: HomePick): number {
  return (
    pick.genres.length +
    pick.tags.length +
    pick.formats.length +
    pick.hiddenStatuses.length +
    (pick.yearFrom !== null || pick.yearTo !== null ? 1 : 0)
  )
}

export function hiddenListIds(statuses: HomePick['hiddenStatuses']): Set<number> {
  const ids = new Set<number>()
  if (statuses.length === 0) return ids

  for (const entry of filterEntries({ status: statuses })) ids.add(entry.mediaId)
  return ids
}
