<script setup lang="ts">
import LoadSwap from '../../../../../packages/discovery/shelves/LoadSwap.vue'
import LoadingShape from '../../../../../packages/discovery/shelves/LoadingShape.vue'

import { computed, onScopeDispose, ref, watch } from 'vue'

import { setupVideoSources } from '@/api/video-sources'
import { usePlanOrder } from '../../../../../packages/discovery/shelves/plan-order'
import { adultAllowed } from '@/core/adult'
import { hydrateLooks, notOutYet, peekLook, warmLooks } from '@/core/media-looks'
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
const { plans, interacted } = usePlanOrder()
const stopPlayable = onPlayableChange(() => {
  revision.value++
})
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
  return (
    adultAllowed(entry.isAdult || look?.isAdult, look?.tags ?? look?.regulated) && !notOutYet(look)
  )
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
      const ids = batch.map((entry) => entry.mediaId)
      await Promise.all([hydrateLooks(ids), primePlayable(ids)])
      if (cancelled) return
      revision.value++
      await warmLooks(
        batch.filter((entry) => peekLook(entry.mediaId) === null).map((entry) => entry.mediaId),
      )
      if (cancelled) return
      const wanted = batch.filter((entry) => matches(entry, false) && canShow(entry))
      revision.value++
      setupVideoSources()
      await Promise.all([
        warmPlayable(wanted.map(props.toAsk)),
        prefetchRussianNames(wanted.map((entry) => entry.mediaId)),
      ])
      if (cancelled) return
      revision.value++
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
  <section
    @focusin="interacted = true"
    @pointerdown="interacted = true"
    @wheel.passive="interacted = true"
    v-if="plans.length"
    class="am-discovery"
    aria-labelledby="am-home-plans"
  >
    <div class="am-bar">
      <h2 id="am-home-plans" class="am-h2 am-shelf-heading">В моих планах</h2>
      <HomeSectionTabs
        label="Что выбрать из планов"
        :model-value="mode"
        :options="choices"
        @update:model-value="select"
      />
      <span class="am-bar__gap" />
      <button class="am-btn am-btn--text" type="button" @click="emit('lists')">К спискам</button>
    </div>
    <LoadSwap>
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
      <LoadingShape v-else-if="busy" label="Загрузка планов" />
      <p v-else class="am-discovery__note" role="status">
        Пока нет доступных тайтлов с этим фильтром.
      </p>
    </LoadSwap>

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
