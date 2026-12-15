<script setup lang="ts">
// Записи истории берутся из player-keep, превью нужных серий подгружаются при показе.
// Дни — по местным суткам, доля пройденного — из метки записи, а не из счёта серий AniList.
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import { peekLook, warmLooks } from '@/core/media-looks'
import { tidyWord } from '@/core/media-search'
import { peekRussianName, prefetchRussianNames } from '@/core/media-title'
import { Logger } from '@/utils/logger'

import ActionDialog from '../components/ActionDialog.vue'
import EmptyMark from '../components/EmptyMark.vue'
import EpisodeArtwork from '../components/EpisodeArtwork.vue'
import ListSearch from '../components/ListSearch.vue'
import TileMark from '../components/TileMark.vue'
import { navigate } from '../router'
import { historyWord } from '../search-keep'
import {
  forgetWatch,
  peekHistory,
  spotKey,
  whenWatchReady,
  wipeWatch,
  type WatchRow,
} from './player-keep'
import { useWatchArtwork } from './watch-artwork'
import { openWatch, watchAllowed, watchClockText, watchProgress, watchTitle } from './watch-history'

const { requestArtwork, previewFor, voiceFor, markBroken } = useWatchArtwork()

/** Быстрый переход между строками и удалением с клавиатуры. */
function railKey(event: KeyboardEvent): void {
  if (event.altKey || event.ctrlKey || event.metaKey) return
  if (
    event.key !== 'ArrowLeft' &&
    event.key !== 'ArrowRight' &&
    event.key !== 'ArrowUp' &&
    event.key !== 'ArrowDown'
  ) {
    return
  }

  const active = document.activeElement
  if (!(active instanceof HTMLElement)) return

  const row = active.closest<HTMLLIElement>('.am-hist__row')
  if (row === null) return

  const drop = row.querySelector<HTMLButtonElement>('.am-hist__drop')
  if (drop === null) return

  const hit = row.querySelector<HTMLButtonElement>('.am-hist__hit')
  if (hit === null) return

  const move = (to: HTMLElement | null): void => {
    if (to === null || to === active) return
    event.preventDefault()
    event.stopPropagation()
    to.focus()
  }

  if (active === hit && event.key === 'ArrowRight') {
    move(drop)
    return
  }

  if (active === drop && event.key === 'ArrowLeft') {
    move(hit)
    return
  }

  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    const rows = [...document.querySelectorAll<HTMLLIElement>('.am-hist__row')]
    const at = rows.indexOf(row)
    const near = rows[at + (event.key === 'ArrowDown' ? 1 : -1)]
    move(near === undefined ? null : near.querySelector<HTMLButtonElement>('.am-hist__hit'))
  }
}

/** Сколько строк рисуется за раз: сразу всё — это сотни обложек и запросов за названиями. */
const PAGE_LIMIT = 80

/** Сколько заглушек показать, пока читается склад. */
const HOLD_LINES = 8

/** По скольку имён просить за заход: источники отвечают по одному. */
const TITLE_CHUNK = 10

/** Месяцы в родительном падеже: «12 сентября», а не «12 сентябрь». */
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

/** Строка истории в виде, готовом к отрисовке: разметка ничего не считает. */
interface Line {
  key: string
  watch: WatchRow
  title: string
  image: string | null
  /** Подпись под названием: серия и озвучка. */
  facts: string
  /** Час просмотра: «14:20». */
  when: string
  /** Позиция в серии и необязательная длительность. */
  timing: string
  percent: number | null
}

/** День истории: подпись и строки одного числа. */
interface Day {
  key: number
  title: string
  lines: Line[]
}

/** Час просмотра по местным часам; не через toLocaleTimeString — он даёт разнобой с «12:40 / 24:00». */
function whenText(stamp: number): string {
  const date = new Date(stamp)
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

/** Начало местных суток: по нему записи и раскладываются по дням. */
function dayStart(stamp: number): number {
  const date = new Date(stamp)
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
}

/** Подпись дня: сегодня/вчера словами, год — только у чужого года. */
function dayTitle(start: number): string {
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)

  if (start === today.getTime()) return 'Сегодня'
  if (start === yesterday.getTime()) return 'Вчера'

  const date = new Date(start)
  const word = MONTHS[date.getMonth()] ?? ''
  const year = date.getFullYear() === now.getFullYear() ? '' : ` ${date.getFullYear()}`

  return `${date.getDate()} ${word}${year}`
}

/** Запись истории в строку с кадром выбранного эпизода. */
function toLine(row: WatchRow): Line {
  const parts = [`Серия ${row.episode}`]

  const voice = voiceFor(row)
  if (voice) parts.push(voice)
  const progress = watchProgress(row)
  const elapsed = watchClockText(row.at)

  return {
    key: spotKey(row.mediaId, row.voiceKey, row.episode),
    watch: row,
    title: watchTitle(row),
    image: previewFor(row),
    facts: parts.join(' · '),
    when: whenText(row.when),
    timing: row.full > 0 ? `${elapsed} / ${watchClockText(row.full)}` : elapsed,
    percent: progress === null ? null : Math.round(progress * 100),
  }
}

/** Раскладывает записи по дням; список уже свежим вперёд, поэтому хватит сравнения с последним днём. */
function group(list: WatchRow[]): Day[] {
  const out: Day[] = []

  for (const row of list) {
    const key = dayStart(row.when)
    const last = out[out.length - 1]

    if (last === undefined || last.key !== key) {
      out.push({ key, title: dayTitle(key), lines: [toLine(row)] })
      continue
    }

    last.lines.push(toLine(row))
  }

  return out
}

function describe(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}

const rows = ref<WatchRow[]>([])

/** Идёт ли чтение склада. */
const busy = ref(true)

const trouble = ref('')

/** Сколько строк показываем сейчас. */
const limit = ref(PAGE_LIMIT)

const wipeConfirm = ref(false)

/** Номер добора имён: старый видит, что его ответ больше не нужен. */
let titleRun = 0

/** История подчиняется тумблеру, как своя полка и каталог; отбор до среза — иначе «ещё N» врёт. */
const allowed = computed<WatchRow[]>(() => rows.value.filter(watchAllowed))
const query = computed(() => tidyWord(historyWord.value).toLowerCase())
const matching = computed(() => {
  const needle = query.value
  if (!needle) return allowed.value

  return allowed.value.filter((row) =>
    [peekRussianName(row.mediaId), row.title, peekLook(row.mediaId)?.romaji, voiceFor(row)].some(
      (name) => name && tidyWord(name).toLowerCase().includes(needle),
    ),
  )
})
const shown = computed<WatchRow[]>(() => matching.value.slice(0, limit.value))
const days = computed<Day[]>(() => group(shown.value))
const hasMore = computed<boolean>(() => matching.value.length > limit.value)

watch(query, () => {
  limit.value = PAGE_LIMIT
})

/** Сборка показа из памяти. Сети не требует вовсе. */
function redraw(): void {
  rows.value = peekHistory()
}

/** Убрать одну запись. Метка продолжения остаётся: она не история. */
async function drop(item: Line, event: MouseEvent): Promise<void> {
  const button = event.currentTarget as HTMLButtonElement
  const hits = [...document.querySelectorAll<HTMLButtonElement>('.am-hist__hit')]
  const at = hits.findIndex((hit) => hit.parentElement === button.parentElement)
  const next = hits[at + 1] ?? hits[at - 1]
  forgetWatch(item.watch.mediaId, item.watch.episode)
  redraw()
  await nextTick()
  next?.focus({ preventScroll: true })
}

function clearHistory(): void {
  wipeConfirm.value = false
  historyWord.value = ''
  wipeWatch()
  redraw()
}

/** Добор следующей сотни строк. */
function showMore(): void {
  if (!hasMore.value) return
  limit.value += PAGE_LIMIT
}

/** Русские имена для записей-латиницы; добор пачками, фоном, с перерисовкой по мере готовности. */
async function warmTitles(): Promise<void> {
  const mine = ++titleRun
  const wanted = [
    ...new Set(
      rows.value.filter((row) => peekRussianName(row.mediaId) === null).map((row) => row.mediaId),
    ),
  ]

  if (wanted.length === 0) return

  try {
    for (let from = 0; from < wanted.length; from += TITLE_CHUNK) {
      if (mine !== titleRun) return

      await prefetchRussianNames(wanted.slice(from, from + TITLE_CHUNK))
      if (mine !== titleRun) return

      // Снимок в записи не трогаем: имя живёт на складе, и показ берёт его
      // оттуда — записанное остаётся тем, что человек видел в плеере.
      redraw()
    }
  } catch (e) {
    Logger('WARN', 'История: русские названия добрать не вышло', e)
  }
}

/** Облики для меток 18+: у чужих тайтлов истории метка есть только в облике, без него запись не спрятать. */
async function warmRestricted(): Promise<void> {
  const wanted = [...new Set(rows.value.map((row) => row.mediaId))].filter(
    (mediaId) => peekLook(mediaId) === null || !('regulated' in (peekLook(mediaId) ?? {})),
  )
  if (wanted.length === 0) return

  try {
    if ((await warmLooks(wanted)) > 0) redraw()
  } catch (e) {
    Logger('WARN', 'История: облики для отбора 18+ добрать не вышло', e)
  }
}

onMounted(() => {
  void (async () => {
    try {
      await whenWatchReady()
      redraw()
    } catch (e) {
      trouble.value = describe(e)
    } finally {
      busy.value = false
    }

    void warmTitles()
    void warmRestricted()
  })()
})

onBeforeUnmount(() => {
  titleRun += 1
})
</script>

<template>
  <section
    v-settle-layout
    class="am-page am-hist"
    aria-label="История просмотра"
    @keydown="railKey"
  >
    <header v-if="rows.length > 0" class="am-hist__toolbar">
      <ListSearch
        v-model="historyWord"
        class="am-hist__search"
        label="Поиск по истории"
        :count="query ? matching.length : undefined"
      />
      <span v-if="!query && allowed.length > 0" class="am-hist__count">
        Всего {{ allowed.length }}
      </span>
      <button class="am-btn am-hist__button" type="button" @click="wipeConfirm = true">
        <TileMark name="trash" />
        Очистить историю
      </button>
    </header>

    <p v-if="trouble" class="am-error">{{ trouble }}</p>

    <ul v-else-if="busy" class="am-hist__list" aria-label="Загрузка истории">
      <li v-for="n in HOLD_LINES" :key="n" class="am-hist__hold">
        <span class="am-skeleton" />
      </li>
    </ul>

    <div v-else-if="rows.length === 0" class="am-empty am-hist__empty">
      <span class="am-empty__mark"><EmptyMark name="clock" /></span>
      <h2>История просмотра пуста</h2>
    </div>

    <div v-else-if="allowed.length === 0" class="am-empty am-hist__empty">
      <span class="am-empty__mark"><EmptyMark name="clock" /></span>
      <h2>Записи скрыты фильтром 18+</h2>
      <button
        class="am-btn am-hist__button"
        type="button"
        @click="navigate('settings', { id: 'adult' })"
      >
        Настройки 18+
      </button>
    </div>

    <div v-else-if="matching.length === 0" class="am-empty am-hist__empty">
      <span class="am-empty__mark"><EmptyMark name="magnifier" /></span>
      <h2>В истории ничего не найдено</h2>
    </div>

    <template v-else>
      <section v-for="day in days" :key="day.key" class="am-hist__day">
        <h2 class="am-hist__date">{{ day.title }}</h2>

        <ul class="am-hist__list">
          <li
            v-for="item in day.lines"
            :key="item.key"
            v-seen="() => requestArtwork(item.watch)"
            class="am-hist__row"
          >
            <button
              v-tip="item.title"
              class="am-hist__hit"
              type="button"
              :aria-label="'Продолжить: ' + item.title + ', ' + item.facts + ', ' + item.timing"
              @click="openWatch(item.watch)"
            >
              <span class="am-hist__art" aria-hidden="true">
                <EpisodeArtwork :src="item.image" @failed="markBroken" />
              </span>

              <span class="am-hist__text">
                <span class="am-hist__name">{{ item.title }}</span>
                <span class="am-hist__facts">{{ item.facts }}</span>
              </span>

              <span class="am-hist__progress">
                <span
                  v-if="item.percent !== null"
                  class="am-line am-hist__line"
                  v-tip="'Просмотрено ' + item.percent + '%'"
                  aria-hidden="true"
                >
                  <span class="am-line__fill" :style="{ width: item.percent + '%' }" />
                </span>
                <span class="am-hist__timing">{{ item.timing }}</span>
              </span>

              <time class="am-hist__when" :datetime="item.when">{{ item.when }}</time>
              <TileMark name="play" class="am-hist__play" />
            </button>

            <button
              v-tip="'Убрать из истории'"
              class="am-btn am-hist__drop"
              type="button"
              :aria-label="'Убрать из истории: ' + item.title + ', серия ' + item.watch.episode"
              @click="drop(item, $event)"
            >
              <TileMark name="trash" />
            </button>
          </li>
        </ul>
      </section>

      <div v-if="hasMore" class="am-hist__more">
        <button class="am-btn am-btn--soft am-hist__button" type="button" @click="showMore">
          Показать ещё
        </button>
        <span class="am-hist__count">{{ shown.length }} из {{ matching.length }}</span>
      </div>
    </template>

    <ActionDialog
      :open="wipeConfirm"
      compact
      title="Очистить историю?"
      @close="wipeConfirm = false"
    >
      <p class="am-hist__confirm-copy">Будут удалены записи истории и позиции воспроизведения.</p>
      <template #actions>
        <button
          class="am-btn am-hist__button"
          type="button"
          data-initial-focus
          @click="wipeConfirm = false"
        >
          Отмена
        </button>
        <button class="am-btn am-hist__button am-hist__danger" type="button" @click="clearHistory">
          <TileMark name="trash" />
          Очистить
        </button>
      </template>
    </ActionDialog>
  </section>
</template>

<style scoped>
.am-hist {
  gap: 20px;
  min-width: 0;
}

.am-hist__toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 12px;
  align-items: center;
}

.am-hist__count,
.am-hist__when,
.am-hist__timing {
  color: var(--am-dim);
  font-size: 13px;
  font-variant-numeric: tabular-nums;
}

.am-hist__toolbar .am-hist__count {
  padding-inline: 5px;
  white-space: nowrap;
}

.am-hist__button {
  min-height: 38px;
  border-radius: 6px;
  box-shadow: none;
  transform: none;
}

.am-hist__confirm-copy {
  margin: 0;
  color: var(--am-dim);
  line-height: 1.5;
}

.am-hist__button.am-hist__danger {
  color: var(--am-bad);
  border-color: color-mix(in srgb, var(--am-bad) 40%, transparent);
  background: color-mix(in srgb, var(--am-bad) 14%, var(--am-panel));
}

.am-hist__button.am-hist__danger:is(:hover, :focus-visible) {
  background: color-mix(in srgb, var(--am-bad) 22%, var(--am-panel));
}

.am-hist__day {
  container: am-history-rows / inline-size;
  min-width: 0;
}

.am-hist__date {
  margin: 0 0 8px;
  padding-inline: 8px;
  color: var(--am-text);
  font-size: 17px;
  font-weight: 650;
}

.am-hist__list {
  margin: 0;
  padding: 0;
  border-top: 1px solid var(--am-line-soft);
  list-style: none;
}

.am-hist__row,
.am-hist__hold {
  display: flex;
  align-items: center;
  min-width: 0;
  border-bottom: 1px solid var(--am-line-soft);
}

.am-hist__row {
  gap: 4px;
  transition: background-color var(--am-fast) var(--am-ease);
}

.am-hist__row:is(:hover, :focus-within) {
  background: var(--am-fill-1);
}

.am-hist__hold {
  min-height: 77px;
  padding-inline: 8px;
}

.am-hist__hold .am-skeleton {
  width: min(58%, 360px);
  height: 13px;
  border-radius: 4px;
}

.am-hist__hit {
  --am-hist-track: clamp(116px, 14cqi, 192px);
  --am-hist-thumbnail: clamp(94px, 9.5cqi, 128px);
  display: grid;
  flex: 1;
  grid-template-areas: 'poster entry progress when play';
  grid-template-columns:
    var(--am-hist-thumbnail) minmax(0, 1fr) calc(var(--am-hist-track) + 105px)
    54px 27px;
  gap: 12px;
  align-items: center;
  min-width: 0;
  min-height: 76px;
  padding: 8px;
  background: transparent;
  border: 0;
  color: inherit;
  font: inherit;
  text-align: start;
  cursor: pointer;
}

.am-hist__hit:is(:hover, :focus-visible) :is(.am-hist__name, .am-hist__play) {
  color: var(--am-accent);
}

.am-hist__art {
  position: relative;
  display: grid;
  grid-area: poster;
  place-items: center;
  overflow: hidden;
  width: 100%;
  aspect-ratio: 16 / 9;
  border-radius: var(--am-poster-radius);
  background: var(--am-fill-2);
  color: var(--am-dim);
}

.am-hist__text {
  grid-area: entry;
  display: grid;
  min-width: 0;
  gap: 4px;
}

.am-hist__name,
.am-hist__facts,
.am-hist__timing {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.am-hist__name {
  font-size: 14px;
  font-weight: 650;
  transition: color var(--am-fast) var(--am-ease);
}

.am-hist__facts {
  color: var(--am-dim);
  font-size: 12.5px;
}

.am-hist__progress {
  grid-area: progress;
  display: grid;
  grid-template-columns: var(--am-hist-track) minmax(0, 1fr);
  gap: 10px;
  align-items: center;
}

.am-hist__line {
  grid-area: 1 / 1;
  height: 5px;
  margin: 0;
}

.am-hist__timing {
  grid-area: 1 / 2;
  text-align: end;
}

.am-hist__when {
  grid-area: when;
  justify-self: end;
}

.am-hist__play {
  grid-area: play;
  justify-self: center;
  transition: color var(--am-fast) var(--am-ease);
}

.am-hist__row .am-hist__drop {
  flex: none;
  width: 34px;
  min-height: 34px;
  padding: 0;
  border-color: transparent;
  border-radius: 6px;
  background: transparent;
  color: var(--am-dim);
  box-shadow: none;
  transform: none;
}

.am-hist__row .am-hist__drop:is(:hover, :focus-visible) {
  color: var(--am-bad);
  background: color-mix(in srgb, var(--am-bad) 12%, transparent);
}

.am-hist__empty {
  gap: 10px;
  min-height: 190px;
  text-align: center;
}

.am-hist__empty h2 {
  margin: 0;
  font-size: 17px;
  font-weight: 650;
  color: var(--am-text);
}

.am-hist__more {
  display: grid;
  justify-items: center;
  gap: 8px;
}

@container am-history-rows (max-width: 650px) {
  .am-hist__hit {
    --am-hist-track: clamp(44px, 21cqi, 96px);
    grid-template-areas: 'poster entry when play' 'poster progress when play';
    grid-template-columns: 64px minmax(0, 1fr) 42px 20px;
    gap: 5px 8px;
  }

  .am-hist__timing {
    text-align: start;
  }
}

@media (max-width: 620px) {
  .am-hist__toolbar > .am-hist__search {
    flex-basis: 100%;
  }

  .am-hist__toolbar > .am-hist__button {
    margin-inline-start: auto;
  }
}
</style>
