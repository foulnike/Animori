<script setup lang="ts">
import LoadSwap from '../../../../../packages/discovery/shelves/LoadSwap.vue'
import LoadingShape from '../../../../../packages/discovery/shelves/LoadingShape.vue'

import {
  refreshMarks,
  refreshNames,
  useHomeArt,
} from '../../../../../packages/discovery/shelves/home-render'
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

import { fetchShelf, pickKey, type CatalogPick } from '@/api/anilist-catalog'
import { useTilePress, type PressTile } from './tile-press'
import { homeEntryLook } from '../../../../../packages/discovery/shelves/home-entry'
import type { MediaBrief } from '@/api/anilist-media'
import { HERO_STEP_MS, useHomeHero } from '../../../../../packages/discovery/use-home-hero'
import { setupVideoSources } from '@/api/video-sources'
import { genreAllowed, keepAllowed } from '@/core/adult'
import {
  editEntry,
  getEntry,
  initCollection,
  watchCollection,
  type EntryLook,
} from '@/core/collection'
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

import EmptyMark from '../components/EmptyMark.vue'
import EntrySheet from '../components/EntrySheet.vue'
import FilterSheet from '../components/FilterSheet.vue'
import MediaTile from '../components/MediaTile.vue'
import PressMenu from '../components/PressMenu.vue'
import { gridCols, wholeRows } from '../grid-fit'
import { splashLine } from '../splash'
import { formatWord, GENRE_CHOICES, genreWord, partsShort } from '../labels'
import { navigate } from '../router'
import { tagWord } from '../tag-words'
import { toPlayAsk, toTileRow, type TileRow } from '../tile-row'
import { OWN_STATUSES, useHomeCalendar, type CalendarScope } from './home-calendar'
import { dropFeed, feedKeep } from './home-keep'
import {
  countHomePick,
  emptyHomePick,
  hiddenListIds,
  HIDE_STATUS_CHOICES,
  homePick,
  type HomePick,
} from './home-pick'
import { rollPlayableAnime } from './home-random'
import GenreRail from '../../../../../packages/discovery/shelves/GenreRail.vue'
import HomeInk from './HomeInk.vue'
import HomeDiscoveryTile from '../../../../../packages/discovery/shelves/HomeDiscoveryTile.vue'
import HomePlans from '../../../../../packages/discovery/shelves/HomePlans.vue'
import HomeSplashActions from './HomeSplashActions.vue'
import HomeFilterButton from '../../../../../packages/discovery/shelves/HomeFilterButton.vue'
import HomeStudios from '../../../../../packages/discovery/shelves/HomeStudios.vue'
import HomeTop100 from '../../../../../packages/discovery/shelves/HomeTop100.vue'
import RecentEpisodes from '../../../../../packages/discovery/shelves/RecentEpisodes.vue'
import HomeSectionTabs from '../../../../../packages/discovery/shelves/HomeSectionTabs.vue'
import TonightGlyph from '../../../../../packages/discovery/tonight/TonightGlyph.vue'
import TileMark from '../../../../../packages/discovery/shelves/TileMark.vue'
import HomeRail from '../components/HomeRail.vue'

/** Сколько постеров класть на свою полку. */
const SHELF_SIZE = 14
const SHELF_FETCH = SHELF_SIZE * 3

/** Фраза плашки на этот запуск: реестр в app/splash.ts, инициализируется он оттуда же при старте. */
const splash = splashLine()

/** Области показа календаря: подписи, подсказки и порядок. Второй пункт назван «Популярное» нарочно:
 * глобального показа у AniList нет вовсе, и подпись, обещающая это, врала бы при каждом открытии. */
const CALENDAR_SCOPES: ReadonlyArray<{
  key: CalendarScope
  label: string
  hint: string
  icon: 'bookmark' | 'trend'
}> = [
  { key: 'mine', label: 'Мой список', icon: 'bookmark', hint: 'Все записи, кроме брошенных' },
  { key: 'popular', label: 'Популярное', icon: 'trend', hint: 'Популярные аниме недели' },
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
  listStatus: string | null
  ownScore: string | null
  repeat: number
  note: string | null
  ongoing: boolean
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
  scope: calendarScope,
  pick: pickDay,
  setScope: setCalendarScope,
  load: loadCalendar,
  refreshDate: refreshCalendarDate,
  refreshRows: refreshCalendarRows,
} = useHomeCalendar()

/** Выходы показанного дня. Отдельным computed, а не выражением в разметке: решать,
 * рисовать ли полку, должен скрипт. Потолка у списка нет: полка едет вбок и в высоту не растёт. */
const dayRows = computed(() => calendarDay.value?.rows ?? [])
const calendarStrip = ref<HTMLElement | null>(null)

function refreshCalendar(): void {
  if (!document.hidden) void refreshCalendarDate(calendarIds)
}

watch(
  [calendarStrip, () => calendarDay.value?.key],
  ([strip]) => {
    const day = strip?.querySelector<HTMLElement>('.am-cal__day--on')
    if (strip && day) {
      strip.scrollLeft +=
        day.getBoundingClientRect().left -
        strip.getBoundingClientRect().left +
        (day.offsetWidth - strip.clientWidth) / 2
    }
  },
  { flush: 'post' },
)

/** Записи своей полки вне реактивности: плитки пересобираются после добора. */
let ownEntries: SnapshotEntry[] = []

/** Номера своих тайтлов для календаря: нужны ещё раз при смене области показа. */
let calendarIds: number[] = []

/** Приехавшие полки витрины и их порядок: плитки собираются на показ. */
const staged = new Map<string, MediaBrief[]>()
let heroTouch: { x: number; y: number } | null = null
let heroSuppressClickUntil = 0

function startHeroSwipe(event: TouchEvent): void {
  heroTouch = null
  if (event.touches.length !== 1) return
  const touch = event.touches[0]
  if (touch) heroTouch = { x: touch.clientX, y: touch.clientY }
}

function endHeroSwipe(event: TouchEvent): void {
  const start = heroTouch
  heroTouch = null
  const touch = event.changedTouches[0]
  if (!start || !touch) return
  const dx = touch.clientX - start.x
  const dy = touch.clientY - start.y
  if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.5) return
  // Suppress the synthetic tap even when only one slide is ready.
  heroSuppressClickUntil = Date.now() + 700
  changeHero(dx < 0 ? 1 : -1)
}

function openHero(event: MouseEvent): void {
  if (!hero.value || (event.detail > 0 && Date.now() < heroSuppressClickUntil)) return
  open(hero.value.mediaId)
}

let activeDefs: ShelfDef[] = []

/** Номера идущих доборов: смена отбора гасит старую работу. */
let lookRun = 0
let titleRun = 0
let playRun = 0
const { ready: artReady, vNearShelf } = useHomeArt()
let disposed = false
let recsRun = 0
let queuedRun = 0
// Полки из памяти приходят одновременно. Распределяем их один раз до отрисовки Vue.
function queuePublish(mine: number) {
  if (queuedRun === mine) return
  queuedRun = mine
  queueMicrotask(() => {
    if (mine !== recsRun) return
    queuedRun = 0
    publish()
  })
}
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
const picked = computed(() => pickCount.value > 0)

/** Сколько условий в отборе: число на кнопке «Фильтры». */
const pickCount = computed(() => countHomePick(homePick.value))
const { hero, heroSlides, changeHero, heroIndex, regulated } = useHomeHero(picked, true)
const collectionRevision = ref(0)
const hiddenIds = computed(() => {
  void collectionRevision.value
  return busy.value ? new Set<number>() : hiddenListIds(homePick.value.hiddenStatuses)
})
const feedKey = computed(() =>
  JSON.stringify([pickKey(homePick.value), [...hiddenIds.value], homePick.value.hiddenStatuses]),
)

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
  if (pick.yearFrom !== null || pick.yearTo !== null) {
    out.push({ key: 'y', title: yearsWord(pick), kind: 'years', value: '' })
  }

  for (const option of HIDE_STATUS_CHOICES) {
    if (homePick.value.hiddenStatuses.includes(option.key)) {
      out.push({ key: option.key, title: option.chip, kind: 'status', value: option.key })
    }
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
    listStatus: entry.status,
    ongoing: look?.status === 'RELEASING',
    repeat: entry.repeat,
    note: entry.notes || null,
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
    .filter((item) => !reserved.has(item.mediaId) && !hiddenIds.value.has(item.mediaId))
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
      if (mine === playRun && primed > 0) refreshMarks(ownRows.value, peekPlayableMark)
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
}

// Закрытая правка может изменить сразу несколько полей. Обновляем витрину один раз за такт.
const stopCollection = watchCollection(() => {
  collectionRevision.value++
})

watch(collectionRevision, () => {
  if (busy.value) return
  buildOwn()
  refreshCalendarRows()
  publish()
})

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

// Очередь доступности отвечает вразброд и по одному аниме, причём один ответ часто касается разом и своей полки, и витрины, и ленты: рисуем всё три.
function refreshShelves() {
  for (const shelf of recs.value) refreshMarks(shelf.rows, peekPlayableMark)
}
const stopPlayWatch = onPlayableChange(() => {
  refreshMarks(ownRows.value, peekPlayableMark)
  refreshShelves()
  refreshMarks(feedRows.value, peekPlayableMark)
})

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

    requestPlayable(wanted)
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
      if (mine === recsRun && primed > 0) refreshShelves()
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
      if (mine === feedRun && primed > 0) refreshMarks(feedRows.value, peekPlayableMark)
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

const press = ref<PressTile | null>(null)
const edit = ref<PressTile | null>(null)
const pressEvents = useTilePress((tile) => {
  press.value = tile
})

/** Снимок записи на момент открытия листа: черновик листа живёт от пропов. */
const editSnap = computed(() => {
  const tile = edit.value
  if (tile === null) return null

  const entry = getEntry(tile.mediaId)
  return {
    status: entry?.status ?? '',
    score10: entry?.score10 ?? 0,
    progress: entry?.progress ?? 0,
    repeat: entry?.repeat ?? 0,
    startedAt: entry?.startedAt ?? null,
    completedAt: entry?.completedAt ?? null,
    notes: entry?.notes ?? null,
  }
})

/** Правка из домашнего листа: тот же путь, что с карточки — editEntry с обликом. */
function editPartsFor(tile: PressTile): number | null {
  const look = editLookFor(tile)
  return partsCeiling({
    episodes: look.episodes ?? getEntry(tile.mediaId)?.episodes ?? null,
    airingEpisode: look.airingEpisode ?? null,
  })
}

function editLookFor(tile: PressTile): EntryLook {
  const brief =
    tile.look ??
    [...staged.values()].flat().find((item) => item.mediaId === tile.mediaId) ??
    feedKeep.items.find((item) => item.mediaId === tile.mediaId)
  return homeEntryLook(tile, brief)
}

function editSend(
  kind: 'status' | 'score' | 'progress' | 'repeat' | 'startedAt' | 'completedAt' | 'notes',
  value: string | number | null,
): void {
  const tile = edit.value
  if (tile === null) return

  editEntry(tile.mediaId, kind, value, editLookFor(tile))
}

function onEditRemove(): void {
  const tile = edit.value
  if (tile !== null) {
    editEntry(tile.mediaId, 'remove', null, editLookFor(tile))
  }
  edit.value = null
}

function pressEdit(): void {
  edit.value = press.value
  press.value = null
}

function pressHide(): void {
  const tile = press.value
  press.value = null
  if (tile !== null) hideOne(tile.mediaId)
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

  if (chip.kind === 'status') {
    homePick.value = {
      ...pick,
      hiddenStatuses: pick.hiddenStatuses.filter((status) => status !== chip.value),
    }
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

async function findRandomAnime(): Promise<number | null> {
  const local = [...staged.values()].flat()
  if (local.length && Math.random() < 0.65) {
    const found = await rollPlayableAnime(local)
    if (found !== null) return found
  }
  const page = await fetchShelf('trending', undefined, 1 + Math.floor(Math.random() * 5))
  return rollPlayableAnime([...page.items, ...local])
}

function toSearch(): void {
  navigate('search')
}

function toSettings(): void {
  navigate('settings')
}

onMounted(() => {
  document.addEventListener('visibilitychange', refreshCalendar)
  void (async () => {
    try {
      // Подъём снимка без сети: главная должна открываться и при лежащем API.
      await initCollection()
    } catch (e) {
      trouble.value = describe(e)
      busy.value = false
      return
    }

    if (disposed) return
    busy.value = false
    buildOwn()
    void loadCalendar(calendarIds)
    loadRecs()
    startFeed()
  })()
})

onBeforeUnmount(() => {
  disposed = true
  lookRun++
  titleRun++
  playRun++
  recsRun++
  feedRun++
  dropSeen()

  document.removeEventListener('visibilitychange', refreshCalendar)

  // Очередь живёт дольше экрана: неснятая подписка держала бы всю витрину в памяти и пересобирала её на каждый ответ.
  stopPlayWatch()
  stopCollection()
})

// При выборе жанра верхние полки исчезают. Старая позиция прокрутки оказалась бы в середине выдачи.
watch(
  picked,
  () => {
    window.scrollTo({ top: 0, behavior: 'instant' })
  },
  { flush: 'post' },
)

// Страж busy не пускает пересборку до подъёма снимка: иначе витрина встанет на пустом списке. Ключ отбора, а не сам объект: копия с теми же условиями не должна гонять сеть заново.
watch(feedKey, (key) => {
  if (busy.value || feedKeep.key === key) return

  // Прежняя витрина уходит целиком, и недоспрошенная пачка вместе с ней: новые полки поднимут плитки сами.
  dropSeen()
  loadRecs()
  startFeed()
})
</script>

<template>
  <section class="am-page am-home">
    <section
      v-if="!picked && hero"
      data-am-hero="true"
      :style="{ '--hero-tint': hero.tint }"
      class="am-home-hero"
      aria-label="Популярное аниме"
    >
      <div
        class="am-home-hero__slide"
        :class="{ 'am-home-hero__slide--with-poster': hero.poster }"
        @touchstart.passive="startHeroSwipe"
        @touchend.passive="endHeroSwipe"
        @touchcancel="heroTouch = null"
      >
        <template v-if="hero">
          <Transition name="am-home-hero-crossfade">
            <div
              :key="hero.mediaId"
              class="am-home-hero__art"
              :style="{
                backgroundImage: 'url(' + hero.image + ')',
                backgroundPosition: hero.focus,
              }"
            />
          </Transition>
          <div class="am-home-hero__veil" />
          <HomeArtCredit :media-id="hero.mediaId" />
          <button
            class="am-home-hero__open"
            type="button"
            aria-labelledby="am-home-hero-title"
            @click="openHero"
          />
          <img
            v-if="hero.poster"
            class="am-poster am-home-hero__poster"
            :src="hero.poster"
            fetchpriority="high"
            alt=""
            decoding="async"
            draggable="false"
          />
          <div class="am-home-hero__body">
            <h1 id="am-home-hero-title">{{ hero.title }}</h1>
            <ul class="am-home-hero__genres" aria-label="Жанры">
              <li v-for="genre in hero.genres" :key="genre">{{ genre }}</li>
            </ul>
            <div class="am-home-hero__facts">
              <AgeBadge v-if="regulated" tone="blue" />
              <b>★ {{ hero.score.toFixed(1) }}</b>
              <span>{{ hero.year }}</span>
              <span>{{ formatWord(hero.format) }}</span>
              <span>{{ hero.length }}</span>
            </div>
          </div>
          <p class="am-home-hero__description">{{ hero.description }}</p>
          <div
            v-if="heroSlides.length > 1"
            class="am-home-hero__dots"
            :style="{ '--am-hero-duration': HERO_STEP_MS + 'ms' }"
            role="img"
            :aria-label="`Слайд ${heroIndex + 1} из ${heroSlides.length}`"
          >
            <span
              v-for="item in heroSlides"
              :key="item.mediaId"
              class="am-home-hero__dot"
              :class="{ 'am-home-hero__dot--on': item.mediaId === hero.mediaId }"
            />
          </div>
        </template>
      </div>
    </section>
    <section v-if="!picked" class="am-splash">
      <HomeInk compact />
      <div class="am-splash__content">
        <p>{{ splash }}</p>
        <div class="am-splash__shortcuts">
          <button class="am-btn" type="button" @click="navigate('lists')">
            <TileMark name="bookmark" />Мои списки
          </button>
          <button class="am-btn" type="button" @click="toSearch">
            <TileMark name="search" />Найти аниме
          </button>
          <button
            class="am-btn am-btn--soft am-tonight-open"
            type="button"
            aria-haspopup="dialog"
            @click="tonight = true"
          >
            <TonightGlyph name="popcorn" />Что посмотреть сегодня?
          </button>
        </div>
        <HomeSplashActions
          :catalog-loading="busy"
          :find-random-anime="findRandomAnime"
          @open="open"
        />
      </div>
    </section>
    <TonightDialog
      phone
      v-if="tonight"
      :local="homeCandidates"
      @close="tonight = false"
      @open="openTonightAnime"
    />
    <RecentEpisodes v-if="!picked" />

    <section class="am-discovery">
      <div class="am-bar">
        <h2 class="am-h2 am-shelf-heading">Жанры</h2>
        <HomeFilterButton :count="pickCount" @click="sheetOpen = true" />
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

    <p v-if="trouble" class="am-error">{{ trouble }}</p>

    <!-- Быстрый доступ к текущим просмотрам и планам над каталогом. -->
    <section v-if="!picked && ownRows.length > 0" class="am-discovery am-shelf">
      <div class="am-bar">
        <h2 class="am-h2 am-shelf-heading">Продолжаю смотреть</h2>
      </div>

      <HomeRail :items="ownRows" v-slot="{ item: row }" label="Продолжаю смотреть">
        <MediaTile
          :preview-id="row.mediaId"
          :key="row.mediaId"
          v-seen="() => onTileSeen(row.mediaId)"
          :title="row.title"
          :facts="row.facts"
          :cover="row.cover"
          :color="row.color"
          :list-status="row.listStatus"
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
          @open="open(row.mediaId)"
          v-on="pressEvents(row)"
        />
      </HomeRail>
    </section>

    <HomePlans
      v-if="!picked && !busy"
      v-slot="{ row }"
      :to-row="toRow"
      :to-ask="playAskOf"
      @lists="navigate('lists')"
    >
      <HomeDiscoveryTile :row="row" @open="open(row.mediaId)" />
    </HomePlans>
    <section v-if="!picked && calendarDays.length > 0" class="am-discovery am-cal">
      <div class="am-cal__bar">
        <h2 class="am-h2 am-shelf-heading">Выход серий</h2>

        <HomeSectionTabs
          label="Показывать в календаре"
          :model-value="calendarScope"
          :options="CALENDAR_SCOPES"
          @update:model-value="setCalendarScope($event, calendarIds)"
        />
      </div>

      <div v-flow ref="calendarStrip" class="am-cal__strip" role="group" aria-label="Дни выхода">
        <button
          v-for="day in calendarDays"
          :key="day.key"
          v-tip="day.title"
          class="am-cal__day"
          :class="{
            'am-cal__day--on': day.key === calendarDay?.key,
            'am-cal__day--today': day.today,
          }"
          type="button"
          :data-am-first="day.today ? '' : undefined"
          :aria-label="day.title + ', серий: ' + day.rows.length"
          :aria-pressed="day.key === calendarDay?.key"
          @click="pickDay(day.key)"
        >
          <span class="am-cal__word">{{ day.word }}</span>
          <span class="am-cal__num">{{ day.num }}</span>
          <span class="am-cal__dot" :class="{ 'am-cal__dot--busy': day.rows.length }" />
        </button>
      </div>
      <LoadSwap>
        <LoadingShape v-if="calendarBusy && !dayRows.length" label="Загрузка расписания" />

        <p v-else-if="calendarFailed" class="am-cal__note">
          Расписание не загрузилось. Для повторной загрузки нужно подключение к сети.
        </p>

        <!-- День — полка постеров в один ряд с боковой прокруткой, а не список строк. Час и номер серии ушли
     в подпись под названием. Метку доступности календарь добывает сам, всем днём разом.
     data-am-row: прыжок между полками вверх-вниз встаёт на крайний левый постер (dpad.ts). -->
        <HomeRail
          :items="dayRows"
          v-slot="{ item: row }"
          v-else-if="dayRows.length > 0"
          label="Серии выбранного дня"
          :reset-key="calendarScope + ':' + calendarDay?.key"
        >
          <MediaTile
            :preview-id="row.mediaId"
            :key="row.key"
            :title="row.title"
            :facts="row.facts"
            :cover="row.cover"
            :color="row.color"
            :play="row.play"
            :score="row.score"
            :list-status="row.listStatus"
            :ongoing="row.ongoing"
            :adult="row.adult"
            :regulated="row.regulated"
            :own="row.own"
            :done="row.done"
            @open="open(row.mediaId)"
            v-on="pressEvents(row)"
          />
        </HomeRail>

        <!-- Пустой день — тоже пустое состояние, и знак у него тот же, что у крупных: лист календаря. -->
        <p v-else class="am-cal__note am-cal__note--none">
          <span class="am-cal__mark"><EmptyMark name="calendar" /></span>
          <span>В этот день ничего не выходит</span>
        </p>
      </LoadSwap>
    </section>

    <HomeStudios v-if="!picked" @open="open" />
    <HomeTop100 v-if="!picked" @open="open" />

    <LoadingShape v-if="busy" class="am-shelf" label="Загрузка полок" />

    <template v-else>
      <!-- v-seen на плитке: метку доступности спрашиваем только про то, что попало в окно.
     Карусель едет вбок, и её хвост не виден вовсе, пока туда не прокрутят. -->
      <template v-for="shelf in slotsForHome" :key="shelf.key">
        <LoadSwap>
          <section
            v-if="shelf.pending || shelf.rows.length"
            :data-wait="!shelf.rows.length ? '' : undefined"
            v-near-shelf="shelf.key"
            class="am-discovery am-shelf"
          >
            <div class="am-bar">
              <h2 class="am-h2 am-shelf-heading">{{ shelf.title }}</h2>
            </div>
            <LoadSwap>
              <LoadingShape v-if="!shelf.rows.length" :label="shelf.title" />
              <HomeRail v-else :items="shelf.rows" v-slot="{ item: row }" :label="shelf.title">
                <MediaTile
                  :preview-id="row.mediaId"
                  :defer-art="!artReady.has(shelf.key)"
                  :key="row.mediaId"
                  v-seen="() => onTileSeen(row.mediaId)"
                  :title="row.title"
                  :facts="row.facts"
                  :cover="row.cover"
                  :color="row.color"
                  :score="row.score"
                  :ongoing="row.ongoing"
                  :list-status="row.listStatus"
                  :repeat="row.repeat"
                  :note="row.note"
                  :own="row.own"
                  :done="row.done"
                  :soon="row.soon"
                  :play="row.play"
                  :adult="row.adult"
                  :regulated="row.regulated"
                  @open="open(row.mediaId)"
                  v-on="pressEvents(row, true)"
                />
              </HomeRail>
            </LoadSwap>
          </section>
        </LoadSwap>
      </template>

      <!-- Лента подбора: тот же вид плиток, но сеткой и без конца. -->
      <LoadSwap>
        <section
          :data-wait="feedBusy && !feedRows.length ? '' : undefined"
          v-if="feedShown"
          v-near-shelf="'feed'"
          class="am-discovery am-shelf"
        >
          <div class="am-bar">
            <h2 class="am-h2 am-shelf-heading">{{ feedTitle }}</h2>
          </div>
          <LoadSwap>
            <ul v-if="feedRows.length > 0" class="am-grid am-home-poster-grid" data-am-row>
              <MediaTile
                :preview-id="row.mediaId"
                v-for="row in feedRows"
                :defer-art="!picked && !artReady.has('feed')"
                v-memo="[row, row.title, row.play, picked, artReady.has('feed')]"
                :key="row.mediaId"
                v-seen="() => onTileSeen(row.mediaId)"
                :title="row.title"
                :facts="row.facts"
                :cover="row.cover"
                :color="row.color"
                :score="row.score"
                :ongoing="row.ongoing"
                :list-status="row.listStatus"
                :repeat="row.repeat"
                :note="row.note"
                :own="row.own"
                :done="row.done"
                :soon="row.soon"
                :play="row.play"
                :adult="row.adult"
                :regulated="row.regulated"
                @open="open(row.mediaId)"
                v-on="pressEvents(row, true)"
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
          <button class="am-btn am-btn--ghost" type="button" @click="toSettings">
            Импортировать список
          </button>
        </div>
      </div>
    </template>

    <!-- Меню зажатия: скрытие прячет тайтл с витрины и ленты, правка открывает тот же лист, что на карточке. -->
    <PressMenu
      v-if="press !== null"
      :title="press.title"
      :hide="press.canHide"
      @edit="pressEdit"
      @hide="pressHide"
      @close="press = null"
    />

    <EntrySheet
      v-if="edit !== null && editSnap !== null"
      :title="edit.title"
      :status="editSnap.status"
      :score10="editSnap.score10"
      :progress="editSnap.progress"
      :parts-total="editPartsFor(edit)"
      :ongoing="editLookFor(edit).airingEpisode !== null"
      :repeat="editSnap.repeat"
      :started-at="editSnap.startedAt"
      :completed-at="editSnap.completedAt"
      :notes="editSnap.notes"
      @close="edit = null"
      @status="editSend('status', $event)"
      @score="editSend('score', $event)"
      @progress="editSend('progress', $event)"
      @repeat="editSend('repeat', $event)"
      @started-at="editSend('startedAt', $event)"
      @completed-at="editSend('completedAt', $event)"
      @notes="editSend('notes', $event)"
      @remove="onEditRemove"
    />

    <FilterSheet :open="sheetOpen" :pick="homePick" @close="sheetOpen = false" @apply="onApply" />
  </section>
</template>

<style scoped>
.am-splash__shortcuts .am-tonight-open {
  grid-column: 1 / -1;
}
.am-tonight-open .tonight-glyph {
  width: 20px;
  height: 20px;
}
.am-home {
  --am-shelf-title: clamp(22px, 5.9vw, 28px);
  --am-shelf-subtitle: clamp(18px, 4.7vw, 23px);
  gap: 12px;
  min-width: 0;
}

.am-home :deep(section.am-discovery) {
  margin-block-start: 10px;
}
.am-home :deep(.am-discovery > .am-bar) {
  flex-wrap: wrap;
  row-gap: 4px;
}
.am-home :deep(.am-discovery > .am-bar .am-btn--text) {
  max-width: 100%;
}
.am-home-hero {
  background: var(--am-panel);
  border: 1px solid var(--am-line);
  border-radius: var(--am-r-m);
}
.am-home-hero__slide {
  position: relative;
  isolation: isolate;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-items: center;
  gap: 9px 12px;
  min-height: clamp(156px, 46vw, 212px);
  padding: clamp(12px, 3.4vw, 18px);
  overflow: hidden;
  border-radius: inherit;
  touch-action: pan-y;
}
.am-home-hero__slide--with-poster {
  grid-template-columns: var(--am-home-poster) minmax(0, 1fr);
}
.am-home-hero__art,
.am-home-hero__veil {
  position: absolute;
  z-index: -1;
  inset: 0;
}
.am-home-hero__art {
  background: center 40% / cover no-repeat;
  filter: blur(3px);
  transform: scale(1.035);
  opacity: 0.6;
}
.am-home-hero__veil {
  background: linear-gradient(
    145deg,
    color-mix(in srgb, var(--hero-tint) 35%, transparent),
    color-mix(in srgb, var(--am-panel) 77%, transparent) 54%,
    color-mix(in srgb, var(--am-panel) 95%, transparent)
  );
}
.am-home-hero__poster {
  display: block;
  width: 100%;
  background: var(--am-panel);
  box-shadow: var(--am-sh-2);
}
.am-home-hero__body {
  display: grid;
  gap: 5px;
  min-width: 0;
  color: var(--am-text);
}
.am-home-hero h1,
.am-home-hero__description {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  margin: 0;
  overflow: hidden;
  overflow-wrap: anywhere;
}
.am-home-hero h1 {
  -webkit-line-clamp: 3;
  font-size: clamp(18px, 5vw, 25px);
  line-height: 1.18;
}
.am-home-hero__facts {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px 7px;
  font-size: clamp(11px, 3vw, 13px);
  line-height: 1.35;
  color: var(--am-dim);
}
.am-home-hero__facts > * {
  white-space: nowrap;
}
.am-home-hero__facts > :not(:first-child)::before {
  margin-inline-end: 7px;
  color: var(--am-dim);
  content: '·';
}
.am-home-hero__facts b {
  color: var(--am-accent);
}
.am-home-hero__genres {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  max-block-size: calc(2 * (1.35em + 6px) + 4px);
  font-size: 11.5px;
  overflow: hidden;
  min-width: 0;
  margin: 0;
  padding: 0;
  list-style: none;
}
.am-home-hero__genres li {
  max-width: 100%;
  padding: 3px 7px;
  color: var(--am-dim);
  font-size: 11.5px;
  line-height: 1.35;
  overflow-wrap: anywhere;
  background: var(--am-fill-2);
  border-radius: 6px;
}
.am-home-hero__description {
  grid-column: 1 / -1;
  -webkit-line-clamp: 4;
  color: var(--am-dim);
  font-size: clamp(13px, 3.4vw, 14px);
  line-height: 1.46;
}
.am-home-hero__open {
  position: absolute;
  z-index: 1;
  inset: 0;
  width: 100%;
  border: 0;
  border-radius: inherit;
  background: transparent;
  cursor: pointer;
}
.am-home-hero__open:focus-visible {
  outline: 2px solid var(--am-accent);
  outline-offset: -3px;
}
.am-home-hero__slide .am-art-credit {
  right: clamp(12px, 3.4vw, 18px);
  bottom: calc(clamp(12px, 3.4vw, 18px) - 4px);
  font-size: 10px;
}
.am-art-credit ~ .am-home-hero__dots {
  margin-right: 104px;
  justify-content: flex-start;
}

.am-home-hero__dots {
  display: flex;
  grid-column: 1 / -1;
  justify-content: center;
  gap: 4px;
  color: var(--am-dim);
}
.am-home-hero__dot {
  height: 3px;
  flex: 0 1 14px;
  overflow: hidden;
  border-radius: 2px;
  background: var(--am-faint);
}

.am-home-hero__dot--on {
  flex-basis: 34px;
}

.am-home-hero__dot--on::after {
  display: block;
  width: 100%;
  height: 100%;
  background: var(--am-accent);
  content: '';
  transform-origin: left;
  animation: am-hero-progress var(--am-hero-duration) linear both;
}

@keyframes am-hero-progress {
  from {
    transform: scaleX(0);
  }
  to {
    transform: scaleX(1);
  }
}

.am-home-hero-crossfade-enter-active,
.am-home-hero-crossfade-leave-active {
  transition: opacity 0.24s ease-in-out;
}
.am-home-hero-crossfade-enter-from,
.am-home-hero-crossfade-leave-to {
  opacity: 0;
}
@media (prefers-reduced-motion: reduce) {
  .am-home-hero-crossfade-enter-active,
  .am-home-hero-crossfade-leave-active {
    transition: none;
  }
}

.am-cal {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.am-cal__bar {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}

.am-cal__day {
  display: grid;
  justify-items: center;
  align-content: center;
  gap: 3px;
  min-height: 60px;
  padding: 0;
  font: inherit;
  color: var(--am-dim);
  background: transparent;
  border: 0;
  scroll-snap-align: center;
  transition: color var(--am-fast);
}
.am-cal__word {
  font-size: 12px;
}
.am-cal__num {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  font-size: 16px;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
  transition:
    background-color var(--am-fast),
    color var(--am-fast);
}
.am-cal__dot {
  width: 4px;
  height: 4px;
  border-radius: 50%;
}
.am-cal__dot--busy {
  background: currentColor;
  opacity: 0.48;
}
.am-cal__day--today,
.am-cal__day--on {
  color: var(--am-accent);
}
.am-cal__day--on .am-cal__num {
  color: var(--am-text);
  background: rgb(var(--am-accent-rgb) / 22%);
}
.am-cal__day--on .am-cal__dot {
  opacity: 1;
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

.am-now {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}

.am-now .am-chip {
  min-height: var(--am-touch);
  max-width: 100%;
  overflow-wrap: anywhere;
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

.am-shelf {
  display: flex;
  flex-direction: column;
  gap: 4px;
  animation: am-shelf-in var(--am-mid) var(--am-ease) both;
}

@keyframes am-shelf-in {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

.am-splash {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  border: 1px solid var(--am-line-soft);
  border-radius: 8px;
  background: var(--am-panel);
}

.am-splash__content {
  position: relative;
  display: grid;
  gap: 8px;
  min-width: 0;
  grid-template-columns: minmax(0, 1fr);
  padding: 12px;
}

.am-splash__content p {
  overflow-wrap: anywhere;
  margin: 0;
  font-family: var(--am-heading-font);
  font-size: clamp(18px, 5vw, 26px);
  font-weight: 700;
  line-height: 1.2;
}

.am-splash__shortcuts {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.am-splash__content :deep(.am-btn) {
  min-width: 0;
  min-height: var(--am-touch);
  padding: 5px;
  gap: 6px;
  font-size: 13px;
  font-weight: 600;
  color: var(--am-text);
  background: color-mix(in srgb, var(--am-panel) 78%, transparent);
  border: 1px solid rgb(var(--am-accent-rgb) / 26%);
  border-radius: 7px;
  overflow-wrap: anywhere;
}

.am-splash__content :deep(.am-btn:active) {
  background: rgb(var(--am-accent-rgb) / 20%);
}

.am-cal__strip {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: minmax(44px, calc(100% / 7));
  scrollbar-width: none;
  min-width: 0;
  padding: 1px 0 2px;
  overflow: auto hidden;
  overscroll-behavior-inline: contain;
  scroll-snap-type: x proximity;
}

@media (prefers-reduced-motion: reduce) {
  .am-shelf {
    animation: none;
  }
}
</style>
