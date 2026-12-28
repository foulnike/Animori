<script setup lang="ts">
import { vFlow } from '../../../../../packages/discovery/selection-motion'
import { computed, onBeforeUnmount, onMounted, watch } from 'vue'

import { runBackStop } from '../back-stop'
import { buildHash, currentRoute, goBack, navigate, navDirection } from '../router'
import { MENU, SCREEN_TITLES } from '../router/routes'
import { updateOffer, updateOpen } from '../update'

import RailIcon from './RailIcon.vue'

const active = computed(() => currentRoute.value.name)
const title = computed(() => SCREEN_TITLES[active.value])

type MenuName = (typeof MENU)[number]['name']

// «Назад» нужен только там, куда пришли изнутри: с экранов меню он увёл бы в пустую историю окна. Журнал обязателен: в меню его нет, вход — из настроек.
const BACK_SCREENS: ReadonlyArray<string> = ['media', 'studio', 'log']

const canGoBack = computed(() => BACK_SCREENS.includes(active.value))

/** Выбор пункта меню. detail у клавиатуры равен нулю — там фокус остаётся на кнопке. */
function onPick(name: MenuName, e: MouseEvent): void {
  if (e.detail > 0 && e.currentTarget instanceof HTMLElement) e.currentTarget.blur()
  navigate(name)
}

/** Шаг назад: сперва закрывается окно поверх экрана, потом — переход по истории. */
function onBack(): void {
  if (runBackStop()) return
  goBack()
}

/** Позиции экранов для возврата из карточки. Сама карточка всегда открывается сверху. */
const scrollByRoute = new Map<string, number>()
const browserScrollRestoration = window.history.scrollRestoration
const SCROLL_TRIES = 20
const SCROLL_STEP_MS = 60
let scrollStop: (() => void) | null = null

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
    window.scrollTo({ left: 0, top, behavior: 'instant' })
    if (Math.abs(window.scrollY - top) <= 2 || --left <= 0) {
      stop()
      return
    }
    timer = setTimeout(step, SCROLL_STEP_MS)
  }

  window.addEventListener('wheel', stop, { passive: true })
  window.addEventListener('touchmove', stop, { passive: true })
  window.addEventListener('keydown', stop)
  scrollStop = stop
  step()
}

// Сохраняем позицию до смены разметки: короткий экран уже мог бы обрезать scrollY.
watch(currentRoute, (_, previous) => {
  if (previous.name !== 'media' && scrollStop === null) {
    scrollByRoute.set(buildHash(previous.name, previous.params), window.scrollY)
  }
  scrollStop?.()
})

watch(
  currentRoute,
  (route) => {
    const top =
      route.name === 'media' ? 0 : (scrollByRoute.get(buildHash(route.name, route.params)) ?? 0)
    if (top > 0) restoreScroll(top)
    else window.scrollTo({ left: 0, top: 0, behavior: 'instant' })
  },
  { flush: 'post' },
)

onMounted(() => {
  if (browserScrollRestoration !== undefined) window.history.scrollRestoration = 'manual'
})

function onReload(): void {
  window.location.reload()
}

onBeforeUnmount(() => {
  scrollStop?.()
  if (browserScrollRestoration !== undefined)
    window.history.scrollRestoration = browserScrollRestoration
})
</script>

<template>
  <slot v-if="active === 'player'" />
  <div v-else class="am-shell">
    <div class="am-body">
      <header class="am-top">
        <button
          v-if="canGoBack"
          class="am-top__back"
          type="button"
          aria-label="Назад"
          @click="onBack"
        >
          <span class="am-top__sign" aria-hidden="true">
            <svg class="am-top__arrow" viewBox="0 0 16 16">
              <path d="M9.9 3.3 5.2 8l4.7 4.7" />
            </svg>
          </span>
          <span class="am-top__word">Назад</span>
        </button>

        <h1 class="am-top__title">{{ title }}</h1>

        <span class="am-top__gap" />

        <button
          v-if="updateOffer"
          type="button"
          class="am-top__icon"
          aria-label="Новая версия"
          @click="updateOpen = true"
        >
          <RailIcon name="update" />
        </button>
        <button aria-label="Обновить окно" class="am-top__icon" type="button" @click="onReload">
          <span aria-hidden="true">⟳</span>
        </button>
      </header>

      <main class="am-view">
        <div
          :key="active"
          class="am-view__hold"
          :class="{
            'am-view__hold--deep': navDirection === 'deep',
            'am-view__hold--back': navDirection === 'back',
            'am-view__hold--fill': active === 'settings',
          }"
        >
          <slot />
        </div>
      </main>
    </div>

    <nav v-flow class="am-dock" aria-label="Основная навигация">
      <button
        v-for="item in MENU"
        :key="item.name"
        type="button"
        :aria-current="item.name === active ? 'page' : undefined"
        @click="onPick(item.name, $event)"
      >
        <RailIcon :name="item.icon" />
        <span>{{ item.title }}</span>
      </button>
    </nav>
  </div>
</template>

<style scoped>
.am-shell {
  min-height: 100vh;
  min-height: 100dvh;
}

.am-body {
  display: flex;
  flex-direction: column;
  min-height: 100vh;
  min-height: 100dvh;
  min-width: 0;
}

/* Шапка держится сверху: при сетке в тысячу плиток вернуться к ней иначе долго.
   Поле сверху складывается с системным: край за вырезом дисплея. */
.am-top {
  position: sticky;
  top: 0;
  z-index: 5;
  display: flex;
  gap: 5px;
  align-items: center;
  background: var(--am-bg);
  padding: calc(max(env(safe-area-inset-top), var(--am-sys-top)) + 4px)
    calc(clamp(12px, 4vw, 20px) + var(--am-safe-right)) 4px
    calc(clamp(12px, 4vw, 20px) + var(--am-safe-left));
}

/* Граница шапки — перетекание вниз, а не линия: жёсткий край резал уезжающие плитки.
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
}

.am-top > * {
  position: relative;
  z-index: 1;
}

.am-top__back {
  display: inline-flex;
  gap: 4px;
  flex: none;
  align-items: center;
  justify-content: center;
  min-width: var(--am-touch);
  min-height: var(--am-touch);
  padding: 0 8px;
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  color: var(--am-dim);
  cursor: pointer;
  background: transparent;
  border: 1px solid transparent;
  border-radius: var(--am-r-s);
  transition:
    color var(--am-fast) var(--am-ease),
    background-color var(--am-fast) var(--am-ease),
    border-color var(--am-fast) var(--am-ease),
    box-shadow var(--am-mid) var(--am-ease);
}

.am-top__back:active,
.am-top__back:focus-visible {
  color: var(--am-text);
  background: var(--am-fill-2);
  border-color: rgb(var(--am-accent-rgb) / 0.45);
  box-shadow: var(--am-sh-ring);
}

.am-top__sign {
  display: grid;
  flex: none;
  place-items: center;
  width: 18px;
  height: 18px;
  color: var(--am-accent);
}

.am-top__arrow {
  width: 14px;
  height: 14px;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.am-top__title {
  overflow: hidden;
  min-width: 0;
  margin: 0;
  font-size: 18px;
  font-weight: 700;
  letter-spacing: -0.012em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.am-top__gap {
  flex: 1;
}

.am-top__icon {
  display: grid;
  flex: none;
  place-items: center;
  width: var(--am-touch);
  height: var(--am-touch);
  font: inherit;
  font-size: 18px;
  line-height: 1;
  color: var(--am-dim);
  cursor: pointer;
  background: none;
  border: 0;
  border-radius: var(--am-r-cap);
  transition: color var(--am-fast) var(--am-ease);
}

.am-top__icon:active,
.am-top__icon:focus-visible {
  color: var(--am-text);
}

.am-dock {
  position: fixed;
  z-index: 20;
  bottom: var(--am-modal-bottom);
  left: calc(8px + var(--am-safe-left));
  right: calc(8px + var(--am-safe-right));
  max-width: 480px;
  margin: auto;
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  padding: 4px;
  border: 1px solid var(--am-line);
  border-radius: 20px;
  background: var(--am-panel);
  background: color-mix(in srgb, var(--am-panel) 92%, transparent);
  backdrop-filter: blur(20px);
  box-shadow: 0 4px 20px rgb(0 0 0 / 22%);
}

.am-dock button {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  place-content: center;
  justify-items: center;
  gap: 2px;
  min-height: 50px;
  padding: 0;
  border: 0;
  border-radius: 16px;
  background: transparent;
  color: var(--am-dim);
  font-family: inherit;
  font-size: clamp(10px, 2.8vw, 12px);
  line-height: 1.2;
  font-weight: 600;
  transition:
    background var(--am-fast),
    color var(--am-fast);
}

.am-dock button span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 100%;
}

.am-dock button[aria-current],
.am-dock button:active {
  background: rgb(var(--am-accent-rgb) / 14%);
  color: var(--am-accent);
}

.am-dock :deep(.am-railicon) {
  width: 22px;
  height: 22px;
}

.am-view {
  display: flex;
  flex-direction: column;
  flex: 1;
  width: 100%;
  min-width: 0;
  padding: 12px calc(clamp(12px, 4vw, 20px) + var(--am-safe-right))
    calc(76px + var(--am-modal-bottom)) calc(clamp(12px, 4vw, 20px) + var(--am-safe-left));
}

/* Потолок ширины с центровкой: без него на широком окне строка текста тянулась бы метрами. */
.am-view__hold {
  min-width: 0;
  width: 100%;
  max-width: var(--am-page-max);
  margin: 0 auto;
  animation: am-rise var(--am-mid) var(--am-ease) both;
}

/* Ключ на имени экрана перезапускает am-rise на каждом переходе. На смене вкладок
   движение то же: вкладки стоят вровень, и сдвиг вбок сообщал бы о переходе, которого не было. */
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

/* Экран-кадр: держит высоту вида, а не растёт по содержимому — им пользуются настройки. */
.am-view__hold--fill {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-height: 0;
}

/* Внутрь содержимое приходит справа, наружу — слева. 18 пикселей — ровно боковое
   поле .am-view, сдвиг уходит в поле, а не за край окна. */
.am-view__hold--deep {
  animation-name: am-deep;
}

.am-view__hold--back {
  animation-name: am-back;
}

@keyframes am-deep {
  from {
    opacity: 0;
    transform: translate3d(18px, 0, 0);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

@keyframes am-back {
  from {
    opacity: 0;
    transform: translate3d(-18px, 0, 0);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

@media (max-width: 480px) {
  .am-top__word {
    display: none;
  }
}

/* Спокойное движение: системная просьба сильнее наших красот. */
@media (prefers-reduced-motion: reduce) {
  .am-view__hold {
    animation: none;
  }
}
</style>
