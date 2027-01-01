<script setup lang="ts">
import LoadSwap from '../../../../../packages/discovery/shelves/LoadSwap.vue'
import LoadingShape from '../../../../../packages/discovery/shelves/LoadingShape.vue'

import { computed, onMounted, ref, shallowRef, watch } from 'vue'

import { fetchHomeTop, fetchShelf, type BriefPage } from '@/api/anilist-catalog'
import { adultAllowed } from '@/core/adult'
import { getEntry } from '@/core/collection'
import { peekPlayableMark } from '@/core/playable'
import { Logger } from '@/utils/logger'

import ActionDialog from '../components/ActionDialog.vue'
import HomeRail from '../components/HomeRail.vue'
import { useHomeDiscovery } from './home-discovery'
import HomeDiscoveryTile from './HomeDiscoveryTile.vue'

import type { HomeEntry } from '../../../../../packages/discovery/shelves/home-entry'

const emit = defineEmits<{ open: [id: number]; edit: [row: HomeEntry] }>()
const discovery = useHomeDiscovery()
const first = shallowRef<BriefPage>()
const second = shallowRef<BriefPage>()
const opened = ref(false)
const busy = ref(false)
const failed = ref(false)
const hideWatched = ref(false)
const available = ref(false)

const ranked = computed(() => {
  const place = (page: BriefPage | undefined, offset: number) =>
    (page?.items ?? []).map((brief, index) => ({ brief, rank: offset + index + 1 }))
  const items = [...place(first.value, 0), ...place(second.value, 50)]
  const ids = new Set<number>()
  return items.filter(({ brief, rank }) => {
    if (rank > 100 || ids.has(brief.mediaId)) return false
    ids.add(brief.mediaId)
    return adultAllowed(brief.isAdult, brief.tags)
  })
})
const preview = computed(() => ranked.value.slice(0, 20))
const eligible = computed(() => {
  void discovery.revision.value
  return ranked.value.filter(
    ({ brief }) => !hideWatched.value || getEntry(brief.mediaId)?.status !== 'COMPLETED',
  )
})
const shown = computed(() =>
  available.value
    ? eligible.value.filter(({ brief }) => peekPlayableMark(brief.mediaId) === 'yes')
    : eligible.value,
)
const checking = computed(
  () =>
    available.value &&
    eligible.value.some(({ brief }) => peekPlayableMark(brief.mediaId) === 'checking'),
)

async function load(page: 1 | 2): Promise<void> {
  if (busy.value) return
  busy.value = true
  failed.value = false
  try {
    const result = page === 1 ? await fetchHomeTop() : await fetchShelf('top', undefined, page)
    if (result.items.length === 0) throw new Error('Пустой ответ AniList')
    if (page === 1) first.value = result
    else second.value = result
  } catch (error) {
    failed.value = true
    Logger('WARN', 'Главная: рейтинг AniList', error)
  } finally {
    busy.value = false
  }
}

function openRanking(): void {
  opened.value = true
  if (first.value?.hasNext && !second.value) void load(2)
}

function openTitle(id: number): void {
  opened.value = false
  emit('open', id)
}

watch([opened, available, hideWatched, first, second], () => {
  if (opened.value && available.value) {
    void discovery.check(eligible.value.map(({ brief }) => brief))
  }
})

onMounted(() => {
  void load(1)
})
</script>

<template>
  <section class="am-discovery" aria-labelledby="am-home-top">
    <div class="am-bar">
      <h2 id="am-home-top" class="am-h2 am-shelf-heading">Топ‑100 AniList</h2>
      <span class="am-bar__gap" />
      <button v-if="first" class="am-btn am-btn--text" type="button" @click="openRanking">
        Весь рейтинг
      </button>
    </div>
    <LoadSwap>
      <HomeRail v-if="preview.length" label="Топ‑100 AniList">
        <HomeDiscoveryTile
          v-for="{ brief, rank } in preview"
          :key="brief.mediaId"
          v-seen="() => discovery.seen(brief)"
          :row="discovery.row(brief)"
          editable
          :look="brief"
          @edit="emit('edit', $event)"
          :rank="rank"
          @open="openTitle"
        />
      </HomeRail>
      <button v-else-if="failed" class="am-btn am-btn--text" type="button" @click="load(1)">
        Загрузить рейтинг снова
      </button>
      <LoadingShape v-else-if="busy || !first" label="Загрузка рейтинга" />
      <p v-else class="am-discovery__note" role="status">Нет тайтлов с текущими настройками.</p>
    </LoadSwap>
  </section>

  <ActionDialog title="Топ‑100 AniList" wide :open="opened" @close="opened = false">
    <div class="am-discovery__choices" role="group" aria-label="Фильтры рейтинга">
      <button
        class="am-discovery__choice"
        type="button"
        :aria-pressed="hideWatched"
        @click="hideWatched = !hideWatched"
      >
        Скрыть просмотренное
      </button>
      <button
        class="am-discovery__choice"
        type="button"
        :aria-pressed="available"
        @click="available = !available"
      >
        Доступно в AniMori
      </button>
    </div>
    <LoadSwap>
      <ul v-if="opened && shown.length" class="am-grid am-discovery-ranking">
        <HomeDiscoveryTile
          v-for="{ brief, rank } in shown"
          :key="brief.mediaId"
          v-seen="() => discovery.seen(brief)"
          :row="discovery.row(brief)"
          editable
          :look="brief"
          @edit="emit('edit', $event)"
          :rank="rank"
          @open="openTitle"
        />
      </ul>
      <LoadingShape v-else-if="busy || checking" kind="grid" label="Загрузка рейтинга" />
      <p v-else-if="!failed" class="am-discovery__note" role="status">
        Нет тайтлов с этими фильтрами.
      </p>
    </LoadSwap>

    <button v-if="failed" class="am-btn am-btn--text" type="button" @click="load(2)">
      Загрузить остальные места
    </button>
  </ActionDialog>
</template>

<style src="./home-discovery.css"></style>

<style scoped>
.am-discovery-ranking {
  --am-tile: 114px;

  margin: 0;
  padding: 0;
}
</style>
