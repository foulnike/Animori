<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'

import { activityYear, activityYears, whenActivityReady, watchActivity } from '@/core/activity'
import type { SnapshotEntry } from '@/core/snapshot'
import { Logger } from '@/utils/logger'

import ActionDialog from '../components/ActionDialog.vue'
import TileMark from '../components/TileMark.vue'
import { saveReportFile } from '../save-file'
import { formatReportDate } from './report-heading'
import { monthlyActivity, type ActivityMonth } from './stats-activity'
import type { StatsSummary } from './stats-count'
import { fillStatsMetadata, type StatsMetadata } from './stats-data'
import { completedGroups, type ScoreComparison } from './stats-insights'
import { reportHtml, reportMarkup } from './stats-report-html'
import { encodeImage, reportCard, reportPdf } from './stats-report-image'
import {
  buildStatsReport,
  reportSections,
  type ReportFormat,
  type SectionKey,
} from './stats-report'

const props = defineProps<{
  open: boolean
  summary: StatsSummary
  entries: SnapshotEntry[]
  names: ReadonlyMap<number, string>
  pairs: ScoreComparison[]
  source: string
  scoresPending: boolean
  scoresFailed: boolean
  formatScope: 'watched' | 'all'
}>()
const emit = defineEmits<{ close: [] }>()
const sections = Object.entries(reportSections) as [SectionKey, string][]
const included = ref<SectionKey[]>(sections.map(([key]) => key))
const formats: readonly ReportFormat[] = ['png', 'pdf', 'html']
const format = ref<ReportFormat>('png')
const card = ref(true)
const nickname = ref('')
const saving = ref(false)
const saved = ref(false)
const error = ref('')
const metadata = shallowRef<ReadonlyMap<number, StatsMetadata>>(new Map())
const metadataBusy = ref(false)
const metadataFailed = ref(false)
const activity = shallowRef<ActivityMonth[]>([])
const activityBusy = ref(false)
const activityFailed = ref(false)
const expanded = computed(() => !card.value)
const wantsMetadata = computed(() => props.open && (card.value || included.value.includes('taste')))
const wantsActivity = computed(
  () => props.open && expanded.value && included.value.includes('chronology'),
)
const wantsScores = computed(
  () => expanded.value && (included.value.includes('ratings') || included.value.includes('taste')),
)
const metadataIds = computed(() =>
  wantsMetadata.value
    ? completedGroups(props.entries)
        .flatMap(({ entries }) => entries.map(({ mediaId }) => mediaId))
        .sort((a, b) => a - b)
        .join(',')
    : '',
)

watch(
  [wantsMetadata, metadataIds],
  async ([needed, ids], _before, onCleanup) => {
    metadataBusy.value = false
    metadataFailed.value = false
    if (!needed || !ids) {
      metadata.value = new Map()
      return
    }
    let active = true
    onCleanup(() => {
      active = false
    })
    metadataBusy.value = true
    try {
      await fillStatsMetadata(
        ids.split(',').map(Number),
        (map) => {
          metadata.value = new Map(map)
        },
        () => active,
      )
    } catch (reason) {
      if (active) metadataFailed.value = true
      Logger('WARN', 'Экспорт статистики: не удалось загрузить жанры и студии', reason)
    } finally {
      if (active) metadataBusy.value = false
    }
  },
  { immediate: true },
)

watch([wantsActivity, () => props.entries], async ([needed, entries], _before, onCleanup) => {
  activityBusy.value = false
  activityFailed.value = false
  if (!needed) return
  let active = true
  let stop: (() => void) | undefined
  onCleanup(() => {
    active = false
    stop?.()
  })
  function refresh() {
    const now = Date.now()
    activity.value = monthlyActivity(
      entries,
      activityYears().flatMap((year) => activityYear(now, year).flatMap((day) => day.events)),
    )
  }
  activityBusy.value = true
  try {
    await whenActivityReady()
    if (!active) return
    refresh()
    stop = watchActivity(refresh)
  } catch (reason) {
    if (active) {
      activity.value = monthlyActivity(entries, [])
      activityFailed.value = true
    }
    Logger('WARN', 'Экспорт статистики: не удалось загрузить активность', reason)
  } finally {
    if (active) activityBusy.value = false
  }
})

const report = computed(() =>
  buildStatsReport({
    summary: props.summary,
    entries: props.entries,
    names: props.names,
    metadata: wantsMetadata.value ? metadata.value : new Map(),
    pairs: wantsScores.value ? props.pairs : [],
    source: props.source,
    activity: wantsActivity.value ? activity.value : [],
    formatScope: props.formatScope,
    card: card.value,
    nickname: nickname.value,
    sections: included.value,
    date: formatReportDate(),
  }),
)
const imageReport = computed(() =>
  props.open && card.value && format.value !== 'html' ? report.value : null,
)
const image = ref('')
watch(imageReport, async (current, _previous, onCleanup) => {
  if (!current) {
    image.value = ''
    return
  }
  let active = true
  onCleanup(() => {
    active = false
  })
  try {
    const canvas = await reportCard(current)
    if (active) image.value = canvas.toDataURL('image/jpeg', 0.92)
  } catch (reason) {
    if (active) image.value = ''
    Logger('WARN', 'Не удалось подготовить предпросмотр карточки', reason)
  }
})
const markup = computed(() => (props.open && !image.value ? reportMarkup(report.value) : ''))
const loading = computed(
  () => metadataBusy.value || activityBusy.value || (wantsScores.value && props.scoresPending),
)
const incomplete = computed(
  () => metadataFailed.value || activityFailed.value || (wantsScores.value && props.scoresFailed),
)
const disabled = computed(() => saving.value || (expanded.value && included.value.length === 0))

function chooseReport(asCard: boolean) {
  card.value = asCard
  if (!asCard && format.value === 'png') format.value = 'pdf'
}

watch([() => props.open, nickname, card, format, included], () => {
  saved.value = false
  error.value = ''
})

function close() {
  if (!saving.value) emit('close')
}

async function save() {
  if (disabled.value) return
  const type = format.value
  const current = report.value
  const name = `animori-${current.card ? 'stats-card' : 'stats-report'}.${type}`
  saving.value = true
  saved.value = false
  error.value = ''
  try {
    let file: Blob
    if (type === 'png') file = await encodeImage(await reportCard(current), 'image/png')
    else if (type === 'pdf') file = await reportPdf(current)
    else file = reportHtml(current)
    saved.value = await saveReportFile(name, file)
  } catch (reason) {
    error.value =
      typeof reason === 'string'
        ? reason
        : reason instanceof Error
          ? reason.message
          : 'Не удалось сохранить статистику'
    Logger('WARN', 'Не удалось сохранить статистику', reason)
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <ActionDialog title="Экспорт статистики" wide :open="open" @close="close">
    <div class="am-stats-export">
      <div class="am-stats-export__options">
        <fieldset :disabled="saving">
          <legend>Вид отчёта</legend>
          <div class="am-stats-export__buttons">
            <button
              type="button"
              class="am-btn"
              :aria-pressed="card"
              data-initial-focus
              @click="chooseReport(true)"
            >
              Карточка
            </button>
            <button
              type="button"
              class="am-btn"
              :aria-pressed="expanded"
              @click="chooseReport(false)"
            >
              Полный отчёт
            </button>
          </div>
        </fieldset>
        <fieldset :disabled="saving">
          <legend>Формат файла</legend>
          <div class="am-stats-export__buttons">
            <button
              v-for="item in formats"
              :key="item"
              type="button"
              class="am-btn"
              :aria-pressed="format === item"
              :disabled="expanded && item === 'png'"
              @click="format = item"
            >
              {{ item.toUpperCase() }}
            </button>
          </div>
        </fieldset>
        <label class="am-stats-export__name">
          Никнейм <span>Необязательно</span>
          <input
            v-model="nickname"
            class="am-input"
            type="text"
            maxlength="60"
            autocomplete="off"
            :disabled="saving"
          />
        </label>
      </div>

      <fieldset v-if="expanded" :disabled="saving">
        <legend>Разделы</legend>
        <div class="am-stats-export__sections">
          <label v-for="[key, label] in sections" :key="key">
            <input v-model="included" type="checkbox" :value="key" />
            {{ label }}
          </label>
        </div>
      </fieldset>

      <p v-if="loading || incomplete" class="am-stats-export__status" role="status">
        {{
          loading
            ? 'Догружаем данные. Можно сохранить текущий отчёт.'
            : 'Часть данных недоступна. В отчёт войдут загруженные данные.'
        }}
      </p>
      <div class="am-stats-export__preview" aria-label="Предпросмотр" tabindex="0">
        <img v-if="image" :src="image" alt="Карточка статистики" />
        <p v-else-if="expanded && !included.length" class="am-stats-export__empty">
          Для экспорта нужен хотя бы один раздел.
        </p>
        <!-- reportMarkup escapes every caption and title before interpolation. -->
        <div v-else v-html="markup"></div>
      </div>
      <p v-if="error" class="am-stats-export__error" role="alert">{{ error }}</p>
      <p v-else-if="saved" class="am-stats-export__status" role="status">Файл сохранён.</p>
    </div>

    <template #actions>
      <button class="am-btn am-btn--ghost" type="button" :disabled="saving" @click="close">
        Закрыть
      </button>
      <button
        class="am-btn am-btn--soft am-stats-export__save"
        type="button"
        :disabled="disabled"
        @click="save"
      >
        <span v-if="saving" class="am-stats-export__spinner" aria-hidden="true"></span>
        <TileMark v-else name="download" />
        {{ saving ? 'Подготовка…' : 'Сохранить' }}
      </button>
    </template>
  </ActionDialog>
</template>

<style src="./report-heading.css"></style>
<style src="./stats-report.css"></style>

<style scoped>
.am-stats-export {
  display: grid;
  gap: 14px;
}

.am-stats-export__options {
  display: flex;
  flex-wrap: wrap;
  gap: 12px 20px;
  align-items: start;
}

.am-stats-export fieldset {
  margin: 0;
  border: 0;
  padding: 0;
  min-width: 0;
}

.am-stats-export legend,
.am-stats-export__name {
  font-size: 13px;
  font-weight: 650;
  color: var(--am-text);
}

.am-stats-export legend {
  margin-bottom: 5px;
}

.am-stats-export__buttons,
.am-stats-export__sections {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.am-stats-export__buttons button {
  min-height: 36px;
  padding: 0 11px;
  border-radius: 6px;
}

.am-stats-export__buttons button[aria-pressed='true'] {
  color: var(--am-text);
  border-color: var(--am-accent);
  background: color-mix(in srgb, var(--am-accent) 15%, var(--am-panel));
}

.am-stats-export__name {
  display: block;
  flex: 1 1 175px;
}

.am-stats-export__name span {
  margin-left: 4px;
  font-weight: 400;
  color: var(--am-dim);
}

.am-stats-export__name input {
  display: block;
  margin-top: 5px;
  width: 100%;
  min-height: 36px;
  border-radius: 6px;
}

.am-stats-export__sections {
  gap: 8px 14px;
}

.am-stats-export__sections label {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 13px;
}

.am-stats-export__sections input {
  accent-color: var(--am-accent);
}

.am-stats-export__preview {
  overflow: auto;
  max-height: 48dvh;
  min-height: 80px;
  border: 1px solid var(--am-line);
  border-radius: 6px;
  background: #0e121f;
}

.am-stats-export__preview img {
  display: block;
  width: 100%;
  max-height: 46dvh;
  object-fit: contain;
}

.am-stats-export__empty {
  padding: 16px;
  color: #b7c5e1;
}

.am-stats-export__status,
.am-stats-export__error {
  margin: 0;
  font-size: 13px;
}

.am-stats-export__error {
  color: var(--am-danger, #ee777d);
}

.am-stats-export__save {
  display: inline-flex;
  align-items: center;
  gap: 7px;
}

.am-stats-export__spinner {
  width: 14px;
  height: 14px;
  border: 2px solid currentColor;
  border-right-color: transparent;
  border-radius: 50%;
  animation: am-stats-export-spin 0.8s linear infinite;
}

@keyframes am-stats-export-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .am-stats-export__spinner {
    animation: none;
  }
}
</style>
