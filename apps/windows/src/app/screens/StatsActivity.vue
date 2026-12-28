<script setup lang="ts">
import { vFlow } from '../../../../../packages/discovery/selection-motion'
import { computed, onMounted, onUnmounted, ref, shallowRef } from 'vue'

import {
  activityYear,
  activityYears,
  watchActivity,
  whenActivityReady,
  type ActivityEvent,
} from '@/core/activity'
import type { SnapshotEntry } from '@/core/snapshot'

import TileMark from '../components/TileMark.vue'
import { monthlyActivity, type ActivityMetric } from './stats-activity'
import { formatNumber } from './stats-count'

const props = defineProps<{ entries: SnapshotEntry[] }>()
const events = shallowRef<ActivityEvent[]>([])
const ready = ref(false)
const metrics = [
  { key: 'completed', title: 'Завершено' },
  { key: 'started', title: 'Начато' },
  { key: 'episodes', title: 'Отмечено серий' },
] as const
const metric = ref<ActivityMetric>('completed')
const selectedKey = ref('')
const shortMonth = new Intl.DateTimeFormat('ru', { month: 'short' })
const longMonth = new Intl.DateTimeFormat('ru', { month: 'long', year: 'numeric' })
const monthLabels = Array.from({ length: 12 }, (_, month) =>
  shortMonth.format(new Date(2000, month, 1)).replace(/\.$/, ''),
)

function refresh() {
  const now = Date.now()
  events.value = activityYears().flatMap((year) =>
    activityYear(now, year).flatMap((day) => day.events),
  )
}

let removeWatcher: (() => void) | undefined
onMounted(() => {
  removeWatcher = watchActivity(refresh)
  void whenActivityReady().then(() => {
    if (!removeWatcher) return
    refresh()
    ready.value = true
  })
})
onUnmounted(() => {
  removeWatcher?.()
  removeWatcher = undefined
})

const activity = computed(() => monthlyActivity(props.entries, events.value))
const rows = computed(() => {
  const years = new Map<number, number[]>()
  for (const month of activity.value) {
    if (month[metric.value] <= 0 && !years.has(month.year)) continue
    const counts = years.get(month.year) ?? Array<number>(12).fill(0)
    counts[month.month - 1] = month[metric.value]
    years.set(month.year, counts)
  }
  return [...years].reverse()
})
const peak = computed(() => Math.max(1, ...rows.value.flatMap(([, counts]) => counts)))
const selected = computed(() =>
  activity.value.find(
    (month) => `${month.year}-${month.month}` === selectedKey.value && month[metric.value] > 0,
  ),
)
const selectedTitle = computed(() => {
  const cell = selected.value
  return cell ? monthTitle(cell.year, cell.month - 1, cell[metric.value]) : ''
})

function monthTitle(year: number, monthIndex: number, count: number) {
  const label = metrics.find((option) => option.key === metric.value)?.title
  return `${longMonth.format(new Date(year, monthIndex, 1))} · ${label}: ${formatNumber(count)}`
}
</script>

<template>
  <section class="am-stat-details__block">
    <div class="am-stat-details__head">
      <h3 class="am-stat-details__heading"><TileMark name="calendar" />Активность по месяцам</h3>
      <div
        v-flow
        class="am-stat-details__switch"
        role="group"
        aria-label="Что показывает карта активности"
      >
        <button
          v-for="option in metrics"
          :key="option.key"
          type="button"
          class="am-stat-details__option"
          :aria-pressed="metric === option.key"
          @click="metric = option.key"
        >
          {{ option.title }}
        </button>
      </div>
    </div>
    <p v-if="metric === 'episodes'" class="am-stat-details__muted">
      По увеличениям прогресса в местном журнале
    </p>
    <div
      v-if="rows.length > 0"
      class="am-activity-map__scroll am-stat-details__table-window"
      role="region"
      aria-label="Карта активности по годам и месяцам"
      tabindex="0"
    >
      <table class="am-activity-map">
        <thead>
          <tr>
            <th scope="col">Год</th>
            <th v-for="month in monthLabels" :key="month" scope="col">{{ month }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="[year, counts] in rows" :key="year">
            <th scope="row">{{ year }}</th>
            <td v-for="(count, index) in counts" :key="index">
              <button
                v-if="count > 0"
                v-tip="monthTitle(year, index, count)"
                class="am-activity-map__cell"
                type="button"
                :aria-label="monthTitle(year, index, count)"
                :aria-pressed="selectedKey === `${year}-${index + 1}`"
                :style="{ '--am-activity-heat': `${Math.round(20 + (count / peak) * 63)}%` }"
                @click="selectedKey = `${year}-${index + 1}`"
              />
              <span v-else class="am-activity-map__cell" aria-label="Нет записей" />
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-else class="am-stat-details__message" role="status">
      {{ metric === 'episodes' && !ready ? 'Читаем журнал…' : 'Нет записей за этот период' }}
    </p>
    <p v-if="selectedTitle" class="am-stat-details__detail" aria-live="polite">
      {{ selectedTitle }}
    </p>
  </section>
</template>

<style scoped>
.am-activity-map__scroll {
  max-block-size: 290px;
}

.am-activity-map {
  width: 100%;
  min-width: 470px;
  table-layout: fixed;
  border-spacing: 4px;
  color: var(--am-stats-secondary);
  font-size: var(--am-stats-caption);
  text-align: center;
  font-variant-numeric: tabular-nums;
}

.am-activity-map th:first-child {
  width: 4ch;
  text-align: start;
  color: var(--am-text);
}

.am-activity-map__cell {
  display: block;
  width: 100%;
  height: 23px;
  padding: 0;
  border: 1px solid var(--am-line-soft);
  border-radius: 4px;
  background: color-mix(
    in srgb,
    var(--am-stats-mark) var(--am-activity-heat, 0%),
    var(--am-fill-1)
  );
}

button.am-activity-map__cell {
  cursor: pointer;
}

button.am-activity-map__cell:is(:hover, [aria-pressed='true']) {
  border-color: var(--am-text);
}
</style>
