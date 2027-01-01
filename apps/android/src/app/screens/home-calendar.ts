// Календарь выхода на Главной: сегодня и по семь местных дат с каждой стороны.
// Метку доступности ставит один Kodik (входит по номеру MAL, номера берутся лестницей `fetchMalIds`), спрашивается показанный день целиком; области — «Моё» (всё кроме брошенного) и «Популярное». Отбор 18+ стоит на входе: спрятанное не тянет доборы.
import { firstCalendar } from '../../../../../packages/startup/first-calendar'
import { refreshMarks } from '../../../../../packages/discovery/shelves/home-render'
import { computed, reactive, ref, type ComputedRef, type Ref } from 'vue'

import { fetchMalIds } from '@/api/anilist-media'
import { fetchAiringSchedules, fetchPopularOngoing, type AiringEntry } from '@/api/anilist-schedule'
import { setupVideoSources } from '@/api/video-sources'
import { adultAllowed, hiddenCount, keepAllowed } from '@/core/adult'
import { getEntry } from '@/core/collection'
import { dbGet, dbSet } from '@/core/db'
import { SOON_STATUS, peekLook, warmLooks } from '@/core/media-looks'
import { peekRussianName, prefetchRussianNames } from '@/core/media-title'
import {
  onPlayableChange,
  peekPlayable,
  peekPlayableMark,
  primePlayable,
  requestPlayable,
  type PlayAsk,
} from '@/core/playable'
import { Logger } from '@/utils/logger'

import { watchCovers } from '../covers'
import { statusList } from '../labels'
import { tileProgress, tileScore, type TileRow } from '../tile-row'

/** Подписи дней коротко. У JS неделя идёт с воскресенья, поэтому порядок свой. */
const DAY_SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'] as const

/** Те же дни полностью: для подписи клетки. */
const DAY_FULL = [
  'понедельник',
  'вторник',
  'среда',
  'четверг',
  'пятница',
  'суббота',
  'воскресенье',
] as const

/** Месяцы в родительном падеже: «21 сентября», а не «21 сентябрь». */
const MONTHS = [
  'января',
  'февраля',
  'марта',
  'апреля',
  'мая',
  'июня',
  'июля',
  'августа',
  'сентября',
  'октября',
  'ноября',
  'декабря',
] as const

const DAYS_EACH_SIDE = 7
const CALENDAR_DAYS = DAYS_EACH_SIDE * 2 + 1
const SCHEDULE_PAGE_LIMIT = 12

/** По скольку имён просить за заход: источники отвечают по одному. */
const NAME_CHUNK = 6

/** Сколько имён добираем за показ дня: 24 покрывают замеренный день, это четыре захода по шесть. */
const NAME_LIMIT = 24

/** Сколько идущих брать для чужого показа: сотня даёт 81 выход за неделю, 150 добавляет лишь три. */
const POPULAR_LIMIT = 100

/** Область показа календаря. */
export type CalendarScope = 'mine' | 'popular'

/** Закладки календаря: берутся из общего словаря, иначе новый статус молча выпал бы из отбора. */
export const OWN_STATUSES: readonly string[] = statusList()
  .map((item) => item.key)
  .filter((key) => key !== 'DROPPED')

/** Один выход в строке календаря: поля названы так, как их зовёт плитка. */
export interface WeekRow extends TileRow {
  /** Ключ строки: тайтл и срок. */
  key: string
  episode: number
  /** Срок выхода в миллисекундах: по нему идёт порядок внутри дня. */
  at: number
  /** Час выхода: «19:30». */
  time: string
  ownScore: string | null
  /** Серия уже вышла. */
  aired: boolean
}

/** День полосы. */
export interface WeekDay {
  /** Начало местных суток: и ключ дня, и то, по чему его выбирают. */
  key: number
  /** «Пн». */
  word: string
  /** «16». */
  num: string
  /** Полная подпись для подсказки: «среда, 16 сентября». */
  title: string
  /** Сегодня ли это. */
  today: boolean
  /** День уже прошёл: выходы в нём уже вышли. */
  past: boolean
  rows: WeekRow[]
}

/** Начало местных суток. По нему дни и различаются. */
export function dayStart(stamp: number): number {
  const date = new Date(stamp)
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
}

/** Сдвиг на дни через `setDate`: в сутках не всегда ровно 86 400 000 мс. */
export function addDays(stamp: number, days: number): number {
  const date = new Date(stamp)
  date.setDate(date.getDate() + days)
  return date.getTime()
}

/** Час выхода по местным часам, а не toLocaleTimeString: тот на чужих настройках даёт 12-часовой вид. */
export function hourText(stamp: number): string {
  const date = new Date(stamp)
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

/** Подпись диапазона: месяц и год повторяются только на границе. */
export function rangeText(start: number): string {
  const from = new Date(start)
  const to = new Date(addDays(start, CALENDAR_DAYS - 1))

  const fromMonth = MONTHS[from.getMonth()] ?? ''
  const toMonth = MONTHS[to.getMonth()] ?? ''

  if (from.getMonth() === to.getMonth()) {
    return `${from.getDate()} — ${to.getDate()} ${fromMonth}`
  }

  if (from.getFullYear() === to.getFullYear()) {
    return `${from.getDate()} ${fromMonth} — ${to.getDate()} ${toMonth}`
  }

  return (
    `${from.getDate()} ${fromMonth} ${from.getFullYear()} — ` +
    `${to.getDate()} ${toMonth} ${to.getFullYear()}`
  )
}

/** Имя выхода по старшинству: русское знание, название сервера, номер тайтла (честный ответ, не заглушка). */
function titleOf(entry: AiringEntry): string {
  return (
    peekRussianName(entry.mediaId) ?? entry.romaji ?? entry.english ?? `Аниме #${entry.mediaId}`
  )
}

/** Подпись под названием: час и серия, а у вышедшей — «вышла»: час у вышедшего ничего не решает. */
function factsOf(episode: number, time: string, aired: boolean): string {
  return aired ? `вышла · серия ${episode}` : `${time} · серия ${episode}`
}

/** Выход сервера в строку календаря. */
function toRow(entry: AiringEntry, at: number): WeekRow {
  // Появление постеров — тоже повод перерисовать строку: иначе плитка останется с адресом CDN.
  watchCovers()
  const look = peekLook(entry.mediaId)
  const mine = getEntry(entry.mediaId)
  const time = hourText(at)
  const aired = at <= Date.now()
  const soon = !aired && (look?.status ?? entry.poster?.status) === SOON_STATUS

  return {
    key: `${entry.mediaId}|${entry.airingAt}`,
    mediaId: entry.mediaId,
    episode: entry.episode,
    at,
    time,
    title: titleOf(entry),
    facts: factsOf(entry.episode, time, aired),
    cover: look?.cover ?? entry.poster?.cover ?? null,
    color: look?.color ?? entry.poster?.color ?? null,
    score: tileScore(look?.averageScore ?? entry.poster?.averageScore ?? null),
    ...tileProgress(mine, look?.episodes ?? entry.poster?.episodes ?? mine?.episodes ?? null, soon),
    ownScore: mine && mine.score10 > 0 ? `★ ${mine.score10.toFixed(1)}` : null,
    repeat: mine?.repeat ?? 0,
    note: mine?.notes ?? null,
    ongoing:
      (look?.status ?? entry.poster?.status) === 'RELEASING' ||
      (look?.airingEpisode ?? null) !== null,
    soon,
    play: peekPlayableMark(entry.mediaId),
    adult: entry.isAdult,
    regulated: !entry.isAdult && entry.regulated,
    aired,
  }
}

/** Раскладывает выходы по дням, включая даты без релизов. */
export function buildDays(entries: AiringEntry[], start: number, today: number): WeekDay[] {
  const buckets = new Map<number, WeekRow[]>()

  for (const entry of entries) {
    const at = entry.airingAt * 1000
    const key = dayStart(at)
    const bucket = buckets.get(key)

    if (bucket === undefined) buckets.set(key, [toRow(entry, at)])
    else bucket.push(toRow(entry, at))
  }

  const out: WeekDay[] = []

  for (let i = 0; i < CALENDAR_DAYS; i += 1) {
    const key = addDays(start, i)
    const date = new Date(key)
    const weekday = (date.getDay() + 6) % 7
    const rows = buckets.get(key) ?? []
    rows.sort((a, b) => a.at - b.at)

    out.push({
      key,
      word: DAY_SHORT[weekday] ?? '',
      num: String(date.getDate()),
      title:
        `${DAY_FULL[weekday] ?? ''}, ${date.getDate()} ${MONTHS[date.getMonth()] ?? ''}`.trim(),
      today: key === today,
      past: key < today,
      rows,
    })
  }

  return out
}

interface CalendarCache {
  start: number
  found: AiringEntry[]
}

/** Раскладка ответа по показу: отбор 18+ и счёт скрытого стоят до доборов. */
function applyFound(found: AiringEntry[]): void {
  hidden.value = hiddenCount(
    found,
    (entry) => entry.isAdult,
    (entry) => entry.tags ?? entry.regulated,
  )

  const hushed = new Set<number>()
  for (const entry of found) {
    if (!adultAllowed(entry.isAdult, entry.tags ?? entry.regulated))
      hushed.add(dayStart(entry.airingAt * 1000))
  }
  hiddenDays.value = hushed

  entries.value = keepAllowed(
    found,
    (entry) => entry.isAdult,
    (entry) => entry.tags ?? entry.regulated,
  ) as AiringEntry[]
}

/** Всё, что разметка календаря берёт готовым. */
export interface HomeCalendar {
  /** Идёт запрос расписания. */
  busy: Ref<boolean>
  /** Расписание не пришло: без отметки пустая полоса читалась бы как «ничего не выходит». */
  failed: Ref<boolean>
  days: ComputedRef<WeekDay[]>
  /** Выбранный день. Ноль — «тот, что сегодня». */
  picked: Ref<number>
  shown: ComputedRef<WeekDay | null>
  /** Подпись диапазона: «9 — 23 сентября». */
  span: ComputedRef<string>
  /** Чьё расписание показывается. */
  scope: Ref<CalendarScope>
  /** Сколько выходов спрятал отбор 18+: подпись под календарём иначе читалась бы как «ничего не выходит». */
  hidden: Ref<number>
  /** Дни, где выходы спрятал отбор (ключ — начало суток): иначе пустой день говорит «ничего не выходит». */
  hiddenDays: Ref<Set<number>>
  pick: (key: number) => void
  refreshRows: () => void
  /** Смена области показа; выбранный день не трогается: четверг остаётся четвергом. */
  setScope: (next: CalendarScope, mediaIds: number[]) => Promise<void>
  load: (mediaIds: number[]) => Promise<void>
  refreshDate: (mediaIds: number[]) => Promise<void>
}

const entries = ref<AiringEntry[]>([])
const loading = ref(false)
const incomplete = ref(false)
const loadedDays = ref(new Set<number>())
const picked = ref(0)
/** Область показа по умолчанию — «Популярное»: «Моё» пусто у только что установившего
 *  приложение, и календарь открывался бы пустой сеткой. Своё остаётся первым в ряду. */
const scope = ref<CalendarScope>('popular')
const startKey = ref(0)
const todayKey = ref(0)
const hidden = ref(0)
const hiddenDays = ref<Set<number>>(new Set())

/** Счётчик добора: `peek*` не реактивны, и без него полка не пересобралась бы с приходом имени или метки. */
const stamp = ref(0)

/** Номера заходов: старый видит по своему номеру, что его ответ уже не нужен. */
let run = 0
let nameRun = 0
let coverRun = 0
let playRun = 0

/** Верхушка идущих на время сеанса. */
let popularIds: number[] = []

const days = computed<WeekDay[]>(() => {
  void stamp.value
  return startKey.value === 0
    ? []
    : reactive(buildDays(entries.value, startKey.value, todayKey.value))
})

/** Показанный день: выбранный или сегодняшний, если выбор вышел за пределы полосы. */
const shown = computed<WeekDay | null>(() => {
  const list = days.value
  if (list.length === 0) return null

  return (
    list.find((day) => day.key === picked.value) ?? list.find((day) => day.today) ?? list[0] ?? null
  )
})

const awaitingDay = computed(() => !loadedDays.value.has(shown.value?.key ?? 0))
const busy = computed(() => loading.value && awaitingDay.value)
const failed = computed(() => incomplete.value && awaitingDay.value)

const span = computed<string>(() => (startKey.value === 0 ? '' : rangeText(startKey.value)))

/** Русские имена выходов показанного дня (не всей недели): за неделю набралось бы восемь десятков запросов.
 * Экран из-за имени не держим — имя приедет и перерисует полку. */
async function warmNames(): Promise<void> {
  const mine = ++nameRun
  const day = shown.value
  if (day === null) return

  const wanted = [
    ...new Set(
      day.rows.filter((row) => peekRussianName(row.mediaId) === null).map((row) => row.mediaId),
    ),
  ].slice(0, NAME_LIMIT)

  if (wanted.length === 0) return

  try {
    for (let from = 0; from < wanted.length; from += NAME_CHUNK) {
      if (mine !== nameRun) return

      await prefetchRussianNames(wanted.slice(from, from + NAME_CHUNK))
      if (mine !== nameRun) return

      stamp.value += 1
    }
  } catch (e) {
    // Без перевода название останется на латинице — это не повод ругаться.
    Logger('WARN', 'Календарь: русские названия добрать не вышло', e)
  }
}

/** Обложки выходов показанного дня. Потолка нет: выписки едут пачкой до пятидесяти,
 * а `warmLooks` сам помнит спрошенное — повторный зов ничего не стоит. */
async function warmCovers(): Promise<void> {
  const mine = ++coverRun
  const day = shown.value
  if (day === null) return

  const wanted = [
    ...new Set(day.rows.filter((row) => row.cover === null).map((row) => row.mediaId)),
  ]

  if (wanted.length === 0) return

  try {
    const added = await warmLooks(wanted)
    if (mine !== coverRun || added === 0) return

    stamp.value += 1
  } catch (e) {
    // Без обложки плитка останется с буквой названия — это не повод ругаться.
    Logger('WARN', 'Календарь: обложки добрать не вышло', e)
  }
}

/** Выходы недели, попавшие в этот день: у выхода с сервера есть оба названия,
 * у строки — только победившее в старшинстве, а источнику нужно столько, сколько есть. */
function entriesOf(dayKey: number): AiringEntry[] {
  return entries.value.filter((entry) => dayStart(entry.airingAt * 1000) === dayKey)
}

/** Вопрос источникам по одному выходу: по делу нужен номер MAL — метку ставит Kodik, входит только по номеру
 * Шикимори; `airing: true` — факт: у идущего срок хранения отказа короче. */
function askOf(entry: AiringEntry, malId: number | null): PlayAsk {
  const look = peekLook(entry.mediaId)
  const names = [peekRussianName(entry.mediaId), entry.romaji, entry.english, look?.romaji]

  return {
    mediaId: entry.mediaId,
    malId,
    titles: [
      ...new Set(names.filter((name): name is string => typeof name === 'string' && name !== '')),
    ],
    year: look?.seasonYear ?? entry.poster?.seasonYear ?? undefined,
    airing: true,
  }
}

/** Метки доступности выходов показанного дня: склад первым и по всем номерам разом. Номера MAL для Kodik идут
 * лестницей `fetchMalIds`, запрос общий с добором имён. */
async function warmPlay(): Promise<void> {
  const mine = ++playRun
  const day = shown.value
  if (day === null) return

  const wanted = entriesOf(day.key).filter((entry) => peekPlayable(entry.mediaId) === null)
  if (wanted.length === 0) return

  try {
    const primed = await primePlayable(wanted.map((entry) => entry.mediaId))
    if (mine !== playRun) return
    if (primed > 0) refreshCalendarMarks()

    const left = wanted.filter((entry) => peekPlayable(entry.mediaId) === null)
    if (left.length === 0) return

    const malIds = await fetchMalIds(left.map((entry) => entry.mediaId))
    if (mine !== playRun) return

    setupVideoSources()
    requestPlayable(left.map((entry) => askOf(entry, malIds.get(entry.mediaId) ?? null)))
  } catch (e) {
    // Без метки плитка останется без знака — так и задумано, а не с ложным.
    Logger('WARN', 'Календарь: метки доступности не доехали', e)
  }
}

/** Подписка на ответы о доступности живёт с модулем, а не с экраном: неделя переживает уход с Главной, и метка
 * обязана быть на месте при возврате; перерисовка — только когда неделя собрана. */
function refreshCalendarMarks(): void {
  if (startKey.value === 0 || entries.value.length === 0) return
  for (const day of days.value) refreshMarks(day.rows, peekPlayableMark)
}
onPlayableChange(refreshCalendarMarks)

/** Номера для запроса расписания: свои из списка или верхушка популярности (берётся раз за сеанс). */
async function idsFor(area: CalendarScope, mediaIds: number[]): Promise<number[]> {
  if (area === 'mine') return mediaIds

  if (popularIds.length === 0) popularIds = await fetchPopularOngoing(POPULAR_LIMIT)
  return popularIds
}

/** Собирает расписание на текущий диапазон. */
async function fetchRange(mediaIds: number[]): Promise<void> {
  const mine = ++run
  const start = startKey.value
  const area = scope.value
  const cacheKey = `schedule:release-window:${area}`
  incomplete.value = false
  loading.value = true
  loadedDays.value.clear()
  applyFound([])

  try {
    const cached = await dbGet<{ data: CalendarCache }>('mediaCache', cacheKey)
    if (mine !== run) return
    if (cached?.data.start === start) {
      applyFound(cached.data.found)
      warmDay()
      return
    }

    const ids = await idsFor(area, mediaIds)
    if (mine !== run || ids.length === 0) return

    const selected = shown.value?.key ?? todayKey.value
    const next = addDays(selected, 1)
    const end = addDays(start, CALENDAR_DAYS)
    const found: AiringEntry[] = []

    async function loadPart(first: number, after: number): Promise<void> {
      if (first >= after || mine !== run) return
      // Границы AniList строгие. Полночь входит только в новые сутки.
      const from = Math.floor(first / 1000) - 1
      const to = Math.floor(after / 1000)
      const rows = await fetchAiringSchedules(ids, from, to, SCHEDULE_PAGE_LIMIT)
      if (mine !== run) return
      found.push(...rows.filter((row) => row.airingAt > from && row.airingAt < to))
      applyFound(found.slice())
      for (let day = first; day < after; day = addDays(day, 1)) loadedDays.value.add(day)
      const current = shown.value?.key
      if (current !== undefined && current >= first && current < after) warmDay()
    }

    await loadPart(selected, next)
    if (mine !== run) return
    const rest = await Promise.allSettled([loadPart(next, end), loadPart(start, selected)])
    if (mine !== run) return
    for (const result of rest) {
      if (result.status === 'rejected') throw result.reason
    }
    // В кэш попадает только полный диапазон до фильтрации 18+.
    void dbSet('mediaCache', { key: cacheKey, data: { start, found }, ts: Date.now() })
  } catch (e) {
    if (mine !== run) return
    Logger('WARN', 'Календарь: расписание не пришло', e)
    incomplete.value = true
  } finally {
    if (mine === run) loading.value = false
  }
}

function warmDay(): void {
  void warmNames()
  void warmCovers()
  void warmPlay()
}

function updateDate(today: number): void {
  todayKey.value = today
  startKey.value = addDays(today, -DAYS_EACH_SIDE)
}

async function load(mediaIds: number[]): Promise<void> {
  updateDate(dayStart(Date.now()))
  picked.value = 0
  await fetchRange(mediaIds)
}

async function refreshDate(mediaIds: number[]): Promise<void> {
  const today = dayStart(Date.now())
  if (todayKey.value === 0 || todayKey.value === today) return

  const previousToday = todayKey.value
  updateDate(today)
  if (
    picked.value === previousToday ||
    picked.value < startKey.value ||
    picked.value >= addDays(startKey.value, CALENDAR_DAYS)
  ) {
    picked.value = 0
  }
  await fetchRange(mediaIds)
}

/** При смене области сохраняет выбранную дату. */
async function setScope(next: CalendarScope, mediaIds: number[]): Promise<void> {
  if (
    todayKey.value === dayStart(Date.now()) &&
    scope.value === next &&
    !incomplete.value &&
    entries.value.length > 0
  ) {
    return
  }
  scope.value = next
  if (todayKey.value === 0) await load(mediaIds)
  else if (todayKey.value !== dayStart(Date.now())) await refreshDate(mediaIds)
  else await fetchRange(mediaIds)
}

/** Выбор дня: полке тут же нужны имена, обложки и метки того, что в нём выходит. */
function pick(key: number): void {
  picked.value = key
  warmDay()
}

/** Состояние одно на приложение и переживает возврат на Главную. */
const initialSchedule = firstCalendar(
  load,
  () => scope.value === 'popular' && todayKey.value === dayStart(Date.now()) && !failed.value,
)
export const warmCalendar = initialSchedule.warm

export function useHomeCalendar(): HomeCalendar {
  return {
    busy,
    failed,
    days,
    picked,
    shown,
    span,
    scope,
    hidden,
    hiddenDays,
    pick,
    refreshRows: () => {
      stamp.value += 1
    },
    setScope,
    load: initialSchedule.load,
    refreshDate,
  }
}
