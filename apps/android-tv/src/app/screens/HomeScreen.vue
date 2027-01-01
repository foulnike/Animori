<script setup lang="ts">
import LoadSwap from '../../../../../packages/discovery/shelves/LoadSwap.vue'
import LoadingShape from '../../../../../packages/discovery/shelves/LoadingShape.vue'

import { refreshNames, useHomeArt } from '../../../../../packages/discovery/shelves/home-render'
import HomeArtCredit from '../../../../../packages/discovery/HomeArtCredit.vue'
import { vFlow } from '../../../../../packages/discovery/selection-motion'
import '../../../../../packages/discovery/shelves/shelf-headings.css'
import AgeBadge from '../../../../../packages/discovery/shelves/AgeBadge.vue'
// Главная — витрина рекомендаций. Своя полка из памяти коллекции, витрина — через core/recs: сети экран не знает. Пустой отбор — витрина из пяти полок, иначе вертикальная лента.

import {
  defineAsyncComponent,
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from 'vue'

import { pickKey, type CatalogPick } from '@/api/anilist-catalog'
import type { MediaBrief } from '@/api/anilist-media'
import HomeHeroArt from '../../../../../packages/discovery/HomeHeroArt.vue'
import { HERO_STEP_MS, useHomeHero } from '../../../../../packages/discovery/use-home-hero'
import { setupVideoSources } from '@/api/video-sources'
import { genreAllowed, keepAllowed } from '@/core/adult'
import { initCollection, watchCollection } from '@/core/collection'
import { selectEntries } from '@/core/collection-view'
import {
  notOutYet,
  partsCeiling,
  peekLook,
  peekRegulated,
  rememberBrief,
  SOON_STATUS,
  warmLooks,
  type MediaLook,
} from '@/core/media-looks'
import { peekRussianName, prefetchRussianNames } from '@/core/media-title'
import {
  onPlayableChange,
  peekPlayable,
  peekPlayableMark,
  primePlayable,
  requestPlayable,
  type PlayAsk,
  type PlayMark,
} from '@/core/playable'
import {
  distributeShelves,
  feedMore,
  hideRec,
  newFeed,
  recommendationKey,
  homeShelf,
  type ShelfName,
} from '@/core/recs'
import type { SnapshotEntry } from '@/core/snapshot'
import { Logger } from '@/utils/logger'

import SettingsSheet from '../components/SettingsSheet.vue'
import EmptyMark from '../components/EmptyMark.vue'
import FilterSheet from '../components/FilterSheet.vue'
import MediaTile from '../components/MediaTile.vue'
import { gridCols, wholeRows } from '../grid-fit'
import { splashLine } from '../splash'
import { formatWord, GENRE_CHOICES, genreWord, partsShort } from '../labels'
import { navigate } from '../router'
import { tagWord } from '../tag-words'
import { toPlayAsk, toTileRow, type TileRow } from '../tile-row'
import {
  addDays,
  dayStart,
  OWN_STATUSES,
  useHomeCalendar,
  type CalendarScope,
} from './home-calendar'
import { dropFeed, feedKeep } from './home-keep'
import {
  countHomePick,
  emptyHomePick,
  hiddenListIds,
  HIDE_STATUS_CHOICES,
  homePick,
  lastStudio,
  type HomePick,
} from './home-pick'
import HomePlans from '../../../../../packages/discovery/shelves/HomePlans.vue'
import HomeDiscoveryTile from '../../../../../packages/discovery/shelves/HomeDiscoveryTile.vue'
import HomeFilterButton from '../../../../../packages/discovery/shelves/HomeFilterButton.vue'
import HomeStudios from '../../../../../packages/discovery/shelves/HomeStudios.vue'
import HomeTop100 from '../../../../../packages/discovery/shelves/HomeTop100.vue'
import GenreRail from '../../../../../packages/discovery/shelves/GenreRail.vue'
import RecentEpisodes from '../../../../../packages/discovery/shelves/RecentEpisodes.vue'
import TonightGlyph from '../../../../../packages/discovery/tonight/TonightGlyph.vue'
import TileMark from '../../../../../packages/discovery/shelves/TileMark.vue'

/** Сколько постеров класть на свою полку. */
const SHELF_SIZE = 14
const SHELF_FETCH = SHELF_SIZE * 3

/** Фраза плашки на этот запуск: реестр живёт в app/splash.ts, инициализируется он оттуда же при старте. */
const splash = splashLine()

/** Области показа календаря: подписи, подсказки и порядок. Второй пункт назван «Популярное» нарочно:
 * глобального показа у AniList нет вовсе, и подпись, обещающая это, врала бы при каждом открытии. */
const CALENDAR_SCOPES: ReadonlyArray<{ key: CalendarScope; title: string; hint: string }> = [
  { key: 'mine', title: 'Мой список', hint: 'Все записи, кроме брошенных' },
  { key: 'popular', title: 'Популярное', hint: 'Популярные аниме недели' },
]

/** Скольким плиткам добирать русские названия и по скольку за заход. */
const TITLE_DEPTH = 12
const TITLE_CHUNK = 6

/** Сколько заглушек держать на время подъёма снимка. */

/** Ниже этого числа плиток полка не показывается: огрызок из одной-двух картинок после чистки повторов выглядит ошибкой загрузки. */
const SHELF_MIN = 3

/** Сколько плиток добирать в ленту за одно «Показать ещё»: четыре ряда по девять — десктопная норма
 * и только отправная точка. Перед запросом число добирается до целого ряда по фактическим колонкам. */
const FEED_WANT = 36

/** Сколько ждать после первого показа, прежде чем спросить: без паузы каждая плитка уходила бы своим вопросом, а очередь ядра любит оптовые пачки. */
const SEEN_PAUSE_MS = 200

/** Плитка своей полки. Тот же вид, что в списках: вид аниме везде один. */
interface Row {
  mediaId: number
  title: string
  facts: string
  ongoing: boolean
  status: string | null
  ownScore: string | null
  repeat: number
  note: string | null
  own: string | null
  done: number
  soon: boolean
  play: PlayMark | null
  cover: string | null
  color: string | null
  adult: boolean
  /** Регулируемое: не проверяется, нужна карточка. Всегда false для списка. */
  regulated: boolean
}

/** Полка витрины в показе: заголовок и готовые плитки. */
interface Shelf {
  key: string
  title: string
  rows: TileRow[]
}

/** Описание полки витрины: что показать и как назвать. Какой запрос уйдёт — решает ядро
 * по ключу, поэтому своей функции загрузки у полки нет: их было пять на одно и то же. */
interface ShelfDef {
  key: ShelfName
  title: string
}

/** Условие отбора в строке под шапкой: нажатие снимает именно его. */
interface PickChip {
  key: string
  title: string
  kind: 'genre' | 'tag' | 'format' | 'years' | 'status'
  value: string
}

const busy = ref(true)
const trouble = ref('')
const ownRows = ref<Row[]>([])
const recs = ref<Shelf[]>([])
const pendingShelves = ref(new Set<string>())
const slotsForHome = computed(() =>
  shelfDefs().map((def) => {
    const loaded = recs.value.find((row) => row.key === def.key)
    return { ...def, rows: loaded?.rows ?? [], pending: pendingShelves.value.has(def.key) }
  }),
)
const recsPending = ref(false)
const sheetOpen = ref(false)
const feedRows = ref<TileRow[]>([])
const feedBusy = ref(false)
const feedDone = ref(false)

/** Календарь выхода. Всё считает home-calendar, здесь только разметка. */
const {
  busy: calendarBusy,
  failed: calendarFailed,
  days: calendarDays,
  shown: calendarDay,
  pick: pickCalendarDay,
  scope: calendarScope,
  setScope: setCalendarScope,
  load: loadCalendar,
} = useHomeCalendar()

/** Выходы показанного дня. Отдельным computed, а не выражением в разметке: решать,
 * рисовать ли полку, должен скрипт. Потолка у списка нет: полка едет вбок и в высоту не растёт. */
const dayRows = computed(() => calendarDay.value?.rows ?? [])

/** Записи своей полки вне реактивности: плитки пересобираются после добора. */
let ownEntries: SnapshotEntry[] = []

/** Номера своих тайтлов для календаря: нужны ещё раз при смене области показа. */
let calendarIds: number[] = []
const datePicker = ref(false)
const dateButton = ref<HTMLButtonElement | null>(null)
const today = computed(() => calendarDays.value.find((day) => day.today))
function selectDate(key: number) {
  pickCalendarDay(key)
  datePicker.value = false
}
let midnightTimer: ReturnType<typeof setTimeout>
function syncCalendarDate() {
  clearTimeout(midnightTimer)
  const now = Date.now()
  if (today.value && today.value.key !== dayStart(now)) void loadCalendar(calendarIds)
  midnightTimer = setTimeout(syncCalendarDate, addDays(dayStart(now), 1) - now + 250)
}
onMounted(() => {
  syncCalendarDate()
  document.addEventListener('visibilitychange', syncCalendarDate)
})
onBeforeUnmount(() => {
  clearTimeout(midnightTimer)
  document.removeEventListener('visibilitychange', syncCalendarDate)
})

/** Приехавшие полки витрины и их порядок: плитки собираются на показ. */
const staged = new Map<string, MediaBrief[]>()
let activeDefs: ShelfDef[] = []

/** Номера идущих доборов: смена отбора гасит старую работу. */
let lookRun = 0
let titleRun = 0
let playRun = 0
let recsRun = 0
let feedRun = 0
let askRun = 0

/** Показанные плитки, о которых ещё не спрашивали, и номера уже отправленных вопросов.
 * Второе множество нужно потому, что одно аниме стоит и на своей полке, и в витрине, и в ленте. */
const seenTiles = new Set<number>()
const askedTiles = new Set<number>()
let seenTimer: ReturnType<typeof setTimeout> | null = null

/** Общий заход подъёма склада. Вопрос по показу ждёт его: иначе первый экран уедет к чужой службе за тем, что лежит на диске. */
let priming: Promise<void> = Promise.resolve()

/** Стоит ли сейчас хоть одно условие отбора. */
const pickCount = computed(() => countHomePick(homePick.value))
const picked = computed(() => pickCount.value > 0)
const { hero, heroSlides, changeHero, regulated } = useHomeHero(picked)

const collectionRevision = ref(0)
const stopCollection = watchCollection(() => {
  collectionRevision.value++
})
const hiddenIds = computed(() => {
  if (!homePick.value.hiddenStatuses.length) return new Set<number>()
  void collectionRevision.value
  return hiddenListIds(homePick.value.hiddenStatuses)
})
const feedKey = computed(() =>
  JSON.stringify([pickKey(homePick.value), homePick.value.hiddenStatuses, [...hiddenIds.value]]),
)

/** Быстрые жанры под политикой показа взрослого: при выключенном 18+ «Хентая» нет и в быстрой ленте. */
const genreList = computed<string[]>(() => GENRE_CHOICES.filter((genre) => genreAllowed(genre)))

/** Заголовок ленты: под отбором это результат подбора, без него — добавка к каруселям. */
const feedTitle = computed(() => (picked.value ? 'Подбор' : 'Ещё рекомендации'))

/** Показывать ли раздел ленты вообще. */
const feedShown = computed(
  () => feedBusy.value || feedRows.value.length > 0 || (picked.value && feedDone.value),
)

function describe(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}

/** Годы отбора одной подписью. */
function yearsWord(pick: CatalogPick): string {
  if (pick.yearFrom !== null && pick.yearTo !== null) {
    return pick.yearFrom === pick.yearTo
      ? String(pick.yearFrom)
      : `${pick.yearFrom}\u2013${pick.yearTo}`
  }
  if (pick.yearFrom !== null) return `с ${pick.yearFrom}`
  return `по ${pick.yearTo}`
}

/** Условия отбора строкой чипов: видно, чем сужен подбор, и снимается по одному, не открывая меню. */
const pickChips = computed<PickChip[]>(() => {
  const pick = homePick.value
  const out: PickChip[] = []

  for (const genre of pick.genres) {
    out.push({ key: `g:${genre}`, title: genreWord(genre) ?? genre, kind: 'genre', value: genre })
  }
  for (const tag of pick.tags) {
    out.push({ key: `t:${tag}`, title: tagWord(tag), kind: 'tag', value: tag })
  }
  for (const format of pick.formats) {
    out.push({
      key: `f:${format}`,
      title: formatWord(format) ?? format,
      kind: 'format',
      value: format,
    })
  }
  for (const option of HIDE_STATUS_CHOICES) {
    if (pick.hiddenStatuses.includes(option.key)) {
      out.push({ key: `s:${option.key}`, title: option.chip, kind: 'status', value: option.key })
    }
  }
  if (pick.yearFrom !== null || pick.yearTo !== null) {
    out.push({ key: 'y', title: yearsWord(pick), kind: 'years', value: '' })
  }

  return out
})

/** Короткая подпись под названием: вид и год. */
function factsText(look: MediaLook | null): string {
  if (look === null) return ''

  const parts: string[] = []
  const kindWord = formatWord(look.format)
  if (kindWord !== null) parts.push(kindWord)
  if (look.seasonYear !== null) parts.push(String(look.seasonYear))
  return parts.join(' · ')
}

/** Свой счёт частей на постере. */
function ownText(entry: SnapshotEntry, parts: number | null): string | null {
  const short = partsShort()
  if (parts === null) return entry.progress > 0 ? `${entry.progress} ${short}` : null
  return `${entry.progress} / ${parts} ${short}`
}

/** Вопрос об источниках по записи своей полки. Имён берётся столько, сколько есть: снимок
 * хранит латиницу, облик — романдзи, датасет — русское имя. Номер MAL у записи бывает пустым. */
function playAskOf(entry: SnapshotEntry): PlayAsk {
  const look = peekLook(entry.mediaId)
  const names = [
    ...new Set([
      entry.romaji ?? '',
      entry.english ?? '',
      look?.romaji ?? '',
      peekRussianName(entry.mediaId) ?? '',
    ]),
  ]

  return {
    mediaId: entry.mediaId,
    malId: entry.malId ?? null,
    titles: names.filter((name) => name !== ''),
    year: look?.seasonYear ?? undefined,
  }
}

/** Строчка ряда с полки своего списка. */
function toRow(entry: SnapshotEntry): Row {
  const look = peekLook(entry.mediaId)

  // У идущего сезона итога может не быть вовсе: считаем по вышедшему.
  const parts = partsCeiling(look)
  const done =
    parts !== null && parts > 0 && entry.progress > 0 ? Math.min(1, entry.progress / parts) : 0

  return {
    mediaId: entry.mediaId,
    title:
      peekRussianName(entry.mediaId) ??
      entry.romaji ??
      entry.english ??
      look?.romaji ??
      `Аниме #${entry.mediaId}`,
    facts: factsText(look),
    status: entry.status,
    ongoing: look?.status === 'RELEASING',
    repeat: entry.repeat,
    note: entry.notes,
    ownScore: entry.score10 > 0 ? `★ ${entry.score10.toFixed(1)}` : null,
    own: ownText(entry, parts),
    done,
    soon: notOutYet(look),
    play: peekPlayableMark(entry.mediaId),
    cover: look?.cover ?? null,
    color: look?.color ?? null,
    adult: entry.isAdult,
    regulated: peekRegulated(entry.mediaId),
  }
}

function planRow(entry: SnapshotEntry) {
  return { ...toRow(entry), listStatus: entry.status }
}

function redrawOwn(): void {
  ownRows.value = ownEntries.map(toRow)
}

/** Пересобирает плитки ленты подбора из набранного. Взрослое отсеивается при отрисовке:
 * набранное лента держит дольше, чем живёт настройка показа. */
function drawFeed(): void {
  const reserved = new Set(recs.value.flatMap((shelf) => shelf.rows.map((row) => row.mediaId)))
  feedRows.value = keepAllowed(
    feedKeep.items,
    (item) => item.isAdult,
    (item) => item.tags,
  )
    .filter((item) => !reserved.has(item.mediaId))
    .map(toTileRow)
}

/** Добирает обложки своей полки: снимок картинок не хранит. */
async function fillLooks(): Promise<void> {
  const mine = ++lookRun
  const wanted = ownEntries
    .filter((entry) => peekLook(entry.mediaId) === null)
    .map((entry) => entry.mediaId)

  if (wanted.length === 0) return

  try {
    await warmLooks(wanted)
    if (mine !== lookRun) return

    redrawOwn()
  } catch (e) {
    // Без обложки плитка останется с буквой названия — это не повод ругаться.
    Logger('WARN', 'Главная: обложки добрать не вышло', e)
  }
}

/** Добирает русские названия верхним плиткам своей полки. */
async function fillTitles(): Promise<void> {
  const mine = ++titleRun
  const wanted = ownEntries
    .slice(0, TITLE_DEPTH)
    .filter((entry) => peekRussianName(entry.mediaId) === null)
    .map((entry) => entry.mediaId)

  if (wanted.length === 0) return

  try {
    for (let from = 0; from < wanted.length; from += TITLE_CHUNK) {
      if (mine !== titleRun) return

      // Полке нужно только имя: описание и оценки спросит открытая карточка.
      await prefetchRussianNames(wanted.slice(from, from + TITLE_CHUNK))
      if (mine !== titleRun) return

      redrawOwn()
    }
  } catch (e) {
    Logger('WARN', 'Главная: названия добрать не вышло', e)
  }
}

/** Держит подъём склада в общем заходе: askSeen ждёт его целиком, а не ту полку, что приехала последней. */
function keepPriming(job: Promise<void>): void {
  priming = Promise.all([priming, job]).then(() => undefined)
}

/** Поднимает склад доступности по своей полке. Склад лежит в своей базе, отвечает даром и
 * разом по всем номерам, поэтому спрашивается целиком. В сеть за остальным идёт askSeen. */
function loadOwnMarks(): void {
  if (ownEntries.length === 0) return

  const mine = ++playRun
  const job = primePlayable(ownEntries.map((entry) => entry.mediaId))
    .then((primed) => {
      if (mine === playRun && primed > 0) scheduleMarks()
    })
    .catch((e) => {
      Logger('WARN', 'Главная: склад доступности своей полки не поднялся', e)
    })

  keepPriming(job)
}

/** Своя полка: продолжение просмотра и пересмотра. */
function buildOwn(): void {
  // Взрослое отсеивается здесь, на входе: полка — те же свои записи, что и в списках. Фильтр по месту, а не на выдаче: скрытая запись не тянет ни обложку, ни имя, ни вопрос о доступности.
  const watching = selectEntries(
    { status: ['CURRENT', 'REPEATING'], hideAdult: true },
    { key: 'updated' },
  )

  ownEntries = watching.slice(0, SHELF_SIZE)
  redrawOwn()
  void fillLooks()
  void fillTitles()
  loadOwnMarks()

  // Календарю нужны все свои тайтлы, а не четырнадцать на полке: полка обрезана по длине, а неделя — нет. Разницу в закладках держит OWN_STATUSES в home-calendar.
  calendarIds = selectEntries({ status: [...OWN_STATUSES] }).map((entry) => entry.mediaId)
  void loadCalendar(calendarIds)
}

/** Состав витрины. Порядок важен дважды: по нему полки стоят на экране и решается, кому
 * достанется аниме при повторе. Под отбором каруселей нет — там всё говорит лента подбора. */
function shelfDefs(): ShelfDef[] {
  if (picked.value) return []

  return [
    { key: 'taste', title: 'Рекомендации' },
    { key: 'motif', title: 'Похожие на любимое' },
    { key: 'airing', title: 'Сейчас выходит' },
    { key: 'trending', title: 'В тренде' },
    { key: 'top', title: 'Лучшее за всё время' },
  ]
}

/** Собирает полки в показ: приехавшее встаёт на своё место в порядке состава. Аниме показывается
 * ровно на одной полке — у каталога они пересекаются почти наполовину. Взрослое отсеивается здесь, не при загрузке полки. */
function publish(): void {
  const out: Shelf[] = []
  const distributed = distributeShelves(
    activeDefs.map((def) => def.key as ShelfName),
    new Map(
      [...staged].map(([key, items]) => [
        key as ShelfName,
        keepAllowed(
          items,
          (brief) => brief.isAdult,
          (brief) => brief.tags,
        ),
      ]),
    ),
    SHELF_SIZE,
  )

  for (const def of activeDefs) {
    const fresh = distributed.get(def.key as ShelfName) ?? []
    if (fresh.length < SHELF_MIN) continue
    out.push({ key: def.key, title: def.title, rows: fresh.map(toTileRow) })
  }

  recs.value = out
  drawFeed()
}

async function waitForRecs(): Promise<void> {
  if (picked.value || !recsPending.value) return
  await new Promise<void>((resolve) => {
    const stop = watch(recsPending, (pending) => {
      if (pending) return
      stop()
      resolve()
    })
  })
}

// Ответы приходят по одному. За кадр обновляем только метки, без пересборки полок.
let marksFrame = 0
function scheduleMarks(): void {
  if (marksFrame || disposed) return
  marksFrame = requestAnimationFrame(() => {
    marksFrame = 0
    function update(rows: Pick<Row, 'mediaId' | 'play'>[]) {
      for (const row of rows) {
        const mark = peekPlayableMark(row.mediaId)
        if (row.play !== mark) row.play = mark
      }
    }
    update(ownRows.value)
    for (const shelf of recs.value) update(shelf.rows)
    update(feedRows.value)
  })
}
const stopPlayWatch = onPlayableChange(scheduleMarks)

/** Вопрос об источниках по номеру показанной плитки. У своей полки есть номер MAL из снимка, у каталога —
 * заголовки брифа. Анонс не спрашивается вовсе: у него не вышло ни одной части. */
function askFor(mediaId: number): PlayAsk | null {
  const own = ownEntries.find((entry) => entry.mediaId === mediaId)
  if (own !== undefined) return playAskOf(own)

  for (const items of staged.values()) {
    const brief = items.find((item) => item.mediaId === mediaId)
    if (brief === undefined) continue

    return brief.status === SOON_STATUS ? null : toPlayAsk(brief)
  }

  const inFeed = feedKeep.items.find((item) => item.mediaId === mediaId)
  if (inFeed === undefined) return null

  return inFeed.status === SOON_STATUS ? null : toPlayAsk(inFeed)
}

/** Забывает показанное: смена отбора и уход с экрана снимают накопленное вместе с недоспрошенной пачкой. */
function dropSeen(): void {
  askRun++

  if (seenTimer !== null) {
    clearTimeout(seenTimer)
    seenTimer = null
  }

  seenTiles.clear()
  askedTiles.clear()
}

/** Спрашивает чужие службы про показанные плитки одной пачкой. Ждёт подъёма склада: иначе
 * первый экран уедет в сеть за тем, что лежит на диске. Темп дальше держит очередь ядра. */
async function askSeen(): Promise<void> {
  const mine = askRun

  await priming
  if (mine !== askRun) return

  const wanted: PlayAsk[] = []
  for (const mediaId of seenTiles) {
    if (askedTiles.has(mediaId) || peekPlayable(mediaId) !== null) continue

    const ask = askFor(mediaId)
    if (ask === null) continue

    askedTiles.add(mediaId)
    wanted.push(ask)
  }
  seenTiles.clear()

  if (wanted.length === 0) return

  try {
    // Реестр источников собирает не ядро, а слой api. Повторный зов ничего не стоит: сборка идёт один раз.
    setupVideoSources()

    await requestPlayable(wanted)
    if (mine !== askRun) return

    scheduleMarks()
  } catch (e) {
    // Без ответа плитка останется без метки, а не с ложной: так и задумано.
    Logger('WARN', 'Главная: метки доступности не доехали', e)
  }
}

/** Плитка попала в окно: копим номер и спрашиваем пачкой после паузы. */
function onTileSeen(mediaId: number): void {
  if (askedTiles.has(mediaId) || peekPlayable(mediaId) !== null) return

  seenTiles.add(mediaId)
  if (seenTimer !== null) return

  seenTimer = setTimeout(() => {
    seenTimer = null
    void askSeen()
  }, SEEN_PAUSE_MS)
}

/** Добирает русские названия плиткам полки витрины. */
async function warmRecTitles(mine: number, key: string): Promise<void> {
  const items = staged.get(key)
  if (items === undefined) return

  const wanted = items
    .filter((brief) => peekRussianName(brief.mediaId) === null)
    .map((brief) => brief.mediaId)

  try {
    for (let from = 0; from < wanted.length; from += TITLE_CHUNK) {
      if (mine !== recsRun) return

      const chunk = wanted.slice(from, from + TITLE_CHUNK)
      await prefetchRussianNames(chunk)
      if (mine !== recsRun) return
      const ids = new Set(chunk)
      for (const shelf of recs.value) refreshNames(shelf.rows, ids, peekRussianName)
      refreshNames(feedRows.value, ids, peekRussianName)
    }
  } catch (e) {
    Logger('WARN', 'Главная: названия витрины добрать не вышло', e)
  }
}

/** Поднимает склад доступности по приехавшей полке витрины: даром и разом. Вопрос чужим службам
 * ставит показ плитки, а не приезд полки: пять полок — это семь десятков вопросов сразу после запуска. */
function primeShelfMarks(mine: number, key: string): void {
  const items = staged.get(key)
  if (items === undefined || items.length === 0) return

  const job = primePlayable(items.map((brief) => brief.mediaId))
    .then((primed) => {
      if (mine === recsRun && primed > 0) scheduleMarks()
    })
    .catch((e) => {
      Logger('WARN', 'Главная: склад доступности витрины не поднялся', e)
    })

  keepPriming(job)
}

/** Добор одной полки: склад ставится сразу и не ждёт никого, а имена идут заходами. Имя важнее метки. */
async function warmRecShelf(mine: number, key: string): Promise<void> {
  primeShelfMarks(mine, key)
  await warmRecTitles(mine, key)
}

/** Тот же добор для новой порции ленты: склад разом, имена заходами, а вопросы в сеть — по показу. */
async function warmFeed(mine: number, items: MediaBrief[]): Promise<void> {
  const job = primePlayable(items.map((brief) => brief.mediaId))
    .then((primed) => {
      if (mine === feedRun && primed > 0) scheduleMarks()
    })
    .catch((e) => {
      Logger('WARN', 'Главная: склад доступности ленты не поднялся', e)
    })

  keepPriming(job)

  const wanted = items
    .filter((brief) => peekRussianName(brief.mediaId) === null)
    .map((brief) => brief.mediaId)

  try {
    for (let from = 0; from < wanted.length; from += TITLE_CHUNK) {
      if (mine !== feedRun) return

      const chunk = wanted.slice(from, from + TITLE_CHUNK)
      await prefetchRussianNames(chunk)
      if (mine !== feedRun) return
      refreshNames(feedRows.value, new Set(chunk), peekRussianName)
    }
  } catch (e) {
    Logger('WARN', 'Главная: названия ленты добрать не вышло', e)
  }
}

/** Полки витрины: каждая встаёт сама по готовности. Три полки каталога делят один запрос и приезжают вместе. */
let queuedRun = -1
function queuePublish(mine: number): void {
  if (queuedRun === mine) return
  queuedRun = mine
  queueMicrotask(() => {
    if (mine !== recsRun) return
    queuedRun = -1
    publish()
  })
}

function loadRecs(): void {
  const mine = ++recsRun
  staged.clear()
  recs.value = []
  activeDefs = shelfDefs()
  pendingShelves.value = new Set(activeDefs.map((def) => def.key))
  recsPending.value = activeDefs.length > 0

  const tasks = activeDefs.map((def) =>
    homeShelf(
      def.key as ShelfName,
      SHELF_SIZE,
      SHELF_FETCH,
      () => mine === recsRun,
      (items) => {
        staged.set(def.key, items)
        queuePublish(mine)
        void warmRecShelf(mine, def.key)
      },
    )
      .catch((e) => {
        Logger('WARN', `Главная: полка «${def.key}» не доехала`, e)
      })
      .finally(() => {
        if (mine === recsRun) pendingShelves.value.delete(def.key)
      }),
  )

  void Promise.allSettled(tasks).then(() => {
    if (mine === recsRun) recsPending.value = false
  })
}

/** Добирает очередную порцию ленты. Обход помнит страницу и показанные номера, поэтому «Показать ещё» не даёт повторов. */
async function growFeed(mine: number): Promise<void> {
  const run = feedKeep.run
  if (run === null || feedBusy.value) return

  feedBusy.value = true

  // Лента уже нарисована заглушкой, и только теперь видно, сколько колонок влезло. До целого числа рядов
  // добираем вверх; если источнику нечего отдать, `run.done` встанет, и незаконченным останется последний.
  await nextTick()
  const want = wholeRows(FEED_WANT, gridCols(document.querySelector('.am-grid')))

  try {
    await waitForRecs()
    if (mine !== feedRun) return
    const reserved = new Set(recs.value.flatMap((shelf) => shelf.rows.map((row) => row.mediaId)))
    for (const id of hiddenIds.value) reserved.add(id)
    const got = await feedMore(run, want, reserved, () => mine === feedRun)
    if (mine !== feedRun) return

    // Обложки приехали вместе с ответом: кладём их в общую память даром, иначе списки и карточки полезут за тем же второй раз.
    for (const brief of got) rememberBrief(brief)

    feedKeep.items = [...feedKeep.items, ...got]
    feedDone.value = run.done
    drawFeed()

    void warmFeed(mine, got)
  } catch (e) {
    Logger('WARN', 'Главная: лента подбора не доехала', e)
  } finally {
    if (mine === feedRun) feedBusy.value = false
  }
}

/** Заводит ленту под нынешний отбор. Набранное переживает уход на карточку: возврат не должен начинаться с первой страницы. */
function startFeed(): void {
  const mine = ++feedRun
  feedBusy.value = false
  const key = feedKey.value

  if (
    feedKeep.key === key &&
    feedKeep.run !== null &&
    (picked.value || feedKeep.run.profileKey === recommendationKey()) &&
    feedKeep.items.length > 0
  ) {
    feedDone.value = feedKeep.run.done
    drawFeed()
    return
  }

  dropFeed()
  feedKeep.key = key
  feedKeep.run = newFeed({ ...homePick.value }, { includeListed: picked.value })
  feedRows.value = []
  feedDone.value = false
  void growFeed(mine)
}

function onMore(): void {
  void growFeed(feedRun)
}

/** Прячет аниме из витрины и ленты: из памяти сразу, в хранилище — вдогонку. */
function hideOne(mediaId: number): void {
  void hideRec(mediaId)

  for (const items of staged.values()) {
    const at = items.findIndex((brief) => brief.mediaId === mediaId)
    if (at >= 0) items.splice(at, 1)
  }
  publish()

  const inFeed = feedKeep.items.findIndex((brief) => brief.mediaId === mediaId)
  if (inFeed >= 0) {
    feedKeep.items.splice(inFeed, 1)
    drawFeed()
  }
}

/** Чип жанра под шапкой: быстрый отбор без меню. */
function toggleGenre(genre: string): void {
  const pick = homePick.value
  homePick.value = {
    ...pick,
    genres: pick.genres.includes(genre)
      ? pick.genres.filter((item) => item !== genre)
      : [...pick.genres, genre],
  }
}

function dropChip(chip: PickChip): void {
  const pick = homePick.value

  if (chip.kind === 'status') {
    homePick.value = {
      ...pick,
      hiddenStatuses: pick.hiddenStatuses.filter((status) => status !== chip.value),
    }
    return
  }
  if (chip.kind === 'genre') {
    homePick.value = { ...pick, genres: pick.genres.filter((item) => item !== chip.value) }
    return
  }
  if (chip.kind === 'tag') {
    homePick.value = { ...pick, tags: pick.tags.filter((item) => item !== chip.value) }
    return
  }
  if (chip.kind === 'format') {
    homePick.value = { ...pick, formats: pick.formats.filter((item) => item !== chip.value) }
    return
  }

  homePick.value = { ...pick, yearFrom: null, yearTo: null }
}

/** Сброс отбора: витрина возвращается к пяти полкам. */
function resetPick(): void {
  homePick.value = emptyHomePick()
}

/** Меню отдало готовый отбор целиком. */
function onApply(pick: HomePick): void {
  homePick.value = pick
  sheetOpen.value = false
}

const TonightDialog = defineAsyncComponent(
  () => import('../../../../../packages/discovery/tonight/TonightDialog.vue'),
)
const tonight = ref(false)
function homeCandidates(): MediaBrief[] {
  return [...staged.values()].flat().concat(feedKeep.items)
}
function openTonightAnime(id: number) {
  tonight.value = false
  open(id)
}

function open(mediaId: number): void {
  for (const rows of staged.values()) {
    const brief = rows.find((item) => item.mediaId === mediaId)
    if (brief) {
      rememberBrief(brief)
      break
    }
  }
  navigate('media', { id: String(mediaId) })
}

function toLists(): void {
  navigate('lists')
}

function toSearch(): void {
  navigate('search')
}

function toSettings(): void {
  navigate('settings')
}

// Дадим WebView показать шапку и обработать ввод с пульта до создания тяжёлых полок.
const { ready: artReady, vNearShelf } = useHomeArt()
const stage = ref(0)
let disposed = false
let mountFrame = 0
function advanceHome(): void {
  stage.value++
  if (stage.value === 1) void prepareHome()
  if (stage.value < 6 + activeDefs.length) {
    mountFrame = requestAnimationFrame(advanceHome)
  } else {
    stage.value = Infinity
  }
}

async function prepareHome(): Promise<void> {
  try {
    await initCollection()
  } catch (e) {
    if (disposed) return
    trouble.value = describe(e)
    busy.value = false
    return
  }
  if (disposed) return
  busy.value = false
  buildOwn()
  loadRecs()
  startFeed()
}

onMounted(() => {
  mountFrame = requestAnimationFrame(() => {
    mountFrame = requestAnimationFrame(advanceHome)
  })
})

onBeforeUnmount(() => {
  disposed = true
  cancelAnimationFrame(mountFrame)
  cancelAnimationFrame(marksFrame)
  lookRun++
  titleRun++
  playRun++
  recsRun++
  feedRun++
  dropSeen()

  // Очередь живёт дольше экрана: неснятая подписка держала бы всю витрину в памяти и пересобирала её на каждый ответ.
  stopCollection()
  stopPlayWatch()
})

// Страж busy не пускает пересборку до подъёма снимка: иначе витрина встанет на пустом списке. Ключ отбора, а не сам объект: копия с теми же условиями не должна гонять сеть заново.
watch(feedKey, () => {
  if (busy.value) return

  // Прежняя витрина уходит целиком, и недоспрошенная пачка вместе с ней: новые полки поднимут плитки сами.
  dropSeen()
  loadRecs()
  startFeed()
})
</script>

<template>
  <section class="am-page am-tv-home">
    <section
      v-if="!picked && hero"
      data-am-hero="true"
      :style="{ '--hero-tint': hero.tint, '--am-hero-step': HERO_STEP_MS + 'ms' }"
      class="am-home-hero"
    >
      <button
        data-am-first
        class="am-home-hero__open"
        data-am-focus-id="banner"
        type="button"
        aria-labelledby="am-home-hero-title"
        @click="open(hero.mediaId)"
      />
      <template v-if="hero">
        <Transition name="am-home-hero-crossfade" mode="out-in" :duration="650">
          <HomeHeroArt
            v-if="hero"
            :key="hero.mediaId"
            class="am-home-hero__art"
            :class="{ 'am-home-hero__art--your-name': hero.mediaId === 21519 }"
            :slide="hero"
          />
        </Transition>
        <div class="am-home-hero__veil" />
        <HomeArtCredit :media-id="hero.mediaId" />
        <div class="am-home-hero__body">
          <h1
            id="am-home-hero-title"
            :class="{
              'am-home-hero__title--long': hero.title.length > 42,
              'am-home-hero__title--xlong': hero.title.length > 68,
            }"
          >
            {{ hero.title }}
          </h1>
          <div class="am-home-hero__facts">
            <AgeBadge v-if="regulated" tone="blue" />
            <b>★ {{ hero.score.toFixed(1) }}</b
            ><span>{{ hero.year }}</span
            ><span>{{ formatWord(hero.format) }}</span
            ><span>{{ hero.length }}</span>
          </div>
          <p class="am-home-hero__genres">
            {{ hero.genres.join(' · ') }}
          </p>
          <p class="am-home-hero__description">
            {{ hero.detailedDescription }}
          </p>
        </div>
        <div v-if="heroSlides.length > 1" class="am-home-hero__dots" aria-hidden="true">
          <span
            v-for="item in heroSlides"
            :key="item.mediaId"
            :class="{ 'am-home-hero__dot--on': item.mediaId === hero.mediaId }"
          />
        </div>
        <div
          v-if="heroSlides.length > 1"
          class="am-home-hero__navigation"
          role="group"
          aria-label="Слайды баннера"
        >
          <button
            data-am-beside
            class="am-home-hero__arrow"
            type="button"
            aria-label="Предыдущий слайд"
            @click="changeHero(-1)"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14 6-6 6 6 6" /></svg>
          </button>

          <button
            data-am-beside
            class="am-home-hero__arrow"
            type="button"
            aria-label="Следующий слайд"
            @click="changeHero(1)"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m10 6 6 6-6 6" /></svg>
          </button>
        </div>
      </template>
    </section>
    <p v-if="trouble" class="am-error">{{ trouble }}</p>

    <div v-if="!picked" class="am-ink">
      <h2 class="am-h2">{{ splash }}</h2>
      <div class="am-ink__actions" data-am-row>
        <button type="button" class="am-btn am-btn--soft" @click="toLists">
          <TileMark name="bookmark" />Мои списки
        </button>
        <button
          class="am-btn am-btn--soft am-tonight-open"
          type="button"
          aria-haspopup="dialog"
          @click="tonight = true"
        >
          <TonightGlyph name="popcorn" />Что посмотреть сегодня?
        </button>
        <button type="button" class="am-btn am-btn--soft" @click="toSearch">
          <TileMark name="search" />Найти аниме
        </button>
      </div>
    </div>
    <TonightDialog
      v-if="tonight"
      tv
      :local="homeCandidates"
      @close="tonight = false"
      @open="openTonightAnime"
    />
    <RecentEpisodes v-if="!picked && stage >= 1" />

    <section v-if="picked || stage >= 1" class="am-discovery">
      <div class="am-bar">
        <h2 class="am-h2 am-shelf-heading">Жанры</h2>
        <HomeFilterButton
          :count="pickCount"
          :data-am-first="picked ? '' : undefined"
          @click="sheetOpen = true"
        />
      </div>
      <GenreRail :genres="genreList" :selected="homePick.genres" @toggle="toggleGenre" />
    </section>

    <div v-if="picked" class="am-now">
      <button
        v-for="chip in pickChips"
        :key="chip.key"
        class="am-chip am-chip--on"
        type="button"
        @click="dropChip(chip)"
      >
        {{ chip.title }}
        <span class="am-now__off" aria-hidden="true">×</span>
      </button>

      <button class="am-btn am-btn--ghost" type="button" @click="resetPick">Сбросить</button>
    </div>

    <section v-if="!picked && ownRows.length > 0" class="am-shelf am-shelf--mine">
      <div class="am-bar">
        <h2 class="am-h2 am-shelf__head am-shelf-heading">Продолжаю смотреть</h2>
        <span class="am-bar__gap" />
        <button class="am-btn am-btn--ghost" type="button" @click="toLists">К спискам</button>
      </div>

      <ul class="am-rail" data-am-row aria-label="Продолжаю смотреть">
        <MediaTile
          :preview-id="row.mediaId"
          v-for="row in ownRows"
          :key="row.mediaId"
          v-seen="() => onTileSeen(row.mediaId)"
          :title="row.title"
          :facts="row.facts"
          :cover="row.cover"
          :color="row.color"
          :list-status="row.status"
          :ongoing="row.ongoing"
          :own-score="row.ownScore"
          :repeat="row.repeat"
          :note="row.note"
          :own="row.own"
          :done="row.done"
          :soon="row.soon"
          :play="row.play"
          :adult="row.adult"
          :regulated="row.regulated"
          :focus-id="row.mediaId"
          @open="open(row.mediaId)"
        />
      </ul>
    </section>

    <HomePlans
      v-if="!picked && !busy && stage >= 2"
      v-slot="{ row }"
      :to-row="planRow"
      :to-ask="playAskOf"
      @lists="toLists"
    >
      <HomeDiscoveryTile :row="row" @open="open(row.mediaId)" />
    </HomePlans>
    <section v-if="!picked && stage >= 2 && calendarDays.length > 0" class="am-cal">
      <div class="am-cal__bar">
        <h2 class="am-h2 am-shelf-heading">Выход серий</h2>

        <div v-flow class="am-seg" role="group" aria-label="Показывать в календаре">
          <button
            v-for="item in CALENDAR_SCOPES"
            :key="item.key"
            v-tip="item.hint"
            class="am-seg__btn"
            :class="{ 'am-seg__btn--on': calendarScope === item.key }"
            type="button"
            :aria-pressed="calendarScope === item.key"
            @click="setCalendarScope(item.key, calendarIds)"
          >
            {{ item.title }}
          </button>
        </div>
        <button
          ref="dateButton"
          class="am-btn am-cal__choose"
          type="button"
          aria-haspopup="dialog"
          :aria-expanded="datePicker"
          @click="datePicker = true"
        >
          <EmptyMark name="calendar" />{{ calendarDay?.title ?? today?.title ?? 'Календарь' }}
        </button>
      </div>
      <SettingsSheet
        :open="datePicker"
        title="Дата выхода"
        initial-focus=".am-cal__date--selected"
        :return-focus="() => dateButton"
        close-label="Закрыть"
        @close="datePicker = false"
      >
        <div class="am-cal__dates">
          <button
            v-for="day in calendarDays"
            :key="day.key"
            type="button"
            class="am-cal__date"
            :class="{
              'am-cal__date--selected': day.key === calendarDay?.key,
              'am-cal__date--today': day.today,
            }"
            :aria-label="day.title"
            :aria-pressed="day.key === calendarDay?.key"
            @click="selectDate(day.key)"
          >
            <span>{{ day.today ? 'Сегодня' : day.word }}</span>
            <strong>{{ day.num }}</strong>
            <span>{{ day.title.split(' ').at(-1) }}</span>
          </button>
        </div>
      </SettingsSheet>
      <LoadSwap>
        <LoadingShape v-if="calendarBusy && !dayRows.length" label="Загрузка расписания" />

        <p v-else-if="calendarFailed" class="am-cal__note">
          Расписание не загрузилось. Для повторной загрузки нужно подключение к сети.
        </p>

        <!-- День — полка постеров в один ряд с боковой прокруткой, а не список строк. Час и номер серии ушли
     в подпись под названием. Метку доступности календарь добывает сам, всем днём разом.
     data-am-row: прыжок между полками вверх-вниз встаёт на крайний левый постер (dpad.ts). -->
        <ul
          v-else-if="dayRows.length > 0"
          class="am-rail am-cal__rail"
          data-am-row
          aria-label="Выход серий"
        >
          <MediaTile
            :preview-id="row.mediaId"
            v-for="row in dayRows"
            :key="row.key"
            :focus-id="row.mediaId"
            :title="row.title"
            :facts="row.facts"
            :cover="row.cover"
            :color="row.color"
            :play="row.play"
            :adult="row.adult"
            :regulated="row.regulated"
            :list-status="row.listStatus"
            :score="row.score"
            :own="row.own"
            :done="row.done"
            :ongoing="row.ongoing"
            :soon="row.soon"
            @open="open(row.mediaId)"
          />
        </ul>

        <!-- Пустой день — тоже пустое состояние, и знак у него тот же, что у крупных: лист календаря. -->
        <p v-else class="am-cal__note am-cal__note--none">
          <span class="am-cal__mark"><EmptyMark name="calendar" /></span>
          <span>В этот день ничего не выходит</span>
        </p>
      </LoadSwap>
    </section>
    <HomeStudios v-if="!picked && stage >= 3" v-model:studio-id="lastStudio" @open="open" />
    <HomeTop100 v-if="!picked && stage >= 5" @open="open" />

    <LoadingShape v-if="busy || stage < 6" class="am-shelf" label="Загрузка полок" />

    <template v-else>
      <!-- v-seen на плитке: метку доступности спрашиваем только про то, что попало в окно.
     Карусель едет вбок, и её хвост не виден вовсе, пока туда не прокрутят. -->
      <template v-for="shelf in slotsForHome.slice(0, stage - 5)" :key="shelf.key">
        <LoadSwap>
          <section
            v-if="shelf.pending || shelf.rows.length"
            :data-wait="!shelf.rows.length ? '' : undefined"
            v-near-shelf="shelf.key"
            class="am-shelf"
          >
            <div class="am-bar">
              <h2 class="am-h2 am-shelf-heading">{{ shelf.title }}</h2>
            </div>
            <LoadSwap>
              <LoadingShape v-if="!shelf.rows.length" :label="shelf.title" />
              <ul class="am-rail" data-am-row v-else :aria-label="shelf.title">
                <MediaTile
                  :preview-id="row.mediaId"
                  v-for="row in shelf.rows"
                  :defer-art="!artReady.has(shelf.key)"
                  :key="row.mediaId"
                  v-seen="() => onTileSeen(row.mediaId)"
                  :title="row.title"
                  :facts="row.facts"
                  :cover="row.cover"
                  :color="row.color"
                  :score="row.score"
                  :list-status="row.listStatus"
                  :ongoing="row.ongoing"
                  :repeat="row.repeat"
                  :note="row.note"
                  :own="row.own"
                  :done="row.done"
                  :soon="row.soon"
                  :play="row.play"
                  :adult="row.adult"
                  :regulated="row.regulated"
                  :focus-id="row.mediaId"
                  hidable
                  @open="open(row.mediaId)"
                  @hide="hideOne(row.mediaId)"
                />
              </ul>
            </LoadSwap>
          </section>
        </LoadSwap>
      </template>

      <!-- Лента подбора: тот же вид плиток, но сеткой и без конца. -->
      <LoadSwap>
        <section
          :data-wait="feedBusy && !feedRows.length ? '' : undefined"
          v-if="feedShown && stage >= 6 + recs.length"
          v-near-shelf="'feed'"
          class="am-shelf"
        >
          <div class="am-bar">
            <h2 class="am-h2 am-shelf-heading">{{ feedTitle }}</h2>
          </div>
          <LoadSwap>
            <ul v-if="feedRows.length > 0" class="am-grid" data-am-row>
              <MediaTile
                :preview-id="row.mediaId"
                v-for="row in feedRows"
                v-memo="[row, row.title, row.play, picked, artReady.has('feed')]"
                :defer-art="!picked && !artReady.has('feed')"
                :key="row.mediaId"
                v-seen="() => onTileSeen(row.mediaId)"
                :title="row.title"
                :facts="row.facts"
                :cover="row.cover"
                :color="row.color"
                :score="row.score"
                :list-status="row.listStatus"
                :ongoing="row.ongoing"
                :repeat="row.repeat"
                :note="row.note"
                :own="row.own"
                :done="row.done"
                :soon="row.soon"
                :play="row.play"
                :adult="row.adult"
                :regulated="row.regulated"
                :focus-id="row.mediaId"
                hidable
                @open="open(row.mediaId)"
                @hide="hideOne(row.mediaId)"
              />
            </ul>

            <LoadingShape v-else-if="feedBusy" kind="grid" label="Загрузка рекомендаций" />

            <div v-else class="am-empty">
              <span class="am-empty__mark"><EmptyMark name="sieve" /></span>
              <span>Нет результатов</span>

              <div class="am-empty__acts">
                <button class="am-btn" type="button" @click="resetPick">Сбросить фильтры</button>
              </div>
            </div>
          </LoadSwap>

          <div v-if="!feedDone && feedRows.length > 0" class="am-more">
            <button class="am-btn am-btn--soft" type="button" :disabled="feedBusy" @click="onMore">
              <span
                v-if="feedBusy"
                class="am-skeleton"
                style="display: block; width: 7em; height: 1em"
                role="status"
                aria-label="Загрузка"
              /><span v-else>Показать ещё</span>
            </button>
          </div>
        </section>
      </LoadSwap>

      <div
        v-if="!recsPending && !feedShown && ownRows.length === 0 && recs.length === 0"
        class="am-empty"
      >
        <span class="am-empty__mark"><EmptyMark name="tray" /></span>
        <span>Свой список пуст, а каталог не ответил.</span>
        <span>Когда сеть вернётся, здесь появятся рекомендации.</span>

        <div class="am-empty__acts">
          <button class="am-btn" type="button" @click="toSearch">Найти аниме</button>
          <!-- Подпись перенесена вместе с блоком из ПК-версии и там была правильной: перенос
               с AniList есть в настройках приложения. На приставке входа в AniList нет, и
               кнопка вела в настройки, где переносить нечего — обещание без действия.
               Переносить приставка умеет, но с Шикимори, и он здесь единственный. -->
          <button class="am-btn am-btn--ghost" type="button" @click="toSettings">
            Перенести список с Шикимори
          </button>
        </div>
      </div>
    </template>

    <FilterSheet :open="sheetOpen" :pick="homePick" @close="sheetOpen = false" @apply="onApply" />
  </section>
</template>

<style scoped>
.am-ink__actions {
  flex-wrap: wrap;
  justify-content: flex-end;
  max-width: 100%;
}
.am-ink {
  flex-wrap: wrap;
}
.am-ink .am-h2 {
  flex: 1 1 200px;
}
.am-tonight-open .tonight-glyph {
  width: 20px;
  height: 20px;
}
/* The focus target stays mounted; only its complete slide fades out and in. */
.am-home-hero {
  position: relative;
  height: 330px;
  flex: none;
  overflow: hidden;
  isolation: isolate;
  background: var(--am-panel);
  border: 1px solid var(--am-line);
  border-radius: var(--am-r-l);
}
.am-home-hero__open {
  position: absolute;
  inset: 0;
  z-index: 3;
  padding: 0;
  border: 0;
  border-radius: inherit;
  background: transparent;
  outline: none;
  box-shadow: none;
  cursor: pointer;
}
.am-home-hero__open:focus {
  outline: 2px solid var(--am-accent);
  outline-offset: -3px;
  box-shadow: none;
}
.am-home-hero__art,
.am-home-hero__veil {
  position: absolute;
  inset: 0;
}
.am-home-hero__art {
  z-index: 0;
  opacity: 0.96;
}

/* https://wallhaven.cc/w/odevvm */
.am-home-hero__art.am-home-hero__art--your-name::after {
  inset: 0 0 0 auto;
  width: 76%;
  background-image: url('./your-name-comet.webp');
  background-position: 70% 65%;
}

.am-home-hero__veil {
  z-index: 1;
  background:
    linear-gradient(115deg, color-mix(in srgb, var(--hero-tint) 16%, transparent), transparent 70%),
    linear-gradient(
      90deg,
      var(--am-panel),
      color-mix(in srgb, var(--am-panel) 78%, transparent) 48%,
      transparent
    ),
    linear-gradient(0deg, var(--am-panel), transparent 44%);
}
.am-home-hero .am-art-credit {
  right: 2%;
  bottom: 10px;
  font-size: clamp(14px, 1.1vw, 23px);
}

.am-home-hero__body {
  position: relative;
  z-index: 2;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 12px;
  width: 68%;
  height: 100%;
  padding: 28px;
  min-width: 0;
  overflow: hidden;
}
.am-home-hero__body > * {
  flex: none;
  min-width: 0;
}
.am-home-hero h1 {
  margin: 0;
  font-size: 32px;
  line-height: 1.2;
  max-height: 2.4em;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  overflow-wrap: anywhere;
}
.am-home-hero h1.am-home-hero__title--long {
  font-size: 27px;
}
.am-home-hero h1.am-home-hero__title--xlong {
  font-size: 23px;
}
.am-home-hero__facts {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 30px;
  white-space: nowrap;
  overflow: hidden;
  font-size: 13px;
  color: var(--am-dim);
}
.am-home-hero__facts b {
  flex: none;
  padding: 4px 8px;
  color: #07111f;
  background: #75b8ff;
  border-radius: var(--am-r-s);
  line-height: 20px;
}
.am-home-hero p {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  overflow: hidden;
  overflow-wrap: anywhere;
  margin: 0;
  color: var(--am-dim);
}
.am-home-hero__genres {
  font-size: 12px;
  line-height: 18px;
  max-height: 36px;
  -webkit-line-clamp: 2;
}
.am-home-hero__navigation {
  position: absolute;
  top: 20px;
  right: 24px;
  z-index: 4;
  display: flex;
  align-items: center;
  gap: 10px;
}
.am-home-hero__arrow {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  padding: 0;
  border: 1px solid var(--am-line-soft);
  border-radius: var(--am-r-cap);
  background: var(--am-glass-deep);
  color: var(--am-text);
  cursor: pointer;
  opacity: 0.6;
  transition: opacity var(--am-fast) var(--am-ease);
}
.am-home-hero__arrow svg {
  width: 24px;
  height: 24px;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
}
.am-home-hero__arrow:focus-visible {
  outline: 2px solid var(--am-accent);
  outline-offset: 2px;
  box-shadow: none;
  opacity: 1;
}
.am-home-hero-crossfade-enter-active,
.am-home-hero-crossfade-leave-active {
  transition: opacity 0.65s ease-in-out !important;
}
.am-home-hero-crossfade-enter-from,
.am-home-hero-crossfade-leave-to {
  opacity: 0 !important;
}
@media (prefers-reduced-motion: reduce) {
  .am-home-hero-crossfade-enter-active,
  .am-home-hero-crossfade-leave-active {
    transition: none !important;
  }
}

.am-cal {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px 14px 14px;
  background: var(--am-glass);
  border: 1px solid var(--am-line-soft);
  border-radius: var(--am-r-xl);
  box-shadow: inset 0 1px 0 var(--am-edge);
  backdrop-filter: blur(var(--am-blur)) saturate(1.4);
}

/* Строки по центру, а не по базовой линии: в полосе стоит переключатель области показа, и по
   базовой линии он вставал бы на одну линию с подписью недели, а не с заголовком. */
.am-cal__bar {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;
}

.am-cal__rail {
  gap: 12px;
  padding: 10px 4px 8px;
}

.am-cal__note {
  margin: 0;
  padding: 4px 2px;
  font-size: 12.5px;
  color: var(--am-faint);
}

/* Пустой день: знак и слова в одну строку. Остальные два примечания календаря остаются простым
   текстом: это ожидание и отказ, а не пустота, и знак у них был бы ложью. */
.am-cal__note--none {
  display: flex;
  align-items: center;
  gap: 8px;
}

/* Кегль знака. Знак берёт размер от кегля места (width: 1em), и здесь это 16 вместо общих 34: в строке
   примечания крупный знак раздул бы её втрое, а при кегле примечания штрих выходил тоньше пикселя. */
.am-cal__mark {
  flex: none;
  font-size: 16px;
}

/* Что сейчас в отборе: снимается по одному нажатием на сам чип. */
.am-now {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}

.am-now__off {
  margin-left: 2px;
  font-size: 13px;
  opacity: 0.7;
}

/* Кнопки в пустом состоянии: выход есть сразу, а не в совете текстом. */
.am-empty__acts {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  justify-content: center;
  margin-top: 6px;
}

/* «Показать ещё» по центру под сеткой: у края страницы кнопку приходилось бы искать глазами после каждой порции. */
.am-more {
  display: flex;
  justify-content: center;
  padding: 6px 0 10px;
}

.am-rail {
  justify-content: start;
}

.am-hold__line {
  display: block;
  width: 72%;
  height: 12px;
  border-radius: var(--am-r-s);
}
.am-cal__choose {
  gap: 8px;
}
.am-cal__choose :deep(svg) {
  width: 18px;
  height: 18px;
}
.am-cal__dates {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 8px;
}
.am-cal__date {
  display: grid;
  place-items: center;
  gap: 2px;
  color: var(--am-dim);
  background: var(--am-fill-1);
  border: 1px solid var(--am-line);
  border-radius: 6px;
  padding: 8px 0;
  font: 500 clamp(12px, 1vw, 16px)/1.2 system-ui;
}
.am-cal__date strong {
  font-size: clamp(20px, 2vw, 30px);
  color: var(--am-text);
}
.am-cal__date--today span:first-child {
  color: var(--am-accent);
}
.am-cal__date--selected {
  background: rgb(var(--am-accent-rgb) / 0.18);
  border-color: var(--am-accent);
}
.am-cal__date:focus-visible {
  outline: 2px solid var(--am-text);
  outline-offset: -2px;
}
</style>
