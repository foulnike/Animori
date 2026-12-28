<script setup lang="ts">
import { vFlow } from '../../../../../packages/discovery/selection-motion'
// Рамка окна — рельс меню, шапка, сменный экран; о экранах знает только имена из routes.ts. Рельс всегда сложен: раскрывается под курсором или фокусом поверх сетки; мышью фокус снимается сразу.
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import { visualTheme } from '../appearance'
import { currentRoute, goBack, navigate, navDirection } from '../router'
import { MENU, SCREEN_TITLES } from '../router/routes'
import { flushTierLists } from '../screens/tier-lists'

import AppMark from './AppMark.vue'
import TileMark from './TileMark.vue'
import WindowControls from './WindowControls.vue'

const CatalogSearch = defineAsyncComponent(() => import('../screens/SearchScreen.vue'))
const version = __ANIMORI_VERSION__

const active = computed(() => currentRoute.value.name)
const title = computed(() => SCREEN_TITLES[active.value])

/** Имя экрана из меню: берётся из самого состава, а не перечисляется вторично. */
type MenuName = (typeof MENU)[number]['name']

const menuMarks: Record<MenuName, string> = {
  home: 'm3 10.5 9-7.5 9 7.5M5 9v11h5v-6h4v6h5V9',
  lists: 'M4 5h.01M4 12h.01M4 19h.01M9 5h11M9 12h11M9 19h11',
  'tier-lists': 'm12 3 8.5 4.5-8.5 4.5-8.5-4.5ZM3.5 12l8.5 4.5 8.5-4.5M3.5 16.5l8.5 4.5 8.5-4.5',
  stats: 'M4 20h16M6.5 16.5v-5m5.5 5V4m5.5 12.5V8',
  history: 'M20.5 12a8.5 8.5 0 1 1-17 0 8.5 8.5 0 0 1 17 0ZM12 7.5V12l3 2',
  search: 'm15 15 5.5 5.5M17 10.25a6.75 6.75 0 1 1-13.5 0 6.75 6.75 0 0 1 13.5 0Z',
  settings:
    'M9.8 3.2h4.4l.5 2.4 1.6.9 2.3-.8 2.2 3.8-1.8 1.6v1.8l1.8 1.6-2.2 3.8-2.3-.8-1.6.9-.5 2.4H9.8l-.5-2.4-1.6-.9-2.3.8-2.2-3.8L5 12.9v-1.8L3.2 9.5l2.2-3.8 2.3.8 1.6-.9Zm4.9 8.8a2.7 2.7 0 1 1-5.4 0 2.7 2.7 0 0 1 5.4 0Z',
}

// «Назад» — только экранам, куда пришли изнутри: на экранах меню он увёл бы в пустую историю окна. Журнал обязателен: в меню его нет, и без «Назад» из него не выйти.
const BACK_SCREENS: ReadonlyArray<string> = ['media', 'studio', 'log']

const canGoBack = computed(() => BACK_SCREENS.includes(active.value))

/** Прокрутка каждого экрана: возврат с карточки не должен выбрасывать к началу списка. */
const scrollByScreen = new Map<string, number>()
const atTop = ref(window.scrollY <= 4)

/** Сколько раз пробуем вернуть прокрутку: экран растёт порциями — заглушки, полки, картинки. */
const SCROLL_TRIES = 20
const SCROLL_STEP_MS = 60

/** Отмена идущего возврата: зовётся при новом переходе и при ручной прокрутке. */
let scrollStop: (() => void) | null = null

/** Возврат прокрутки: повторы, пока страница не доросла до прежнего места. */
function restoreScroll(top: number): void {
  let left = SCROLL_TRIES
  let timer: ReturnType<typeof setTimeout> | null = null

  const stop = (): void => {
    if (timer !== null) clearTimeout(timer)
    timer = null
    left = 0
    scrollStop = null
    window.removeEventListener('wheel', stop)
    window.removeEventListener('touchmove', stop)
    window.removeEventListener('keydown', stop)
  }

  const step = (): void => {
    if (left <= 0) return
    window.scrollTo(0, top)

    if (Math.abs(window.scrollY - top) <= 2 || --left <= 0) {
      stop()
      return
    }

    timer = setTimeout(step, SCROLL_STEP_MS)
  }

  // Человек взялся за прокрутку сам — не спорим с ним.
  window.addEventListener('wheel', stop, { passive: true })
  window.addEventListener('touchmove', stop, { passive: true })
  window.addEventListener('keydown', stop)

  scrollStop = stop
  step()
}

// post: место возвращается после отрисовки нового экрана, иначе прокручивать некуда.
function rememberScroll(): void {
  atTop.value = window.scrollY <= 4
  scrollByScreen.set(active.value, window.scrollY)
}

onMounted(() => {
  window.addEventListener('scroll', rememberScroll, { passive: true })
})

watch(
  active,
  (next, prev) => {
    // Scroll is recorded continuously; the route transition may already have moved the document.
    scrollByScreen.set(prev, scrollByScreen.get(prev) ?? window.scrollY)
    scrollStop?.()

    window.scrollTo(0, 0)

    const want = scrollByScreen.get(next) ?? 0
    if (want > 0) restoreScroll(want)
  },
  { flush: 'post' },
)

onBeforeUnmount(() => {
  scrollStop?.()
  window.removeEventListener('scroll', rememberScroll)
})

/** Выбор пункта меню: у клавиатуры detail нулевой, и фокус остаётся на кнопке; мыши фокус не нужен. */
function onPick(name: MenuName, e: MouseEvent): void {
  if (e.detail > 0 && e.currentTarget instanceof HTMLElement) e.currentTarget.blur()
  navigate(name)
}

/** Обновление окна целиком, как в браузере: одна кнопка на все экраны. */
async function onReload(): Promise<void> {
  await flushTierLists()
  window.location.reload()
}
</script>

<template>
  <div
    class="am-shell"
    :class="{
      'am-shell--feature': visualTheme === 'standard' && active === 'home',
      'am-shell--compact': ['lists', 'tier-lists', 'stats', 'history', 'search'].includes(active),
      'am-shell--player': active === 'player',
    }"
  >
    <aside class="am-side">
      <div class="am-side__brand">
        <AppMark class="am-side__logo" />

        <span class="am-side__name">AniMori</span>
      </div>

      <nav v-flow class="am-side__menu">
        <button
          v-for="item in MENU"
          :key="item.name"
          v-tip="item.title"
          class="am-side__item"
          :class="{ 'am-side__item--on': item.name === active }"
          :aria-current="item.name === active ? 'page' : undefined"
          type="button"
          @click="onPick(item.name, $event)"
        >
          <span class="am-side__badge" aria-hidden="true">
            <svg class="am-side__icon" viewBox="0 0 24 24" focusable="false">
              <path :d="menuMarks[item.name]" />
            </svg>
          </span>
          <span class="am-side__text">{{ item.title }}</span>
        </button>
      </nav>

      <span class="am-side__foot">{{ version }}</span>
    </aside>

    <div class="am-body">
      <header class="am-top" :class="{ 'am-top--start': atTop }" data-tauri-drag-region>
        <button
          v-if="canGoBack"
          v-tip="'Назад'"
          class="am-top__back"
          aria-label="Назад"
          type="button"
          @click="goBack"
        >
          <svg class="am-top__arrow" viewBox="0 0 20 20" aria-hidden="true">
            <path d="M8.5 5.5 4 10l4.5 4.5M4 10h12" />
          </svg>
          <span class="am-top__word">Назад</span>
        </button>
        <h1 class="am-top__title" data-tauri-drag-region>{{ title }}</h1>

        <CatalogSearch v-if="active === 'home'" mini />

        <button
          v-tip="'Перезагрузить окно'"
          aria-label="Перезагрузить окно"
          class="am-top__reload"
          type="button"
          @click="onReload"
        >
          <TileMark name="reload" class="am-top__reload-mark" />
        </button>
        <WindowControls />
      </header>

      <main class="am-view">
        <div
          :key="active"
          class="am-view__hold"
          :class="{
            'am-view__hold--deep': navDirection === 'deep',
            'am-view__hold--back': navDirection === 'back',
          }"
        >
          <slot />
        </div>
      </main>
    </div>
  </div>
</template>

<style scoped>
/* Колонка сохраняет ширину сложенного рельса при раскрытии меню. */
.am-shell {
  --am-feature-top: 52px;
  display: grid;
  grid-template-columns: var(--am-side-slim) minmax(0, 1fr);
  min-height: 100vh;
}

/* Рельс закрепляется у верхнего края при прокрутке документа, как шапка. */
.am-side {
  --am-side-pad: 12px;
  --am-side-icon-size: 20px;
  --am-side-icon-center: calc((var(--am-side-slim) - 1px) / 2 - var(--am-side-pad));

  position: sticky;
  top: 0;
  z-index: 6;
  display: flex;
  flex-direction: column;
  align-self: start;
  gap: 16px;
  width: var(--am-side-slim);
  height: 100vh;
  padding: 7px var(--am-side-pad) 16px;
  overflow: clip;
  border-right: 1px solid var(--am-line-soft);
  transition: width var(--am-mid) var(--am-ease);
}

.am-side::before {
  position: absolute;
  inset: 0;
  z-index: -1;
  content: '';
  pointer-events: none;
  background: var(--am-glass-rail);
  backdrop-filter: blur(var(--am-blur-strong));
}

/* Фокус равен курсору: иначе обход меню с клавиатуры шёл бы по слепым значкам.
   После мышиного выбора фокус снимает onPick: это правило держало бы рельс разложенным. */
.am-side:is(:hover, :focus-within) {
  width: var(--am-side);
}

/* Центр логотипа и значков совпадает в обоих состояниях рельса. */
.am-side__brand {
  display: flex;
  gap: 11px;
  align-items: center;
  padding: 2px 6px 6px calc(var(--am-side-icon-center) - 17px);
}

.am-side__logo {
  width: 34px;
  height: 34px;
}

/* Подписи рельса гаснут вместе; display: none нельзя — текст вскакивал бы рывком.
   nowrap обязателен: в узком рельсе слово иначе ломается по буквам и тянет высоту кнопки. */
.am-side__name,
.am-side__text,
.am-side__foot {
  white-space: nowrap;
  opacity: 0;
  transition:
    opacity var(--am-fast) var(--am-ease),
    transform var(--am-mid) var(--am-ease);
  transform: translateX(-6px);
}

.am-side:hover .am-side__name,
.am-side:hover .am-side__text,
.am-side:hover .am-side__foot,
.am-side:focus-within .am-side__name,
.am-side:focus-within .am-side__text,
.am-side:focus-within .am-side__foot {
  opacity: 1;
  transform: none;
}

.am-side__name {
  font-size: 16px;
  font-weight: 650;
  letter-spacing: 0.01em;
}

.am-side__menu {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.am-side__item {
  display: flex;
  gap: 12px;
  align-items: center;
  min-height: var(--am-touch);
  padding: 0 0 0 calc(var(--am-side-icon-center) - var(--am-touch) / 2);
  font: inherit;
  font-weight: 550;
  color: var(--am-dim);
  text-align: left;
  cursor: pointer;
  background: none;
  border: 0;
  transition: color var(--am-fast) var(--am-ease);
}

.am-side__item:is(:hover, :focus-visible),
.am-side__item--on {
  color: var(--am-text);
}

.am-side__badge {
  display: grid;
  flex: none;
  place-items: center;
  width: var(--am-touch);
  height: var(--am-touch);
  border: 1px solid transparent;
  border-radius: 50%;
  transition:
    background-color var(--am-fast) var(--am-ease),
    border-color var(--am-fast) var(--am-ease);
}

.am-side__item:hover .am-side__badge {
  background: var(--am-fill-1);
}

.am-side__item--on .am-side__badge {
  border-color: rgb(var(--am-accent-rgb) / 0.5);
  background: linear-gradient(
    100deg,
    rgb(var(--am-accent-rgb) / 0.22),
    rgb(var(--am-accent-2-rgb) / 0.1)
  );
}

.am-side__item:focus-visible {
  outline: none;
}

.am-side__item:focus-visible .am-side__badge {
  outline: 2px solid var(--am-accent);
  outline-offset: 2px;
}

/* Скрытая подпись не занимает место в сложенном рельсе. */
.am-side:not(:hover):not(:focus-within) .am-side__text {
  width: 0;
  height: 0;
  overflow: hidden;
  opacity: 0;
}

.am-side__icon {
  flex: none;
  width: var(--am-side-icon-size);
  height: var(--am-side-icon-size);
  fill: none;
  stroke: currentcolor;
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
  transition: color var(--am-fast) var(--am-ease);
}

.am-side__item--on .am-side__icon {
  color: var(--am-accent);
}

.am-side__foot {
  margin-top: auto;
  padding: 0 10px;
  font-size: 12px;
  color: var(--am-faint);
  font-variant-numeric: tabular-nums;
}

.am-body {
  display: flex;
  flex-direction: column;
  min-height: 100vh;
  min-width: 0;
}

/* Шапка держится сверху: при сетке в тысячу плиток вернуться к ней иначе долго. */
.am-top {
  position: sticky;
  top: 0;
  z-index: 5;
  display: flex;
  gap: 12px;
  align-items: center;
  height: var(--am-feature-top);
  flex-shrink: 0;
  padding-inline-start: var(--am-page-gutter);
  user-select: none;
}

/* Граница шапки — перетекание вниз, а не линия: жёсткий край резал плитки пополам.
   Слой отдельный: маска на самой шапке съела бы и кнопки вместе с фоном. */
.am-top::before {
  position: absolute;
  inset: 0 0 -28px;
  content: '';
  background: linear-gradient(180deg, var(--am-bar) 0%, var(--am-bar) 58%, transparent 100%);
  backdrop-filter: blur(var(--am-blur-strong)) saturate(1.2);
  -webkit-mask-image: linear-gradient(180deg, #000 58%, transparent 100%);
  mask-image: linear-gradient(180deg, #000 58%, transparent 100%);
  pointer-events: none;
  transition: opacity var(--am-fast) var(--am-ease);
}

.am-shell--feature:has(.am-hero) .am-top--start::before {
  opacity: 0;
}

.am-shell--feature:has(.am-hero) .am-top::after {
  position: absolute;
  inset: 0 0 -48px;
  content: '';
  pointer-events: none;
  background: linear-gradient(
    180deg,
    color-mix(in srgb, var(--am-bg) 86%, transparent),
    transparent
  );
  opacity: 0;
  transition: opacity var(--am-fast) var(--am-ease);
}

.am-shell--feature:has(.am-hero) .am-top--start::after {
  opacity: 1;
}

.am-shell--feature .am-top--start .am-top__reload {
  color: var(--am-text);
}

.am-top > * {
  position: relative;
  z-index: 1;
}

.am-top > .am-search--mini {
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
  --search-span: min(708px, calc(100% - 424px));
  width: var(--search-span);
  pointer-events: none;
  z-index: 2;
}

.am-top__back {
  display: inline-flex;
  flex: 0 0 auto;
  gap: 6px;
  align-items: center;
  justify-content: center;
  min-width: 36px;
  min-height: 36px;
  padding: 0 8px;
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  color: var(--am-dim);
  cursor: pointer;
  background: transparent;
  border: 0;
  border-radius: 6px;
  transition:
    color var(--am-fast) var(--am-ease),
    background-color var(--am-fast) var(--am-ease);
}

.am-top__back:is(:hover, :focus-visible) {
  color: var(--am-text);
  background: var(--am-fill-2);
}

.am-top__back:focus-visible {
  outline: 2px solid var(--am-accent);
  outline-offset: 2px;
}

.am-top__arrow {
  width: 19px;
  height: 19px;
  fill: none;
  stroke: currentcolor;
  stroke-width: 1.65;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.am-top__title {
  margin: 0;
  font-size: 17px;
  font-weight: 650;
  letter-spacing: -0.012em;
}

.am-top__reload {
  display: grid;
  width: 36px;
  height: 36px;
  flex: 0 0 auto;
  margin-inline-start: auto;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--am-dim);
  cursor: pointer;
  place-items: center;
  transition:
    color var(--am-fast) var(--am-ease),
    background-color var(--am-fast) var(--am-ease);
}

.am-top__reload:is(:hover, :focus-visible) {
  background: var(--am-fill-2);
  color: var(--am-text);
}

.am-top__reload-mark {
  width: 19px;
  height: 19px;
  transition: transform var(--am-mid) var(--am-ease);
}

.am-top__reload:hover .am-top__reload-mark {
  transform: rotate(24deg);
}

.am-view {
  flex: 1;
  width: 100%;
  padding: clamp(16px, 1.6vw, 30px) var(--am-page-gutter) 72px;
}

.am-shell--compact .am-top::before {
  inset-block-end: -10px;
}

.am-shell--compact .am-view {
  padding-block-start: 2px;
}

.am-view__hold {
  width: 100%;
  animation: am-rise var(--am-mid) var(--am-ease) both;
}

.am-shell--player {
  height: 100dvh;
  min-height: 0;
  grid-template-rows: minmax(0, 1fr);
  overflow: clip;
}

.am-shell--player :is(.am-body, .am-view, .am-view__hold) {
  min-height: 0;
}

:global(body:has(.am-play--wide) .am-top) {
  visibility: hidden;
}

.am-shell--player .am-view {
  display: flex;
  padding-block: clamp(8px, 1.6dvh, 20px);
}

.am-shell--player .am-view__hold {
  display: flex;
  flex-direction: column;
}

.am-shell--feature .am-view {
  padding-block-start: 0;
  background: var(--am-bg);
}

.am-shell--feature:has(.am-hero) .am-view {
  margin-top: calc(-1 * var(--am-feature-top));
}

/* Смена экрана всплывает, а не моргает: ключ на имени экрана перезапускает анимацию.
   На смене вкладок то же движение: сдвиг вбок сообщал бы о переходе, которого не было. */
@keyframes am-rise {
  from {
    opacity: 0;
    transform: translateY(10px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

/* Сдвиг нового экрана ограничен боковым полем. */
.am-view__hold--deep {
  animation-name: am-deep;
}

.am-view__hold--back {
  animation-name: am-back;
}

@keyframes am-deep {
  from {
    opacity: 0;
    transform: translate3d(var(--am-page-gutter), 0, 0);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

@keyframes am-back {
  from {
    opacity: 0;
    transform: translate3d(calc(-1 * var(--am-page-gutter)), 0, 0);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

@media (max-width: 1080px) {
  .am-top__word {
    display: none;
  }
}

/* Спокойное движение: системная просьба сильнее наших красот. */
@media (prefers-reduced-motion: reduce) {
  .am-view__hold {
    animation: none;
  }

  .am-side__name,
  .am-side__text,
  .am-side__foot,
  .am-top__reload:hover .am-top__reload-mark {
    transform: none;
  }
}
</style>
