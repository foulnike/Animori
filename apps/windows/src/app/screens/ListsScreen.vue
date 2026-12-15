<script setup lang="ts">
// Свой список одним экраном; данные — в коллекции, сборка строки — в lists-row, здесь отбор. Правка записи — окном поверх списка из памяти коллекции; метки доступности — по показу плиток (v-seen).
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

import { keepAllowed } from '@/core/adult'
import { editEntry, getEntry, initCollection } from '@/core/collection'
import { countByStatus, countEntries, selectEntries } from '@/core/collection-view'
import { partsCeiling, peekLook, peekRegulated } from '@/core/media-looks'
import { searchOwnList } from '@/core/media-search'
import type { SnapshotEntry } from '@/core/snapshot'
import { Logger } from '@/utils/logger'

import EmptyMark from '../components/EmptyMark.vue'
import EntrySheet from '../components/EntrySheet.vue'
import ListSearch from '../components/ListSearch.vue'
import MediaRow from '../components/MediaRow.vue'
import MediaTile from '../components/MediaTile.vue'
import PickBox from '../components/PickBox.vue'
import TileMark from '../components/TileMark.vue'
import { statusList } from '../labels'
import { navigate } from '../router'
import { searchWord } from '../search-keep'

import {
  ALL_STATUS,
  keptSort,
  keptStatus,
  keptView,
  keptWord,
  type SortName,
  type ViewName,
} from './lists-keep'
import { sortEntries, toRow, useRowWarm, type Row } from './lists-row'

/** Сколько записей рисуется за раз: список бывает на тысячи, и каждая требует обложки и названия. */
const PAGE_LIMIT = 100

/** Сколько найденного показывать. Слово из двух букв иначе вывалит весь список. */
const FOUND_LIMIT = 60

/** Пауза после последнего нажатия. Поиск идёт в памяти, поэтому пауза короткая. */
const TYPING_PAUSE_MS = 250

/** Сколько плиток-заглушек показать на время подъёма списка. */
const HOLD_COUNT = 18

/** Столько же заглушек строками: строк на экран влезает больше, чем плиток. */
const HOLD_LINES = 12

/** За сколько до конца списка заказывать добор: раньше видного края. */
const TAIL_MARGIN = '600px'

/** Порядки показа. Все считаются на месте: сети сортировка не требует. */
const SORT_TABS: ReadonlyArray<{ key: SortName; title: string }> = [
  { key: 'updated', title: 'По обновлению' },
  { key: 'score', title: 'Своя оценка' },
  { key: 'rating', title: 'Оценка каталога' },
  { key: 'nameUp', title: 'Название А—Я' },
  { key: 'nameDown', title: 'Название Я—А' },
]

/** Виды показа: в закладке на тысячу строка читается быстрее постера. */
const VIEW_TABS = [
  { key: 'tiles', title: 'Постеры', icon: 'grid' },
  { key: 'slim', title: 'Компактный список', icon: 'rows' },
  { key: 'wide', title: 'Список с постерами', icon: 'posterRows' },
] as const

/** Виды правки, доступные со списка. Удаление записи сюда не входит. */
type EntryEdit = 'status' | 'score' | 'progress' | 'repeat' | 'startedAt' | 'completedAt' | 'notes'

/** Идёт ли работа со списком: подъём снимка с диска. */
const busy = ref(true)

/** Идёт ли отбор по слову. На кириллице перед отбором поднимается склад. */
const searchBusy = ref(false)
const searchFailed = ref(false)

const trouble = ref('')

// Закладка, порядок, вид и слово берутся из памяти между показами: иначе возврат с карточки открывал чужую закладку.
const activeStatus = keptStatus
const sortKey = keptSort
const view = keptView
const word = keptWord

const rows = ref<Row[]>([])
const counts = ref<Map<string, number>>(new Map())
const total = ref(0)
const collectionTotal = ref(0)

/** Сколько строк показываем: растёт шагом PAGE_LIMIT, на смене отбора возвращается к первой сотне. */
const limit = ref(PAGE_LIMIT)

/** Сколько строк отобралось до обрезки потолком. */
const picked = ref(0)

/** Сколько строк спрятал тумблер 18+: нужно подписи под списком, иначе счёт читался бы потерей данных. */
const hidden = ref(0)

/** Метка конца списка: по её появлению в окне заказывается добор. */
const tailMark = ref<HTMLElement | null>(null)

/** Номер записи в правке. Ноль — окно закрыто. */
const editId = ref(0)

/** Название для шапки окна: запоминается при открытии, см шапку файла. */
const editName = ref('')

/** Счётчик правок: мап коллекции вне реактивности Vue и пересчёт не закажет. */
const editStamp = ref(0)

const ALL_TAB = { key: ALL_STATUS, title: 'Всё', glyph: 'rows' } as const
const statusTabs = [ALL_TAB, ...statusList()]

const searching = computed(() => word.value.trim() !== '')
const showAll = computed(() => activeStatus.value === ALL_TAB.key)

/** Остался ли хвост за потолком. */
const hasMore = computed(() => picked.value > rows.value.length)

/** Запись в правке из памяти коллекции. undefined — окно не показывается. */
const editRow = computed<SnapshotEntry | undefined>(() => {
  void editStamp.value
  return editId.value > 0 ? getEntry(editId.value) : undefined
})

/** Закладка записи для окна правки: у записи её может не быть, и окну годится пустая строка —
 *  подставлять открытую закладку списка нельзя. */
const editStatus = computed<string>(() => editRow.value?.status ?? '')

/** Облик правимого аниме из склада: оттуда берётся потолок счёта серий. */
const editLook = computed(() => (editId.value > 0 ? peekLook(editId.value) : null))

/** Сколько серий уже вышло. Без облика потолка нет, и окно его не выдумывает. */
const editParts = computed<number | null>(() =>
  editLook.value === null ? null : partsCeiling(editLook.value),
)

/** Идёт ли показ: онгоингу окно не ставит «Просмотрено» на потолке счёта. */
const editOngoing = computed<boolean>(() => (editLook.value?.airingEpisode ?? null) !== null)

/** Найденные записи последнего поиска; не реактивные сознательно: перерисовку заказывают доборы. */
let foundEntries: SnapshotEntry[] = []

/** Сколько находок последнего поиска спрятал тумблер. Тоже не реактивное. */
let foundHidden = 0

/** Номер идущего поиска: старый видит, что его ответ больше не нужен. */
let searchRun = 0

/** Таймер паузы набора. */
let timer: ReturnType<typeof setTimeout> | null = null

/** Смотритель за меткой конца списка. */
let watcher: IntersectionObserver | null = null

function describe(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}

/** Снимает кусок коллекции в плитки: при поиске берутся находки; потолок отрезается после сортировки. */
function redraw(): void {
  // Взрослое прячется и здесь: тумблер один на всё приложение. Числа считаются по видимому, а спрятанное сказано словами ниже — так счёт и список сходятся.
  const raw = searching.value
    ? foundEntries
    : selectEntries(showAll.value ? {} : { status: [activeStatus.value] })
  const list = keepAllowed(
    raw,
    (entry) => entry.isAdult,
    (entry) => (peekRegulated(entry.mediaId) ? [{ name: 'regulated', rank: 100 }] : null),
  )

  counts.value = countByStatus({ hideAdult: true })
  total.value = [...counts.value.values()].reduce((sum, count) => sum + count, 0)
  collectionTotal.value = countEntries()
  // Поиск считает спрятанное сам: он отсеивает находки ещё до выдачи.
  hidden.value = searching.value ? foundHidden : raw.length - list.length

  picked.value = list.length
  rows.value = sortEntries(list, sortKey.value).slice(0, limit.value).map(toRow)
}

const { fillLooks, fillTitles, loadMarks, onRowSeen } = useRowWarm(rows, redraw)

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
  if (!hasMore.value || searchBusy.value || searchFailed.value) return

  limit.value += PAGE_LIMIT
  refill()
}

/** Отбор по слову по всем закладкам; сети не требует, на кириллице сначала поднимает склад названий. */
async function runSearch(): Promise<void> {
  const mine = ++searchRun
  const asked = word.value.trim()

  resetLimit()
  searchFailed.value = false

  if (asked === '') {
    foundEntries = []
    foundHidden = 0
    refill()
    return
  }

  searchBusy.value = true

  try {
    const found = await searchOwnList(asked, FOUND_LIMIT)
    if (mine !== searchRun) return

    foundEntries = found.entries
    foundHidden = found.hidden
    refill()
  } catch (e) {
    if (mine === searchRun) searchFailed.value = true
    Logger('WARN', 'Списки: поиск по своему списку не удался', e)
  } finally {
    if (mine === searchRun) searchBusy.value = false
  }
}

/** Набор слова: поиск ждёт короткую паузу, чтобы не бегать на каждую букву. */
function onType(value: string): void {
  word.value = value
  if (!searching.value) {
    onClear()
    return
  }
  if (timer !== null) clearTimeout(timer)
  searchRun++
  searchBusy.value = true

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
  foundEntries = []
  foundHidden = 0
  searchRun++
  searchBusy.value = false
  searchFailed.value = false
  resetLimit()
  refill()
}

function searchInCatalog(): void {
  searchWord.value = word.value.trim()
  navigate('search')
}

/** Переключение закладки статуса. */
function pickStatus(status: string): void {
  if (!searching.value && activeStatus.value === status) return

  activeStatus.value = status
  if (searching.value) {
    onClear()
    return
  }
  resetLimit()
  refill()
}

/** Смена порядка со своего ролл-аута; сверяем с известными: чужое значение в память попасть не должно. */
function pickSort(key: string): void {
  const found = SORT_TABS.find((item) => item.key === key)
  if (!found || found.key === sortKey.value) return

  sortKey.value = found.key
  resetLimit()
  refill()
}

/** Смена вида показа. Потолок не сбрасывается: записи те же, меняется только их одежда.
 *  Метки не заказываются: показ плитки и есть вопрос, его задаст директива. */
function pickView(key: ViewName): void {
  if (view.value === key) return

  view.value = key
}

/** Переход на карточку. Номер идёт строкой: в адресе окна чисел нет. */
function open(mediaId: number): void {
  navigate('media', { id: String(mediaId) })
}

/** Открытие окна правки прямо из списка. */
function openEdit(row: Row): void {
  editName.value = row.title
  editId.value = row.mediaId
}

function closeEdit(): void {
  editId.value = 0
}

/** Кладёт одну правку в память и пересобирает показ синхронно и без сети.
 *  Полная пересборка: правка закладки выкидывает запись из отбора, оценка меняет порядок. */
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
  // Смотритель за концом списка: добор заказывается заранее, до самого края. На старых окружениях смотрителя может не быть: останется кнопка.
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
      // Только снимок с диска: в сеть за списком экран сам не ходит. Перенос человек заводит сам в настройках, и там же выбирает способ.
      await initCollection()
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
  <section v-settle-layout class="am-page am-lists" aria-label="Мои списки">
    <header class="am-lists__top">
      <div class="am-lists__tabs" role="group" aria-label="Закладки списка">
        <button
          v-for="tab in statusTabs"
          :key="tab.key"
          class="am-lists__tab"
          type="button"
          :data-status="tab.key"
          :aria-pressed="!searching && tab.key === activeStatus"
          @click="pickStatus(tab.key)"
        >
          <TileMark :name="tab.glyph" />
          {{ tab.title }}
          <span class="am-lists__count">{{
            tab.key === ALL_TAB.key ? total : (counts.get(tab.key) ?? 0)
          }}</span>
        </button>
      </div>

      <div class="am-lists__toolbar">
        <ListSearch
          class="am-lists__search"
          label="Поиск в списке"
          :model-value="word"
          :count="searching && !searchBusy && !searchFailed ? picked : undefined"
          @update:model-value="onType"
        />

        <!-- Порядок показа на своём ролл-ауте: системный список выпадал
           белым на тёмных темах: его рисует оболочка, а не наши стили. -->
        <PickBox
          class="am-sort"
          :model-value="sortKey"
          :items="SORT_TABS"
          label="Порядок показа"
          fit-viewport
          @update:model-value="pickSort"
        />

        <div class="am-look" role="group" aria-label="Вид списка">
          <button
            v-for="tab in VIEW_TABS"
            :key="tab.key"
            v-tip="tab.title"
            class="am-look__btn"
            type="button"
            :aria-label="tab.title"
            :aria-pressed="tab.key === view"
            @click="pickView(tab.key)"
          >
            <TileMark :name="tab.icon" />
          </button>
        </div>
      </div>
    </header>

    <p v-if="trouble" class="am-error">{{ trouble }}</p>

    <!-- Заглушки под тот вид, который человек выбрал: сетка плиток на месте
         строк дёргала бы высоту экрана в момент подъёма списка. -->
    <template v-else-if="busy && rows.length === 0">
      <ul v-if="view === 'tiles'" class="am-grid am-lists__grid">
        <li v-for="n in HOLD_COUNT" :key="n" class="am-hold">
          <span class="am-skeleton am-hold__art" />
          <span class="am-skeleton am-hold__line" />
        </li>
      </ul>

      <ul v-else class="am-lines" :class="{ 'am-lines--art': view === 'wide' }">
        <li v-for="n in HOLD_LINES" :key="n" class="am-lines__hold">
          <span class="am-skeleton" />
        </li>
      </ul>
    </template>

    <!-- Пустой список и список, целиком скрытый меткой 18+, — разные вещи,
         и говорить о них одними словами нельзя: первое правда, второе ложь. -->
    <div v-else-if="collectionTotal === 0" class="am-empty am-lists__empty">
      <span class="am-empty__mark"><EmptyMark name="tray" /></span>
      <h2>Список пока пуст</h2>
      <div class="am-lists__actions">
        <button class="am-btn am-btn--soft" type="button" @click="navigate('search')">
          <TileMark name="search" /> Найти аниме
        </button>
        <button class="am-btn" type="button" @click="navigate('settings', { id: 'import' })">
          <TileMark name="download" /> Импорт списка
        </button>
      </div>
    </div>

    <div v-else-if="collectionTotal > 0 && total === 0" class="am-empty am-lists__empty">
      <span class="am-empty__mark"><EmptyMark name="tray" /></span>
      <span>Записи скрыты фильтром 18+</span>
      <button
        class="am-btn am-btn--soft"
        type="button"
        @click="navigate('settings', { id: 'adult' })"
      >
        Настройки 18+
      </button>
    </div>

    <div v-else-if="searchBusy" class="am-empty am-lists__empty" role="status">Ищем…</div>

    <div v-else-if="searchFailed" class="am-empty am-lists__empty">
      <h2>Не удалось найти записи</h2>
      <button class="am-btn" type="button" @click="runSearch">Повторить</button>
    </div>

    <div v-else-if="searching && rows.length === 0" class="am-empty am-lists__empty">
      <span class="am-empty__mark"><EmptyMark name="magnifier" /></span>
      <template v-if="hidden > 0">
        <span>Результаты скрыты фильтром 18+</span>
        <button
          class="am-btn am-btn--soft"
          type="button"
          @click="navigate('settings', { id: 'adult' })"
        >
          Настройки 18+
        </button>
      </template>
      <template v-else>
        <h2>В списке ничего не найдено</h2>
        <button class="am-btn" type="button" @click="searchInCatalog">Искать в каталоге</button>
      </template>
    </div>

    <!-- Пустая закладка — не пустой список: записи есть в соседних закладках, «записей нет» было бы
         ложью. Тот же случай — закладка, где всё скрыто меткой 18+. -->
    <div v-else-if="rows.length === 0" class="am-empty am-lists__empty">
      <span class="am-empty__mark"><EmptyMark name="tray" /></span>
      <template v-if="hidden > 0">
        <span>Записи скрыты фильтром 18+</span>
        <button
          class="am-btn am-btn--soft"
          type="button"
          @click="navigate('settings', { id: 'adult' })"
        >
          Настройки 18+
        </button>
      </template>
      <template v-else>
        <h2>В этой закладке пока пусто</h2>
      </template>
    </div>

    <!-- Отметка показа висит только на плитках: только они показывают метку
         доступности, а спрашивать источники ради невидимого знака незачем. -->
    <ul v-else-if="view === 'tiles'" class="am-grid am-lists__grid">
      <MediaTile
        v-for="row in rows"
        :key="row.mediaId"
        v-seen="() => onRowSeen(row.mediaId)"
        :title="row.title"
        :facts="row.facts"
        :cover="row.cover"
        :color="row.color"
        :list-status="row.listStatus"
        :own-score="row.mark ? '★ ' + row.mark : null"
        :repeat="row.repeat"
        :note="row.note"
        :ongoing="row.ongoing"
        :soon="row.soon"
        :play="row.play"
        :own="row.own"
        :done="row.done"
        :adult="row.adult"
        :regulated="row.regulated"
        editable
        @open="open(row.mediaId)"
        @edit="openEdit(row)"
      />
    </ul>

    <ul v-else class="am-lines" :class="{ 'am-lines--art': view === 'wide' }">
      <MediaRow
        v-for="row in rows"
        :key="row.mediaId"
        :title="row.title"
        :facts="row.facts"
        :cover="row.cover"
        :color="row.color"
        :list-status="searching || showAll ? row.listStatus : null"
        :mark="row.mark"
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

    <!-- Метка конца списка живёт всегда: смотритель берёт её один раз при сборке. -->
    <div ref="tailMark" class="am-tail">
      <button
        v-if="hasMore && !searchBusy && !searchFailed"
        class="am-btn am-btn--soft"
        type="button"
        @click="showMore"
      >
        Показать ещё
      </button>
    </div>

    <p
      v-if="!searchBusy && !searchFailed && rows.length > 0 && (hasMore || hidden > 0)"
      class="am-lists__foot"
    >
      <template v-if="hasMore">{{ rows.length }} из {{ picked }}</template>
      <template v-if="hasMore && hidden > 0"> · </template>
      <template v-if="hidden > 0">Скрыто 18+: {{ hidden }}</template>
    </p>

    <!-- То же окно, что на карточке; потолок счёта из склада обликов: без облика потолка нет — это
         штатно и честнее выдуманного итога. -->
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
.am-lists {
  gap: 16px;
  min-width: 0;
}

.am-lists__top {
  position: relative;
  z-index: 3;
  display: grid;
  gap: 12px;
}

.am-lists__tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 0 4px;
  max-width: 100%;
  border-bottom: 1px solid var(--am-line);
}

.am-lists__tab {
  display: inline-flex;
  gap: 6px;
  align-items: center;
  min-height: 42px;
  padding: 5px 9px;
  border: 0;
  border-bottom: 2px solid transparent;
  background: transparent;
  color: var(--am-dim);
  font: inherit;
  font-size: 13px;
  font-weight: 650;
  white-space: nowrap;
  cursor: pointer;
  transition:
    color var(--am-fast) var(--am-ease),
    background-color var(--am-fast) var(--am-ease),
    border-color var(--am-fast) var(--am-ease);
}

.am-lists__tab:is(:hover, :focus-visible) {
  color: var(--am-text);
  background: var(--am-fill-1);
}

.am-lists__tab[aria-pressed='true'] {
  color: var(--am-text);
  border-bottom-color: var(--am-accent);
}

.am-lists__tab :deep(.am-tile-mark) {
  width: 17px;
  height: 17px;
  color: var(--am-bookmark-color, var(--am-accent));
  stroke-width: 2;
}

.am-lists__tab[data-status='REPEATING'] {
  --am-bookmark-color: var(--am-accent-2);
}

.am-lists__tab[data-status='PLANNING'] {
  --am-bookmark-color: var(--am-warn);
}

.am-lists__tab[data-status='COMPLETED'] {
  --am-bookmark-color: var(--am-good);
}

.am-lists__tab[data-status='PAUSED'] {
  --am-bookmark-color: color-mix(in srgb, var(--am-bad) 45%, var(--am-warn));
}

.am-lists__tab[data-status='DROPPED'] {
  --am-bookmark-color: var(--am-bad);
}

.am-lists__count,
.am-lists__foot {
  color: var(--am-dim);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.am-lists__count {
  font-weight: 500;
}

.am-lists__toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 12px;
  align-items: center;
}

.am-look__btn {
  display: grid;
  flex: none;
  place-items: center;
  padding: 0;
  background: transparent;
  color: var(--am-dim);
  cursor: pointer;
  width: 34px;
  height: 32px;
  border: 1px solid transparent;
  border-radius: 4px;
  transition:
    color var(--am-fast) var(--am-ease),
    background-color var(--am-fast) var(--am-ease);
}

.am-sort {
  flex: 0 1 192px;
  max-width: 100%;
}

.am-sort :deep(.am-roll__hit) {
  min-height: 38px;
  border-radius: 6px;
}

.am-sort :deep(.am-roll__hit[aria-expanded='true']) {
  box-shadow: none;
}

.am-sort :deep(.am-roll__drop) {
  border-radius: 6px;
}

.am-look {
  display: inline-flex;
  gap: 1px;
  padding: 2px;
  border: 1px solid var(--am-line-soft);
  border-radius: 6px;
}

.am-look__btn:is(:hover, :focus-visible) {
  color: var(--am-text);
  background: var(--am-fill-2);
}

.am-look__btn :deep(.am-tile-mark) {
  color: inherit;
}

.am-look__btn[aria-pressed='true'] {
  color: var(--am-accent);
  background: var(--am-accent-soft);
}

.am-lists__grid {
  grid-template-columns: repeat(auto-fill, minmax(min(100%, var(--am-tile)), 1fr));
  gap: clamp(12px, 1.15vw, 22px);
}

.am-lines {
  container: am-list-rows / inline-size;
  display: grid;
  margin: 0;
  padding: 0;
  border-top: 1px solid var(--am-line-soft);
  list-style: none;
}

.am-lines__hold {
  display: flex;
  align-items: center;
  min-height: 49px;
  padding-inline: 8px;
  border-bottom: 1px solid var(--am-line-soft);
}

.am-lines--art .am-lines__hold {
  min-height: 79px;
}

.am-lines__hold .am-skeleton {
  width: min(58%, 360px);
  height: 13px;
  border-radius: 4px;
}

.am-lists__empty {
  gap: 10px;
  min-height: 190px;
  text-align: center;
}

.am-lists__empty h2 {
  margin: 0;
  color: var(--am-text);
  font-size: 17px;
  font-weight: 650;
}

.am-lists__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
}

.am-lists :is(.am-lists__empty, .am-tail) .am-btn {
  border-radius: 6px;
  box-shadow: none;
  transform: none;
}

.am-tail {
  display: flex;
  justify-content: center;
  min-height: 1px;
}

.am-lists__foot {
  margin: 0;
  text-align: center;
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
  border-radius: 4px;
}

@media (max-width: 700px) {
  .am-lists__toolbar > .am-lists__search {
    flex-basis: 100%;
  }

  .am-sort {
    flex: 1 1 168px;
  }
}
</style>
