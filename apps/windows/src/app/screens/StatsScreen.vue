<script setup lang="ts">
import { vFlow } from '../../../../../packages/discovery/selection-motion'
// Вкладка «Статистика»: сводка по своему списку и графики. Числа считает stats-count.ts по памяти коллекции —
// ни запроса, ни ожидания. Чего нет в памяти, экран ведёт добором по складу обликов.
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'

import { niceTicks } from '../charts'

import { eachEntry, initCollection, watchCollection } from '@/core/collection'
import { filterEntries } from '@/core/collection-view'
import { hydrateLooks, lookKnown, warmLooks } from '@/core/media-looks'
import { peekRussianName, prefetchRussianNames, warmRussianNames } from '@/core/media-title'
import type { SnapshotEntry } from '@/core/snapshot'
import { Logger } from '@/utils/logger'

import EmptyMark from '../components/EmptyMark.vue'
import PickBox from '../components/PickBox.vue'
import StatsPlot from '../components/StatsPlot.vue'
import TileMark from '../components/TileMark.vue'
import { navigate } from '../router'
import StatsActivity from './StatsActivity.vue'
import StatsExportDialog from './StatsExportDialog.vue'
import StatsRatings from './StatsRatings.vue'
import StatsTaste from './StatsTaste.vue'

import {
  arcDash,
  arcShift,
  buildStats,
  emptyStats,
  formatNumber,
  looklessIds,
  RING_TURN,
  sectorPath,
  STATS_VIEW,
  type StatsSummary,
} from './stats-count'
import { completedGroups, entryTitle } from './stats-insights'
import { useStatsScores } from './stats-scores'

/** Сколько плиток-заглушек показать, пока снимок поднимается с диска: столько же, сколько настоящих. */
const HOLD_TILES = 4

/** Что показывает кольцо по видам: просмотренное или весь список. */
type FormatScope = 'watched' | 'all'

const FORMAT_SCOPES: ReadonlyArray<{ key: FormatScope; title: string; tip: string }> = [
  { key: 'watched', title: 'Просмотренное', tip: 'Виды просмотренных аниме' },
  { key: 'all', title: 'Весь список', tip: 'Виды всего списка, включая планы' },
]

/** Сколько тайтлов спрашиваем у сети за раз: столько же везёт одна страница обликов. */
const LOOK_CHUNK = 50

/** Вкладки метрики гистограммы «Год просмотра». */
type YearMetric = 'titles' | 'hours' | 'score'

interface YearTabChoice {
  key: YearMetric
  title: string
}

const YEAR_TABS: YearTabChoice[] = [
  { key: 'titles', title: 'Просмотрено аниме' },
  { key: 'hours', title: 'Просмотрено часов' },
  { key: 'score', title: 'Средняя оценка' },
]

/**
 * Метрики у двух гистограмм свои: оси у них разные, и общий переключатель дёргал бы чужой ряд за спиной человека. Смотрит он «Год просмотра», «Год выпуска» живёт по своей надписи.
 */
const viewMetric = ref<YearMetric>('titles')
const releaseMetric = ref<YearMetric>('titles')
const releaseGrouping = ref<'year' | 'decade'>('year')

/** Короткие названия месяцев: в подписи под столбиком помещается только такое. */
const MONTH_NAMES = [
  'янв',
  'фев',
  'мар',
  'апр',
  'май',
  'июн',
  'июл',
  'авг',
  'сен',
  'окт',
  'ноя',
  'дек',
]

/** Идёт ли подъём снимка. До него чисел нет вовсе, и показывать нули значило бы врать. */
const busy = ref(true)
const exportOpen = ref(false)

const stats = ref<StatsSummary>(emptyStats())
const entries = shallowRef<SnapshotEntry[]>([])

function rebuild(): void {
  stats.value = buildStats()
  entries.value = [...filterEntries(STATS_VIEW)]
}

/** Цвет дуги и точки легенды: закладка называет класс, а цвета живут в теме. */
function sliceClass(key: string): string {
  return `am-stats__arc--${key.toLowerCase()}`
}

/** Проценты для легенды: целые — дробные спорили бы с числами рядом. */
function percent(share: number): string {
  return `${Math.round(share * 100)}%`
}

/** Оценка одним знаком: «7,5» читается, «7.500000000001» — нет. */
function scoreText(value: number): string {
  return value > 0 ? value.toFixed(1).replace('.', ',') : '—'
}

/** Дни одним знаком с запятой: тот же вид, что у прочих дробных чисел экрана. */
function decimalText(value: number): string {
  return value.toFixed(1).replace('.', ',')
}

/** Подсказка сектора и строки легенды: кто это и сколько. Без названия кольцо не читается. */
function sliceTip(slice: { title: string; count: number; share: number }): string {
  return `${slice.title}: ${formatNumber(slice.count)} · ${percent(slice.share)}`
}

/** В легенде статусы идут по размеру доли, а порядок секторов кольца остаётся прежним. */
const statusLegend = computed(() => [...stats.value.statuses].sort((a, b) => b.count - a.count))

/** Кольцо по видам живёт по выбранной вкладке: своя доля и свой знаменатель у каждой. */
const formatSlices = computed(() =>
  formatScope.value === 'watched' ? stats.value.formatsWatched : stats.value.formats,
)
/** Какая вкладка кольца по видам выбрана: выбор живёт только на время экрана. */
const formatScope = ref<FormatScope>('watched')

/** Сколько аниме попало в кольцо по видам: подпись под числом убрана, и кольцо читается легендой. */
const formatsKnown = computed(() => {
  const total = formatScope.value === 'watched' ? stats.value.titlesWatched : stats.value.titles
  const unknown = formatSlices.value.find((slice) => slice.key === 'UNKNOWN')
  return total - (unknown?.count ?? 0)
})

/** Идёт ли добор обликов: пока он идёт, кольцо и часы достраиваются сами. */
const looksBusy = ref(false)

/** Номер добора: правка списка начинает свой, уход с экрана отменяет идущий. */
let looksRun = 0

/** Идущий добор и просьба повторить: правки списка сыплются подряд, второй проход сразу не нужен. */
let looksTask: Promise<void> | null = null
let looksAgain = false

/** Добор обликов: сперва склад — он лежит у человека и не стоит ни одного запроса, — потом сеть
 * пачками. Без склада первое открытие вкладки шло бы в сеть за каждым аниме списка. Вид и длина серии едут вместе. */
function fillLooks(): void {
  if (looksTask !== null) {
    looksAgain = true
    return
  }

  const run = (looksRun += 1)
  const task = runLooks(run)

  looksTask = task
  void task.finally(() => {
    if (looksTask !== task) return

    looksTask = null
    looksBusy.value = false

    if (!looksAgain) return
    looksAgain = false
    fillLooks()
  })
}

async function runLooks(run: number): Promise<void> {
  try {
    const wanted = looklessIds()
    if (wanted.length === 0) return

    looksBusy.value = true

    await hydrateLooks(wanted)
    if (run !== looksRun) return

    rebuild()

    const rest = looklessIds()
    for (let from = 0; from < rest.length; from += LOOK_CHUNK) {
      if (run !== looksRun) return

      const chunk = rest.slice(from, from + LOOK_CHUNK)
      await warmLooks(chunk)
      if (run !== looksRun) return

      rebuild()

      // Ни один номер пачки не стал известен — ответа не было: спрашивать остальное незачем.
      if (!chunk.some((mediaId) => lookKnown(mediaId))) break
    }
  } catch (e) {
    // Отказ разметку не роняет: кольцо и часы покажут то, что уже собрано.
    Logger('ERROR', 'Облики не добрались', e)
  }
}

/** Сколько серий в среднем приходится на аниме; пустой список — ноль, а не деление на ноль. */
const perTitle = computed(() => {
  const source = stats.value
  return source.titles > 0 ? source.episodes / source.titles : 0
})

/**
 * Подсказка к плитке дней. Часы считаются по известной длине серии, а у части аниме её нет — такие серии в сумму не входят. Без этой оговорки «20,8 дня» читалось бы как полный счёт.
 */
const daysTip = computed(() => {
  const left = stats.value.episodesNoLength
  if (left === 0) return 'Часы посчитаны по длине каждой серии из данных AniList'

  return `Не учтено ${formatNumber(left)} серий: у этих аниме AniList не знает длину серии. Часы оттого меньше правды.`
})

/** Подсказка к плитке просмотренных: вкладка «Просмотренное» через два кольца от неё, и без
 * подсказки человек
 * их не свяжет — обе считают одно и то же число. */
const watchedTip = computed(
  () =>
    'Начата хотя бы одна серия. Этим же числом считается вкладка «Просмотренное» у кольца по видам',
)

/**
 * Подсказка к счёту серий. Наше число — сумма progress по списку, ровно та же величина, что и на сайте; расходятся они могут только по устаревшему снимку, и об этом стоит сказать словами.
 */
const episodesTip = computed(() => {
  if (lastEdit.value === null) return 'Счёт по своему списку — та же величина, что у сайта'
  return `Последняя правка в списке — ${lastEdit.value}. С тех пор на сайте могли досмотреть: число здесь устареет.`
})

/**
 * Самая свежая метка правки в списке, по-русски. Пусто — меток нет вовсе (список собран вручную), и тогда сравнивать с сайтом нечего: подсказка об этом и говорит.
 */
const lastEdit = computed(() => {
  let newest = 0
  for (const entry of eachEntry()) if (entry.updatedAt > newest) newest = entry.updatedAt
  if (newest <= 0) return null

  const date = new Date(newest)
  const month = MONTH_NAMES[date.getMonth() - 1] ?? String(date.getMonth())
  return `${date.getDate()} ${month} ${date.getFullYear()}`
})

/**
 * Строка одного столбика для StatsPlot. Высота приходит долей от потолка шкалы, а не от самой высокой колонки: иначе пик всегда упирался бы в край поля, а деления сетки читались бы неверно.
 */
interface PlotRow {
  key: string
  label: string
  value: number
  valueText: string
  tip: string
  /** Год для раскрытия; 0 — столбик не раскрывается. */
  year: number
}

/** Данные для StatsPlot: круглые деления и высоты столбиков. */
interface PlotData {
  bars: {
    key: string
    label: string
    valueText: string
    share: number
    tip: string
    year: number
  }[]
  ticks: { value: number; text: string }[]
}

function buildPlot(
  rows: PlotRow[],
  tickText: (value: number) => string = formatNumber,
  fixedMax = 0,
): PlotData {
  const top = fixedMax > 0 ? fixedMax : Math.max(0, ...rows.map((row) => row.value))
  const ticks = niceTicks(top)
  const ceiling = ticks[ticks.length - 1] ?? 1

  const bars = rows.map((row) => ({
    key: row.key,
    label: row.label,
    valueText: row.valueText,
    share: ceiling > 0 ? Math.min(1, row.value / ceiling) : 0,
    tip: row.tip,
    year: row.year,
  }))

  return {
    bars,
    ticks: ticks.map((value) => ({ value, text: value === 0 ? '0' : tickText(value) })),
  }
}

/** Пустой график: оценок не поставили или годов нет — рисовать нечего. */
const EMPTY_PLOT: PlotData = { bars: [], ticks: [] }

/** Подпись деления шкалы под метрику: у часов своя единица, у оценки — балл из десяти. */
function metricTickText(metric: YearMetric, value: number): string {
  if (metric === 'hours') return `${formatNumber(value)} ч`
  if (metric === 'score') return decimalText(value)
  return formatNumber(value)
}

/** Подпись значения столбика под метрику. */
function metricValueText(metric: YearMetric, value: number): string {
  if (metric === 'titles') return formatNumber(value)
  if (metric === 'hours') {
    return `${value > 0 && value < 10 ? decimalText(value) : formatNumber(value)} ч`
  }
  return scoreText(value)
}

/** Гистограмма оценок 1–10: сколько записей на каждый балл. Розовая краска — у неё одной: синий и
 * фиолетовый
 * заняты годами, а средняя оценка и так стоит плиткой наверху. */
const scorePlot = computed(() => {
  if (stats.value.rated === 0) return EMPTY_PLOT
  return buildPlot(
    stats.value.scores.map((bar) => ({
      key: `s${bar.score}`,
      label: String(bar.score),
      value: bar.count,
      valueText: formatNumber(bar.count),
      tip: `Оценка ${bar.score}: записей ${formatNumber(bar.count)}`,
      year: bar.score,
    })),
  )
})

/**
 * Гистограмма «Год выпуска». Ось — год выхода аниме, а не год просмотра, поэтому ряд другой: сортировка кота может быть с восьмидесятых, а досмотрено всё в этом году.
 */
const releasePlot = computed(() => {
  const grouped = releaseGrouping.value === 'decade'
  const list = grouped ? stats.value.decades : stats.value.releases
  if (list.length === 0) return EMPTY_PLOT

  const metric = releaseMetric.value
  const rows: PlotRow[] = list.map((bar) => {
    const value = metric === 'titles' ? bar.titles : metric === 'hours' ? bar.hours : bar.meanScore
    const label = grouped ? `${bar.year}-е` : String(bar.year)
    return {
      key: `r${bar.year}`,
      label,
      value,
      valueText: metricValueText(metric, value),
      tip:
        metric === 'hours'
          ? `${label}: ≈ ${decimalText(bar.hours)} ч (серий: ${formatNumber(bar.episodes)})`
          : metric === 'score'
            ? `${label}: средняя оценка ${bar.meanScore > 0 ? scoreText(bar.meanScore) : 'нет'} (${formatNumber(bar.titles)} аниме)`
            : `${label}: аниме ${formatNumber(bar.titles)}, серий ${formatNumber(bar.episodes)}`,
      year: 0,
    }
  })

  return buildPlot(rows, (value) => metricTickText(metric, value), metric === 'score' ? 10 : 0)
})

/** Раскрытый год: ноль — весь ряд по годам, иначе месяцы этого года. */
const drilledYear = ref(0)
const groups = computed(() => completedGroups(entries.value))
const russianNames = shallowRef<ReadonlyMap<number, string>>(new Map())
const { source, sourceTitle, pairs, pending, failed, retry } = useStatsScores(
  entries,
  russianNames,
  rebuild,
)
const nameTargets = computed(() => {
  const ids = new Set(
    entries.value.filter((entry) => entry.score10 > 0).map((entry) => entry.mediaId),
  )
  for (const group of groups.value) {
    for (const entry of group.entries) ids.add(entry.mediaId)
  }
  return [...ids].sort((a, b) => a - b).join(',')
})

watch(nameTargets, async (key, _previous, onCleanup) => {
  let active = true
  onCleanup(() => {
    active = false
  })
  if (!key) {
    russianNames.value = new Map()
    return
  }

  const ids = key.split(',').map(Number)
  const publish = () => {
    if (!active) return
    const names = new Map<number, string>()
    for (const id of ids) {
      const name = peekRussianName(id)
      if (name) names.set(id, name)
    }
    russianNames.value = names
  }

  try {
    await warmRussianNames(ids)
    publish()
    const missing = ids.filter((id) => !peekRussianName(id))
    for (let from = 0; active && from < missing.length; from += LOOK_CHUNK) {
      await prefetchRussianNames(missing.slice(from, from + LOOK_CHUNK))
      publish()
    }
  } catch (error) {
    publish()
    Logger('WARN', 'Статистика: не удалось загрузить русские названия', error)
  }
})

const focusYear = ref<number | null>(null)
const chronologyGroup = computed(
  () => groups.value.find((group) => group.year === focusYear.value) ?? groups.value[0],
)
const chronologyYears = computed(() =>
  groups.value.map(({ year }) => ({
    key: String(year),
    title: year > 0 ? String(year) : 'Без даты',
  })),
)
const topYear = computed(() =>
  groups.value.some((group) => group.year > 0 && group.year === focusYear.value)
    ? focusYear.value
    : (groups.value.find((group) => group.year > 0)?.year ?? null),
)
const topEntries = computed(() =>
  (groups.value.find((group) => group.year === topYear.value)?.entries ?? [])
    .filter((entry) => entry.score10 > 0)
    .sort(
      (a, b) => b.score10 - a.score10 || (b.completedAt ?? '').localeCompare(a.completedAt ?? ''),
    )
    .slice(0, 5),
)
const selectedSummary = computed(() =>
  stats.value.years.find((item) => item.year === topYear.value),
)

function selectChronologyYear(key: string): void {
  const year = Number(key)
  focusYear.value = year
  if (drilledYear.value > 0 && year > 0) drilledYear.value = year
}

function openTitle(mediaId: number): void {
  navigate('media', { id: String(mediaId) })
}

/** Ряд, который рисует гистограмма года: годы или месяцы раскрытого года. */
type YearRow = { label: string; titles: number; episodes: number; hours: number; meanScore: number }

/** Строки раскрытого года; пусто — раскрывать нечего, экран показывает годы. */
const yearRows = computed<YearRow[]>(() => {
  const year = stats.value.years.find((b) => b.year === drilledYear.value)
  if (year === undefined) return []

  return year.months.map((month) => ({
    label: MONTH_NAMES[month.month - 1] ?? String(month.month),
    titles: month.titles,
    episodes: month.episodes,
    hours: month.hours,
    meanScore: month.meanScore,
  }))
})

/** Раскрыт ли год: от него зависит и подпись под гистограммой, и курсор у столбиков. */
const drilled = computed(() => yearRows.value.length > 0)

/** Сменить год: тот же год закрывается, любой другой открывается. */
function drillTo(year: number): void {
  focusYear.value = year
  drilledYear.value = drilledYear.value === year ? 0 : year
}

/** Гистограмма «Год просмотра»: годы или месяцы раскрытого года, по метрике тумблера. */
const yearPlot = computed(() => {
  const metric = viewMetric.value
  const list: YearRow[] = drilled.value
    ? yearRows.value
    : stats.value.years.map((b) => ({
        label: String(b.year),
        titles: b.titles,
        episodes: b.episodes,
        hours: b.hours,
        meanScore: b.meanScore,
      }))

  if (list.length === 0) return EMPTY_PLOT

  const rows: PlotRow[] = list.map((row, at) => {
    const value = metric === 'titles' ? row.titles : metric === 'hours' ? row.hours : row.meanScore
    return {
      key: drilled.value ? `m${at}` : `y${at}`,
      label: row.label,
      value,
      valueText: metricValueText(metric, value),
      tip:
        metric === 'hours'
          ? `${row.label}: ≈ ${decimalText(row.hours)} ч (серий: ${formatNumber(row.episodes)})`
          : metric === 'score'
            ? `${row.label}: средняя оценка ${row.meanScore > 0 ? scoreText(row.meanScore) : 'нет'} (${formatNumber(row.titles)} аниме)`
            : `${row.label}: аниме ${formatNumber(row.titles)}, серий ${formatNumber(row.episodes)}`,
      // Раскрытый год повторно не раскрывается: месяцы только показывают.
      year: drilled.value ? 0 : Number(row.label),
    }
  })

  return buildPlot(rows, (value) => metricTickText(metric, value), metric === 'score' ? 10 : 0)
})

/** Отказ подписки на правки списка: зовётся при уходе с экрана. */
let stopWatching: (() => void) | null = null
let live = true

onMounted(async () => {
  // Список поднимается здесь же: без ожидания сводка была бы нулевой. Ошибка подъёма окно не роняет — сводка останется пустой, а причина уйдёт в журнал.
  try {
    await initCollection()
  } catch (e: unknown) {
    Logger('ERROR', 'Статистика не дождалась списка', e)
  }
  if (!live) return

  rebuild()
  busy.value = false

  // Добор обликов идёт своим ходом: числа и оба кольца уже на экране.
  fillLooks()

  // Правка списка меняет сводку сама: числа, доли и годы считаются из памяти в тот же миг.
  stopWatching = watchCollection(() => {
    rebuild()
    fillLooks()
  })
})

onBeforeUnmount(() => {
  live = false
  stopWatching?.()
  stopWatching = null

  // Идущий добор обликов отпускаем: экран закрыт, отвечать уже некому.
  looksRun += 1
  looksAgain = false
})
</script>

<template>
  <section v-settle-layout class="am-page am-stats">
    <ul v-if="busy" class="am-stats__overview" aria-busy="true" aria-label="Сводка">
      <li v-for="n in HOLD_TILES" :key="n" class="am-stats__metric" aria-hidden="true">
        <span class="am-skeleton" />
      </li>
    </ul>

    <div v-else-if="stats.titles === 0" class="am-empty">
      <span class="am-empty__mark"><EmptyMark name="chart" /></span>
      <span>Нет данных для статистики</span>
    </div>

    <template v-else>
      <section class="am-stats__section" aria-labelledby="am-stats-overview">
        <div class="am-stats__overview-head">
          <h2 id="am-stats-overview" class="am-stats__section-title">
            <TileMark name="chart" />Сводка
          </h2>
          <button type="button" class="am-btn am-btn--ghost" @click="exportOpen = true">
            <TileMark name="download" />Экспорт
          </button>
        </div>
        <div class="am-stats__summary">
          <ul class="am-stats__overview" aria-label="Сводка">
            <li class="am-stats__metric">
              <span class="am-stats__name"><TileMark name="bookmark" />Аниме в списке</span>
              <span class="am-stats__value">{{ formatNumber(stats.titles) }}</span>
              <span class="am-stats__sub">
                завершено {{ formatNumber(stats.completed) }}, смотрю
                {{ formatNumber(stats.running) }}
              </span>
            </li>

            <li v-tip="watchedTip" class="am-stats__metric">
              <span class="am-stats__name"><TileMark name="eye" />Просмотрено аниме</span>
              <span class="am-stats__value">{{ formatNumber(stats.titlesWatched) }}</span>
              <span class="am-stats__sub">с хотя бы одной серией</span>
            </li>

            <li v-tip="episodesTip" class="am-stats__metric">
              <span class="am-stats__name"><TileMark name="play" />Серий просмотрено</span>
              <span class="am-stats__value">{{ formatNumber(stats.episodes) }}</span>
              <span class="am-stats__sub">{{ decimalText(perTitle) }} серий на аниме</span>
            </li>

            <li v-tip="daysTip" class="am-stats__metric">
              <span class="am-stats__name"><TileMark name="history" />Дней за просмотром</span>
              <span class="am-stats__value">{{ decimalText(stats.days) }}</span>
              <span class="am-stats__sub"
                >≈ {{ formatNumber(stats.hours) }} ч экранного времени</span
              >
            </li>
          </ul>

          <div class="am-stats__distributions">
            <section class="am-stats__distribution">
              <div class="am-stats__head">
                <h3 class="am-stat-details__heading"><TileMark name="ring" />Статусы</h3>
              </div>

              <div class="am-stats__breakdown">
                <div class="am-stats__ring-wrap">
                  <svg
                    class="am-stats__ring"
                    viewBox="0 0 120 120"
                    aria-hidden="true"
                    focusable="false"
                  >
                    <circle class="am-stats__ring-bg" cx="60" cy="60" r="44" />
                    <path
                      v-for="slice in stats.statuses"
                      :key="`hit-${slice.key}`"
                      class="am-stats__hit"
                      focusable="false"
                      :d="sectorPath(slice.offset, slice.share)"
                      v-tip="sliceTip(slice)"
                    />
                    <!-- Доли повёрнуты к верху кольца здесь, а не поворотом всего полотна:
                   иначе сектор под курсором уезжает от краски на четверть оборота. -->
                    <g :transform="RING_TURN">
                      <circle
                        v-for="slice in stats.statuses"
                        :key="slice.key"
                        class="am-stats__arc"
                        :class="sliceClass(slice.key)"
                        cx="60"
                        cy="60"
                        r="44"
                        :stroke-dasharray="arcDash(slice.share)"
                        :stroke-dashoffset="arcShift(slice.offset)"
                      />
                    </g>
                  </svg>

                  <span class="am-stats__ring-num">
                    <span class="am-stats__ring-value">{{ formatNumber(stats.titles) }}</span>
                    <span class="am-stats__ring-name">аниме</span>
                  </span>
                </div>

                <ul class="am-stats__legend">
                  <li
                    v-for="slice in statusLegend"
                    :key="slice.key"
                    v-tip="sliceTip(slice)"
                    class="am-stats__legend-row"
                  >
                    <span class="am-stats__dot" :class="sliceClass(slice.key)" aria-hidden="true" />
                    <span class="am-stats__legend-name">{{ slice.title }}</span>
                    <span class="am-stats__legend-num">{{ formatNumber(slice.count) }}</span>
                    <span class="am-stats__legend-share">{{ percent(slice.share) }}</span>
                  </li>
                </ul>
              </div>
            </section>

            <section class="am-stats__distribution">
              <div class="am-stats__head">
                <h3 class="am-stat-details__heading"><TileMark name="grid" />Форматы</h3>
                <div
                  v-flow
                  class="am-stats__switch"
                  role="group"
                  aria-label="Область распределения по форматам"
                >
                  <button
                    v-for="scope in FORMAT_SCOPES"
                    :key="scope.key"
                    v-tip="scope.tip"
                    class="am-stats__option"
                    type="button"
                    :aria-pressed="formatScope === scope.key"
                    @click="formatScope = scope.key"
                  >
                    {{ scope.title }}
                  </button>
                </div>
              </div>

              <div class="am-stats__breakdown">
                <div class="am-stats__ring-wrap">
                  <svg
                    class="am-stats__ring"
                    viewBox="0 0 120 120"
                    aria-hidden="true"
                    focusable="false"
                  >
                    <circle class="am-stats__ring-bg" cx="60" cy="60" r="44" />
                    <path
                      v-for="slice in formatSlices"
                      :key="`hit-${slice.key}`"
                      class="am-stats__hit"
                      focusable="false"
                      :d="sectorPath(slice.offset, slice.share)"
                      v-tip="sliceTip(slice)"
                    />
                    <g :transform="RING_TURN">
                      <circle
                        v-for="slice in formatSlices"
                        :key="slice.key"
                        class="am-stats__arc"
                        :class="sliceClass(slice.key)"
                        cx="60"
                        cy="60"
                        r="44"
                        :stroke-dasharray="arcDash(slice.share)"
                        :stroke-dashoffset="arcShift(slice.offset)"
                      />
                    </g>
                  </svg>
                  <span class="am-stats__ring-num">
                    <span class="am-stats__ring-value">{{ formatNumber(formatsKnown) }}</span>
                  </span>
                </div>

                <ul class="am-stats__legend">
                  <li
                    v-for="slice in formatSlices"
                    :key="slice.key"
                    v-tip="sliceTip(slice)"
                    class="am-stats__legend-row"
                  >
                    <span class="am-stats__dot" :class="sliceClass(slice.key)" aria-hidden="true" />
                    <span class="am-stats__legend-name">{{ slice.title }}</span>
                    <span class="am-stats__legend-num">{{ formatNumber(slice.count) }}</span>
                    <span class="am-stats__legend-share">{{ percent(slice.share) }}</span>
                  </li>
                </ul>
              </div>

              <p v-if="looksBusy" class="am-stats__note">Загрузка данных о сериях…</p>
            </section>
          </div>
        </div>
      </section>

      <section class="am-stats__section" aria-labelledby="am-stats-ratings">
        <h2 id="am-stats-ratings" class="am-stats__section-title">
          <TileMark name="star" />Оценки
        </h2>
        <StatsRatings
          v-model:source="source"
          :entries="entries"
          :summary="stats"
          :plot="scorePlot"
          :russian-names="russianNames"
          :pairs="pairs"
          :source-title="sourceTitle"
          :pending="pending"
          :failed="failed"
          @retry="retry += 1"
        />
      </section>

      <section class="am-stats__section" aria-labelledby="am-stats-chronology">
        <h2 id="am-stats-chronology" class="am-stats__section-title">
          <TileMark name="calendar" />Хронология
        </h2>
        <div class="am-stat-details__pair">
          <div class="am-stat-details__column">
            <section v-if="stats.years.length > 0" class="am-stats__plot">
              <div class="am-stats__head">
                <div class="am-stats__drill">
                  <h3 class="am-stat-details__heading">
                    <TileMark name="chart" />
                    {{ drilled ? `Месяцы ${drilledYear}` : 'Итоги по годам' }}
                  </h3>
                  <button
                    v-if="drilled"
                    class="am-stats__back"
                    type="button"
                    @click="drilledYear = 0"
                  >
                    <TileMark name="chevron" />
                    К годам
                  </button>
                </div>
                <div
                  v-flow
                  class="am-stats__switch"
                  role="group"
                  aria-label="Метрика по годам просмотра"
                >
                  <button
                    v-for="tab in YEAR_TABS"
                    :key="tab.key"
                    class="am-stats__option"
                    type="button"
                    :aria-pressed="viewMetric === tab.key"
                    @click="viewMetric = tab.key"
                  >
                    {{ tab.title }}
                  </button>
                </div>
              </div>

              <p class="am-stat-details__muted">По датам завершения</p>
              <StatsPlot v-bind="yearPlot" :selected="topYear ?? undefined" @pick="drillTo" />
              <dl v-if="selectedSummary" class="am-stat-details__year-metrics" aria-live="polite">
                <div>
                  <dt>Завершено</dt>
                  <dd>{{ formatNumber(selectedSummary.titles) }}</dd>
                </div>
                <div>
                  <dt>Часы</dt>
                  <dd>{{ decimalText(selectedSummary.hours) }}</dd>
                </div>
                <div>
                  <dt>Средняя оценка</dt>
                  <dd>{{ scoreText(selectedSummary.meanScore) }}</dd>
                </div>
              </dl>
            </section>
            <section class="am-stats__plot">
              <div class="am-stats__head">
                <h3 class="am-stat-details__heading"><TileMark name="calendar" />Эпохи</h3>
                <div
                  v-if="stats.releases.length > 0"
                  class="am-stats__switch"
                  role="group"
                  aria-label="Группировка по дате выпуска"
                >
                  <button
                    class="am-stats__option"
                    type="button"
                    :aria-pressed="releaseGrouping === 'decade'"
                    @click="releaseGrouping = 'decade'"
                  >
                    Десятилетия
                  </button>
                  <button
                    class="am-stats__option"
                    type="button"
                    :aria-pressed="releaseGrouping === 'year'"
                    @click="releaseGrouping = 'year'"
                  >
                    Годы
                  </button>
                </div>
              </div>
              <p class="am-stat-details__muted">По году выпуска аниме</p>
              <template v-if="stats.releases.length > 0">
                <div
                  v-flow
                  class="am-stats__switch"
                  role="group"
                  aria-label="Метрика по году выпуска"
                >
                  <button
                    v-for="tab in YEAR_TABS"
                    :key="tab.key"
                    class="am-stats__option"
                    type="button"
                    :aria-pressed="releaseMetric === tab.key"
                    @click="releaseMetric = tab.key"
                  >
                    {{ tab.title }}
                  </button>
                </div>
                <StatsPlot v-bind="releasePlot" tone="violet" />
              </template>
              <p v-else class="am-stat-details__message">Нет данных о годах выпуска</p>
            </section>
          </div>
          <div class="am-stat-details__column">
            <section v-if="topYear !== null" class="am-stat-details__block">
              <h3 class="am-stat-details__heading"><TileMark name="trophy" />Топ {{ topYear }}</h3>
              <p class="am-stat-details__muted">По моим оценкам</p>
              <ol v-if="topEntries.length > 0" class="am-stat-details__rows">
                <li
                  v-for="(entry, index) in topEntries"
                  :key="entry.mediaId"
                  class="am-stat-details__top"
                >
                  <span class="am-stat-details__muted">{{ index + 1 }}</span>
                  <button
                    type="button"
                    class="am-stat-details__link"
                    @click="openTitle(entry.mediaId)"
                  >
                    {{ entryTitle(entry, russianNames) }}
                  </button>
                  <strong class="am-stat-details__score">{{ scoreText(entry.score10) }}</strong>
                </li>
              </ol>
              <p v-else class="am-stat-details__message">Нет оценок за этот год</p>
            </section>
            <section class="am-stat-details__block am-stat-details__timeline">
              <div class="am-stat-details__head">
                <h3 class="am-stat-details__heading">
                  <TileMark name="history" />Хронология завершений
                </h3>
                <PickBox
                  v-if="chronologyGroup"
                  class="am-stat-details__year-picker"
                  :model-value="String(chronologyGroup.year)"
                  :items="chronologyYears"
                  caption="Год"
                  label="Год завершения"
                  fit-viewport
                  @update:model-value="selectChronologyYear"
                />
              </div>
              <template v-if="chronologyGroup">
                <p class="am-stat-details__muted" aria-live="polite">
                  Тайтлов · {{ formatNumber(chronologyGroup.entries.length) }}
                </p>
                <div
                  :key="chronologyGroup.year"
                  class="am-stat-details__timeline-window"
                  role="region"
                  :aria-label="
                    chronologyGroup.year > 0
                      ? `Завершения за ${chronologyGroup.year} год`
                      : 'Завершения без даты'
                  "
                  tabindex="0"
                >
                  <ul class="am-stat-details__rows">
                    <li v-for="entry in chronologyGroup.entries" :key="entry.mediaId">
                      <button
                        type="button"
                        class="am-stat-details__link"
                        @click="openTitle(entry.mediaId)"
                      >
                        {{ entryTitle(entry, russianNames) }}
                      </button>
                      <strong class="am-stat-details__score">{{ scoreText(entry.score10) }}</strong>
                      <time
                        v-if="chronologyGroup.year > 0 && entry.completedAt"
                        :datetime="entry.completedAt"
                        class="am-stat-details__muted"
                        >{{ entry.completedAt.slice(5).split('-').reverse().join('.') }}</time
                      >
                    </li>
                  </ul>
                </div>
              </template>
              <p v-else class="am-stat-details__message">В списке пока нет завершённых аниме</p>
            </section>
          </div>
        </div>
        <StatsActivity :entries="entries" />
      </section>

      <section class="am-stats__section" aria-labelledby="am-stats-taste">
        <h2 id="am-stats-taste" class="am-stats__section-title">
          <TileMark name="tag" />Жанры и студии
        </h2>
        <StatsTaste
          v-model:source="source"
          :entries="entries"
          :pairs="pairs"
          :source-title="sourceTitle"
          :scores-pending="pending"
          :scores-failed="failed"
          @retry-scores="retry += 1"
        />
      </section>
    </template>
    <StatsExportDialog
      :open="exportOpen"
      :summary="stats"
      :entries="entries"
      :names="russianNames"
      :pairs="pairs"
      :source="sourceTitle"
      :scores-pending="pending"
      :scores-failed="failed"
      :format-scope="formatScope"
      @close="exportOpen = false"
    />
  </section>
</template>

<style scoped>
.am-stats__overview-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
}

.am-stats__overview-head button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border-radius: 6px;
}

.am-stats {
  container: stats / inline-size;
  --am-stats-flow-gap: 16px;
  --am-stats-columns: repeat(3, minmax(0, 1fr));
  --am-stats-caption: 13px;
  --am-stats-copy: 14px;
  --am-stats-secondary: color-mix(in srgb, var(--am-dim) 72%, var(--am-text));
  gap: 28px;
}

.am-stats__section {
  display: grid;
  min-width: 0;
  gap: 14px;
}

.am-stats__section-title {
  display: flex;
  align-items: center;
  gap: 9px;
  margin: 0;
  color: var(--am-text);
  font-family: inherit;
  font-size: clamp(22px, 2cqi, 26px);
  font-weight: 700;
  letter-spacing: -0.02em;
}

.am-stats__section-title :deep(.am-tile-mark) {
  width: 30px;
  height: 30px;
  padding: 6px;
  color: var(--am-stats-mark, var(--am-accent));
  background: color-mix(in srgb, currentColor 12%, transparent);
  border-radius: 6px;
}

.am-stats__section[aria-labelledby='am-stats-ratings'] {
  --am-stats-mark: color-mix(in srgb, var(--am-sakura) 58%, var(--am-text));
}

.am-stats__section[aria-labelledby='am-stats-chronology'] {
  --am-stats-mark: var(--am-accent-2);
}

.am-stats__section[aria-labelledby='am-stats-taste'] {
  --am-stats-mark: var(--am-good);
}

.am-stats__summary {
  display: grid;
  gap: var(--am-stats-flow-gap);
}

.am-stats__distributions {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--am-stats-flow-gap);
}

.am-stats__distribution {
  container: stats-distribution / inline-size;
  display: flex;
  flex-direction: column;
  min-width: 0;
}

@container stats (min-width: 720px) {
  .am-stats__distributions {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@container stats (min-width: 1400px) {
  .am-stats__summary {
    grid-template-columns: var(--am-stats-columns);
  }

  .am-stats__summary > .am-stats__overview {
    grid-area: 1 / 2;
  }

  .am-stats__distributions {
    display: contents;
  }

  .am-stats__distribution .am-stats__head {
    justify-content: flex-start;
  }
}

.am-stats__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  column-gap: 14px;
  row-gap: 4px;
  min-height: 34px;
}

.am-stats__drill,
.am-stats__switch {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 14px;
}

.am-stats__option,
.am-stats__back {
  padding: 7px 0;
  border: 0;
  background: none;
  color: var(--am-stats-secondary);
  font: inherit;
  font-size: var(--am-stats-copy);
  font-weight: 650;
  cursor: pointer;
  transition: color var(--am-fast) var(--am-ease);
}

.am-stats__option {
  border-block-end: 2px solid transparent;
  transition:
    color var(--am-fast) var(--am-ease),
    border-color var(--am-fast) var(--am-ease);
}

.am-stats__option:hover,
.am-stats__back:hover,
.am-stats__option[aria-pressed='true'] {
  color: var(--am-text);
}

.am-stats__option[aria-pressed='true'] {
  border-color: var(--am-accent);
}

.am-stats__back {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.am-stats__back :deep(.am-tile-mark) {
  width: 13px;
  height: 13px;
  color: inherit;
  transform: rotate(180deg);
}

.am-stats__breakdown {
  display: grid;
  flex: 1;
  grid-template-columns: minmax(0, 1fr);
  align-content: center;
  align-items: center;
  gap: 10px 18px;
}

@container stats-distribution (min-width: 420px) {
  .am-stats__breakdown {
    grid-template-columns: clamp(145px, 36%, 196px) minmax(0, 1fr);
  }
}

.am-stats__ring-wrap {
  position: relative;
  display: grid;
  place-items: center;
  width: min(100%, 220px);
  aspect-ratio: 1;
  margin-inline: auto;
}

/* Полотно колец: без поворота — доли повёрнуты внутри (RING_TURN), а сектор под курсором стоит
   в тех же координатах: повёрнутое целиком, оно уводит подсказку на чужую долю. */
.am-stats__ring {
  width: 100%;
  height: 100%;
  /* События полотно не ловит: клик по нему не должен ничего выделять и забирать фокус — ловят их
     невидимые сектора .am-stats__hit, для подсказки они и нарисованы. */
  pointer-events: none;
}

.am-stats__ring-bg {
  fill: none;
  stroke: var(--am-fill-2);
  stroke-width: 16;
}

/* Цвет доли задаётся её ключом в одном месте: дуга кольца и точка легенды читают один токен. */
.am-stats__arc {
  fill: none;
  stroke: var(--am-slice, var(--am-faint));
  stroke-width: 16;
  /* Курсор ловит сектор под дугой: обводка не должна перехватывать наведение. */
  pointer-events: none;
  transition: stroke-dasharray var(--am-mid) var(--am-ease);
}

/* Сектор под курсором: прозрачный по покою, под наведением — светлеет и зовёт подпись. */
.am-stats__hit {
  fill: transparent;
  cursor: help;
  /* Полотно выключило события себе, сектор возвращает их себе: подсказка приходит по наведению. */
  pointer-events: auto;
  transition: fill var(--am-fast) var(--am-ease);
  /* Ни выделения, ни фокуса: и то и другое Chromium рисует рамкой вокруг сектора, а на кольце
     это прямоугольник поверх краски. Правило на обёртке до содержимого SVG не доходит. */
  user-select: none;
  -webkit-user-select: none;
  outline: none;
}

.am-stats__hit:hover {
  fill: color-mix(in srgb, var(--am-text) 12%, transparent);
}

.am-stats__arc--current {
  --am-slice: var(--am-accent);
}

.am-stats__arc--repeating {
  --am-slice: var(--am-accent-2);
}

.am-stats__arc--planning {
  --am-slice: var(--am-faint);
}

.am-stats__arc--completed {
  --am-slice: var(--am-good);
}

.am-stats__arc--paused {
  --am-slice: var(--am-warn);
}

.am-stats__arc--dropped {
  --am-slice: var(--am-bad);
}

.am-stats__arc--unknown {
  --am-slice: var(--am-dim);
}

/* Форматы: свой ряд цветов; «неизвестно» — тот же токен, что и у статусов. */
.am-stats__arc--tv {
  --am-slice: var(--am-accent);
}

.am-stats__arc--tv_short {
  --am-slice: color-mix(in srgb, var(--am-accent) 55%, var(--am-dim));
}

.am-stats__arc--movie {
  --am-slice: var(--am-accent-2);
}

.am-stats__arc--special {
  --am-slice: var(--am-good);
}

.am-stats__arc--ova {
  --am-slice: var(--am-warn);
}

.am-stats__arc--ona {
  --am-slice: var(--am-bad);
}

.am-stats__arc--music {
  --am-slice: var(--am-faint);
}

.am-stats__ring-num {
  position: absolute;
  inset: 0;
  display: grid;
  align-content: center;
  justify-items: center;
  gap: 2px;
  width: 56%;
  margin-inline: auto;
  pointer-events: none;
}

.am-stats__ring-value {
  font-size: clamp(22px, 7cqi, 35px);
  font-weight: 690;
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.03em;
  line-height: 1;
  text-align: center;
  overflow-wrap: anywhere;
}

.am-stats__ring-name {
  font-size: var(--am-stats-caption);
  color: var(--am-stats-secondary);
}

.am-stats__legend {
  display: grid;
  align-content: center;
  width: 100%;
  max-width: 420px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.am-stats__legend-row {
  display: grid;
  grid-template-columns: 8px minmax(0, 1fr) auto 4ch;
  align-items: center;
  gap: 9px;
  padding: 5px 0;
  font-size: var(--am-stats-copy);
  font-variant-numeric: tabular-nums;
}

.am-stats__legend-row + .am-stats__legend-row {
  border-block-start: 1px solid var(--am-line-soft);
}

.am-stats__dot {
  width: 8px;
  height: 8px;
  background: var(--am-slice, var(--am-faint));
  border-radius: 50%;
}

.am-stats__legend-name {
  overflow-wrap: anywhere;
}

.am-stats__legend-num {
  font-weight: 650;
}

.am-stats__legend-share {
  color: var(--am-stats-secondary);
  text-align: end;
}

.am-stats__note {
  margin: 8px 0 0;
  color: var(--am-stats-secondary);
  font-size: var(--am-stats-caption);
  overflow-wrap: anywhere;
}

.am-stats__plot {
  min-width: 0;
}
</style>

<style src="./stats-details.css"></style>
