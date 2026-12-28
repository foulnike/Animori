<script setup lang="ts">
import { vFlow } from '../../../../../packages/discovery/selection-motion'
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'

import type { SnapshotEntry } from '@/core/snapshot'
import { Logger } from '@/utils/logger'

import { genreWord } from '../labels'
import TileMark from '../components/TileMark.vue'
import { formatNumber } from './stats-count'
import { fillStatsMetadata, type StatsMetadata } from './stats-data'
import {
  completedGroups,
  genreScoreComparisons,
  mean,
  ranksFromMetadata,
  type ScoreComparison,
} from './stats-insights'
import { ratingSources, type RatingSource } from './stats-scores'

const props = defineProps<{
  entries: SnapshotEntry[]
  pairs: ScoreComparison[]
  sourceTitle: string
  scoresPending: boolean
  scoresFailed: boolean
}>()
const source = defineModel<RatingSource>('source', { required: true })
const emit = defineEmits<{ retryScores: [] }>()
const genreView = ref<'counts' | 'compare'>('counts')
const groups = computed(() => completedGroups(props.entries))
const completed = computed(() => groups.value.flatMap((group) => group.entries))
const ids = computed(() =>
  completed.value
    .map((entry) => entry.mediaId)
    .sort((a, b) => a - b)
    .join(','),
)
const metadata = shallowRef<ReadonlyMap<number, StatsMetadata>>(new Map())
const block = ref<HTMLElement | null>(null)
const ready = ref(false)
let observer: IntersectionObserver | null = null
const busy = ref(false)
const failed = ref(false)
const retry = ref(0)
const genre = ref('')
const metric = ref<'share' | 'score'>('share')
const chosenYear = ref(0)

onMounted(() => {
  if (typeof IntersectionObserver === 'undefined' || block.value === null) {
    ready.value = true
    return
  }
  observer = new IntersectionObserver(
    (sections) => {
      if (!sections.some((section) => section.isIntersecting)) return
      ready.value = true
      observer?.disconnect()
    },
    { rootMargin: '220px 0px' },
  )
  observer.observe(block.value)
})

onBeforeUnmount(() => observer?.disconnect())

watch(
  [ready, ids, retry],
  async (_values, _previous, onCleanup) => {
    if (!ready.value) return
    let active = true
    onCleanup(() => {
      active = false
    })
    const wanted = ids.value === '' ? [] : ids.value.split(',').map(Number)
    busy.value = wanted.length > 0
    failed.value = false
    if (!busy.value) {
      metadata.value = new Map()
      return
    }

    try {
      await fillStatsMetadata(
        wanted,
        (found) => {
          metadata.value = new Map(found)
        },
        () => active,
      )
    } catch (error) {
      if (active) failed.value = true
      Logger('WARN', 'Статистика: не удалось загрузить жанры и студии', error)
    } finally {
      if (active) busy.value = false
    }
  },
  { immediate: true },
)

const profiled = computed(
  () => completed.value.filter((entry) => metadata.value.has(entry.mediaId)).length,
)
const ranked = computed(() =>
  ranksFromMetadata(
    metadata.value,
    completed.value.map((entry) => entry.mediaId),
  ),
)
const completedIds = computed(() => new Set(completed.value.map((entry) => entry.mediaId)))
const genreComparisons = computed(() =>
  genreScoreComparisons(props.pairs, metadata.value, completedIds.value),
)
const average = new Intl.NumberFormat('ru', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const difference = new Intl.NumberFormat('ru', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  signDisplay: 'exceptZero',
})
const genreKey = computed(() =>
  ranked.value.genres.some(([key]) => key === genre.value)
    ? genre.value
    : (ranked.value.genres[0]?.[0] ?? ''),
)
const genreLabel = (key: string) => genreWord(key) ?? key
const ticks = [0, 25, 50, 75, 100]
const percent = (value: number) => `${Math.round(value)}%`
const label = (value: number) =>
  metric.value === 'share' ? percent(value) : value.toFixed(1).replace('.', ',')

const trend = computed(() => {
  const years = groups.value
    .filter((group) => group.year > 0)
    .slice()
    .reverse()
  const first = years[0]?.year ?? 0
  const last = years[years.length - 1]?.year ?? 0
  return years.map(({ year, entries }) => {
    const known = entries.filter((entry) => metadata.value.has(entry.mediaId))
    const hasGenre = known.filter((entry) =>
      metadata.value.get(entry.mediaId)?.genres.includes(genreKey.value),
    )
    const scored = hasGenre.map((entry) => entry.score10).filter((value) => value > 0)
    const share = known.length > 0 ? (hasGenre.length / known.length) * 100 : null
    const value = metric.value === 'share' ? share : mean(scored)
    const x = first === last ? 50 : 2 + ((year - first) / (last - first)) * 96
    const y = value === null ? null : 100 - value * (metric.value === 'score' ? 10 : 1)
    return { year, x, y, value, count: hasGenre.length, rated: scored.length, known: known.length }
  })
})

const landmarks = computed(() => trend.value.filter((point) => point.y !== null))
const selected = computed(
  () =>
    landmarks.value.find((point) => point.year === chosenYear.value) ??
    landmarks.value[landmarks.value.length - 1],
)
const yearTicks = computed(() => {
  const points = trend.value
  const stride = Math.max(1, Math.ceil(points.length / 6))
  return points
    .filter((point, index) => {
      const last = points[points.length - 1]
      return point === last || (index % stride === 0 && last && last.x - point.x >= 10)
    })
    .filter((point, index, list) => index === 0 || point.x - (list[index - 1]?.x ?? -100) >= 8)
})

const segments = computed(() => {
  const paths: string[] = []
  let current = ''
  for (const point of trend.value) {
    if (point.y === null) {
      if (current) paths.push(current)
      current = ''
    } else {
      current += `${current ? ' L' : 'M'}${point.x},${point.y}`
    }
  }
  if (current) paths.push(current)
  return paths
})
</script>

<template>
  <div
    ref="block"
    class="am-stat-details am-stat-details__taste"
    :class="{ 'am-stat-details__taste--trend': ranked.genres.length > 0 }"
  >
    <p v-if="completed.length === 0" class="am-stat-details__message">
      В списке пока нет завершённых аниме
    </p>
    <div v-else class="am-stat-details__pair am-stat-details__taste-ranks">
      <section class="am-stat-details__block am-stat-details__genres">
        <h3 class="am-stat-details__heading"><TileMark name="tag" />Жанры</h3>
        <p class="am-stat-details__muted">Среди завершённых аниме</p>
        <div v-flow class="am-stat-details__switch" role="group" aria-label="Статистика по жанрам">
          <button
            type="button"
            class="am-stat-details__option"
            :aria-pressed="genreView === 'counts'"
            @click="genreView = 'counts'"
          >
            По количеству
          </button>
          <button
            type="button"
            class="am-stat-details__option"
            :aria-pressed="genreView === 'compare'"
            @click="genreView = 'compare'"
          >
            Сравнение оценок
          </button>
        </div>
        <template v-if="genreView === 'compare'">
          <div
            v-flow
            class="am-stat-details__switch"
            role="group"
            aria-label="Источник оценок по жанрам"
          >
            <button
              v-for="item in ratingSources"
              :key="item.key"
              v-tip="item.tip"
              class="am-stat-details__option"
              type="button"
              :aria-pressed="source === item.key"
              @click="source = item.key"
            >
              {{ item.title }}
            </button>
          </div>
          <div v-if="genreComparisons.length > 0" class="am-stat-details__table-window">
            <table class="am-stat-details__table" aria-label="Средние оценки по совпавшим тайтлам">
              <thead>
                <tr>
                  <th scope="col">Жанр</th>
                  <th scope="col" aria-label="Сопоставлено тайтлов">Тайтлов</th>
                  <th scope="col">Моя оценка</th>
                  <th scope="col">{{ sourceTitle }}</th>
                  <th scope="col" aria-label="Разница">Δ</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in genreComparisons" :key="row.genre">
                  <th scope="row">{{ genreLabel(row.genre) }}</th>
                  <td>{{ formatNumber(row.count) }}</td>
                  <td>{{ average.format(row.own) }}</td>
                  <td>{{ average.format(row.community) }}</td>
                  <td>{{ difference.format(row.delta) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p v-if="busy || scoresPending" class="am-stat-details__message" role="status">
            Загрузка данных…
          </p>
          <p
            v-else-if="genreComparisons.length === 0 && !scoresFailed && !failed"
            class="am-stat-details__message"
          >
            Нет сопоставленных оценок по жанрам
          </p>
          <p v-if="scoresFailed" class="am-stat-details__message" role="status">
            Не удалось загрузить оценки
            <button type="button" class="am-stat-details__link" @click="emit('retryScores')">
              Повторить
            </button>
          </p>
        </template>
        <ul v-else-if="ranked.genres.length > 0" class="am-stat-details__ranks">
          <li v-for="[key, count] in ranked.genres.slice(0, 8)" :key="key">
            <button
              type="button"
              class="am-stat-details__rank"
              :aria-pressed="genreKey === key"
              @click="genre = key"
            >
              <span>{{ genreLabel(key) }}</span><span
                >{{ formatNumber(count) }} · {{ percent((count / profiled) * 100) }}</span
              >
              <span class="am-stat-details__track" aria-hidden="true"
                ><i :style="{ width: `${(count / profiled) * 100}%` }"
              /></span>
            </button>
          </li>
        </ul>
        <p v-else-if="ready && !busy" class="am-stat-details__message">Нет данных о жанрах</p>
      </section>
      <section class="am-stat-details__block am-stat-details__studios">
        <h3 class="am-stat-details__heading"><TileMark name="studio" />Студии</h3>
        <p class="am-stat-details__muted">Основные студии завершённых аниме</p>
        <ol
          v-if="ranked.studios.length > 0"
          class="am-stat-details__ranks am-stat-details__ranks--studio"
        >
          <li
            v-for="studio in ranked.studios.slice(0, 8)"
            :key="studio.id"
            class="am-stat-details__rank"
          >
            <span>{{ studio.name }}</span><span>{{ formatNumber(studio.count) }}</span>
            <span class="am-stat-details__track" aria-hidden="true"
              ><i :style="{ width: `${(studio.count / (ranked.studios[0]?.count ?? 1)) * 100}%` }"
            /></span>
          </li>
        </ol>
        <p v-else-if="ready && !busy" class="am-stat-details__message">Нет данных о студиях</p>
      </section>
    </div>
    <p
      v-if="ready && completed.length > 0 && (busy || profiled < completed.length)"
      class="am-stat-details__muted"
      role="status"
    >
      Данные для {{ formatNumber(profiled) }} из {{ formatNumber(completed.length) }} тайтлов<span
        v-if="busy"
      >
        · загрузка…</span
      >
    </p>
    <p v-if="failed" class="am-stat-details__message" role="status">
      Не удалось загрузить сведения
      <button type="button" class="am-stat-details__link" @click="retry += 1">Повторить</button>
    </p>

    <section
      v-if="ranked.genres.length > 0"
      class="am-stat-details__block am-stat-details__genre-trend"
    >
      <div class="am-stat-details__head">
        <div>
          <h3 class="am-stat-details__heading"><TileMark name="trend" />Как менялся вкус</h3>
          <p class="am-stat-details__muted">Жанры по году завершения</p>
        </div>
        <div
          v-flow
          class="am-stat-details__switch"
          role="group"
          aria-label="Метрика жанров по годам"
        >
          <button
            type="button"
            class="am-stat-details__option"
            :aria-pressed="metric === 'share'"
            @click="metric = 'share'"
          >
            Доля тайтлов
          </button>
          <button
            type="button"
            class="am-stat-details__option"
            :aria-pressed="metric === 'score'"
            @click="metric = 'score'"
          >
            Средняя оценка
          </button>
        </div>
      </div>
      <div v-if="trend.length > 0" class="am-stat-details__switch" role="group" aria-label="Жанр">
        <button
          v-for="[key] in ranked.genres"
          :key="key"
          type="button"
          class="am-stat-details__option"
          :aria-pressed="genreKey === key"
          @click="genre = key"
        >
          {{ genreLabel(key) }}
        </button>
      </div>
      <div
        v-if="landmarks.length > 0"
        class="am-taste-plot"
        role="group"
        :aria-label="`${genreLabel(genreKey)} по годам завершения`"
      >
        <div class="am-taste-plot__axis" aria-hidden="true">
          <span v-for="tick in ticks" :key="tick" :style="{ bottom: `${tick}%` }">{{
            label(metric === 'share' ? tick : tick / 10)
          }}</span>
        </div>
        <div class="am-taste-plot__grid">
          <span
            v-for="tick in ticks"
            :key="tick"
            class="am-taste-plot__line"
            :style="{ bottom: `${tick}%` }"
            aria-hidden="true"
          />
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <path
              v-for="segment in segments"
              :key="segment"
              :d="segment"
              vector-effect="non-scaling-stroke"
            />
          </svg>
          <button
            v-for="point in landmarks"
            :key="point.year"
            v-tip="`${point.year} · ${label(point.value ?? 0)}`"
            type="button"
            class="am-taste-plot__point"
            :aria-label="`${point.year} · ${label(point.value ?? 0)}`"
            :aria-pressed="selected?.year === point.year"
            :style="{ left: `${point.x}%`, top: `${point.y}%` }"
            @click="chosenYear = point.year"
          />
        </div>
        <div class="am-taste-plot__years" aria-hidden="true">
          <span v-for="point in yearTicks" :key="point.year" :style="{ left: `${point.x}%` }">{{
            point.year
          }}</span>
        </div>
      </div>
      <p v-if="selected" class="am-stat-details__detail" aria-live="polite">
        <strong>{{ genreLabel(genreKey) }} · {{ selected.year }}</strong>
        <span
          >{{ label(selected.value ?? 0) }} ·
          {{
            metric === 'share'
              ? `${formatNumber(selected.count)} из ${formatNumber(selected.known)} тайтлов с метаданными`
              : `${formatNumber(selected.rated)} с оценкой`
          }}</span
        >
      </p>
      <p v-else class="am-stat-details__message">
        {{ trend.length > 0 ? 'Нет оценок по этому жанру' : 'В списке нет дат завершения' }}
      </p>
    </section>
  </div>
</template>

<style scoped>
.am-taste-plot {
  display: grid;
  grid-template: 168px 24px / 46px minmax(0, 1fr);
  margin: 18px 12px 0 0;
  color: var(--am-stats-secondary);
  font-size: var(--am-stats-caption);
  font-variant-numeric: tabular-nums;
}
.am-taste-plot__axis,
.am-taste-plot__grid,
.am-taste-plot__years {
  position: relative;
}
.am-taste-plot__axis span {
  position: absolute;
  right: 7px;
  transform: translateY(50%);
}
.am-taste-plot__years {
  grid-column: 2;
}
.am-taste-plot__years span {
  position: absolute;
  top: 4px;
  transform: translateX(-50%);
}
.am-taste-plot__line {
  position: absolute;
  inset-inline: 0;
  border-top: 1px solid var(--am-line-soft);
  pointer-events: none;
}
.am-taste-plot__grid svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
  pointer-events: none;
  fill: none;
  stroke: var(--am-accent-2);
  stroke-width: 2;
}
.am-taste-plot__point {
  display: grid;
  place-items: center;
  position: absolute;
  width: 19px;
  height: 19px;
  padding: 0;
  transform: translate(-50%, -50%);
  border: 0;
  border-radius: 50%;
  background: none;
  cursor: pointer;
}
.am-taste-plot__point::after {
  content: '';
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--am-accent-2);
  box-shadow: 0 0 0 2px var(--am-bg);
}
.am-taste-plot__point:is(:hover, :focus-visible, [aria-pressed='true']) {
  z-index: 1;
  background: color-mix(in srgb, var(--am-accent-2) 28%, transparent);
}
</style>
