<script setup lang="ts">
// Поиск по чужому каталогу (поиск по своему списку — во вкладке списков, по памяти). Запрос — после паузы и порога длины, повтор слова не спрашивается; метки доступности — по показу.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

import type { MediaBrief } from '@/api/anilist-media'
import { setupVideoSources } from '@/api/video-sources'
import { initCollection } from '@/core/collection'
import { rememberBrief } from '@/core/media-looks'
import { isSearchable, MIN_WORD_LEN, searchCatalog, tidyWord } from '@/core/media-search'
import { peekRussianName, prefetchRussianNames } from '@/core/media-title'
import { onPlayableChange, peekPlayable, primePlayable, requestPlayable } from '@/core/playable'
import { Logger } from '@/utils/logger'

import EmptyMark from '../components/EmptyMark.vue'
import ListSearch from '../components/ListSearch.vue'
import MediaTile from '../components/MediaTile.vue'
import TileMark from '../components/TileMark.vue'
import { navigate } from '../router'
import { searchWord } from '../search-keep'
import { toPlayAsk, toTileRow, type TileRow } from '../tile-row'

/** Пауза после последнего нажатия: почти полсекунды ловит слово целиком, а ожиданием не ощущается. */
const TYPING_PAUSE_MS = 450

/** По скольку аниме просить русские названия за заход. */
const TITLE_CHUNK = 10

/** Скольким верхним строкам добирать названия сетью: ниже почти не смотрят, а каждая — поход к источнику. */
const TITLE_DEPTH = 20

/** Пауза перед заказом меток: прокрутка приводит плитки десятками, без придержки каждый ряд будил очередь. */
const SEEN_PAUSE_MS = 200

/** Сколько плиток-заглушек показать, пока идёт первый ответ. */
const HOLD_COUNT = 12

// Слово переживает показ экрана: возврат с карточки не откатывает запрос.
const props = defineProps<{ mini?: boolean }>()
const word = props.mini ? ref('') : searchWord
const host = ref<HTMLElement | null>(null)
const drawer = ref<HTMLElement | null>(null)
const expanded = ref(false)
const visible = computed(() => !props.mini || (expanded.value && !!asked.value))

function dismissOutside(event: Event): void {
  if (event.target instanceof Node && !host.value?.contains(event.target)) expanded.value = false
}

function onKey(event: KeyboardEvent): void {
  if (!props.mini || event.isComposing) return
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    host.value?.querySelector('input')?.focus({ preventScroll: true })
    expanded.value = false
  } else if (event.key === 'ArrowDown' && event.target instanceof HTMLInputElement) {
    event.preventDefault()
    expanded.value = true
    drawer.value?.querySelector<HTMLButtonElement>('.am-tile__hit')?.focus()
  }
}

function showAll(): void {
  searchWord.value = asked.value
  navigate('search')
}
const rows = ref<TileRow[]>([])
const busy = ref(false)
const trouble = ref(false)
const total = ref<number | null>(null)
const hasNext = ref(false)
const page = ref(1)
const lastAsked = ref('')

const asked = computed(() => tidyWord(word.value))
const searchable = computed(() => isSearchable(asked.value))
const waiting = computed(
  () => busy.value || (searchable.value && !lastAsked.value && !trouble.value),
)

/** Набранного мало для похода в каталог: показываем подсказку вместо пустоты. */
const short = computed(() => asked.value !== '' && !searchable.value && !lastAsked.value)

/** Счётчик говорит о показанном: точное число приезжает с последней страницы,
 * до того — счёт по своей выдаче с честным плюсом («27 и ещё»), а не выдуманный потолок. */
const countText = computed<string>(() => {
  if (total.value !== null) return String(total.value)
  return hasNext.value ? `${rows.value.length}+` : String(rows.value.length)
})

/** Подсказка к счётчику: у точного числа и у «столько-то и ещё» они разные. */
const countTip = computed<string>(() =>
  total.value === null && hasNext.value
    ? 'Показано находок, в каталоге их больше'
    : 'Найдено в каталоге',
)

/** Номера идущих работ: ответ на устаревший вопрос в выдачу не попадает. */
let run = 0
let titleRun = 0
let playRun = 0
let timer: ReturnType<typeof setTimeout> | null = null

/** Найденные выписки этого показа: по ним плитки перерисовываются с названиями. */
let briefs: MediaBrief[] = []

/** Тайтлы, чьи плитки человек уже видел: только о них спрашиваются источники. */
const seenIds = new Set<number>()
let seenTimer: ReturnType<typeof setTimeout> | null = null

/** Идущий подъём меток со склада: заказ в сеть ждёт его, вопросы о дисковом — худшие. */
let priming: Promise<void> = Promise.resolve()

function redraw(): void {
  rows.value = briefs.map(toTileRow)
}

// Ответы про доступность приходят по одному и вразброд: без подписки метки появлялись одним рывком в конце захода, а при длинной очереди — через минуты.
const stopPlayWatch = onPlayableChange(redraw)

/** Добирает русские названия строкам, где их ещё нет: обычно имена уже пришли вместе с находками. */
async function fillTitles(): Promise<void> {
  const mine = ++titleRun
  const wanted = briefs
    .slice(0, TITLE_DEPTH)
    .filter((brief) => peekRussianName(brief.mediaId) === null)
    .map((brief) => brief.mediaId)

  if (wanted.length === 0) return

  try {
    for (let from = 0; from < wanted.length; from += TITLE_CHUNK) {
      if (mine !== titleRun) return

      // Выдаче нужно только имя: описание и оценки спросит открытая карточка.
      await prefetchRussianNames(wanted.slice(from, from + TITLE_CHUNK))
      if (mine !== titleRun) return

      redraw()
    }
  } catch (e) {
    // Без перевода выдача останется на латинице — это не повод ругаться на экране.
    Logger('WARN', 'Поиск: названия добрать не вышло', e)
  }
}

/** Поднимает метки доступности со склада. Сети не касается, поэтому спрашивается вся выдача разом. */
async function loadMarks(): Promise<void> {
  const mine = ++playRun
  if (briefs.length === 0) return

  try {
    const primed = await primePlayable(briefs.map((brief) => brief.mediaId))
    if (mine !== playRun) return
    if (primed > 0) redraw()
  } catch (e) {
    // Без метки выдача живая: плитка про доступность просто молчит.
    Logger('WARN', 'Поиск: метки со склада не поднялись', e)
  }
}

/** Заказывает метки показанным плиткам. Ответы приезжают подпиской, ждать здесь нечего. */
async function askSeen(): Promise<void> {
  await priming

  const wanted = briefs.filter(
    (brief) => seenIds.has(brief.mediaId) && peekPlayable(brief.mediaId) === null,
  )
  seenIds.clear()

  if (wanted.length === 0) return

  // Реестр источников собирает экран: ядро своих поставщиков не зовёт.
  setupVideoSources()

  requestPlayable(wanted.map((brief) => toPlayAsk(brief)))
}

/** Плитка показалась человеку. Номера копятся пачкой: очередь не должна просыпаться на каждый ряд. */
function onSeen(mediaId: number): void {
  if (peekPlayable(mediaId) !== null) return

  seenIds.add(mediaId)
  if (seenTimer !== null) return

  seenTimer = setTimeout(() => {
    seenTimer = null
    void askSeen()
  }, SEEN_PAUSE_MS)
}

/** Снимает показанное вместе с идущим ответом: слово стёрли или в нём меньше знаков, чем стоит нести. */
function drop(): void {
  run++
  titleRun++
  playRun++
  lastAsked.value = ''
  briefs = []
  rows.value = []
  page.value = 1
  total.value = null
  hasNext.value = false
  trouble.value = false
  busy.value = false

  // Отложенный заказ меток теперь про снятую выдачу: спрашивать о ней нечего.
  if (seenTimer !== null) clearTimeout(seenTimer)
  seenTimer = null
  seenIds.clear()
}

/** Спрашивает каталог: `add` — добор страницы к показанному, `force` (Enter) — как есть.
 * Старые ответы отброшены по номеру работы. */
async function search(add = false, force = false): Promise<void> {
  const wordNow = asked.value

  if (wordNow === '') {
    drop()
    return
  }

  if (!add && !force) {
    // Слово не изменилось: выдача по нему уже на экране. Сюда приходят возвраты каретки, смена раскладки и правка, вернувшая слово к прежнему виду.
    if (wordNow === lastAsked.value) return

    // Одну-две буквы каталог понимает как «отдай что угодно»: такую страницу не читают, а стоит она полного запроса. Ждём остальных знаков или Enter.
    if (!isSearchable(wordNow)) {
      drop()
      return
    }
  }

  const mine = ++run

  busy.value = true
  trouble.value = false

  if (!add) {
    lastAsked.value = wordNow
    briefs = []
    rows.value = []
    page.value = 1
    hasNext.value = false
    total.value = null
    seenIds.clear()
  }

  const wanted = add ? page.value + 1 : 1

  try {
    const found = await searchCatalog(wordNow, wanted)
    if (mine !== run) return

    if (found === null) {
      // Отказ не считается заданным вопросом: иначе повтор того же слова после «попробуйте ещё раз» упирался бы в защиту от повтора и не делал ничего.
      if (!add) lastAsked.value = ''
      trouble.value = true
      return
    }

    // Обложки уже в ответе: кладём их в общую память даром для списков и главной.
    for (const brief of found.items) rememberBrief(brief)

    briefs = add ? [...briefs, ...found.items] : found.items
    page.value = wanted
    hasNext.value = found.hasNext
    total.value = found.total
    redraw()
  } catch (e) {
    if (mine !== run) return

    if (!add) lastAsked.value = ''
    trouble.value = true
    Logger('WARN', 'Поиск: каталог не ответил', e)
  } finally {
    if (mine === run) busy.value = false
  }

  void fillTitles()

  // Сеть про доступность отсюда больше не спрашивается: подъём со склада бесплатный, а вопросы службам закажут сами плитки, когда покажутся.
  priming = loadMarks()
}

/** Набор слова: запрос уходит после паузы, а не на каждую букву. */
function onType(value: string): void {
  expanded.value = true
  const previous = asked.value
  word.value = value
  if (asked.value === previous) return
  if (timer !== null) clearTimeout(timer)
  timer = null

  if (drawer.value) drawer.value.scrollTop = 0
  // Запрос мог ещё идти, пока человек вводит новое слово.
  drop()
  if (!searchable.value) return

  timer = setTimeout(() => {
    timer = null
    void search()
  }, TYPING_PAUSE_MS)
}

/** Enter: спросить набранное немедленно и как есть. Так ищут короткие имена и повторяют после отказа. */
function onEnter(): void {
  expanded.value = true
  if (busy.value || !asked.value) return
  if (timer !== null) clearTimeout(timer)
  timer = null

  void search(false, true)
}

/** Добор следующей страницы. */
function onMore(): void {
  if (busy.value || !hasNext.value) return
  void search(true)
}

/** Переход на карточку найденного аниме. */
function open(mediaId: number): void {
  navigate('media', { id: String(mediaId) })
}

onMounted(() => {
  if (props.mini) {
    document.addEventListener('pointerdown', dismissOutside, true)
    document.addEventListener('focusin', dismissOutside)
    // На главной список уже поднимается при загрузке полок.
    return
  }
  void (async () => {
    // Поиск бывает первым экраном запуска: без подъёма снимка память пуста, и своих меток на постерах не будет даже при полном списке на диске.
    try {
      await initCollection()
      redraw()
      // Возврат со слова в строке: выдача собирается заново по нему же.
      if (asked.value !== '' && timer === null && !lastAsked.value) void search(false, true)
    } catch (e) {
      Logger('WARN', 'Поиск: свой список поднять не вышло', e)
    }
  })()
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', dismissOutside, true)
  document.removeEventListener('focusin', dismissOutside)
  if (timer !== null) clearTimeout(timer)
  timer = null

  if (seenTimer !== null) clearTimeout(seenTimer)
  seenTimer = null

  run++
  titleRun++
  playRun++

  // Очередь живёт дольше экрана: неснятая подписка держала бы снятый показ и рисовала в никуда на каждый ответ источника.
  stopPlayWatch()
})
</script>

<template>
  <section
    ref="host"
    class="am-search"
    :class="{ 'am-search--mini': mini, 'am-page': !mini, 'am-search--open': mini && visible }"
    aria-label="Поиск по каталогу"
    @keydown="onKey"
  >
    <div class="am-search__toolbar" @focusin="expanded = true" @click="expanded = true">
      <ListSearch
        :label="mini ? 'Найти аниме' : 'Название аниме'"
        :expanded="mini ? visible : undefined"
        :model-value="word"
        :count="!mini && rows.length > 0 ? countText : undefined"
        :count-hint="countTip"
        @update:model-value="onType"
        @submit="onEnter"
      />
      <button
        v-if="!mini"
        class="am-btn am-btn--soft am-search__button"
        type="button"
        :disabled="!asked || busy"
        @click="onEnter"
      >
        Найти
      </button>
    </div>

    <Transition :name="mini ? 'am-drawer' : undefined">
      <div
        v-if="visible"
        ref="drawer"
        :id="mini ? 'home-search-results' : undefined"
        :role="mini ? 'dialog' : undefined"
        :aria-label="mini ? 'Результаты поиска' : undefined"
        v-settle-layout
        class="am-search__results"
        :aria-busy="waiting"
      >
        <div v-if="mini && (rows.length || waiting)" class="am-search__summary">
          <strong>Результаты</strong>
          <span v-if="rows.length" v-tip="countTip" class="am-search__count">{{ countText }}</span>
          <button v-if="rows.length" type="button" class="am-search__all" @click="showAll">
            Все результаты <TileMark name="chevron" />
          </button>
          <span v-else role="status" class="am-search__loading">Поиск…</span>
        </div>
        <ul
          v-if="waiting && rows.length === 0"
          class="am-grid am-search__grid"
          aria-label="Загрузка результатов"
        >
          <li v-for="n in mini ? 4 : HOLD_COUNT" :key="n" class="am-search__hold">
            <span class="am-skeleton am-hold__art" />
            <span class="am-skeleton am-search__hold-line" />
          </li>
        </ul>

        <div v-else-if="!asked" class="am-empty am-search__empty">
          <span v-if="!mini" class="am-empty__mark"><EmptyMark name="magnifier" /></span>
          <h2>Начните вводить название</h2>
        </div>

        <div v-else-if="trouble && rows.length === 0" class="am-empty am-search__empty">
          <span v-if="!mini" class="am-empty__mark"><EmptyMark name="magnifier" /></span>
          <h2>Каталог не ответил</h2>
          <button class="am-btn am-search__button" type="button" @click="onEnter">Повторить</button>
        </div>

        <div v-else-if="short" class="am-empty am-search__empty">
          <p v-if="mini">Нажмите <kbd>Enter</kbd> для поиска короткого названия</p>
          <template v-else>
            <span class="am-empty__mark"><EmptyMark name="keyboard" /></span>
            <p>
              Автопоиск начинается от {{ MIN_WORD_LEN }} символов. Enter запускает поиск сразу.
            </p></template
          >
        </div>

        <div v-else-if="rows.length === 0" class="am-empty am-search__empty">
          <span v-if="!mini" class="am-empty__mark"><EmptyMark name="magnifier" /></span>
          <h2>Ничего не найдено</h2>
        </div>

        <ul v-else v-settle-layout class="am-grid am-search__grid">
          <MediaTile
            :preview-id="row.mediaId"
            v-for="row in rows"
            :key="row.mediaId"
            v-seen="() => onSeen(row.mediaId)"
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
            @open="open(row.mediaId)"
          />
        </ul>

        <div v-if="hasNext" class="am-search__more">
          <p v-if="trouble" class="am-search__message" role="status">
            Не удалось загрузить следующую страницу.
          </p>
          <button
            class="am-btn am-btn--soft am-search__button"
            type="button"
            :disabled="busy"
            @click="onMore"
          >
            {{ busy ? 'Загрузка…' : trouble ? 'Повторить' : 'Показать ещё' }}
          </button>
        </div>
      </div>
    </Transition>
  </section>
</template>

<style scoped>
.am-search {
  gap: 16px;
  min-width: 0;
}

.am-search__toolbar {
  display: flex;
  gap: 8px 12px;
  flex-wrap: wrap;
  align-items: center;
}

.am-search .am-search__button {
  min-height: 38px;
  padding-inline: 16px;
  border-radius: 6px;
  box-shadow: none;
  transform: none;
}

.am-search__toolbar .am-search__button {
  margin-inline-start: auto;
}

.am-search__grid {
  grid-template-columns: repeat(auto-fill, minmax(min(100%, var(--am-tile)), 1fr));
  gap: clamp(12px, 1.15vw, 22px);
}

.am-search__hold {
  display: grid;
  gap: 9px;
}

.am-search__hold-line {
  display: block;
  width: 72%;
  height: 12px;
  border-radius: 4px;
}

.am-search__empty {
  gap: 10px;
  min-height: 190px;
  text-align: center;
}

.am-search__empty h2,
.am-search__empty p,
.am-search__message {
  margin: 0;
}

.am-search__empty h2 {
  color: var(--am-text);
  font-size: 17px;
  font-weight: 650;
}

.am-search__more {
  display: grid;
  justify-items: center;
  gap: 8px;
  margin-top: 16px;
}

.am-search__message {
  color: var(--am-dim);
  font-size: 13px;
}

.am-search--mini .am-search__toolbar {
  width: min(100%, clamp(300px, 25vw, 396px));
  margin-inline: auto;
  pointer-events: auto;
}

.am-search--mini:focus-within .am-search__toolbar,
.am-search--open .am-search__toolbar {
  width: 100%;
}

.am-search--mini .am-list-search {
  min-height: 34px;
  padding-inline: 12px 6px;
  background: color-mix(in srgb, var(--am-bg) 64%, var(--am-glass));
  backdrop-filter: blur(var(--am-blur));
  border: 1px solid var(--am-fill-3);
  border-radius: 6px;
  transition:
    background var(--am-fast),
    border-color var(--am-fast);
}

.am-search--mini .am-list-search:hover {
  border-color: var(--am-faint);
}

.am-search--mini .am-list-search:focus-within {
  border-color: color-mix(in srgb, var(--am-accent) 54%, var(--am-line));
  background: var(--am-panel);
}

.am-search--mini :deep(.am-list-search > .am-tile-mark) {
  color: var(--am-dim);
}

.am-search--mini :deep(.am-list-search:focus-within > .am-tile-mark) {
  color: var(--am-accent);
}

.am-search--open .am-list-search {
  background: var(--am-panel);
  border-radius: 8px 8px 0 0;
  border-bottom-color: var(--am-line-soft);
}

.am-search--mini .am-search__results {
  position: absolute;
  inset: 100% 0 auto;
  pointer-events: auto;
  max-height: min(72vh, 720px);
  overflow: auto;
  overscroll-behavior: contain;
  container-type: inline-size;
  padding: 0 16px 16px;
  border: 1px solid var(--am-fill-3);
  border-top: 0;
  border-radius: 0 0 8px 8px;
  background: var(--am-panel);
  box-shadow: var(--am-sh-2);
  scrollbar-width: thin;
}

.am-search--mini .am-search__grid {
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 18px 12px;
}

@container (width < 590px) {
  .am-search--mini .am-search__grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .am-search__hold:nth-child(4) {
    display: none;
  }
}

.am-search--mini .am-search__empty {
  min-height: 62px;
  justify-content: center;
  padding: 16px 0 0;
}

.am-search__empty kbd {
  font: inherit;
  color: var(--am-text);
  padding: 1px 5px;
  border-radius: 4px;
  background: var(--am-fill-2);
  border: 1px solid var(--am-edge);
}

.am-search__summary {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 50px;
}

.am-search__summary strong,
.am-search--mini .am-search__empty h2 {
  font: 700 19px/1.2 var(--am-display-serif);
  letter-spacing: -0.02em;
}

.am-search__count,
.am-search__loading {
  color: var(--am-dim);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.am-search__loading,
.am-search__all {
  margin-inline-start: auto;
}

.am-search__all {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 30px;
  padding: 0 6px;
  margin-right: -6px;
  border: 0;
  border-radius: 5px;
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  color: var(--am-dim);
  background: transparent;
  cursor: pointer;
}

.am-search__all .am-tile-mark {
  color: inherit;
  width: 14px;
}

.am-search__all:is(:hover, :focus-visible) {
  color: var(--am-text);
  background: var(--am-fill-2);
}

@media (prefers-reduced-motion: no-preference) {
  .am-search--mini .am-search__toolbar {
    transition: width 220ms var(--am-ease);
  }
  .am-drawer-enter-active,
  .am-drawer-leave-active {
    transition:
      opacity 140ms ease,
      transform 180ms var(--am-ease);
  }
  .am-drawer-enter-from,
  .am-drawer-leave-to {
    opacity: 0;
    transform: translateY(-4px);
    pointer-events: none;
  }
}
</style>
