<script setup lang="ts">
import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue'

import { setupVideoSources } from '@/api/video-sources'
import { adultAllowed } from '@/core/adult'
import { watchCollection } from '@/core/collection'
import { selectEntries } from '@/core/collection-view'
import { notOutYet, peekLook, warmLooks } from '@/core/media-looks'
import { prefetchRussianNames } from '@/core/media-title'
import {
  onPlayableChange,
  peekPlayable,
  primePlayable,
  warmPlayable,
  type PlayAsk,
} from '@/core/playable'
import type { SnapshotEntry } from '@/core/snapshot'
import { Logger } from '@/utils/logger'

import HomeRail from '../components/HomeRail.vue'
import HomeSectionTabs from '../components/HomeSectionTabs.vue'
import type { TileRow } from '../tile-row'
import HomeDiscoveryTile from './HomeDiscoveryTile.vue'

const props = defineProps<{
  toRow: (entry: SnapshotEntry) => Omit<TileRow, 'score'> & { ownScore?: string | null }
  toAsk: (entry: SnapshotEntry) => PlayAsk
}>()
const emit = defineEmits<{
  open: [id: number]
  edit: [row: { mediaId: number; title: string }]
  lists: []
}>()
const choices = [
  { key: 'all', label: 'Все', icon: 'grid' },
  { key: 'movies', label: 'Фильмы', icon: 'film' },
  { key: 'short', label: 'До 13 серий', icon: 'layers' },
] as const
type Mode = (typeof choices)[number]['key']
const batchSize = 48
const shelfLimit = 20
const mode = ref<Mode>('all')
const limit = ref(batchSize)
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

const candidates = computed(() => plans.value.filter((entry) => matches(entry, true)))
const rows = computed(() => {
  void revision.value
  return candidates.value
    .slice(0, limit.value)
    .filter(
      (entry) => matches(entry, false) && canShow(entry) && peekPlayable(entry.mediaId) === 'yes',
    )
    .slice(0, shelfLimit)
    .map(props.toRow)
})

function select(next: Mode): void {
  if (next === mode.value) return
  limit.value = batchSize
  mode.value = next
}

watch(
  [candidates, limit],
  async ([entries, count], _, onCleanup) => {
    let cancelled = false
    onCleanup(() => {
      cancelled = true
    })
    const batch = entries.slice(0, count)
    busy.value = batch.length > 0
    if (batch.length === 0) return
    try {
      await warmLooks(
        batch.filter((entry) => peekLook(entry.mediaId) === null).map((entry) => entry.mediaId),
      )
      if (cancelled) return
      const wanted = batch.filter((entry) => matches(entry, false) && canShow(entry))
      await primePlayable(wanted.map((entry) => entry.mediaId))
      if (cancelled) return
      revision.value++
      setupVideoSources()
      await warmPlayable(wanted.map(props.toAsk))
      if (cancelled) return
      revision.value++
      await prefetchRussianNames(rows.value.map((row) => row.mediaId))
    } catch (error) {
      Logger('WARN', 'Главная: аниме из планов', error)
    } finally {
      if (!cancelled) {
        revision.value++
        busy.value = false
      }
    }
  },
  { immediate: true },
)
</script>

<template>
  <section v-if="plans.length" class="am-discovery" aria-labelledby="am-home-plans">
    <div class="am-bar">
      <h2 id="am-home-plans" class="am-h2">В моих планах</h2>
      <HomeSectionTabs
        label="Что выбрать из планов"
        :model-value="mode"
        :options="choices"
        @update:model-value="select"
      />
      <span class="am-bar__gap" />
      <button class="am-btn am-btn--text" type="button" @click="emit('lists')">К спискам</button>
    </div>
    <HomeRail v-if="rows.length" :reset-key="mode" label="В моих планах">
      <HomeDiscoveryTile
        v-for="row in rows"
        :key="row.mediaId"
        :row="row"
        editable
        @open="emit('open', $event)"
        @edit="emit('edit', row)"
      />
    </HomeRail>
    <p v-else class="am-discovery__note" role="status">
      {{ busy ? 'Ищем доступные тайтлы…' : 'Пока нет доступных тайтлов с этим фильтром.' }}
    </p>
    <button
      v-if="!busy && rows.length < shelfLimit && candidates.length > limit"
      class="am-btn am-btn--text"
      type="button"
      @click="limit += batchSize"
    >
      Проверить ещё
    </button>
  </section>
</template>

<style src="./home-discovery.css"></style>
