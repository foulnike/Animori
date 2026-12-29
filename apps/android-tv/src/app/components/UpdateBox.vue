<script setup lang="ts">
import DialogMotion from '../../../../../packages/discovery/DialogMotion.vue'
// Окно обновления на приставке. Своего апдейтера у Tauri на Android нет: версию сверяем по
// выпускам GitHub, установку отдаёт система. Состояния «проверено» нет: спрашивает при открытии.

import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import { pushBackStop } from '../back-stop'
import {
  checkUpdate,
  installUpdate,
  updateDownload,
  updateNoteLines,
  updateOffer,
  watchUpdateDownload,
} from '../update'

const props = defineProps<{
  /** Открыто ли окно. */
  open: boolean
}>()

const emit = defineEmits<{ close: [] }>()

/** Главная кнопка окна: на неё приходит фокус, иначе обход пульта посчитал бы окно пустым. */
const go = ref<HTMLButtonElement | null>(null)
const later = ref<HTMLButtonElement | null>(null)
const closeButton = ref<HTMLButtonElement | null>(null)
const scrollUp = ref<HTMLButtonElement | null>(null)
const scrollDown = ref<HTMLButtonElement | null>(null)
const body = ref<HTMLElement | null>(null)
const notesPanel = ref<HTMLElement | null>(null)
const scroll = ref({ top: 0, height: 0, total: 0 })
const scrollEnd = computed(() => Math.max(0, scroll.value.total - scroll.value.height))
const canScrollUp = computed(() => scroll.value.top > 1)
const canScrollDown = computed(() => scroll.value.top < scrollEnd.value - 1)
const thumbHeight = computed(() =>
  scroll.value.total ? scroll.value.height / scroll.value.total : 1,
)
const thumbTop = computed(() =>
  scrollEnd.value ? (scroll.value.top / scrollEnd.value) * (1 - thumbHeight.value) : 0,
)

function measureScroll(): void {
  const el = body.value
  if (el) scroll.value = { top: el.scrollTop, height: el.clientHeight, total: el.scrollHeight }
}

watch(
  [body, notesPanel],
  ([el, notes], _, onCleanup) => {
    if (!el) return
    measureScroll()
    if (typeof ResizeObserver === 'function') {
      const observer = new ResizeObserver(measureScroll)
      observer.observe(el)
      if (notes) observer.observe(notes)
      onCleanup(() => observer.disconnect())
    } else {
      window.addEventListener('resize', measureScroll)
      onCleanup(() => window.removeEventListener('resize', measureScroll))
    }
  },
  { flush: 'post' },
)

function scrollNotes(direction: -1 | 1): boolean {
  const el = body.value
  measureScroll()
  if (!el || !(direction < 0 ? canScrollUp.value : canScrollDown.value)) return false
  el.scrollTop += direction * Math.max(48, Math.round(el.clientHeight * 0.75))
  measureScroll()
  return true
}

function handleScrollKey(event: KeyboardEvent): void {
  if (event.altKey || event.ctrlKey || event.metaKey) return
  let target: HTMLButtonElement | null = null
  switch (event.key) {
    case 'ArrowUp':
      if (!scrollNotes(-1)) target = closeButton.value
      break
    case 'ArrowDown':
      if (!scrollNotes(1)) target = go.value
      break
    case 'ArrowLeft':
      target = later.value
      break
    case 'ArrowRight':
      target = go.value
      break
    default:
      return
  }
  event.preventDefault()
  event.stopPropagation()
  target?.focus({ preventScroll: true })
}

function handleActionKey(event: KeyboardEvent): void {
  if (event.altKey || event.ctrlKey || event.metaKey) return
  // На краях ряда не передаём повтор стрелки навигации WebView.
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault()
    event.stopPropagation()
    const target = event.key === 'ArrowLeft' ? (later.value ?? go.value) : go.value
    target?.focus({ preventScroll: true })
    return
  }
  if (event.key !== 'ArrowUp') return
  measureScroll()
  if (scrollEnd.value <= 1) return
  const target = canScrollDown.value ? scrollDown.value : scrollUp.value
  if (!target) return
  event.preventDefault()
  event.stopPropagation()
  target.focus({ preventScroll: true })
}

/** Идёт ли вопрос к GitHub. */
const busy = ref(false)

/** Слово окна, когда предложить нечего: последняя версия или неудача. */
const said = ref('')

/** Оболочка увела человека в настройки Android за правом установки: скачивания не было. */
const away = ref(false)
const downloading = computed(() => updateDownload.value === 'downloading')
const installNotice = computed(() => {
  if (away.value)
    return 'Для повторной установки AniMori требуется разрешение на установку приложений.'
  if (updateDownload.value === 'failed')
    return 'Не удалось подготовить обновление. Подготовку можно повторить.'
  return ''
})
let stopDownload: (() => void) | undefined

onMounted(() => {
  stopDownload = watchUpdateDownload()
})

function onClose(): void {
  emit('close')
}

/** Вопрос к GitHub. Неудача здесь не поломка: обновление просто не находится,
 * и окно говорит это словами, а не молча закрывается. */
async function onCheck(): Promise<void> {
  busy.value = true
  said.value = ''
  away.value = false

  try {
    updateOffer.value = await checkUpdate()
    if (updateOffer.value === null) said.value = 'Установлена последняя версия.'
  } catch {
    updateOffer.value = null
    said.value = 'Не удалось проверить обновления. Проверку можно повторить позже.'
  } finally {
    busy.value = false
  }

  // Кнопка появляется вместе с ответом: до ответа фокусу некуда приходить.
  void nextTick(() => go.value?.focus())
}

/** Отдаёт файл системе. Ответ false означает не отказ, а первый шаг: права
 * установки из неизвестных источников у приложения ещё нет. */
function onInstall(): void {
  const offer = updateOffer.value
  if (offer === null || downloading.value) return

  away.value = !installUpdate(offer.url)
}

// Готовое предложение не переспрашивается: его уже показала проверка при старте.
// Шаг «Назад» ставится только на время окна: компонент живёт всё время работы приложения.
let stopBack: (() => void) | null = null
let opener: HTMLElement | null = null

watch(
  () => props.open,
  (open) => {
    if (open) {
      const active = document.activeElement
      opener = active instanceof HTMLElement && active !== document.body ? active : null
      if (stopBack === null) {
        stopBack = pushBackStop(function () {
          onClose()
          return true
        })
      }

      if (updateOffer.value === null) void onCheck()
      else void nextTick(() => go.value?.focus())
      return
    }

    if (stopBack !== null) {
      stopBack()
      stopBack = null
    }
    const target = opener
    opener = null
    if (target)
      void nextTick(() => {
        if (!props.open && target.isConnected) target.focus({ preventScroll: true })
      })
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  stopDownload?.()
  stopBack?.()
  stopBack = null
})
</script>

<template>
  <Teleport to="body">
    <DialogMotion>
      <div v-if="open" class="am-modal" role="dialog" aria-modal="true" aria-label="Обновление">
        <!-- Клик мимо закрывает: окно не держит человека силой, обновление можно отложить. -->
        <div class="am-modal__veil" @click="onClose" />

        <div class="am-modal__box am-dialog-panel">
          <div class="am-modal__head">
            <h3 class="am-modal__title">
              {{ updateOffer ? `Обновление до ${updateOffer.version}` : 'Обновление' }}
            </h3>
            <button
              ref="closeButton"
              class="am-dialog-close"
              type="button"
              aria-label="Закрыть"
              data-am-last
              @click="onClose"
            ></button>
          </div>

          <div class="am-modal__reading">
            <div
              id="am-tv-update-notes"
              ref="body"
              class="am-modal__body"
              role="region"
              aria-label="Список изменений"
              @scroll.passive="measureScroll"
            >
              <p v-if="busy">Проверяем обновления…</p>
              <div v-else-if="updateOffer?.notes" ref="notesPanel" class="am-up__notes">
                <template v-for="(line, index) in updateNoteLines" :key="index">
                  <strong v-if="line.heading">{{ line.text }}</strong>
                  <span v-else>{{ line.text || '\u00a0' }}</span>
                </template>
              </div>
              <p v-else-if="!updateOffer">{{ said }}</p>
            </div>
            <div
              v-if="updateOffer?.notes"
              v-show="scrollEnd > 1"
              class="am-up__scroll"
              role="group"
              aria-label="Прокрутка списка изменений"
              @keydown="handleScrollKey"
            >
              <button
                ref="scrollUp"
                class="am-up__arrow"
                type="button"
                aria-label="Прокрутить вверх"
                aria-controls="am-tv-update-notes"
                :aria-disabled="!canScrollUp"
                @click="scrollNotes(-1)"
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  aria-hidden="true"
                >
                  <path d="m6 15 6-6 6 6" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
              </button>
              <span class="am-up__track" aria-hidden="true">
                <span :style="{ height: `${thumbHeight * 100}%`, top: `${thumbTop * 100}%` }" />
              </span>
              <button
                ref="scrollDown"
                class="am-up__arrow"
                type="button"
                aria-label="Прокрутить вниз"
                aria-controls="am-tv-update-notes"
                :aria-disabled="!canScrollDown"
                @click="scrollNotes(1)"
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  aria-hidden="true"
                >
                  <path d="m6 9 6 6 6-6" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
              </button>
            </div>
          </div>

          <div class="am-modal__foot">
            <p v-if="updateOffer && installNotice" class="am-up__warn" role="status">
              {{ installNotice }}
            </p>
            <div class="am-modal__actions" @keydown="handleActionKey">
              <button
                v-if="updateOffer"
                ref="later"
                class="am-btn am-btn--ghost"
                type="button"
                @click="onClose"
              >
                {{ downloading ? 'Свернуть' : 'Позже' }}
              </button>
              <button
                v-if="updateOffer"
                ref="go"
                class="am-btn am-btn--soft am-up__go"
                type="button"
                :aria-busy="downloading || undefined"
                :aria-disabled="downloading || undefined"
                @click="onInstall"
              >
                <span v-if="downloading" class="am-up__spinner" aria-hidden="true" />
                {{ downloading ? 'Скачивание…' : 'Установить' }}
              </button>
              <button
                v-else
                ref="go"
                class="am-btn am-btn--soft am-up__go"
                type="button"
                @click="onClose"
              >
                Понятно
              </button>
            </div>
          </div>
        </div>
      </div>
    </DialogMotion>
  </Teleport>
</template>

<style scoped>
/* Окно на весь экран: подложка обязана перекрыть всё, иначе клик мимо уходит в панель под ней. */
.am-modal {
  position: fixed;
  inset: 0;
  z-index: 62;
  display: grid;
  grid-template: minmax(0, 1fr) / minmax(0, 1fr);
  place-items: center;
  padding: 24px;
}

/* Подложка красится темой, а не чёрным литералом: на светлой теме чёрная вуаль читалась провалом в экране. */
.am-modal__veil {
  position: absolute;
  inset: 0;
  background: color-mix(in srgb, var(--am-bg) 76%, transparent);
  backdrop-filter: blur(var(--am-blur-strong));
}

.am-modal__box {
  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 640px;
  max-height: 100%;
  max-height: min(640px, 100%);
  min-height: 0;
  overflow: hidden;
  background: var(--am-panel-2);
  border: 1px solid var(--am-line);
  border-radius: var(--am-r-m);
  box-shadow: var(--am-sh-2);
}

.am-modal__head {
  display: flex;
  flex: none;
  gap: 12px;
  align-items: center;
  padding: 15px 15px 13px 18px;
  border-bottom: 1px solid var(--am-line-soft);
}

.am-modal__title {
  flex: 1 1 auto;
  min-width: 0;
  margin: 0;
  font-size: 15px;
  font-weight: 700;
  color: var(--am-text);
}

.am-modal__reading {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  grid-template-rows: minmax(0, 1fr);
  flex: 1 1 auto;
  min-height: 0;
}

.am-modal__body {
  padding: 16px 18px;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: none;
  font-size: 13px;
  line-height: 1.6;
  color: var(--am-dim);
}

.am-modal__body::-webkit-scrollbar {
  display: none;
}

.am-up__scroll {
  display: grid;
  grid-template-rows: auto minmax(4px, 1fr) auto;
  justify-items: center;
  gap: 7px;
  padding: 16px 18px 16px 0;
}

.am-up__scroll svg {
  width: 20px;
  height: 20px;
}

.am-up__scroll button[aria-disabled='true'] {
  opacity: 0.45;
}

.am-up__track {
  position: relative;
  width: 4px;
  background: var(--am-line);
  border-radius: 999px;
}

.am-up__track > span {
  position: absolute;
  inset-inline: 0;
  background: var(--am-accent);
  border-radius: inherit;
}

.am-modal__body p {
  margin: 0;
}

/* Описание выпуска — как его написали: переносы сохранены, шрифт ровный, без моноширинной сетки. */
.am-up__notes {
  padding: 11px 13px;
  color: var(--am-dim);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  word-break: break-word;
  background: var(--am-fill-1);
  border: 1px solid var(--am-line-soft);
  border-radius: var(--am-r-m);
}

.am-up__notes > strong,
.am-up__notes > span {
  display: block;
}

.am-up__notes > strong {
  color: var(--am-text);
}

.am-up__warn {
  margin: 0;
  padding: 11px 13px;
  font-size: 13px;
  background: color-mix(in srgb, var(--am-warn) 10%, transparent);
  border: 1px solid color-mix(in srgb, var(--am-warn) 42%, transparent);
  border-radius: var(--am-r-m);
}

/* Кнопки стоят внизу рамки, а не в теле: прокручивается только текст выпуска. */
.am-modal__foot {
  display: grid;
  flex: none;
  gap: 10px;
  padding: 13px 18px 16px;
  border-top: 1px solid var(--am-line-soft);
}

.am-modal__actions {
  display: flex;
  gap: 10px;
}

/* Главная кнопка тянется: на пульте попасть в широкую цель легче, чем в узкую. */
.am-up__go {
  flex: 1 1 auto;
}

.am-up__go[aria-busy='true'] {
  cursor: progress;
}

.am-up__spinner {
  flex: none;
  width: 15px;
  height: 15px;
  border: 2px solid currentcolor;
  border-right-color: transparent;
  border-radius: 50%;
  animation: am-up-spin 0.8s linear infinite;
}

@keyframes am-up-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .am-modal__box,
  .am-up__spinner {
    animation: none;
  }
}
.am-up__arrow {
  display: grid;
  flex: none;
  place-items: center;
  width: 30px;
  height: 30px;
  font: inherit;
  font-size: 13px;
  line-height: 1;
  color: var(--am-dim);
  cursor: pointer;
  background: var(--am-fill-1);
  border: 1px solid var(--am-line-soft);
  border-radius: var(--am-r-cap);
  transition:
    color var(--am-fast) var(--am-ease),
    background-color var(--am-fast) var(--am-ease),
    border-color var(--am-fast) var(--am-ease);
}
.am-up__arrow:hover:where(:not(.am-lite *)) {
  color: var(--am-text);
  background: var(--am-hover);
  border-color: rgb(var(--am-accent-rgb) / 0.45);
}
.am-up__scroll .am-up__arrow {
  width: 42px;
  height: 42px;
}
</style>
