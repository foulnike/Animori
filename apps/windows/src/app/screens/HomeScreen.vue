<script setup lang="ts">
// Главная — витрина рекомендаций: своя полка из памяти коллекции, витрина — через core/recs. Три полки каталога едут одним запросом; «не интересно» добирает полку; метки — по показу плиток.
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import { pickKey, type CatalogPick } from '@/api/anilist-catalog'
import { type MediaBrief, type MediaCard } from '@/api/anilist-media'
import { peekBanner, warmBanner } from '@/core/banner-cache'
import { setupVideoSources } from '@/api/video-sources'
import { genreAllowed, keepAllowed } from '@/core/adult'
import { blankEntry, editEntry, getEntry, initCollection, type EntryLook } from '@/core/collection'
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
import { peekRussianName, prefetchRussianNames, type RussianTitle } from '@/core/media-title'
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
  shelfFill,
  type ShelfName,
} from '@/core/recs'
import { descriptionPreviewText } from '@/core/rich-text'
import type { SnapshotEntry } from '@/core/snapshot'
import { getPlural } from '@/utils/dom'
import { Logger } from '@/utils/logger'

import { visualTheme } from '../appearance'
import EmptyMark from '../components/EmptyMark.vue'
import EntrySheet from '../components/EntrySheet.vue'
import FilterSheet from '../components/FilterSheet.vue'
import HomeRail from '../components/HomeRail.vue'
import HomeSectionTabs from '../components/HomeSectionTabs.vue'
import MediaTile from '../components/MediaTile.vue'
import TileMark from '../components/TileMark.vue'
import { watchCovers } from '../covers'
import { formatWord, GENRE_CHOICES, genreWord, partsShort } from '../labels'
import { currentRoute, navigate } from '../router'
import SakuraMark from '../components/SakuraMark.vue'
import ActivityYear from './ActivityYear.vue'
import GenreRail from './GenreRail.vue'
import HomeInk from './HomeInk.vue'
import HomePlans from './HomePlans.vue'
import HomeSplashActions from './HomeSplashActions.vue'
import HomeStudios from './HomeStudios.vue'
import HomeTop100 from './HomeTop100.vue'
import RecentEpisodes from './RecentEpisodes.vue'
import { splashLine } from '../splash'
import { tagWord } from '../tag-words'
import { toPlayAsk, toTileRow, type TileRow } from '../tile-row'
import { OWN_STATUSES, useHomeCalendar, type WeekDay } from './home-calendar'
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

/** Сколько постеров класть на полку: и на свою, и на полку витрины. */
const SHELF_SIZE = 14
const SHELF_FETCH = SHELF_SIZE * 3

// Плашка приветствия: фраза запуска — из колоды, круг которой лежит в хранилище (см. splash.ts).
const splash = splashLine()

/** Области показа календаря. «Популярное», а не «Глобально»: глобального показа у AniList нет,
 *  и подпись, обещающая его, врала бы. */
const CALENDAR_SCOPES = [
  { key: 'mine', label: 'Мой список', icon: 'bookmark', hint: 'Все записи, кроме брошенных' },
  { key: 'popular', label: 'Популярное', icon: 'trend', hint: 'Популярные аниме недели' },
] as const

/** Скольким плиткам добирать русские названия и по скольку за заход. */
const TITLE_DEPTH = 12
const TITLE_CHUNK = 6

/** Сколько заглушек держать на время подъёма снимка. */
const HOLD_COUNT = 7

/** Ниже этого числа плиток полка не показывается: огрызок из одной-двух
    картинок после чистки повторов выглядит ошибкой загрузки. */
const SHELF_MIN = 3

/** Порция ленты за «Показать ещё»: четыре ряда по девять, иначе нижний ряд обрывался на середине. */
const FEED_WANT = 36

/** Пауза перед вопросом: без неё каждая плитка прокрутки уходила бы своим вопросом вместо пачки. */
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
  own: string | null
  done: number
  ongoing: boolean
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

/** Описание полки витрины: имя для ядра рекомендаций и заголовок. */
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
const recsPending = ref(false)
const sheetOpen = ref(false)
const feedRows = ref<TileRow[]>([])
const feedBusy = ref(false)
const feedDone = ref(false)
const HERO_STEP_MS = 15_000
const heroCards = ref<Record<number, MediaCard>>({})
const heroTitles = ref<Record<number, RussianTitle>>({})
const heroReady = ref<Record<number, boolean>>({})
let heroTimer: ReturnType<typeof setTimeout> | null = null
const heroImages = ref<Record<number, string>>({})
const heroId = ref<number | null>(null)
const heroCurrentReady = computed(() => heroBrief.value !== null)
const heroDescription = computed(() =>
  descriptionPreviewText(heroTitle.value?.description ?? heroCard.value?.description),
)

/** Виды правки, доступные с плитки. Удаление записи сюда не входит. */
type EntryEdit = 'status' | 'score' | 'progress' | 'repeat' | 'startedAt' | 'completedAt' | 'notes'

/** Номер записи в правке. Ноль — окно закрыто. */
const editId = ref(0)

/** Название для шапки окна: запоминается при открытии. */
const editName = ref('')

/** Облик для новой записи: имя и метка 18+ из брифа каталога или своей записи. */
const editLookDraft = ref<EntryLook | undefined>(undefined)

/** Счётчик правок: карта коллекции вне реактивности Vue и пересчёт не закажет. */
const editStamp = ref(0)

/** Запись в правке: из памяти списка или пустая — метку ставят и тайтлу, которого там нет. */
const editRow = computed<SnapshotEntry | undefined>(() => {
  void editStamp.value
  if (editId.value === 0) return undefined

  return getEntry(editId.value) ?? blankEntry(editId.value, Date.now(), editLookDraft.value)
})

/** Закладка записи для окна: у новой записи её нет, и окну годится пустая строка. */
const editStatus = computed<string>(() => editRow.value?.status ?? '')

/** Облик правимого аниме из склада: оттуда берётся потолок счёта серий. */
const editLook = computed(() => (editId.value > 0 ? peekLook(editId.value) : null))

/** Сколько серий уже вышло. Без облика потолка нет, и окно его не выдумывает. */
const editParts = computed<number | null>(() =>
  editLook.value !== null
    ? partsCeiling(editLook.value)
    : editLookDraft.value === undefined
      ? null
      : partsCeiling({
          episodes: editLookDraft.value.episodes ?? null,
          airingEpisode: editLookDraft.value.airingEpisode ?? null,
        }),
)

/** Идёт ли показ: онгоингу окно не ставит «Просмотрено» на потолке счёта. */
const editOngoing = computed<boolean>(() =>
  editLook.value !== null
    ? editLook.value.airingEpisode !== null
    : editLookDraft.value?.airingEpisode !== null &&
      editLookDraft.value?.airingEpisode !== undefined,
)

/** Календарь выхода. Всё считает home-calendar, здесь только разметка. */
const {
  busy: calendarBusy,
  failed: calendarFailed,
  days: calendarDays,
  shown: calendarDay,
  scope: calendarScope,
  pick: pickDay,
  refreshRows: refreshCalendarRows,
  setScope: setCalendarScope,
  load: loadCalendar,
  refreshDate: refreshCalendarDate,
} = useHomeCalendar()

/** Выходы показанного дня; потолка нет: полка постеров едет вбок и в высоту не растёт. */
const dayRows = computed(() => calendarDay.value?.rows ?? [])

function calendarDayLabel(day: WeekDay): string {
  const count = day.rows.length
  if (count === 0) return day.title
  return `${day.title} · ${count} ${getPlural(count, ['релиз', 'релиза', 'релизов'])}`
}

/** Записи своей полки вне реактивности: плитки пересобираются после добора. */
let ownEntries: SnapshotEntry[] = []

/** Номера своих тайтлов для календаря: нужны ещё раз при смене области показа. */
let calendarIds: number[] = []
let calendarDateTimer: number | undefined

function checkCalendarDate(): void {
  if (!busy.value) void refreshCalendarDate(calendarIds)
}

/** Приехавшие полки витрины и их порядок: плитки собираются на показ. */
const staged = new Map<ShelfName, MediaBrief[]>()
let activeDefs: ShelfDef[] = []

/** Номера доборов полки: свежий ответ перекрывает прежний. */
const refillRun = new Map<ShelfName, number>()

/** Номера идущих доборов: смена отбора гасит старую работу. */
let lookRun = 0
let titleRun = 0
let playRun = 0
let recsRun = 0
let feedRun = 0
let askRun = 0

/** Показанные плитки и номера уже отправленных вопросов: одно аниме стоит в нескольких местах сразу. */
const seenTiles = new Set<number>()
const askedTiles = new Set<number>()
let seenTimer: ReturnType<typeof setTimeout> | null = null

/** Общий заход подъёма склада. Вопрос по показу ждёт его: иначе первый же
    экран уедет к чужой службе за тем, что уже лежит на диске. */
let priming: Promise<void> = Promise.resolve()

/** Стоит ли сейчас хоть одно условие отбора. */
const pickCount = computed(() => countHomePick(homePick.value))
const picked = computed(() => pickCount.value > 0)
const hiddenIds = computed(() => {
  void editStamp.value
  return busy.value ? new Set<number>() : hiddenListIds(homePick.value.hiddenStatuses)
})
const feedExcluded = computed(() => {
  const excluded = new Set(hiddenIds.value)
  for (const shelf of recs.value) {
    for (const row of shelf.rows) excluded.add(row.mediaId)
  }
  return excluded
})
const feedKey = computed(() =>
  JSON.stringify([
    pickKey(homePick.value),
    [...homePick.value.hiddenStatuses].sort(),
    [...hiddenIds.value].sort((a, b) => a - b),
  ]),
)

/** Кандидаты баннера берутся из уже опубликованной полки «Лучшее за всё время».
 * Это сохраняет дедупликацию франшиз и порядок после распределения полок. */
const heroItems = computed(() => {
  void recs.value
  if (picked.value) return []

  const topShelf = recs.value.find((shelf) => shelf.key === 'top')
  const briefs = new Map((staged.get('top') ?? []).map((brief) => [brief.mediaId, brief]))
  return keepAllowed(
    topShelf?.rows.map((row) => briefs.get(row.mediaId)).filter((brief) => brief !== undefined) ??
      [],
    (brief) => brief.isAdult,
    (brief) => brief.tags,
  ).slice(0, SHELF_SIZE)
})

const heroBrief = computed(() => {
  const item = heroItems.value.find((item) => item.mediaId === heroId.value)
  return item && heroReady.value[item.mediaId] ? item : null
})
const heroCard = computed(() =>
  heroBrief.value === null ? null : (heroCards.value[heroBrief.value.mediaId] ?? null),
)
const heroTitle = computed(() =>
  heroBrief.value === null ? null : (heroTitles.value[heroBrief.value.mediaId] ?? null),
)
const heroRow = computed(() => (heroBrief.value === null ? null : toTileRow(heroBrief.value)))

function heroTarget(direction: -1 | 1): number | null {
  const items = heroItems.value
  if (items.length < 2 || heroId.value === null) return null
  const current = items.findIndex((item) => item.mediaId === heroId.value)
  if (current < 0) return null
  const index = (current + direction + items.length) % items.length
  const candidate = items[index]
  return candidate && heroReady.value[candidate.mediaId] ? index : null
}

function changeHero(direction: -1 | 1): void {
  const index = heroTarget(direction)
  const target = index === null ? undefined : heroItems.value[index]
  if (target) heroId.value = target.mediaId
}

const heroNextReady = computed(() => heroTarget(1) !== null)

watch(
  () => heroItems.value.map((item) => item.mediaId).join(','),
  () => {
    if (!heroItems.value.some((item) => item.mediaId === heroId.value)) heroId.value = null
    for (const item of heroItems.value) {
      const apply = (banner: NonNullable<ReturnType<typeof peekBanner>>) => {
        heroCards.value[item.mediaId] = banner.card
        if (banner.title) heroTitles.value[item.mediaId] = banner.title
        heroImages.value[item.mediaId] = banner.image
        heroReady.value[item.mediaId] = true
        if (
          heroId.value === null &&
          heroItems.value.some((candidate) => candidate.mediaId === item.mediaId)
        )
          heroId.value = item.mediaId
      }
      const cached = peekBanner(item.mediaId)
      if (cached) apply(cached)
      else
        void warmBanner(item.mediaId)
          .then(apply)
          .catch(() => {
            Logger('WARN', `Banner ${item.mediaId}: warm-up incomplete`)
          })
    }
  },
  { immediate: true },
)

// Таймер и заполнение индикатора начинаются, когда следующий кадр готов.
watch([heroId, heroNextReady], ([, canAdvance]) => {
  if (heroTimer !== null) clearTimeout(heroTimer)
  heroTimer = canAdvance ? setTimeout(() => changeHero(1), HERO_STEP_MS) : null
})

/** Быстрые жанры под политикой показа взрослого: при выключенном 18+
    «Хентая» нет и в быстрой ленте, а не только в выдаче. */
const genreList = computed<string[]>(() => GENRE_CHOICES.filter((genre) => genreAllowed(genre)))

/** Заголовок ленты: под отбором это результат подбора, без него — добавка
    к каруселям. */
const feedTitle = computed(() => (picked.value ? 'Подбор' : 'Ещё рекомендации'))

/** Показывать ли раздел ленты вообще. */
const feedShown = computed(() => picked.value || feedBusy.value || feedRows.value.length > 0)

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

/** Условия отбора строкой чипов: видно, чем сужен подбор, и снимается
    по одному, не открывая меню. */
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
  for (const status of HIDE_STATUS_CHOICES) {
    if (pick.hiddenStatuses.includes(status.key)) {
      out.push({ key: `s:${status.key}`, title: status.chip, kind: 'status', value: status.key })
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

/** Вопрос об источниках по записи своей полки: берём все имена — любое может оказаться единственным;
 *  номер MAL бывает пустым у старых снимков. */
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
  // Появление постеров — тоже повод перерисовать строку: иначе плитка останется с адресом CDN.
  watchCovers()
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
    ownScore: entry.score10 > 0 ? `★ ${entry.score10.toFixed(1)}` : null,
    repeat: entry.repeat,
    note: entry.notes,
    own: ownText(entry, parts),
    done,
    ongoing: look?.status === 'RELEASING' || (look?.airingEpisode ?? null) !== null,
    soon: notOutYet(look),
    play: peekPlayableMark(entry.mediaId),
    cover: look?.cover ?? null,
    color: look?.color ?? null,
    adult: entry.isAdult,
    regulated: peekRegulated(entry.mediaId),
  }
}

/** Пересобирает плитки своей полки из памяти. */
function redrawOwn(): void {
  ownRows.value = ownEntries.map(toRow)
}

/** Пересобирает плитки ленты; взрослое отсеивается при отрисовке: набранное живёт дольше настройки. */
function drawFeed(): void {
  const excluded = feedExcluded.value
  feedRows.value = keepAllowed(
    feedKeep.items,
    (item) => item.isAdult,
    (item) => item.tags,
  )
    .filter((item) => !excluded.has(item.mediaId))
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

/** Держит подъём склада в общем заходе: askSeen ждёт его целиком, а не
    ту полку, что приехала последней. */
function keepPriming(job: Promise<void>): void {
  priming = Promise.all([priming, job]).then(() => undefined)
}

/** Поднимает склад доступности по своей полке: он отвечает даром и разом по всем номерам. */
function loadOwnMarks(): void {
  if (ownEntries.length === 0) return

  const mine = ++playRun
  const job = primePlayable(ownEntries.map((entry) => entry.mediaId))
    .then((primed) => {
      if (mine === playRun && primed > 0) redrawOwn()
    })
    .catch((e) => {
      Logger('WARN', 'Главная: склад доступности своей полки не поднялся', e)
    })

  keepPriming(job)
}

/** Своя полка по памяти списка: продолжение просмотра и пересмотра. */
function ownWatching(): SnapshotEntry[] {
  // Взрослое отсеивается здесь, на входе: скрытая запись не тянет ни обложку, ни имя, ни вопрос.
  return selectEntries(
    { status: ['CURRENT', 'REPEATING'], hideAdult: true },
    { key: 'updated' },
  ).slice(0, SHELF_SIZE)
}

/** Своя полка: продолжение просмотра и пересмотра. */
function buildOwn(): void {
  ownEntries = ownWatching()
  redrawOwn()
  void fillLooks()
  void fillTitles()
  loadOwnMarks()

  // Календарю нужны все свои тайтлы, а не четырнадцать на полке, и закладки шире (OWN_STATUSES): календарь отвечает «что у меня выходит». Номера запоминаются для смены области показа.
  calendarIds = selectEntries({ status: [...OWN_STATUSES] }).map((entry) => entry.mediaId)
  void loadCalendar(calendarIds)
}

/** Состав витрины: порядок важен и для экрана, и для раздачи повторов. Под отбором каруселей нет. */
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

/** Собирает полки в показ по порядку состава; аниме показывается ровно на одной полке (выборки
    пересекаются), взрослое отсеивается здесь: состав полок запоминается дольше настройки. */
function publish(): void {
  const out: Shelf[] = []
  const distributed = distributeShelves(
    activeDefs.map((def) => def.key),
    new Map(
      [...staged].map(([key, items]) => [
        key,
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
    const fresh = distributed.get(def.key) ?? []
    if (fresh.length < SHELF_MIN) continue
    out.push({ key: def.key, title: def.title, rows: fresh.map(toTileRow) })
  }

  recs.value = out
  drawFeed()
}

/** Без отбора лента ждёт полки: иначе «Ещё рекомендации» успевает показать дубли до их приезда. */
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

// Очередь доступности отвечает вразброд, и один ответ часто касается разом полки, витрины и ленты.
const stopPlayWatch = onPlayableChange(() => {
  redrawOwn()
  publish()
  drawFeed()
})

/** Вопрос об источниках по номеру плитки: у своей полки есть MAL из снимка, у каталога — бриф.
 *  Анонс не спрашивается: ответ известен заранее. */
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

/** Забывает показанное: смена отбора и уход с экрана снимают накопленное
    вместе с недоспрошенной пачкой. */
function dropSeen(): void {
  askRun++

  if (seenTimer !== null) {
    clearTimeout(seenTimer)
    seenTimer = null
  }

  seenTiles.clear()
  askedTiles.clear()
}

/** Спрашивает чужие службы про показанные плитки одной пачкой, дождавшись склада на диске. */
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
    // Реестр источников собирает не ядро, а слой api, и до плеера человек может и не дойти. Повторный зов ничего не стоит: сборка идёт один раз.
    setupVideoSources()

    await requestPlayable(wanted)
    if (mine !== askRun) return

    redrawOwn()
    publish()
    drawFeed()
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
async function warmRecTitles(mine: number, key: ShelfName): Promise<void> {
  const items = staged.get(key)
  if (items === undefined) return

  const wanted = items
    .filter((brief) => peekRussianName(brief.mediaId) === null)
    .map((brief) => brief.mediaId)

  try {
    for (let from = 0; from < wanted.length; from += TITLE_CHUNK) {
      if (mine !== recsRun) return

      await prefetchRussianNames(wanted.slice(from, from + TITLE_CHUNK))
      if (mine !== recsRun) return

      publish()
    }
  } catch (e) {
    Logger('WARN', 'Главная: названия витрины добрать не вышло', e)
  }
}

/** Поднимает склад доступности по полке витрины: даром и разом; в сеть идёт показ плитки, а не приезд. */
function primeShelfMarks(mine: number, key: ShelfName): void {
  const items = staged.get(key)
  if (items === undefined || items.length === 0) return

  const job = primePlayable(items.map((brief) => brief.mediaId))
    .then((primed) => {
      if (mine === recsRun && primed > 0) publish()
    })
    .catch((e) => {
      Logger('WARN', 'Главная: склад доступности витрины не поднялся', e)
    })

  keepPriming(job)
}

/** Добор одной полки: склад ставится сразу и не ждёт никого, а имена идут
    заходами. Имя важнее метки: без него плитку не узнать вовсе. */
async function warmRecShelf(mine: number, key: ShelfName): Promise<void> {
  primeShelfMarks(mine, key)
  await warmRecTitles(mine, key)
}

/** Тот же добор для новой порции ленты: склад разом, имена заходами,
    а вопросы в сеть — по показу. */
async function warmFeed(mine: number, items: MediaBrief[]): Promise<void> {
  const job = primePlayable(items.map((brief) => brief.mediaId))
    .then((primed) => {
      if (mine === feedRun && primed > 0) drawFeed()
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

      await prefetchRussianNames(wanted.slice(from, from + TITLE_CHUNK))
      if (mine !== feedRun) return

      drawFeed()
    }
  } catch (e) {
    Logger('WARN', 'Главная: названия ленты добрать не вышло', e)
  }
}

/** Полки витрины: каждая встаёт сама по готовности. Три полки каталога
    делят один запрос, поэтому приезжают вместе, а не одна за другой. */
function loadRecs(): void {
  const mine = ++recsRun
  staged.clear()
  recs.value = []
  activeDefs = shelfDefs()
  recsPending.value = activeDefs.length > 0

  const tasks = activeDefs.map((def) =>
    shelfFill(def.key, SHELF_FETCH)
      .then((items) => {
        if (mine !== recsRun || items.length === 0) return
        staged.set(def.key, items)
        publish()
        void warmRecShelf(mine, def.key)
      })
      .catch((e) => {
        Logger('WARN', `Главная: полка «${def.key}» не доехала`, e)
      }),
  )

  void Promise.allSettled(tasks).then(() => {
    if (mine === recsRun) recsPending.value = false
  })
}

/** Добирает очередную порцию ленты. Обход помнит страницу и показанные
    номера, поэтому «Показать ещё» не приводит повторов. */
async function growFeed(mine: number): Promise<void> {
  const run = feedKeep.run
  if (run === null || feedBusy.value) return

  feedBusy.value = true

  try {
    await waitForRecs()
    if (mine !== feedRun) return
    const got = await feedMore(run, FEED_WANT, feedExcluded.value)
    if (mine !== feedRun) return

    // Обложки приехали вместе с ответом: кладём их в общую память даром, иначе списки и карточки полезут за тем же самым второй раз.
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

/** Заводит ленту под нынешний отбор. Набранное переживает уход на карточку:
    возврат к сотне постеров не должен начинаться с первой страницы. */
function startFeed(): void {
  const mine = ++feedRun
  const key = feedKey.value
  feedBusy.value = false

  if (feedKeep.key === key && feedKeep.run !== null && feedKeep.items.length > 0) {
    feedDone.value = feedKeep.run.done
    drawFeed()
    return
  }

  dropFeed()
  feedKeep.key = key
  feedKeep.run = newFeed({ ...homePick.value })
  feedRows.value = []
  feedDone.value = false
  void growFeed(mine)
}

/** Кнопка «Показать ещё». */
function onMore(): void {
  void growFeed(feedRun)
}

/** Добирает полку после отметки: отметка убирает плитку, а не полку — ядро отдаёт следующую из запаса;
 *  номер добора отсекает прежний ответ. */
function refill(mine: number, key: ShelfName): void {
  const run = (refillRun.get(key) ?? 0) + 1
  refillRun.set(key, run)

  void shelfFill(key, SHELF_FETCH)
    .then((items) => {
      if (mine !== recsRun || refillRun.get(key) !== run || items.length === 0) return

      staged.set(key, items)
      publish()
      void warmRecShelf(mine, key)
    })
    .catch((e) => {
      Logger('WARN', `Главная: полка «${key}» не добралась`, e)
    })
}

/** Прячет аниме из витрины и ленты: из памяти сразу, в хранилище — вдогонку, и запись ждётся,
 *  иначе добор вернул бы отмеченное. */
function hideOne(mediaId: number): void {
  const mine = recsRun

  void (async () => {
    await hideRec(mediaId)

    const hit: ShelfName[] = []
    for (const [key, items] of staged) {
      const at = items.findIndex((brief) => brief.mediaId === mediaId)
      if (at < 0) continue

      items.splice(at, 1)
      hit.push(key)
    }

    if (mine !== recsRun) return
    publish()

    const inFeed = feedKeep.items.findIndex((brief) => brief.mediaId === mediaId)
    if (inFeed >= 0) {
      feedKeep.items.splice(inFeed, 1)
      drawFeed()
    }

    for (const key of hit) refill(mine, key)
  })()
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

/** Снимает одно условие отбора. */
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

function open(mediaId: number): void {
  navigate('media', { id: String(mediaId) })
}

/** Открытие окна правки прямо с плитки: титул для шапки и номер записи. */
function openEdit(row: { mediaId: number; title: string }): void {
  editName.value = row.title
  editLookDraft.value = lookOf(row.mediaId)
  editId.value = row.mediaId
}

function closeEdit(): void {
  editId.value = 0
}

/** Облик для новой записи: имя и метка 18+ берутся у своей записи или у брифа каталога; сведения
 *  для баннера (вид, год, серии) — там же, длина серии у брифа нет. */
function lookOf(mediaId: number): EntryLook | undefined {
  const known = [...staged.values()].flat().find((brief) => brief.mediaId === mediaId)
  const brief = known ?? feedKeep.items.find((item) => item.mediaId === mediaId)
  const own = getEntry(mediaId)
  if (own !== undefined) {
    return {
      romaji: own.romaji,
      english: own.english,
      isAdult: own.isAdult,
      format: own.format,
      seasonYear: own.seasonYear,
      episodes: own.episodes ?? brief?.episodes ?? null,
      airingEpisode: brief?.airingEpisode ?? null,
      duration: own.duration ?? brief?.duration ?? null,
    }
  }

  if (brief === undefined) return undefined

  return {
    romaji: brief.romaji,
    english: brief.english,
    isAdult: brief.isAdult,
    format: brief.format,
    seasonYear: brief.seasonYear,
    episodes: brief.episodes,
    airingEpisode: brief.airingEpisode,
  }
}

/** Пересборка показов после правки: метки плиток и состав своей полки. */
function redrawAll(): void {
  ownEntries = ownWatching()
  redrawOwn()
  publish()
  drawFeed()
  refreshCalendarRows()
}

/** Кладёт одну правку в память и пересобирает показы синхронно и без сети. */
function sendEdit(kind: EntryEdit, value: string | number): void {
  if (editId.value === 0) return

  try {
    editEntry(editId.value, kind, value, editLookDraft.value)
    editStamp.value += 1
    redrawAll()
  } catch (e) {
    trouble.value = describe(e)
  }
}

function onEditStatus(value: string): void {
  sendEdit('status', value)
}

/** Убрать тайтл из списка из окна правки: запись с параметрами исчезает, и список, и статистика
 * теряют
 * его сразу. На сервере AniList запись остаётся — правки оттуда никогда не уезжали. */
function onEditRemove(): void {
  if (editId.value === 0) return

  try {
    // Облик не нужен: удаление забирает запись целиком, а подпись для журнала берётся из неё самой.
    editEntry(editId.value, 'remove', null)
    editStamp.value += 1
    redrawAll()
  } catch (e) {
    trouble.value = describe(e)
  }

  closeEdit()
}

function onEditScore(value: number): void {
  sendEdit('score', value)
}

function onEditProgress(value: number): void {
  sendEdit('progress', value)
}

function onEditRepeat(value: number): void {
  sendEdit('repeat', value)
}

function onEditStarted(value: string): void {
  sendEdit('startedAt', value)
}

function onEditCompleted(value: string): void {
  sendEdit('completedAt', value)
}

function onEditNotes(value: string): void {
  sendEdit('notes', value)
}

function toLists(): void {
  navigate('lists')
}

function toSearch(): void {
  navigate('search')
}

async function findRandomAnime(): Promise<number | null> {
  const catalog = [...staged.values()].flat().concat(feedKeep.items)
  const candidates = catalog.length > 0 ? catalog : await shelfFill('trending', SHELF_SIZE)
  return currentRoute.value.name === 'home' ? rollPlayableAnime(candidates) : null
}

function openRandomAnime(mediaId: number): void {
  if (currentRoute.value.name === 'home') open(mediaId)
}

function toSettings(): void {
  navigate('settings')
}

onMounted(() => {
  calendarDateTimer = window.setInterval(checkCalendarDate, 30_000)
  window.addEventListener('focus', checkCalendarDate)
  void (async () => {
    try {
      // Подъём снимка без сети: главная должна открываться и при лежащем API.
      await initCollection()
    } catch (e) {
      trouble.value = describe(e)
      busy.value = false
      return
    }

    busy.value = false
    buildOwn()
    loadRecs()
    startFeed()
  })()
})

onBeforeUnmount(() => {
  window.clearInterval(calendarDateTimer)
  window.removeEventListener('focus', checkCalendarDate)
  lookRun++
  titleRun++
  playRun++
  recsRun++
  feedRun++
  if (heroTimer !== null) clearTimeout(heroTimer)
  heroTimer = null
  dropSeen()

  // Очередь живёт дольше экрана: неснятая подписка держала бы всю витрину в памяти и пересобирала её на каждый ответ чужого экрана.
  stopPlayWatch()
})

// Страж busy не пускает пересборку до подъёма снимка; ключ отбора, а не объект: копия с теми же условиями не должна гонять сеть заново.
watch(feedKey, (key) => {
  if (busy.value || feedKeep.key === key) return

  // Прежняя витрина уходит целиком, и недоспрошенная пачка вместе с ней: новые полки поднимут свои плитки сами, когда встанут в окно.
  dropSeen()
  loadRecs()
  startFeed()
})
</script>

<template>
  <section class="am-page am-home" :class="{ 'am-home--standard': visualTheme === 'standard' }">
    <section v-if="!picked" class="am-hero" :style="{ '--am-hero-duration': `${HERO_STEP_MS}ms` }">
      <Transition name="am-hero-image">
        <div
          v-if="heroBrief"
          :key="heroBrief.mediaId"
          class="am-hero__art"
          :style="{ backgroundImage: `url(${heroImages[heroBrief.mediaId] ?? ''})` }"
          aria-hidden="true"
        />
      </Transition>
      <button
        v-if="heroBrief"
        class="am-hero__hit"
        type="button"
        :aria-labelledby="`am-home-hero-title-${heroBrief.mediaId}`"
        @click="open(heroBrief.mediaId)"
      ></button>
      <div v-if="!heroCurrentReady" class="am-hero__loading"><span class="am-hero__spinner" /></div>
      <Transition name="am-hero-copy">
        <div v-if="heroBrief && heroRow" :key="heroBrief.mediaId" class="am-hero__body">
          <h1
            :id="`am-home-hero-title-${heroBrief.mediaId}`"
            class="am-hero__title"
            :class="{
              'am-hero__title--long': (heroTitle?.russian ?? heroRow.title).length > 42,
              'am-hero__title--xlong': (heroTitle?.russian ?? heroRow.title).length > 68,
            }"
          >
            {{ heroTitle?.russian ?? peekRussianName(heroBrief.mediaId) ?? heroRow.title }}
          </h1>
          <div class="am-hero__facts">
            <span v-if="heroBrief.averageScore !== null" class="am-hero__score">
              ★ {{ (heroBrief.averageScore / 10).toFixed(1) }}
            </span>
            <span v-if="heroBrief.seasonYear" class="am-hero__fact">{{
              heroBrief.seasonYear
            }}</span>
            <span v-if="heroBrief.format" class="am-hero__fact">{{
              formatWord(heroBrief.format)
            }}</span>
            <span v-if="heroBrief.episodes" class="am-hero__fact">
              {{ heroBrief.episodes }}
              {{ getPlural(heroBrief.episodes, ['серия', 'серии', 'серий']) }}
            </span>
            <span
              v-if="heroRow.adult || heroRow.regulated"
              class="am-hero__adult"
              :class="{ 'am-hero__adult--regulated': !heroRow.adult }"
              role="img"
              :aria-label="
                heroRow.adult ? '18+. Сексуальный контент' : '18+. Потенциально неприемлемые теги'
              "
            >
              <TileMark v-if="!heroRow.adult" name="tag" />
              18+
            </span>
          </div>
          <p v-if="heroCard?.genres.length" class="am-hero__genres">
            {{ heroCard.genres.map((genre) => genreWord(genre) ?? genre).join(' · ') }}
          </p>
          <p v-if="heroDescription" class="am-hero__description">
            {{ heroDescription }}
          </p>
        </div>
      </Transition>
      <div
        class="am-hero__navigation"
        role="group"
        aria-label="Слайды баннера"
        @click.stop
        @keydown.stop
      >
        <button
          class="am-hero__arrow"
          type="button"
          aria-label="Предыдущий слайд"
          :disabled="heroTarget(-1) === null"
          @click="changeHero(-1)"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14 6-6 6 6 6" /></svg>
        </button>
        <div class="am-hero__dots" aria-hidden="true">
          <span
            v-for="item in heroItems"
            :key="item.mediaId"
            :class="{
              'am-hero__dot--on': item.mediaId === heroId,
              'am-hero__dot--running': item.mediaId === heroId && heroNextReady,
            }"
          />
        </div>
        <button
          class="am-hero__arrow"
          type="button"
          aria-label="Следующий слайд"
          :disabled="heroTarget(1) === null"
          @click="changeHero(1)"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m10 6 6 6-6 6" /></svg>
        </button>
      </div>
    </section>

    <div class="am-hey">
      <HomeInk />

      <div class="am-hey__text">
        <h2 class="am-hey__title">
          <span v-if="visualTheme === 'lain'" class="am-hey__seed"><SakuraMark /></span>
          <span>{{ splash }}</span>
        </h2>

        <div class="am-hey__acts">
          <button class="am-btn am-btn--soft" type="button" @click="toLists">Мои списки</button>
          <button class="am-btn am-btn--text" type="button" @click="toSearch">Найти аниме</button>
        </div>
        <HomeSplashActions
          :catalog-loading="busy"
          :find-random-anime="findRandomAnime"
          @open="openRandomAnime"
        />
      </div>

      <!-- Календарик в правой половине плашки. Отдельной карточкой он занимал целый ряд и
           читался как ещё один блок; здесь он встаёт в одну композицию с приветствием. -->
      <div class="am-hey__side">
        <ActivityYear bare />
      </div>
    </div>

    <p v-if="trouble" class="am-error">{{ trouble }}</p>

    <RecentEpisodes v-if="!picked" />

    <div
      v-show="visualTheme === 'standard' && !picked && !busy"
      id="am-home-continue"
      style="display: contents"
    />

    <section v-if="calendarDays.length > 0" class="am-cal">
      <div class="am-cal__bar">
        <h2 class="am-h2">Выход серий</h2>

        <HomeSectionTabs
          label="Показывать в расписании"
          :model-value="calendarScope"
          :options="CALENDAR_SCOPES"
          @update:model-value="setCalendarScope($event, calendarIds)"
        />
      </div>

      <div class="am-cal__strip" role="group" aria-label="Дни расписания">
        <button
          v-for="day in calendarDays"
          :key="day.key"
          v-tip="calendarDayLabel(day)"
          class="am-cal__day"
          :class="{
            'am-cal__day--on': day.key === calendarDay?.key,
            'am-cal__day--today': day.today,
            'am-cal__day--past': day.past,
          }"
          type="button"
          :aria-label="calendarDayLabel(day)"
          :aria-current="day.today ? 'date' : undefined"
          :aria-pressed="day.key === calendarDay?.key"
          @click="pickDay(day.key)"
        >
          <span class="am-cal__date">
            <span class="am-cal__word">{{ day.word }}</span>
            <span class="am-cal__num">{{ day.num }}</span>
          </span>
          <span v-if="day.rows.length > 0" class="am-cal__count" aria-hidden="true">
            {{ day.rows.length }}
          </span>
        </button>
      </div>

      <p v-if="calendarBusy && (calendarDay?.rows.length ?? 0) === 0" class="am-cal__note">
        Загрузка расписания…
      </p>

      <p v-else-if="calendarFailed" class="am-cal__note">
        Расписание не загрузилось. Для повторной загрузки нужно подключение к сети.
      </p>

      <!-- День — полка постеров с боковой прокруткой, а не список строк: иначе суббота вытесняла
           полки за край. Метку доступности календарь добывает сам всем днём, поэтому v-seen нет. -->
      <HomeRail
        v-else-if="dayRows.length > 0"
        class="am-cal__rail"
        label="Выход серий"
        :reset-key="calendarDay?.key"
      >
        <MediaTile
          v-for="row in dayRows"
          :key="row.key"
          :title="row.title"
          :facts="row.facts"
          :cover="row.cover"
          :color="row.color"
          :score="row.score"
          :list-status="row.listStatus"
          :own-score="row.ownScore"
          :repeat="row.repeat"
          :note="row.note"
          :own="row.own"
          :done="row.done"
          :ongoing="row.ongoing"
          :soon="row.soon"
          :play="row.play"
          :adult="row.adult"
          :regulated="row.regulated"
          @open="open(row.mediaId)"
        />
      </HomeRail>

      <!-- Пустой день — пустое состояние со знаком. -->
      <p v-else class="am-cal__note am-cal__note--none">
        <span class="am-cal__mark"><EmptyMark name="calendar" /></span>
        <span>В этот день ничего не выходит</span>
      </p>
    </section>

    <HomeStudios v-if="!busy && !picked" @open="open" />

    <section class="am-sift" aria-labelledby="am-home-genres">
      <div class="am-bar">
        <h2 id="am-home-genres" class="am-h2">Жанры</h2>
        <button
          class="am-btn am-btn--ghost am-sift__open"
          type="button"
          aria-haspopup="dialog"
          :aria-label="pickCount ? 'Фильтры, активно ' + pickCount : undefined"
          @click="sheetOpen = true"
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M4 6h16M7 12h10m-7 6h4" />
          </svg>
          Фильтры
          <span v-if="pickCount > 0" class="am-sift__num" aria-hidden="true">{{ pickCount }}</span>
        </button>
      </div>

      <GenreRail :genres="genreList" :selected="homePick.genres" @toggle="toggleGenre" />
    </section>

    <HomeTop100 v-if="!busy && !picked && !recsPending" @open="open" />

    <div v-if="picked" class="am-now">
      <button
        v-for="chip in pickChips"
        :key="chip.key"
        class="am-chip am-chip--on"
        type="button"
        :aria-label="`Снять фильтр «${chip.title}»`"
        @click="dropChip(chip)"
      >
        {{ chip.title }}
        <TileMark class="am-now__icon" name="close" />
      </button>

      <button class="am-btn am-btn--ghost am-now__reset" type="button" @click="resetPick">
        <TileMark class="am-now__icon" name="eraser" />
        Сбросить
      </button>
    </div>

    <div v-if="busy" class="am-shelf">
      <ul class="am-rail">
        <li v-for="n in HOLD_COUNT" :key="n" class="am-hold">
          <span class="am-skeleton am-hold__art" />
          <span class="am-skeleton am-hold__line" />
        </li>
      </ul>
    </div>

    <template v-else>
      <!-- v-seen на плитке: метку доступности спрашиваем только про то, что попало в окно. -->
      <Teleport
        v-if="ownRows.length > 0 || !picked"
        to="#am-home-continue"
        :disabled="visualTheme !== 'standard' || picked"
        defer
      >
        <section v-if="ownRows.length" class="am-shelf am-shelf--mine">
          <div class="am-bar">
            <h2 class="am-h2 am-shelf__head">
              <SakuraMark class="am-shelf__mine" />
              Продолжаю смотреть
            </h2>
            <span class="am-bar__gap" />
            <button class="am-btn am-btn--text" type="button" @click="toLists">К спискам</button>
          </div>

          <HomeRail label="Продолжаю смотреть">
            <MediaTile
              v-for="row in ownRows"
              :key="row.mediaId"
              v-seen="() => onTileSeen(row.mediaId)"
              :title="row.title"
              :facts="row.facts"
              :cover="row.cover"
              :color="row.color"
              :list-status="row.listStatus"
              :own-score="row.ownScore"
              :repeat="row.repeat"
              :note="row.note"
              :own="row.own"
              :done="row.done"
              :ongoing="row.ongoing"
              :soon="row.soon"
              :play="row.play"
              :adult="row.adult"
              :regulated="row.regulated"
              editable
              @open="open(row.mediaId)"
              @edit="openEdit(row)"
            />
          </HomeRail>
        </section>
        <HomePlans
          v-if="!picked"
          :to-row="toRow"
          :to-ask="playAskOf"
          @open="open"
          @edit="openEdit"
          @lists="toLists"
        />
      </Teleport>

      <section
        v-for="shelf in recs.filter((item) => item.key !== 'top')"
        :key="shelf.key"
        class="am-shelf"
      >
        <div class="am-bar">
          <h2 class="am-h2">{{ shelf.title }}</h2>
        </div>

        <HomeRail :label="shelf.title">
          <MediaTile
            v-for="row in shelf.rows"
            :key="row.mediaId"
            v-seen="() => onTileSeen(row.mediaId)"
            :title="row.title"
            :facts="row.facts"
            :cover="row.cover"
            :color="row.color"
            :score="row.score"
            :list-status="row.listStatus"
            :repeat="row.repeat"
            :note="row.note"
            :own="row.own"
            :done="row.done"
            :ongoing="row.ongoing"
            :soon="row.soon"
            :play="row.play"
            :adult="row.adult"
            :regulated="row.regulated"
            editable
            hidable
            @open="open(row.mediaId)"
            @hide="hideOne(row.mediaId)"
            @edit="openEdit(row)"
          />
        </HomeRail>
      </section>

      <!-- Лента подбора: тот же вид плиток, но сеткой и без конца. -->
      <section v-if="feedShown" class="am-shelf">
        <div class="am-bar">
          <h2 class="am-h2">{{ feedTitle }}</h2>
        </div>

        <ul v-if="feedRows.length > 0" v-settle-layout.move-only class="am-grid">
          <MediaTile
            v-for="row in feedRows"
            :key="row.mediaId"
            v-seen="() => onTileSeen(row.mediaId)"
            :title="row.title"
            :facts="row.facts"
            :cover="row.cover"
            :color="row.color"
            :score="row.score"
            :list-status="row.listStatus"
            :repeat="row.repeat"
            :note="row.note"
            :own="row.own"
            :done="row.done"
            :ongoing="row.ongoing"
            :soon="row.soon"
            :play="row.play"
            :adult="row.adult"
            :regulated="row.regulated"
            editable
            hidable
            @open="open(row.mediaId)"
            @hide="hideOne(row.mediaId)"
            @edit="openEdit(row)"
          />
        </ul>

        <ul v-else-if="feedBusy" class="am-grid">
          <li v-for="n in HOLD_COUNT" :key="n" class="am-hold">
            <span class="am-skeleton am-hold__art" />
            <span class="am-skeleton am-hold__line" />
          </li>
        </ul>

        <div v-else-if="feedDone" class="am-empty">
          <span class="am-empty__mark"><EmptyMark name="sieve" /></span>
          <span>Нет результатов</span>

          <div class="am-empty__acts">
            <button class="am-btn" type="button" @click="resetPick">Сбросить фильтры</button>
          </div>
        </div>

        <div v-if="!feedDone && (picked || feedRows.length > 0)" class="am-more">
          <button class="am-btn am-btn--more" type="button" :disabled="feedBusy" @click="onMore">
            {{ feedBusy ? 'Загрузка…' : 'Показать ещё' }}
          </button>
        </div>
      </section>

      <div
        v-if="!recsPending && !feedShown && ownRows.length === 0 && recs.length === 0"
        class="am-empty"
      >
        <span class="am-empty__mark"><EmptyMark name="tray" /></span>
        <span
          >Мой список пока пуст. Аниме можно добавить из каталога, список — импортировать из другого
          сервиса.</span
        >
        <span>Когда сеть вернётся, здесь появятся рекомендации.</span>

        <div class="am-empty__acts">
          <button class="am-btn" type="button" @click="toSearch">Найти аниме</button>
          <button class="am-btn am-btn--ghost" type="button" @click="toSettings">
            Перенести список с AniList
          </button>
        </div>
      </div>
    </template>

    <FilterSheet :open="sheetOpen" :pick="homePick" @close="sheetOpen = false" @apply="onApply" />

    <!-- То же окно, что на карточке и в списках: метку ставят с плитки, не заходя в тайтл. -->
    <Transition name="am-sheet">
      <EntrySheet
        v-if="editRow"
        :title="editName"
        :status="editStatus"
        :score10="editRow.score10"
        :progress="editRow.progress"
        :parts-total="editParts"
        :ongoing="editOngoing"
        :repeat="editRow.repeat"
        :started-at="editRow.startedAt"
        :completed-at="editRow.completedAt"
        :notes="editRow.notes"
        @close="closeEdit"
        @status="onEditStatus"
        @remove="onEditRemove"
        @score="onEditScore"
        @progress="onEditProgress"
        @repeat="onEditRepeat"
        @started-at="onEditStarted"
        @completed-at="onEditCompleted"
        @notes="onEditNotes"
      />
    </Transition>
  </section>
</template>

<style scoped>
.am-home {
  --am-home-heading-gap: 6px;
  --am-home-section-inset: 10px;
  --am-home-rail-pad: 10px 6px 8px;

  row-gap: clamp(12px, 1.2vw, 18px);
}

.am-home .am-shelf > .am-rail {
  padding: var(--am-home-rail-pad);
}

.am-home .am-grid {
  row-gap: 12px;
}

.am-hero__loading,
.am-home-hero__loading {
  position: absolute;
  inset: 0;
  z-index: 2;
  display: grid;
  place-items: center;
  background: var(--am-panel);
}
.am-hero__spinner,
.am-home-hero__spinner {
  width: 32px;
  height: 32px;
  border: 3px solid rgb(var(--am-accent-rgb) / 0.22);
  border-top-color: var(--am-accent);
  border-radius: 50%;
  animation: am-hero-spin 0.8s linear infinite;
}
@keyframes am-hero-spin {
  to {
    transform: rotate(360deg);
  }
}

/* Приветствие: первое, что видно при запуске. Форма — лист, а не карточка:
   один угол срезан и полоса перестаёт быть прямоугольником среди прямоугольников.
   Половины две: слева приветствие, справа календарик активности. Высота сетки от ширины
   окна не зависит: клетка задана в пикселях, а где полосы недостаёт — доска прокручивается
   вбок. Нижняя граница колонок не задана: полосы разной высоты, и общее дно стянуло бы
   плашку по короткой. */
.am-hey {
  --am-hey-split: minmax(0, 1fr) fit-content(58%);

  position: relative;
  isolation: isolate;
  overflow: hidden;
  display: grid;
  /* Половин может быть и одна: в узкое окно календарик перестаёт помещаться рядом
     с приветствием и уходит под него, а не сжимается в нечитаемую полосу. */
  grid-template-columns: minmax(0, 1fr);
  align-items: center;
  gap: clamp(12px, 1.6vw, 20px);
  /* Отступ по вертикали мал нарочно: высота плашки принадлежит календарику, а он берёт размер
     клетки от своих пикселей — сорок пикселей поля ужимали бы плашку, а не год. */
  padding: clamp(14px, 1.7vw, 22px) clamp(20px, 3vw, 40px);
  background: var(--am-glass);
  border: 1px solid var(--am-line-soft);
  border-radius: var(--am-r-leaf);
  box-shadow:
    var(--am-sh-2),
    inset 0 1px 0 var(--am-edge);
  backdrop-filter: blur(var(--am-blur-strong)) saturate(1.5);
}

/* Календарь берёт ширину своей сетки в пределах колонки, остальное остаётся сплешу. */
@media (min-width: 1240px) {
  .am-hey {
    grid-template-columns: var(--am-hey-split);
  }
}

/* Слева приветствие столбцом: фраза сверху, кнопки под ней. */
.am-hey__text {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  gap: 9px;
  min-width: 0;
}

/* Правая половина. Сжиматься ей нельзя: клетке года задан размер в пикселях, и на сжатой
   половине сетка превращалась бы в прокрутку без конца. Зато по высоте она тянется на всю
   плашку: высоту полосы задаёт самая высокая половина, и без растяжения календарик вставал бы
   по центру, оставляя под собой и над собой пустоту. */
.am-hey__side {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-self: stretch;
  min-width: 0;
}

/* Одна строка: случайная фраза реестра, а не постоянный заголовок. */
.am-hey__title {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 0;
  font-size: clamp(24px, 2.6vw, 34px);
  font-weight: 700;
  letter-spacing: -0.025em;
  line-height: 1.2;
}

.am-hey__title > span:last-child {
  min-width: 0;
  overflow-wrap: anywhere;
}

/* Знак в строке наследует цвет и размер: --am-sakura-size — свойство,
   а не правило, поэтому оно доезжает и до знака внутри компонента. */
.am-hey__seed {
  flex: none;
  display: flex;
  --am-sakura-size: 0.62em;
  color: rgb(var(--am-accent-2-rgb));
}

.am-hey__acts {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.am-hey__acts .am-btn--soft {
  border-radius: 6px;
  box-shadow: none;
}

/* Календарь выхода. Стекло то же, что у полосы отбора: обе стоят на одном
   экране и обе — служебные полосы, а не содержимое витрины. */
.am-cal {
  container: am-release-calendar / inline-size;
  display: flex;
  flex-direction: column;
  gap: var(--am-home-heading-gap);
  padding: var(--am-home-section-inset) 14px 10px;
  background: var(--am-glass);
  border: 1px solid var(--am-line-soft);
  border-radius: var(--am-r-xl);
  outline: 1px solid var(--am-line);
  outline-offset: -1px;
  box-shadow: inset 0 1px 0 var(--am-edge);
  backdrop-filter: blur(var(--am-blur)) saturate(1.4);
}

/* Строки по центру, а не по базовой линии: переключатель области показа вставал бы не туда. */
.am-cal__bar {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 18px;
  align-items: center;
}

.am-cal__strip {
  display: grid;
  grid-template-columns: repeat(15, minmax(0, 1fr));
  gap: clamp(3px, 0.4vw, 7px);
}

.am-cal__day {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: clamp(4px, 0.6vw, 10px);
  min-height: 34px;
  padding: 5px 3px;
  border: 1px solid var(--am-line-soft);
  border-radius: 6px;
  background: var(--am-fill-1);
  color: var(--am-text);
  font: inherit;
  line-height: 1;
  cursor: pointer;
  transition:
    color var(--am-fast) var(--am-ease),
    background-color var(--am-fast) var(--am-ease),
    border-color var(--am-fast) var(--am-ease);
}

.am-cal__day--past {
  color: var(--am-dim);
}

.am-cal__day:hover {
  border-color: var(--am-line);
  background: var(--am-fill-2);
  color: var(--am-text);
}

.am-cal__day--today {
  border-color: rgb(var(--am-accent-rgb) / 0.42);
}

.am-cal__day--on {
  border-color: rgb(var(--am-accent-rgb) / 0.46);
  background: rgb(var(--am-accent-rgb) / 0.14);
  color: var(--am-text);
}

.am-cal__day--today .am-cal__num {
  color: var(--am-accent);
}

.am-cal__date {
  display: inline-flex;
  align-items: baseline;
  gap: 4px;
  white-space: nowrap;
}

.am-cal__word {
  color: var(--am-dim);
  font-size: 11px;
}

.am-cal__num {
  font-size: 15px;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
}

.am-cal__count {
  min-width: 16px;
  padding: 2px 3px;
  border-radius: 3px;
  background: var(--am-fill-2);
  color: var(--am-dim);
  font-size: 11px;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
  text-align: center;
}

.am-cal__day--on .am-cal__count {
  background: rgb(var(--am-accent-rgb) / 0.14);
  color: var(--am-text);
}

@container am-release-calendar (max-width: 1100px) {
  .am-cal__day {
    flex-direction: column;
    justify-content: center;
    gap: 3px;
    min-height: 42px;
    padding-inline: 1px;
  }

  .am-cal__date {
    gap: 3px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .am-cal__day {
    transition: none;
  }
}

/* Полка под полосой: отступы теснее общих — вложенные поля дали бы двойной зазор, а сверху десять:
   прокрутка обрезала бы приподнятую плитку. */
.am-cal__rail {
  --am-home-rail-gap: 12px;
}

.am-cal__note {
  margin: 0;
  padding: 4px 2px;
  font-size: 12.5px;
  color: var(--am-faint);
}

/* Пустой день: знак и слова в одну строку; ожидание и отказ остаются простым текстом — знак там
   был бы ложью. */
.am-cal__note--none {
  display: flex;
  align-items: center;
  gap: 8px;
}

/* Кегль знака: 16 вместо общих 34, иначе крупный знак раздул бы строку примечания; меньше — штрих
   выходил тоньше пикселя. */
.am-cal__mark {
  flex: none;
  font-size: 16px;
}

.am-sift {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--am-home-heading-gap);
}

.am-sift__open {
  min-height: 34px;
  padding-inline: 8px;
  border-color: transparent;
  border-radius: var(--am-r-s);
}

.am-sift__open:hover {
  border-color: transparent;
  transform: none;
}

.am-sift__num {
  padding: 0 7px;
  font-size: 11.5px;
  font-weight: 700;
  color: var(--am-bg);
  background: linear-gradient(135deg, var(--am-accent), var(--am-accent-2));
  border-radius: var(--am-r-cap);
  font-variant-numeric: tabular-nums;
}

/* Что сейчас в отборе: снимается по одному нажатием на сам чип. */
.am-now {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}

.am-now :is(.am-chip, .am-now__reset) {
  min-height: 32px;
  padding-inline: 10px;
  border-radius: 6px;
  font-size: 12.5px;
}

.am-now__reset,
.am-now__reset:is(:hover, :focus-visible) {
  border-color: transparent;
  transform: none;
}

.am-now .am-now__icon {
  width: 14px;
  height: 14px;
  color: inherit;
}

/* Кнопки в пустом состоянии: выход есть сразу, а не в совете текстом. */
.am-empty__acts {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  justify-content: center;
  margin-top: 6px;
}

/* «Показать ещё» по центру под сеткой: у края страницы кнопку
   приходилось бы искать глазами после каждой порции. */
.am-more {
  display: flex;
  justify-content: center;
  padding: 6px 0 10px;
}

.am-shelf {
  display: flex;
  flex-direction: column;
  gap: var(--am-home-heading-gap);
}

@media (prefers-reduced-motion: no-preference) {
  .am-home :deep(.am-discovery),
  .am-home :deep(.am-recent),
  .am-shelf:not(.am-shelf--mine),
  .am-cal,
  .am-sift {
    animation: am-home-reveal var(--am-mid) var(--am-ease) both;
  }

  .am-shelf--mine {
    animation: am-shelf-in var(--am-slow) var(--am-ease) both;
  }
}

/* Крупная карточка первого экрана: картинка остаётся фоном, текст читается на затемнённой левой части. */
.am-hero {
  position: relative;
  display: grid;
  grid-template-rows: minmax(0, 1fr);
  height: 330px;
  overflow: hidden;
  isolation: isolate;
  background: var(--am-panel);
  border: 1px solid var(--am-line);
  border-radius: var(--am-r-xl);
  box-shadow:
    inset 0 1px 0 var(--am-edge),
    var(--am-sh-1);
  animation: am-hero-in 0.72s var(--am-ease) both;
  transition:
    border-color var(--am-mid) var(--am-ease),
    transform var(--am-mid) var(--am-ease);
}

/* Затемнение остаётся на месте, пока два изображения сменяют друг друга под ним. */
.am-hero__art,
.am-hero::after {
  position: absolute;
  inset: 1px;
  pointer-events: none;
}

.am-hero__art {
  z-index: 0;
  background-position: center;
  background-size: cover;
  background-repeat: no-repeat;
  opacity: var(--am-hero-art-opacity, 0.82);
}

.am-hero-image-enter-active,
.am-hero-image-leave-active {
  transition: opacity 460ms ease-in-out;
}

.am-hero .am-hero-image-enter-from,
.am-hero .am-hero-image-leave-to {
  opacity: 0;
}

.am-hero::after {
  z-index: 0;
  content: '';
  background:
    linear-gradient(
      90deg,
      var(--am-panel) 0%,
      var(--am-panel) 22%,
      color-mix(in srgb, var(--am-panel) 78%, transparent) 48%,
      color-mix(in srgb, var(--am-panel) 30%, transparent) 72%,
      transparent 100%
    ),
    linear-gradient(180deg, transparent 42%, var(--am-bg) 100%);
}

@keyframes am-hero-in {
  from {
    opacity: 0.35;
    transform: translateX(10px);
  }
  to {
    opacity: 1;
    transform: translateX(0);
  }
}

.am-hero:hover {
  border-color: var(--am-accent);
  transform: translateY(-2px);
}

.am-hero__hit {
  position: absolute;
  z-index: 2;
  inset: 0;
  padding: 0;
  background: transparent;
  border: 0;
  cursor: pointer;
}

.am-hero__hit:focus-visible {
  outline: 2px solid rgb(var(--am-accent-rgb) / 0.7);
  outline-offset: -3px;
}

.am-hero__body {
  position: relative;
  z-index: 1;
  display: flex;
  grid-area: 1 / 1;
  flex-direction: column;
  align-items: flex-start;
  justify-content: center;
  width: min(58%, 700px);
  height: 330px;
  overflow: hidden;
  box-sizing: border-box;
  padding: 34px 38px;
}

.am-hero-copy-enter-active {
  transition: opacity 280ms ease-out 180ms;
}

.am-hero-copy-leave-active {
  transition: opacity 180ms ease-in;
}

.am-hero-copy-enter-from,
.am-hero-copy-leave-to {
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
  .am-hero-copy-enter-active {
    transition-delay: 0ms;
  }
}

.am-hero__eyebrow {
  padding: 6px 10px;
  color: var(--am-accent);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  background: var(--am-accent-soft);
  border: 1px solid rgb(var(--am-accent-rgb) / 0.42);
  border-radius: var(--am-r-s);
}

.am-hero__title {
  max-width: 690px;
  display: -webkit-box;
  max-height: 2.16em;
  margin: 10px 0 14px;
  overflow: hidden;
  color: var(--am-text);
  font-size: clamp(26px, 3.2vw, 48px);
  line-height: 1.08;
  letter-spacing: -0.035em;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  text-overflow: ellipsis;
}

.am-hero__title--long {
  font-size: clamp(24px, 2.6vw, 40px);
}

.am-hero__title--xlong {
  font-size: clamp(21px, 2.1vw, 34px);
}

.am-hero__facts,
.am-hero__genres {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;
  margin: 0;
  color: var(--am-dim);
  font-size: 13px;
}

.am-hero__score,
.am-hero__adult {
  padding: 3px 7px;
  color: var(--am-on-accent);
  font-weight: 700;
  background: var(--am-accent);
  border-radius: var(--am-r-s);
}

.am-hero__adult {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: #fff;
  background: #a82d43;
}

.am-hero__adult--regulated {
  background: #254c83;
}

.am-hero__adult .am-tile-mark {
  width: 13px;
  height: 13px;
  color: inherit;
}

.am-hero__genres {
  margin-top: 14px;
}

.am-hero__description {
  display: -webkit-box;
  max-width: 620px;
  height: 65px;
  margin: 14px 0 0;
  overflow: hidden;
  color: var(--am-dim);
  font-size: 14px;
  line-height: 1.55;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
  text-overflow: ellipsis;
}

.am-hero__navigation {
  position: absolute;
  right: 24px;
  top: 20px;
  z-index: 3;
  display: flex;
  align-items: center;
  gap: 12px;
  opacity: 0;
  pointer-events: none;
  transition: opacity var(--am-mid) var(--am-ease);
}

.am-hero:hover .am-hero__navigation,
.am-hero:focus-within .am-hero__navigation {
  opacity: 1;
  pointer-events: auto;
}
.am-hero__dots {
  display: flex;
  gap: 6px;
  align-items: center;
}
.am-hero__arrow {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  padding: 0;
  cursor: pointer;
  color: var(--am-text);
  background: var(--am-glass-deep);
  border: 1px solid rgb(var(--am-accent-rgb) / 0.38);
  border-radius: var(--am-r-cap);
}
.am-hero__arrow svg {
  width: 18px;
  height: 18px;
  fill: none;
  stroke: currentcolor;
  stroke-width: 2;
}
.am-hero__arrow:hover:not(:disabled) {
  color: var(--am-accent);
  border-color: var(--am-accent);
}
.am-hero__arrow:focus-visible {
  outline: 2px solid var(--am-accent);
  outline-offset: 3px;
}
.am-hero__arrow:disabled {
  cursor: default;
  opacity: 0.3;
}

.am-hero__dots span {
  width: 6px;
  height: 6px;
  background: var(--am-faint);
  border-radius: 50%;
  transition:
    transform var(--am-mid) var(--am-ease),
    background-color var(--am-mid) var(--am-ease);
}

.am-hero__dots .am-hero__dot--on {
  background: var(--am-accent);
  transform: scale(1.45);
}

@keyframes am-shelf-in {
  from {
    opacity: 0;
    transform: translateY(10px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

@keyframes am-home-reveal {
  from {
    opacity: 0;
  }
}

/* Своя полка важнее советов каталога, поэтому лежит на стекле:
   раньше все полки были одного веса и глаз не знал, где своё. */
.am-shelf--mine {
  padding: var(--am-home-section-inset) 18px 6px;
  background: var(--am-glass);
  border: 1px solid var(--am-line-soft);
  border-radius: var(--am-r-drop);
  box-shadow: inset 0 1px 0 var(--am-edge);
  backdrop-filter: blur(var(--am-blur)) saturate(1.4);
}

/* Заголовок полки с акцентной засечкой: шесть одинаковых заголовков
   подряд читались сплошным текстом. */
.am-shelf .am-h2 {
  display: flex;
  gap: 10px;
  align-items: center;
}

.am-shelf .am-h2 {
  /* Засечка перед заголовком была украшением без смысла: убрана. */
}

.am-shelf--mine .am-h2 {
  /* Сакура остаётся знаком «своё»: подробнее у самой сакуры ниже. */
}

.am-shelf__mine {
  /* 1em рядом с кеглем 19 пикселей — сакура чуть ниже строки: её лепестки
     выше букв на 0.4 пикселя, и вровень она смотрелась бы крупной. */
  width: 14px;
  height: 14px;
  color: var(--am-sakura);
}

.am-rail {
  justify-content: start;
}

.am-hold {
  display: flex;
  flex-direction: column;
  gap: 9px;
}

.am-hold__line {
  display: block;
  width: 72%;
  height: 12px;
  border-radius: var(--am-r-s);
}

/* На узком экране кнопка отбора уходит над лентой жанров: рядом им тесно,
   и лента сжималась до двух чипов. */
@media (max-width: 560px) {
  .am-hero__body {
    width: 100%;
    height: 280px;
    padding: 26px 22px;
    background: linear-gradient(
      90deg,
      var(--am-panel),
      color-mix(in srgb, var(--am-panel) 76%, transparent)
    );
  }

  .am-hero {
    height: 280px;
  }

  .am-hero__title {
    font-size: 28px;
  }

  .am-hero__description {
    -webkit-line-clamp: 2;
  }
}
</style>

<style scoped src="./home-standard.css"></style>
