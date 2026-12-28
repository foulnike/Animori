<script setup lang="ts">
import { vFlow } from '../../../../../packages/discovery/selection-motion'
import { computed, ref, watch } from 'vue'

import type { SnapshotEntry } from '@/core/snapshot'

import StatsPlot from '../components/StatsPlot.vue'
import TileMark from '../components/TileMark.vue'
import { navigate } from '../router'
import { formatNumber, type StatsSummary } from './stats-count'
import {
  entryTitle,
  mean,
  scoreDeltaBands,
  scoreMoments,
  type ScoreComparison,
} from './stats-insights'
import { ratingSources, type RatingSource } from './stats-scores'

const props = defineProps<{
  entries: SnapshotEntry[]
  summary: StatsSummary
  plot: InstanceType<typeof StatsPlot>['$props']
  russianNames: ReadonlyMap<number, string>
  pairs: ScoreComparison[]
  sourceTitle: string
  pending: boolean
  failed: boolean
}>()
const source = defineModel<RatingSource>('source', { required: true })
const emit = defineEmits<{ retry: [] }>()

const pickedScore = ref(0)
const pickedGroup = ref('')
const compareView = ref<'scatter' | 'delta'>('scatter')
const direction = ref<'above' | 'below'>('above')
const moments = computed(() => scoreMoments(props.entries))
const scoreEntries = computed(() => {
  if (pickedScore.value <= 0) return []
  return props.entries
    .filter(
      (entry) => entry.score10 > 0 && Math.min(10, Math.round(entry.score10)) === pickedScore.value,
    )
    .map((entry) => ({
      id: entry.mediaId,
      title: entryTitle(entry, props.russianNames),
      score: entry.score10,
    }))
    .sort((a, b) => b.score - a.score || a.title.localeCompare(b.title, 'ru'))
})

watch(source, () => {
  pickedGroup.value = ''
})

interface Point {
  key: string
  x: number
  y: number
  rows: ScoreComparison[]
}

const ceiling = 10.25
const ticks = [1, 4, 7, 10]
function position(value: number): number {
  return (value / ceiling) * 100
}

const points = computed(() => {
  const groups = new Map<string, Point>()
  for (const row of props.pairs) {
    const bucket = Math.round(row.community * 4) / 4
    const key = `${bucket}:${row.own}`
    let group = groups.get(key)
    if (!group) {
      group = { key, x: position(bucket), y: 100 - position(row.own), rows: [] }
      groups.set(key, group)
    }
    group.rows.push(row)
  }
  return [...groups.values()]
})

const selected = computed(() => points.value.find((point) => point.key === pickedGroup.value))
const meanDelta = computed(() => mean(props.pairs.map((pair) => pair.delta)))
const deltaLabels = ['≤ −1,5', '−1,49…−0,5', '−0,49…+0,49', '+0,5…+1,49', '≥ +1,5']
const deltaCounts = computed(() => scoreDeltaBands(props.pairs))
const differences = computed(() => {
  const sign = direction.value === 'above' ? 1 : -1
  return props.pairs
    .filter((pair) => Math.round(sign * pair.delta * 100) > 0)
    .sort((a, b) => sign * (b.delta - a.delta) || a.title.localeCompare(b.title, 'ru'))
    .slice(0, 5)
})
const gems = computed(() =>
  props.pairs
    .filter((pair) => pair.own >= 9 && pair.community < 7.3)
    .sort((a, b) => b.own - a.own || b.delta - a.delta)
    .slice(0, 5),
)
const sections = computed(() => [
  { key: 'differences', title: 'Расхождения', icon: 'compare' as const, rows: differences.value },
  { key: 'gems', title: 'Скрытые жемчужины', icon: 'gem' as const, rows: gems.value },
])

function decimal(value: number | null, digits = 2): string {
  return value === null ? '—' : value.toFixed(digits).replace('.', ',')
}

function signed(delta: number): string {
  const rounded = Math.round(Math.abs(delta) * 100) / 100
  return `${rounded === 0 ? '' : delta < 0 ? '−' : '+'}${decimal(rounded)}`
}

function pointLabel(point: Point): string {
  const row = point.rows[0]
  if (!row) return ''
  return point.rows.length === 1
    ? `${row.title} · ${decimal(row.own)} / ${decimal(row.community)}`
    : `${formatNumber(point.rows.length)} тайтлов · моя оценка ${decimal(row.own)}`
}

function openTitle(id: number): void {
  navigate('media', { id: String(id) })
}

const metrics = computed<
  Array<{
    title: string
    icon: InstanceType<typeof TileMark>['$props']['name']
    value: string
    detail?: string
    fraction?: number
  }>
>(() => {
  const { median, deviation, repeats } = moments.value
  const { rated, titles, meanScore } = props.summary
  const share = (count: number) => (titles > 0 ? `${Math.round((count / titles) * 100)}%` : '—')
  return [
    { title: 'Средняя оценка', icon: 'star', value: decimal(rated > 0 ? meanScore : null) },
    { title: 'Медиана', icon: 'median', value: decimal(median) },
    {
      title: 'Разброс',
      icon: 'scatter',
      value: deviation === null ? '—' : `±${decimal(deviation)}`,
      detail: 'Стандартное отклонение',
    },
    {
      title: 'Оценено',
      icon: 'check',
      value: share(rated),
      fraction: titles > 0 ? rated / titles : 0,
      detail: `${formatNumber(rated)} из ${formatNumber(titles)} · без оценки ${formatNumber(titles - rated)}`,
    },
    {
      title: 'Пересмотрено',
      icon: 'repeat',
      value: share(repeats),
      fraction: titles > 0 ? repeats / titles : 0,
      detail: `${formatNumber(repeats)} из ${formatNumber(titles)}`,
    },
  ]
})
</script>

<template>
  <div class="am-stat-details">
    <dl class="am-stats__overview am-stats__overview--ratings" aria-label="Сводка оценок">
      <div v-for="metric in metrics" :key="metric.title" class="am-stats__metric">
        <dt class="am-stats__name"><TileMark :name="metric.icon" />{{ metric.title }}</dt>
        <dd class="am-stats__value">{{ metric.value }}</dd>
        <dd v-if="metric.detail" class="am-stats__sub">{{ metric.detail }}</dd>
        <dd
          v-if="metric.fraction !== undefined"
          class="am-stat-details__metric-meter"
          aria-hidden="true"
        >
          <i :style="{ width: `${metric.fraction * 100}%` }" />
        </dd>
      </div>
    </dl>

    <div class="am-stat-details__pair">
      <div v-for="result in sections" :key="result.key" class="am-stat-details__column">
        <section v-if="result.key === 'differences'" class="am-stat-details__block">
          <h3 class="am-stat-details__heading"><TileMark name="chart" />Шкала оценок</h3>
          <p class="am-stat-details__muted">Число записей с каждой оценкой</p>
          <StatsPlot
            v-if="summary.rated > 0"
            v-bind="plot"
            compact
            tone="sakura"
            :selected="pickedScore"
            @pick="pickedScore = pickedScore === $event ? 0 : $event"
          />
          <dl v-if="summary.rated > 0" class="am-stat-details__year-metrics">
            <div>
              <dt v-tip="'25-й и 75-й процентили'">Средние 50% оценок</dt>
              <dd>
                {{ decimal(moments.lowerQuartile, 1) }}–{{ decimal(moments.upperQuartile, 1) }}
              </dd>
            </div>
            <div v-if="moments.completions > 0">
              <dt>Завершено с оценкой</dt>
              <dd>{{ Math.round((moments.ratedCompletions / moments.completions) * 100) }}%</dd>
            </div>
          </dl>
          <p v-else class="am-stat-details__message">В списке пока нет оценок</p>
          <p
            v-if="pickedScore > 0 && summary.rated > 0"
            class="am-stat-details__detail"
            aria-live="polite"
          >
            <strong>{{ pickedScore }} из 10</strong>
            <span
              >{{ formatNumber(summary.scores[pickedScore - 1]?.count ?? 0) }} из
              {{ formatNumber(summary.rated) }} оценок</span
            >
          </p>
          <div
            v-if="scoreEntries.length > 0"
            :key="pickedScore"
            class="am-stat-details__timeline-window"
            role="region"
            :aria-label="`Тайтлы в группе оценки ${pickedScore}`"
            tabindex="0"
          >
            <ul class="am-stat-details__rows">
              <li v-for="entry in scoreEntries" :key="entry.id">
                <button class="am-stat-details__link" type="button" @click="openTitle(entry.id)">
                  {{ entry.title }}
                </button>
                <strong class="am-stat-details__score">{{ decimal(entry.score, 1) }}</strong>
              </li>
            </ul>
          </div>
        </section>

        <section v-else class="am-stat-details__block">
          <h3 class="am-stat-details__heading">
            <TileMark name="scatter" />Мои оценки и оценки зрителей
          </h3>
          <div v-flow class="am-stat-details__switch" role="group" aria-label="Источник рейтинга">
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
          <template v-if="points.length > 0">
            <div
              v-flow
              class="am-stat-details__switch"
              role="group"
              aria-label="График сравнения оценок"
            >
              <button
                type="button"
                class="am-stat-details__option"
                :aria-pressed="compareView === 'scatter'"
                @click="compareView = 'scatter'"
              >
                По тайтлам
              </button>
              <button
                type="button"
                class="am-stat-details__option"
                :aria-pressed="compareView === 'delta'"
                @click="compareView = 'delta'"
              >
                Распределение разницы
              </button>
            </div>
            <div
              v-if="compareView === 'scatter'"
              class="am-comparison"
              role="group"
              :aria-label="`Личные оценки по вертикали и рейтинг ${sourceTitle} по горизонтали`"
            >
              <span class="am-comparison__y-title">Моя оценка</span>
              <div class="am-comparison__axis-y" aria-hidden="true">
                <span v-for="tick in ticks" :key="tick" :style="{ bottom: `${position(tick)}%` }">{{
                  tick
                }}</span>
              </div>
              <div class="am-comparison__plot">
                <span
                  v-for="tick in ticks"
                  :key="tick"
                  class="am-comparison__grid"
                  :style="{ bottom: `${position(tick)}%` }"
                />
                <span
                  v-for="tick in ticks"
                  :key="`x${tick}`"
                  class="am-comparison__grid am-comparison__grid--vertical"
                  :style="{ left: `${position(tick)}%` }"
                />
                <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                  <line x1="0" y1="100" x2="100" y2="0" vector-effect="non-scaling-stroke" />
                </svg>
                <button
                  v-for="point in points"
                  :key="point.key"
                  v-tip="pointLabel(point)"
                  type="button"
                  class="am-comparison__point"
                  :aria-label="pointLabel(point)"
                  :aria-pressed="point.key === pickedGroup"
                  :style="{
                    left: `${point.x}%`,
                    top: `${point.y}%`,
                    '--am-point-size': `${Math.min(11, 5 + point.rows.length)}px`,
                  }"
                  @click="pickedGroup = pickedGroup === point.key ? '' : point.key"
                />
              </div>
              <div class="am-comparison__axis-x" aria-hidden="true">
                <span v-for="tick in ticks" :key="tick" :style="{ left: `${position(tick)}%` }">{{
                  tick
                }}</span>
              </div>
              <span class="am-comparison__x-title">{{ sourceTitle }}</span>
            </div>
            <template v-else>
              <p class="am-stat-details__muted">Моя оценка минус рейтинг {{ sourceTitle }}</p>
              <ul class="am-stat-details__ranks" aria-label="Число тайтлов по величине разницы">
                <li
                  v-for="(label, index) in deltaLabels"
                  :key="label"
                  class="am-stat-details__rank"
                >
                  <span>{{ label }}</span>
                  <span>{{ formatNumber(deltaCounts[index] ?? 0) }}</span>
                  <span class="am-stat-details__track" aria-hidden="true">
                    <i :style="{ width: `${((deltaCounts[index] ?? 0) / pairs.length) * 100}%` }" />
                  </span>
                </li>
              </ul>
            </template>
            <ul
              v-if="compareView === 'scatter' && selected"
              class="am-stat-details__rows am-comparison__selection"
              aria-label="Тайтлы выбранной точки"
            >
              <li v-for="pair in selected.rows" :key="pair.id">
                <button class="am-stat-details__link" type="button" @click="openTitle(pair.id)">
                  {{ pair.title }}
                </button>
                <span>{{ decimal(pair.own) }} / {{ decimal(pair.community) }}</span>
              </li>
            </ul>
            <p v-else class="am-stat-details__detail" aria-live="polite">
              <strong>{{ meanDelta === null ? '—' : signed(meanDelta) }}</strong><span
                >средняя разница</span
              >
            </p>
          </template>
          <p v-if="pending || points.length > 0" class="am-stat-details__muted" role="status">
            {{ formatNumber(pairs.length) }} из {{ formatNumber(summary.rated) }} оценок
            сопоставлено<span v-if="pending"> · загрузка…</span>
          </p>
          <p v-else-if="!failed" class="am-stat-details__message">
            {{ summary.rated > 0 ? 'Нет общих оценок' : 'В списке пока нет оценок' }}
          </p>
          <p v-if="failed" class="am-stat-details__message" role="status">
            Не удалось загрузить оценки
            <button type="button" class="am-stat-details__link" @click="emit('retry')">
              Повторить
            </button>
          </p>
        </section>
        <section v-if="pairs.length > 0" class="am-stat-details__block">
          <h3 class="am-stat-details__heading">
            <TileMark :name="result.icon" />{{ result.title }}
          </h3>
          <div
            v-flow
            v-if="result.key === 'differences'"
            class="am-stat-details__switch"
            role="group"
            aria-label="Направление расхождения"
          >
            <button
              type="button"
              class="am-stat-details__option"
              :aria-pressed="direction === 'above'"
              @click="direction = 'above'"
            >
              Выше рейтинга
            </button>
            <button
              type="button"
              class="am-stat-details__option"
              :aria-pressed="direction === 'below'"
              @click="direction = 'below'"
            >
              Ниже рейтинга
            </button>
          </div>
          <p v-else class="am-stat-details__muted">
            Моя оценка от 9 · рейтинг {{ sourceTitle }} ниже 7,3
          </p>
          <div v-if="result.rows.length > 0" class="am-stat-details__table-window">
            <table class="am-stat-details__table">
              <thead>
                <tr>
                  <th scope="col">Аниме</th>
                  <th scope="col">Моя оценка</th>
                  <th scope="col">{{ sourceTitle }}</th>
                  <th scope="col" aria-label="Разница">Δ</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="pair in result.rows" :key="pair.id">
                  <th scope="row">
                    <button class="am-stat-details__link" type="button" @click="openTitle(pair.id)">
                      {{ pair.title }}
                    </button>
                  </th>
                  <td>{{ decimal(pair.own) }}</td>
                  <td>{{ decimal(pair.community) }}</td>
                  <td
                    :class="pair.delta > 0 ? 'am-comparison__positive' : 'am-comparison__negative'"
                  >
                    {{ signed(pair.delta) }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <p v-else class="am-stat-details__message">Нет тайтлов с такими оценками</p>
        </section>
      </div>
    </div>
  </div>
</template>

<style scoped>
.am-comparison {
  display: grid;
  grid-template: auto 148px 22px auto / 32px minmax(0, 1fr);
  margin: 8px 8px 8px 0;
  color: var(--am-stats-secondary);
  font-variant-numeric: tabular-nums;
  font-size: var(--am-stats-caption);
}
.am-comparison__y-title {
  grid-column: 2;
  padding-bottom: 8px;
}
.am-comparison__x-title {
  grid-column: 2;
  text-align: center;
}
.am-comparison__axis-y,
.am-comparison__axis-x,
.am-comparison__plot {
  position: relative;
}
.am-comparison__axis-y span {
  position: absolute;
  right: 7px;
  transform: translateY(50%);
}
.am-comparison__axis-x {
  grid-column: 2;
}
.am-comparison__axis-x span {
  position: absolute;
  transform: translateX(-50%);
}
.am-comparison__plot {
  border-inline-start: 1px solid var(--am-line);
  border-block-end: 1px solid var(--am-line);
}
.am-comparison__plot svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  stroke: var(--am-faint);
  stroke-dasharray: 4 5;
  pointer-events: none;
}
.am-comparison__grid {
  position: absolute;
  inset-inline: 0;
  border-top: 1px solid var(--am-line-soft);
  pointer-events: none;
}
.am-comparison__grid--vertical {
  inset: 0 auto 0;
  border-top: 0;
  border-left: 1px solid var(--am-line-soft);
}
.am-comparison__point {
  position: absolute;
  display: grid;
  place-items: center;
  width: 14px;
  height: 14px;
  padding: 0;
  background: none;
  border: 0;
  border-radius: 50%;
  transform: translate(-50%, -50%);
  cursor: pointer;
}
.am-comparison__point::after {
  content: '';
  width: var(--am-point-size);
  height: var(--am-point-size);
  border-radius: 50%;
  background: var(--am-accent);
  opacity: 0.7;
}
.am-comparison__point:is(:hover, :focus-visible, [aria-pressed='true']) {
  z-index: 1;
  background: var(--am-accent-soft);
}
.am-comparison__point:is(:hover, :focus-visible, [aria-pressed='true'])::after {
  opacity: 1;
}
.am-comparison__positive {
  color: var(--am-good);
}
.am-comparison__negative {
  color: var(--am-bad);
}
.am-comparison__selection {
  max-height: 120px;
  overflow-y: auto;
}
</style>
