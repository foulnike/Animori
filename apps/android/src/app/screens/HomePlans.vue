<script setup lang="ts">
import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue'

import { setupVideoSources } from '@/api/video-sources'
import { adultAllowed } from '@/core/adult'
import { watchCollection } from '@/core/collection'
import { selectEntries } from '@/core/collection-view'
import { hydrateLooks, notOutYet, peekLook, warmLooks } from '@/core/media-looks'
import { prefetchRussianNames } from '@/core/media-title'
import {
  onPlayableChange,
  peekPlayable,
  primePlayable,
  requestPlayable,
  type PlayAsk,
} from '@/core/playable'
import type { SnapshotEntry } from '@/core/snapshot'
import { Logger } from '@/utils/logger'

import HomeRail from '../components/HomeRail.vue'
import HomeSectionTabs from '../components/HomeSectionTabs.vue'
import type { TileRow } from '../tile-row'
const props = defineProps<{
  toRow: (entry: SnapshotEntry) => Omit<TileRow, 'score'> & { ownScore?: string | null }
  toAsk: (entry: SnapshotEntry) => PlayAsk
}>()
const emit = defineEmits<{
  lists: []
}>()
const choices = [
  { key: 'all', label: 'Все', icon: 'grid' },
  { key: 'movies', label: 'Фильмы', icon: 'film' },
  { key: 'short', label: 'До 13 серий', icon: 'layers' },
] as const
type Mode = (typeof choices)[number]['key']
const shelfLimit = 20
const mode = ref<Mode>('all')
const examined = ref(0)
const fetching = shallowRef(new Set<number>())
const busy = ref(false)
const revision = ref(0)
const readPlans = () => selectEntries({ status: ['PLANNING'], hideAdult: true }, { key: 'updated' })
const plans = shallowRef(readPlans())

const stopCollection = watchCollection(() => {
  plans.value = readPlans()
})
const stopPlayable = onPlayableChange(() => {
  revision.value++
})
onScopeDispose(stopCollection)
onScopeDispose(stopPlayable)

function matches(entry: SnapshotEntry, unknown: boolean): boolean {
  const look = peekLook(entry.mediaId)
  const format = look?.format ?? entry.format
  const episodes = look?.episodes ?? entry.episodes
  switch (mode.value) {
    case 'movies':
      return format === 'MOVIE' || (unknown && !format)
    case 'short':
      return format !== 'MOVIE' && (episodes == null ? unknown : episodes > 0 && episodes <= 13)
    default:
      return true
  }
}

function canShow(entry: SnapshotEntry): boolean {
  const look = peekLook(entry.mediaId)
  return adultAllowed(entry.isAdult || look?.isAdult, look?.regulated) && !notOutYet(look)
}

// Загруженные обложки можно показывать сразу. Проверки источников идут независимо.
const visible = computed(() => {
  void revision.value
  return plans.value
    .slice(0, examined.value)
    .filter(
      (entry) =>
        !fetching.value.has(entry.mediaId) &&
        matches(entry, false) &&
        canShow(entry) &&
        peekPlayable(entry.mediaId) !== 'no',
    )
    .slice(0, shelfLimit)
})
const rows = computed(() => {
  void revision.value
  return visible.value.map(props.toRow)
})

function select(next: Mode): void {
  mode.value = next
}

watch(
  [plans, mode],
  () => {
    fetching.value = new Set()
    examined.value = 0
  },
  { flush: 'sync' },
)

// Продолжаем с первого непросмотренного тайтла, когда источник исключил один из видимых.
const needMore = computed(
  () => visible.value.length < shelfLimit && examined.value < plans.value.length,
)
watch(
  [plans, mode, needMore],
  async ([entries, , more], _, onCleanup) => {
    if (!more) return
    let cancelled = false
    onCleanup(() => {
      cancelled = true
    })
    busy.value = true
    try {
      while (!cancelled && examined.value < entries.length && visible.value.length < shelfLimit) {
        const end = Math.min(entries.length, examined.value + shelfLimit)
        const batch = entries.slice(examined.value, end).filter((entry) => matches(entry, true))
        const ids = batch.map((entry) => entry.mediaId)
        await hydrateLooks(ids)
        if (cancelled) return
        const missing = ids.filter((id) => !peekLook(id))
        fetching.value = new Set(missing)
        examined.value = end
        if (missing.length) {
          try {
            await warmLooks(missing)
          } finally {
            if (!cancelled) fetching.value = new Set()
          }
        }
      }
    } catch (error) {
      Logger('WARN', 'Главная: аниме из планов', error)
    } finally {
      if (!cancelled) busy.value = false
    }
  },
  { immediate: true },
)

const selection = computed(() => visible.value.map((entry) => entry.mediaId).join(','))
watch(selection, async (key, _, onCleanup) => {
  if (!key) return
  const entries = visible.value
  const ids = entries.map((entry) => entry.mediaId)
  let cancelled = false
  onCleanup(() => {
    cancelled = true
  })
  void prefetchRussianNames(ids)
    .then(() => {
      if (!cancelled) revision.value++
    })
    .catch((error) => Logger('WARN', 'Планы: названия', error))
  try {
    await primePlayable(ids)
    if (cancelled) return
    revision.value++
    setupVideoSources()
    requestPlayable(
      entries.filter((entry) => peekPlayable(entry.mediaId) === null).map(props.toAsk),
    )
  } catch (error) {
    Logger('WARN', 'Планы: доступность', error)
  }
})
</script>

<template>
  <section v-if="plans.length" class="am-discovery" aria-labelledby="am-home-plans">
    <div class="am-bar">
      <h2 id="am-home-plans" class="am-h2">В моих планах</h2>
      <button class="am-btn am-btn--text" type="button" @click="emit('lists')">К спискам</button>
    </div>
    <HomeSectionTabs
      label="Что выбрать из планов"
      :model-value="mode"
      :options="choices"
      @update:model-value="select"
    />
    <HomeRail
      :items="rows"
      v-slot="{ item: row }"
      v-if="rows.length"
      :reset-key="mode"
      label="В моих планах"
    >
      <slot :key="row.mediaId" :row="row" />
    </HomeRail>
    <p v-else class="am-discovery__note" role="status">
      {{ busy ? 'Ищем доступные тайтлы…' : 'Пока нет доступных тайтлов с этим фильтром.' }}
    </p>
  </section>
</template>

<style src="./home-discovery.css"></style>
