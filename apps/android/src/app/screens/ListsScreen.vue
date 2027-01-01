<script setup lang="ts">
import { vFlow } from '../../../../../packages/discovery/selection-motion'
// Свой список одним экраном. Здесь остаётся отбор: закладка, слово, потолок и вид показа. Правка записи идёт из списка: то же окно открывается поверх, запись берётся из памяти коллекции.

import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

import { editEntry, getEntry, initCollection } from '@/core/collection'
import { countByStatus, countEntries, selectEntries } from '@/core/collection-view'
import { hydrateLooks, mediaAllowed, partsCeiling, peekLook } from '@/core/media-looks'
import { searchOwnList } from '@/core/media-search'
import type { SnapshotEntry } from '@/core/snapshot'
import { Logger } from '@/utils/logger'

import EmptyMark from '../components/EmptyMark.vue'
import EntrySheet from '../components/EntrySheet.vue'
import ListSearch from '../components/ListSearch.vue'
import TileMark from '../../../../../packages/discovery/shelves/TileMark.vue'
import MediaRow from '../components/MediaRow.vue'
import MediaTile from '../components/MediaTile.vue'
import SettingsSheet from '../components/SettingsSheet.vue'
import { statusList } from '../labels'
import { navigate } from '../router'

import {
  keptSort,
  ALL_STATUS,
  keptStatus,
  keptView,
  keptWord,
  type SortName,
  type ViewName,
} from './lists-keep'
import { sortEntries, toRow, useRowWarm, type Row } from './lists-row'

/** Сколько записей рисуется за раз и на сколько растёт потолок при доборе. Полный список
 * бывает на тысячи записей, а каждая требует обложки и русского названия. */
const PAGE_LIMIT = 100

/** Сколько найденного показывать. Слово из двух букв иначе вывалит весь список. */
const FOUND_LIMIT = 60

/** Пауза после последнего нажатия. Поиск идёт в памяти, поэтому пауза короткая. */
const TYPING_PAUSE_MS = 250

/** Сколько строк-заглушек показать на время подъёма списка. */
const HOLD_LINES = 12

/** За сколько до конца списка заказывать добор: раньше видного края. */
const TAIL_MARGIN = '600px'

/** Порядки показа. Все считаются на месте: сети сортировка не требует. */
const SORT_TABS: ReadonlyArray<{ key: SortName; title: string }> = [
  { key: 'updated', title: 'Свежие правки' },
  { key: 'score', title: 'Своя оценка' },
  { key: 'rating', title: 'Оценка каталога' },
  { key: 'nameUp', title: 'Название А—Я' },
  { key: 'nameDown', title: 'Название Я—А' },
]

/** Виды показа. Плитки хороши на десятках записей, а в закладке на тысячу строка
 * видна целиком и читается быстрее постера. */
const VIEW_TABS: ReadonlyArray<{
  key: ViewName
  title: string
  icon: InstanceType<typeof TileMark>['$props']['name']
}> = [
  { key: 'tiles', title: 'Постеры', icon: 'grid' },
  { key: 'slim', title: 'Компактные строки', icon: 'rows' },
  { key: 'wide', title: 'Строки с постером', icon: 'posterRows' },
]

/** Виды правки, доступные со списка. Удаление записи сюда не входит. */
type EntryEdit = 'status' | 'score' | 'progress' | 'repeat' | 'startedAt' | 'completedAt' | 'notes'

/** Идёт ли работа со списком: подъём снимка с диска. */
const busy = ref(true)

/** Идёт ли отбор по слову. На кириллице перед отбором поднимается склад. */
const searchBusy = ref(false)

const trouble = ref('')

// Закладка, порядок, вид и слово берутся из памяти между показами: иначе возврат с карточки открывал чужую закладку.
const optionsOpen = ref(false)
const activeStatus = keptStatus
const sortKey = keptSort
const view = keptView
const word = keptWord

const rows = ref<Row[]>([])
const counts = ref<Map<string, number>>(new Map())
const total = ref(0)

/** Сколько строк показываем сейчас. Растёт шагом PAGE_LIMIT по добору, а на любой
 * смене отбора возвращается к первой сотне. */
const limit = ref(PAGE_LIMIT)

/** Сколько строк отобралось до обрезки потолком. */
const picked = ref(0)

/** Метка конца списка: по её появлению в окне заказывается добор. */
const tailMark = ref<HTMLElement | null>(null)

/** Номер записи в правке. Ноль — окно закрыто. */
const editId = ref(0)

/** Название для шапки окна: запоминается при открытии, см шапку файла. */
const editName = ref('')

/** Счётчик правок: мап коллекции вне реактивности Vue и пересчёт не закажет. */
const editStamp = ref(0)

/** Закладки статуса. Список теперь одного вида, и подписи у него одни. */
const statusTabs = [{ key: ALL_STATUS, title: 'Всё', glyph: 'rows' } as const, ...statusList()]
const allEntries = computed(() => activeStatus.value === ALL_STATUS)

const searching = computed(() => word.value.trim() !== '')
const shown = computed(() =>
  searching.value || allEntries.value ? total.value : (counts.value.get(activeStatus.value) ?? 0),
)

const hasMore = computed(() => picked.value > rows.value.length)

/** Сколько ещё скрыто: число на кнопке честнее голого «ещё». */

/** Запись в правке из памяти коллекции. undefined — окно не показывается. */
const editRow = computed<SnapshotEntry | undefined>(() => {
  void editStamp.value
  return editId.value > 0 ? getEntry(editId.value) : undefined
})

/** Закладка записи для окна правки. У записи в памяти закладки может не быть: снимок
 * допускает пустоту. Подставлять сюда открытую закладку списка нельзя — окно соврало бы. */
const editStatus = computed<string>(() => editRow.value?.status ?? '')

/** Облик правимого аниме из склада: оттуда берётся потолок счёта серий. */
const editLook = computed(() => (editId.value > 0 ? peekLook(editId.value) : null))

/** Сколько серий уже вышло. Без облика потолка нет, и окно его не выдумывает. */
const editParts = computed<number | null>(() =>
  editLook.value === null ? null : partsCeiling(editLook.value),
)

/** Идёт ли показ: онгоингу окно не ставит «Просмотрено» на потолке счёта. */
const editOngoing = computed<boolean>(() => (editLook.value?.airingEpisode ?? null) !== null)

/** Найденные записи последнего поиска. Не реактивные сознательно: по ним
 * перерисовываются плитки, когда добрались обложки и названия. */
let foundEntries: SnapshotEntry[] = []

/** Номер идущего поиска: старый видит, что его ответ больше не нужен. */
let searchRun = 0

/** Таймер паузы набора. */
let timer: ReturnType<typeof setTimeout> | null = null

/** Смотритель за меткой конца списка. */
let watcher: IntersectionObserver | null = null

function describe(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}

/** Снимает кусок коллекции в свои плитки. При идущем поиске плитки берутся из находок:
 * закладка тогда не главная, а слово главное. Потолок отрезается после сортировки. */
function redraw(): void {
  // Взрослое прячется и здесь: тумблер один на всё приложение. Числа считаются по видимому, а не по всей коллекции: подпись «Закладки: 43» над сорока строками читалась бы пропажей.
  const raw = searching.value
    ? foundEntries
    : selectEntries(allEntries.value ? {} : { status: [activeStatus.value] })
  const list = raw.filter((entry) => mediaAllowed(entry.mediaId, entry.isAdult))

  counts.value = countByStatus({ hideAdult: true })
  total.value = countEntries({ hideAdult: true })
  // Поиск считает спрятанное сам: он отсеивает находки ещё до выдачи.

  picked.value = list.length
  rows.value = sortEntries(list, sortKey.value).slice(0, limit.value).map(toRow)
}

// Доборы обложек, названий и меток живут рядом со сборкой строки: экран отдаёт свои строки и перерисовку.
const { looksBusy, titlesBusy, playBusy, fillLooks, fillTitles, loadMarks, onRowSeen } = useRowWarm(
  rows,
  redraw,
)

/** Отрисовка и три добора вслед. Сами доборы зовут только redraw — круга нет. */
function refill(): void {
  redraw()
  void fillLooks()
  void fillTitles()
  void loadMarks()
}

/** Возврат к первой сотне: любая смена отбора начинает показ сначала. */
function resetLimit(): void {
  limit.value = PAGE_LIMIT
}

/** Добор следующей сотни. За концом списка ничего не делает. */
function showMore(): void {
  if (!hasMore.value) return

  limit.value += PAGE_LIMIT
  refill()
}

/** Отбор по слову по всем закладкам сразу. Сети не требует, но на кириллице
 * сначала поднимает склад русских названий. */
async function runSearch(): Promise<void> {
  if (timer !== null) clearTimeout(timer)
  timer = null
  const mine = ++searchRun
  const asked = word.value.trim()

  resetLimit()

  if (asked === '') {
    foundEntries = []
    refill()
    return
  }

  searchBusy.value = true

  try {
    const found = await searchOwnList(asked, FOUND_LIMIT)
    if (mine !== searchRun) return

    foundEntries = found.entries
    refill()
  } catch (e) {
    Logger('WARN', 'Списки: поиск по своему списку не удался', e)
  } finally {
    if (mine === searchRun) searchBusy.value = false
  }
}

/** Набор слова: поиск ждёт короткую паузу, чтобы не бегать на каждую букву. */
function updateSearch(query: string): void {
  if (!query.trim()) {
    onClear()
    return
  }
  word.value = query
  if (timer !== null) clearTimeout(timer)

  timer = setTimeout(() => {
    timer = null
    void runSearch()
  }, TYPING_PAUSE_MS)
}

/** Очистка слова: возврат к закладкам без ожидания. */
function onClear(): void {
  if (timer !== null) {
    clearTimeout(timer)
    timer = null
  }

  word.value = ''
  searchBusy.value = false
  foundEntries = []
  searchRun++
  resetLimit()
  refill()
}

function pickStatus(status: string): void {
  if (activeStatus.value === status) return

  activeStatus.value = status
  resetLimit()
  refill()
}

function pickSort(key: SortName): void {
  if (key === sortKey.value) return
  sortKey.value = key
  resetLimit()
  refill()
}

/** Смена вида показа. Потолок показа не сбрасывается: записи те же самые, меняется только
 * одежда. Метки доступности не заказываются: переход на постеры покажет плитки, и вопрос задаст директива. */
function pickView(key: ViewName): void {
  if (view.value === key) return

  view.value = key
}

/** Переход на карточку. Номер идёт строкой: в адресе окна чисел нет. */
function open(mediaId: number): void {
  navigate('media', { id: String(mediaId) })
}

function openEdit(row: Row): void {
  editName.value = row.title
  editId.value = row.mediaId
}

function closeEdit(): void {
  editId.value = 0
}

/** Кладёт одну правку в память и пересобирает показ. Синхронно и без сети, как с карточки. Пересборка
 * нужна потому, что правка закладки выкидывает запись из отбора, а правка оценки меняет порядок. */
function sendEdit(kind: EntryEdit, value: string | number): void {
  if (editId.value === 0) return

  try {
    editEntry(editId.value, kind, value)
    editStamp.value += 1
    redraw()
  } catch (e) {
    trouble.value = describe(e)
  }
}

function onEditStatus(value: string): void {
  sendEdit('status', value)
}

/**
 * Убрать тайтл из списка из окна правки: запись с её параметрами исчезает, и список с ней тоже. Удаление местное — на сервере AniList запись остаётся, как и при удалении всего списка.
 */
function onEditRemove(): void {
  if (editId.value === 0) return

  try {
    editEntry(editId.value, 'remove', null)
    editStamp.value += 1
    redraw()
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

onMounted(() => {
  // Смотритель за концом списка: добор заказывается заранее. На старых окружениях смотрителя может не быть — останется кнопка.
  if (tailMark.value !== null && typeof IntersectionObserver !== 'undefined') {
    watcher = new IntersectionObserver(
      (marks) => {
        if (marks.some((mark) => mark.isIntersecting)) showMore()
      },
      { rootMargin: TAIL_MARGIN },
    )

    watcher.observe(tailMark.value)
  }

  void (async () => {
    try {
      // Только снимок с диска: в сеть за списком экран сам не ходит. Перенос человек заводит в настройках.
      await initCollection()
      // До первого показа учитываем и метки, которых нет в импортированном списке.
      await hydrateLooks(selectEntries().map((entry) => entry.mediaId))
      refill()
      // Возврат с прежним словом: поиск по своему списку запускается заново.
      if (searching.value) void runSearch()
    } catch (e) {
      trouble.value = describe(e)
    } finally {
      busy.value = false
    }
  })()
})

onBeforeUnmount(() => {
  if (timer !== null) clearTimeout(timer)
  timer = null
  searchRun++

  watcher?.disconnect()
  watcher = null
})
</script>

<template>
  <section class="am-page">
    <div class="am-lists__top">
      <ListSearch
        :model-value="word"
        label="Поиск в списке"
        :count="searching ? picked : undefined"
        @update:model-value="updateSearch"
        @submit="runSearch"
      />

      <button
        class="am-btn am-lists__options"
        type="button"
        aria-label="Вид и порядок списка"
        aria-haspopup="dialog"
        :aria-expanded="optionsOpen"
        @click="optionsOpen = true"
      >
        <TileMark name="edit" />
      </button>
    </div>

    <SettingsSheet title="Вид и порядок списка" :open="optionsOpen" @close="optionsOpen = false">
      <section v-flow class="am-lists__settings" aria-label="Вид">
        <h3 class="am-h3">Вид</h3>
        <button
          v-for="tab in VIEW_TABS"
          :key="tab.key"
          class="am-lists__option"
          type="button"
          :aria-pressed="tab.key === view"
          @click="pickView(tab.key)"
        >
          <TileMark :name="tab.icon" />
          {{ tab.title }}
          <TileMark v-if="tab.key === view" name="check" />
        </button>
      </section>
      <section v-flow class="am-lists__settings" aria-label="Сортировка">
        <h3 class="am-h3">Сортировка</h3>
        <button
          v-for="item in SORT_TABS"
          :key="item.key"
          class="am-lists__option"
          type="button"
          :aria-pressed="item.key === sortKey"
          @click="pickSort(item.key)"
        >
          {{ item.title }}
          <TileMark v-if="item.key === sortKey" name="check" />
        </button>
      </section>
    </SettingsSheet>

    <div v-flow v-show="!searching" class="am-lists__tabs" role="group" aria-label="Закладки">
      <button
        v-for="tab in statusTabs"
        :key="tab.key"
        class="am-chip"
        :class="{ 'am-chip--on': tab.key === activeStatus }"
        type="button"
        :aria-pressed="tab.key === activeStatus"
        @click="pickStatus(tab.key)"
      >
        <TileMark
          v-if="'glyph' in tab"
          :name="tab.glyph"
          class="am-status-glyph"
          :data-list-status="tab.key"
        />
        {{ tab.title }}
        <span class="am-chip__num">{{
          tab.key === ALL_STATUS ? total : (counts.get(tab.key) ?? 0)
        }}</span>
      </button>
    </div>

    <p v-if="trouble" class="am-error">{{ trouble }}</p>

    <!-- Заглушки под тот вид, который человек выбрал: ряды заглушек держат ту же высоту строки, что и
     настоящие, и экран не дёргается в момент подъёма списка. -->
    <ul v-if="busy && view === 'tiles'" class="am-grid">
      <li v-for="n in 6" :key="n" class="am-skeleton am-poster" />
    </ul>
    <ul
      v-else-if="busy && rows.length === 0"
      class="am-lines"
      :class="{ 'am-lines--art': view === 'wide' }"
    >
      <li v-for="n in HOLD_LINES" :key="n" class="am-lines__hold">
        <span class="am-skeleton" />
      </li>
    </ul>

    <div v-else-if="total === 0" class="am-empty">
      <span class="am-empty__mark"><EmptyMark name="tray" /></span>
      <span>Записей пока нет.</span>
      <span>Аниме можно добавить из каталога или импортировать список.</span>
    </div>

    <div v-else-if="searchBusy && rows.length === 0" class="am-empty">
      <span>Ищем…</span>
    </div>

    <div v-else-if="searching && rows.length === 0" class="am-empty">
      <span class="am-empty__mark"><EmptyMark name="magnifier" /></span>
      <span>В своём списке ничего не нашлось.</span>
      <span>Продолжить поиск можно в каталоге.</span>
    </div>

    <!-- Пустая закладка — не пустой список: записи у человека есть, они просто в других закладках.
     Прежде здесь стояла одна строка «записей нет», и она читалась как потеря списка целиком. -->
    <div v-else-if="rows.length === 0" class="am-empty">
      <span class="am-empty__mark"><EmptyMark name="tray" /></span>
      <span>В этой закладке записей нет.</span>
    </div>

    <!-- Метки показа на строках нет нарочно: её вешали на плитки, потому что доступность источника
     показывает только постер. Строка метку не рисует, и заказ был бы вопросом ради невидимого знака. -->
    <ul v-else-if="view === 'tiles'" class="am-grid">
      <MediaTile
        :preview-id="row.mediaId"
        v-for="row in rows"
        :key="row.mediaId"
        v-seen="() => onRowSeen(row.mediaId)"
        :title="row.title"
        :facts="row.facts"
        :cover="row.cover"
        :color="row.color"
        :list-status="row.listStatus"
        :own-score="row.ownScore"
        :repeat="row.repeat"
        :note="row.note"
        :ongoing="row.ongoing"
        :soon="row.soon"
        :own="row.own"
        :done="row.done"
        :adult="row.adult"
        :regulated="row.regulated"
        :play="row.play"
        editable
        @open="open(row.mediaId)"
        @edit="openEdit(row)"
      />
    </ul>

    <ul v-else class="am-lines" :class="{ 'am-lines--art': view === 'wide' }">
      <MediaRow
        :preview-id="row.mediaId"
        v-for="row in rows"
        :key="row.mediaId"
        :title="row.title"
        :facts="row.facts"
        :cover="row.cover"
        :color="row.color"
        :list-status="row.listStatus"
        :own-score="row.ownScore"
        :repeat="row.repeat"
        :ongoing="row.ongoing"
        :soon="row.soon"
        :own="row.own"
        :done="row.done"
        :adult="row.adult"
        :regulated="row.regulated"
        :art="view === 'wide'"
        editable
        @open="open(row.mediaId)"
        @edit="openEdit(row)"
      />
    </ul>

    <!-- Метка конца списка всегда на месте: смотритель берёт её один раз при сборке. -->
    <div ref="tailMark" class="am-tail">
      <button v-if="hasMore" class="am-btn am-btn--soft" type="button" @click="showMore">
        Показать ещё
      </button>
    </div>

    <p class="am-lists__foot">
      {{ rows.length }} из {{ shown }} · всего {{ total }}
      <template v-if="looksBusy"> · обложки…</template>
      <template v-if="titlesBusy"> · названия…</template>
      <template v-if="playBusy"> · доступность…</template>
    </p>

    <!-- То же окно, что на карточке. Признак онгоинга и потолок счёта берутся из склада обликов:
     если облик ещё не доехал, потолка нет и прыжка к концу счёта тоже — это штатно. -->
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
  </section>
</template>

<style scoped>
.am-lists__top {
  display: flex;
  gap: 8px;
}

.am-lists__options {
  flex: 0 0 var(--am-touch);
  padding: 0;
  background: var(--am-fill-1);
}

.am-lists__settings {
  flex: none;
  display: grid;
  gap: 2px;
}

.am-lists__settings h3 {
  margin-bottom: 4px;
}

.am-lists__option {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: var(--am-touch);
  padding: 6px 10px;
  color: var(--am-text);
  font: inherit;
  text-align: start;
  background: transparent;
  border: 0;
  border-radius: var(--am-r-s);
}

.am-lists__option[aria-pressed='true'] {
  background: var(--am-accent-soft);
}

.am-lists__option[aria-pressed='true'] :deep(svg:last-child) {
  margin-inline-start: auto;
  color: var(--am-accent);
}

.am-lists__tabs {
  display: flex;
  gap: 6px;
  overflow-x: auto;
  scrollbar-width: none;
  overscroll-behavior-x: contain;
  scroll-snap-type: x proximity;
}

.am-lists__tabs::-webkit-scrollbar {
  height: 0;
}

.am-lists__tabs .am-chip {
  flex: none;
  min-height: var(--am-touch);
  padding-inline: 10px;
  scroll-snap-align: start;
}

/* Список строками: свой столбец с малым шагом, сетка плиток здесь ни при чём. */
.am-lines {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.am-lines--art {
  gap: 8px;
}

/* Заглушка строки повторяет её высоту: иначе экран подпрыгивал в момент, когда заглушки сменялись живыми строками. */
.am-lines__hold .am-skeleton {
  display: block;
  height: 61px;
  border-radius: var(--am-r-m);
}

.am-lines--art .am-lines__hold .am-skeleton {
  height: 86px;
  border-radius: var(--am-r-m);
}

/* Конец списка: место под кнопку добора и сама метка для смотрителя. */
.am-tail {
  display: flex;
  justify-content: center;
  min-height: 8px;
}

/* Счётчики внизу — служебная строка, а не часть показа. */
.am-lists__foot {
  margin: 0;
  font-size: 12px;
  color: var(--am-faint);
  text-align: center;
  font-variant-numeric: tabular-nums;
}
</style>
