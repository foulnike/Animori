<script setup lang="ts">
// Свой список одним экраном. Здесь остаётся отбор: закладка, слово, потолок и вид показа. Правка записи идёт из списка: то же окно открывается поверх, запись берётся из памяти коллекции.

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
import MediaRow from '../components/MediaRow.vue'
import PickBox from '../components/PickBox.vue'
import { statusList } from '../labels'
import { navigate } from '../router'

import {
  keptSort,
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
const VIEW_TABS: ReadonlyArray<{ key: ViewName; title: string; icon: string }> = [
  { key: 'slim', title: 'Компактные строки', icon: '≡' },
  { key: 'wide', title: 'Строки с постером', icon: '▤' },
]

/** Виды правки, доступные со списка. Удаление записи сюда не входит. */
type EntryEdit = 'status' | 'score' | 'progress' | 'repeat' | 'startedAt' | 'completedAt' | 'notes'

/** Идёт ли работа со списком: подъём снимка с диска. */
const busy = ref(true)

/** Идёт ли отбор по слову. На кириллице перед отбором поднимается склад. */
const searchBusy = ref(false)

const trouble = ref('')

// Закладка, порядок, вид и слово берутся из памяти между показами: иначе возврат с карточки открывал чужую закладку.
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

/** Сколько строк спрятал тумблер показа взрослого. Нужно подписи под списком: закладка
 * на сорок три записи, где видно сорок, читалась бы потерей своих же данных. */
const hidden = ref(0)

/** Метка конца списка: по её появлению в окне заказывается добор. */
const tailMark = ref<HTMLElement | null>(null)

/** Номер записи в правке. Ноль — окно закрыто. */
const editId = ref(0)

/** Название для шапки окна: запоминается при открытии, см шапку файла. */
const editName = ref('')

/** Счётчик правок: мап коллекции вне реактивности Vue и пересчёт не закажет. */
const editStamp = ref(0)

/** Закладки статуса. Список теперь одного вида, и подписи у него одни. */
const statusTabs = statusList()

const searching = computed(() => word.value.trim() !== '')
const shown = computed(() =>
  searching.value ? total.value : (counts.value.get(activeStatus.value) ?? 0),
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

/** Снимает кусок коллекции в свои плитки. При идущем поиске плитки берутся из находок:
 * закладка тогда не главная, а слово главное. Потолок отрезается после сортировки. */
function redraw(): void {
  // Взрослое прячется и здесь: тумблер один на всё приложение. Числа считаются по видимому, а не по всей коллекции: подпись «Закладки: 43» над сорока строками читалась бы пропажей.
  const raw = searching.value ? foundEntries : selectEntries({ status: [activeStatus.value] })
  const list = keepAllowed(
    raw,
    (entry) => entry.isAdult,
    (entry) => (peekRegulated(entry.mediaId) ? [{ name: 'regulated', rank: 100 }] : null),
  )

  counts.value = countByStatus({ hideAdult: true })
  total.value = countEntries({ hideAdult: true })
  // Поиск считает спрятанное сам: он отсеивает находки ещё до выдачи.
  hidden.value = searching.value ? foundHidden : raw.length - list.length

  picked.value = list.length
  rows.value = sortEntries(list, sortKey.value).slice(0, limit.value).map(toRow)
}

// Доборы обложек, названий и меток живут рядом со сборкой строки: экран отдаёт свои строки и перерисовку.
const { looksBusy, titlesBusy, playBusy, fillLooks, fillTitles, loadMarks } = useRowWarm(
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
  const mine = ++searchRun
  const asked = word.value.trim()

  resetLimit()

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
    Logger('WARN', 'Списки: поиск по своему списку не удался', e)
  } finally {
    if (mine === searchRun) searchBusy.value = false
  }
}

/** Набор слова: поиск ждёт короткую паузу, чтобы не бегать на каждую букву. */
function onType(): void {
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

/** Смена порядка со своего ролл-аута. Ключ приходит строкой, поэтому сверяем
 * с известными: чужое значение в память порядка попасть не должно. */
function pickSort(key: string): void {
  const found = SORT_TABS.find((item) => item.key === key)
  if (!found || found.key === sortKey.value) return

  sortKey.value = found.key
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
      <label class="am-find">
        <span class="am-find__mark" aria-hidden="true">⌕</span>
        <input
          v-model="word"
          class="am-find__field"
          type="search"
          aria-label="Поиск в списке"
          placeholder="Поиск в списке"
          @input="onType"
        />
        <span v-if="searching" class="am-find__num">{{ picked }}</span>
        <button
          v-if="searching"
          v-tip="'Очистить поиск'"
          aria-label="Очистить поиск"
          class="am-find__wipe"
          type="button"
          @click="onClear"
        >
          ×
        </button>
      </label>

      <!-- Порядок показа на своём ролл-ауте: системный список выпадал белым на тёмных темах — его рисует оболочка. -->
      <PickBox
        class="am-sort"
        :model-value="sortKey"
        :items="SORT_TABS"
        icon="sort"
        label="Порядок показа"
        @update:model-value="pickSort"
      />

      <div class="am-seg am-look" role="group" aria-label="Вид показа">
        <button
          v-for="tab in VIEW_TABS"
          :key="tab.key"
          class="am-seg__btn am-look__btn"
          :class="{ 'am-seg__btn--on': tab.key === view }"
          type="button"
          v-tip="tab.title"
          :aria-label="tab.title"
          :aria-pressed="tab.key === view"
          @click="pickView(tab.key)"
        >
          <span aria-hidden="true">{{ tab.icon }}</span>
        </button>
      </div>
    </div>

    <div v-if="!searching" class="am-lists__tabs">
      <button
        v-for="tab in statusTabs"
        :key="tab.key"
        class="am-chip"
        :class="{ 'am-chip--on': tab.key === activeStatus }"
        type="button"
        @click="pickStatus(tab.key)"
      >
        {{ tab.title }}
        <span class="am-chip__num">{{ counts.get(tab.key) ?? 0 }}</span>
      </button>
    </div>

    <p v-if="trouble" class="am-error">{{ trouble }}</p>

    <!-- Заглушки под тот вид, который человек выбрал: ряды заглушек держат ту же высоту строки, что и
     настоящие, и экран не дёргается в момент подъёма списка. -->
    <ul
      v-if="busy && rows.length === 0"
      class="am-lines"
      :class="{ 'am-lines--art': view === 'wide' }"
    >
      <li v-for="n in HOLD_LINES" :key="n" class="am-lines__hold">
        <span class="am-skeleton" />
      </li>
    </ul>

    <!-- Пустой список и список, целиком скрытый меткой 18+, — разные вещи: первое правда, второе ложь. -->
    <div v-else-if="total === 0 && hidden === 0" class="am-empty">
      <span class="am-empty__mark"><EmptyMark name="tray" /></span>
      <span>Записей пока нет.</span>
      <span>Аниме можно добавить из каталога или импортировать список.</span>
    </div>

    <div v-else-if="total === 0" class="am-empty">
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

    <div v-else-if="searchBusy && rows.length === 0" class="am-empty">
      <span>Ищем…</span>
    </div>

    <div v-else-if="searching && rows.length === 0" class="am-empty">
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
        <span>В своём списке ничего не нашлось.</span>
        <span>Продолжить поиск можно в каталоге.</span>
      </template>
    </div>

    <!-- Пустая закладка — не пустой список: записи у человека есть, они просто в других закладках.
     Прежде здесь стояла одна строка «записей нет», и она читалась как потеря списка целиком. -->
    <div v-else-if="rows.length === 0" class="am-empty">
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
        <span>В этой закладке записей нет.</span>
      </template>
    </div>

    <!-- Метки показа на строках нет нарочно: её вешали на плитки, потому что доступность источника
     показывает только постер. Строка метку не рисует, и заказ был бы вопросом ради невидимого знака. -->
    <ul class="am-lines" :class="{ 'am-lines--art': view === 'wide' }">
      <MediaRow
        v-for="row in rows"
        :key="row.mediaId"
        :title="row.title"
        :facts="row.facts"
        :cover="row.cover"
        :color="row.color"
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

    <!-- Метка конца списка всегда на месте: смотритель берёт её один раз при сборке. -->
    <div ref="tailMark" class="am-tail">
      <button v-if="hasMore" class="am-btn am-btn--soft" type="button" @click="showMore">
        Показать ещё
      </button>
    </div>

    <p class="am-lists__foot">
      {{ rows.length }} из {{ shown }} · всего {{ total }}
      <template v-if="hidden > 0"> · скрыто 18+: {{ hidden }}</template>
      <template v-if="looksBusy"> · обложки…</template>
      <template v-if="titlesBusy"> · названия…</template>
      <template v-if="playBusy"> · доступность…</template>
    </p>

    <!-- То же окно, что на карточке. Признак онгоинга и потолок счёта берутся из склада обликов:
     если облик ещё не доехал, потолка нет и прыжка к концу счёта тоже — это штатно. -->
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
/* Отбор одной стеклянной полосой: три капсулы в ряд без общего фона читались как три несвязанные
   панели. position и z-index не украшение: backdrop-filter создаёт свой контекст наложения. */
.am-lists__top {
  position: relative;
  z-index: 5;
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;
  padding: 10px;
  background: var(--am-glass);
  border: 1px solid var(--am-line-soft);
  border-radius: var(--am-r-xl);
  box-shadow: inset 0 1px 0 var(--am-edge);
  backdrop-filter: blur(var(--am-blur)) saturate(1.4);
}

.am-find {
  position: relative;
  display: flex;
  flex: 1 1 320px;
  gap: 10px;
  align-items: center;
  min-height: var(--am-ctl);
  padding: 0 12px;
  background: var(--am-fill-1);
  border: 1px solid transparent;
  border-radius: var(--am-r-cap);
  transition:
    border-color var(--am-fast) var(--am-ease),
    box-shadow var(--am-mid) var(--am-ease);
}

.am-find:focus-within {
  border-color: rgb(var(--am-accent-rgb) / 0.5);
  box-shadow: var(--am-sh-ring);
}

.am-find__mark {
  flex: 0 0 auto;
  font-size: 15px;
  color: var(--am-faint);
}

.am-find__field {
  flex: 1 1 auto;
  min-width: 0;
  padding: 0;
  font: inherit;
  color: var(--am-text);
  background: none;
  border: 0;
  outline: none;
}

.am-find__field::-webkit-search-cancel-button {
  display: none;
}

/* Ответ поиска внутри поля: глаз уже смотрит сюда. */
.am-find__num {
  flex: 0 0 auto;
  font-size: 12px;
  color: var(--am-faint);
  font-variant-numeric: tabular-nums;
}

.am-find__wipe {
  display: grid;
  flex: 0 0 auto;
  place-items: center;
  width: 48px;
  height: 48px;
  font-size: 17px;
  line-height: 1;
  color: var(--am-dim);
  cursor: pointer;
  background: var(--am-fill-2);
  border: 0;
  border-radius: var(--am-r-cap);
  transition: color var(--am-fast) var(--am-ease);
}

.am-find__wipe:hover:where(:not(.am-lite *)) {
  color: var(--am-text);
}

/* Выбор порядка — свой ролл-аут: вся отделка в самом компоненте, здесь только место в ряду и потолок ширины. */
.am-sort {
  flex: 0 1 220px;
  max-width: 100%;
}

/* Вид показа — три значка в одной капсуле. Подписи ушли в подсказку: «Большие постеры» занимали половину полосы. */
.am-look {
  flex: 0 0 auto;
}

/* Знак ставится сеткой в кнопку известной ширины: на padding он гулял по кнопке — у ▦ и ≡ разная ширина. */
.am-look__btn {
  display: grid;
  place-items: center;
  min-width: 48px;
  min-height: 48px;
  padding: 0;
  font-size: 14px;
  line-height: 1;
}

/* Закладки лентой: шесть чипов с числами на узком окне раскладывались в три этажа и уводили сетку за экран. */
.am-lists__tabs {
  display: flex;
  gap: 8px;
  padding-bottom: 2px;
  overflow-x: auto;
  scrollbar-width: none;
  mask-image: linear-gradient(to right, transparent, #000 18px, #000 96%, transparent);
}

.am-lists__tabs::-webkit-scrollbar {
  height: 0;
}

/* Маска срезала первый чип по левому краю. Пульт ведёт ленту за фокусом, подсказка не нужна. */
.am-lite .am-lists__tabs {
  mask-image: none;
}

.am-lists__tabs .am-chip {
  flex: 0 0 auto;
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
  height: 46px;
  border-radius: var(--am-r-cap);
}

.am-lines--art .am-lines__hold .am-skeleton {
  height: 74px;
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

/* Телефон: поиск строкой, порядок и вид показа — одной строкой под ним. */
@media (max-width: 640px) {
  .am-find {
    flex-basis: 100%;
  }

  .am-sort {
    flex: 1 1 auto;
    min-width: 0;
  }
}
</style>
