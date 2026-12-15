<script setup lang="ts">
// Окно обновления на приставке. Своего апдейтера у Tauri на Android нет: версию сверяем по
// выпускам GitHub, установку отдаёт система. Состояния «проверено» нет: спрашивает при открытии.

import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import { pushBackStop } from '../back-stop'
import { useScrollLock } from '../scroll-lock'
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

// Открытое окно замирает фон под собой.
useScrollLock(() => props.open)

/** Главная кнопка окна: на неё приходит фокус, иначе обход пульта посчитал бы окно пустым. */
const go = ref<HTMLButtonElement | null>(null)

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
// Шаг «Назад» ставится только на время окна: компонент всё время работы приложения.
let stopBack: (() => void) | null = null

watch(
  () => props.open,
  (open) => {
    if (open) {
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
    <Transition name="am-modal">
      <div v-if="open" class="am-modal" role="dialog" aria-modal="true" aria-label="Обновление">
        <!-- Клик мимо закрывает: окно не держит человека силой, обновление можно отложить. -->
        <div class="am-modal__veil" @click="onClose" />

        <div class="am-modal__box">
          <div class="am-modal__head">
            <h3 class="am-modal__title">
              {{ updateOffer ? `Обновление до ${updateOffer.version}` : 'Обновление' }}
            </h3>
            <button class="am-modal__x" type="button" aria-label="Закрыть" @click="onClose">
              ✕
            </button>
          </div>

          <div class="am-modal__body" tabindex="0">
            <p v-if="busy">Проверяем обновления…</p>

            <template v-else-if="updateOffer">
              <div v-if="updateOffer.notes" class="am-up__notes">
                <template v-for="(line, index) in updateNoteLines" :key="index">
                  <strong v-if="line.heading">{{ line.text }}</strong>
                  <span v-else>{{ line.text || '\u00a0' }}</span>
                </template>
              </div>
            </template>

            <p v-else>{{ said }}</p>
          </div>

          <div class="am-modal__foot">
            <p v-if="updateOffer && installNotice" class="am-up__warn" role="status">
              {{ installNotice }}
            </p>
            <div class="am-modal__actions">
              <button
                v-if="updateOffer"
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
    </Transition>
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
  padding: calc(var(--am-sys-top, 0px) + 8px) 12px calc(var(--am-sys-bottom, 0px) + 8px);
}

@supports (padding-top: max(0px, env(safe-area-inset-top))) {
  .am-modal {
    padding: var(--am-modal-top) calc(12px + env(safe-area-inset-right, 0px)) var(--am-modal-bottom)
      calc(12px + env(safe-area-inset-left, 0px));
  }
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
  min-width: 0;
  min-height: 0;
  width: 100%;
  max-width: 560px;
  max-height: 100%;
  max-height: min(640px, 100%);
  overflow: hidden;
  background: var(--am-panel-2);
  border: 1px solid var(--am-line);
  border-radius: var(--am-r-m);
  box-shadow: var(--am-sh-2);
  animation: am-modal-in var(--am-mid) var(--am-ease) both;
}

@keyframes am-modal-in {
  from {
    opacity: 0;
    transform: scale(0.985);
  }
  to {
    opacity: 1;
    transform: none;
  }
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
  font-size: 17px;
  font-weight: 700;
  color: var(--am-text);
}

.am-modal__x {
  display: grid;
  flex: none;
  place-items: center;
  width: 44px;
  height: 44px;
  font: inherit;
  font-size: 16px;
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

.am-modal__x:hover:where(:not(.am-lite *)) {
  color: var(--am-text);
  background: var(--am-hover);
  border-color: rgb(var(--am-accent-rgb) / 0.45);
}

/* min-height: 0 обязателен: в гибкой колонке блок по умолчанию не сжимается ниже
   содержимого, и overflow-y: auto такому блоку ничего не даёт. */
.am-modal__body {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-width: 0;
  gap: 11px;
  min-height: 0;
  padding: 16px 18px;
  overflow-y: auto;
  overscroll-behavior: contain;
  font-size: 13px;
  line-height: 1.6;
  color: var(--am-dim);
}

.am-modal__body p {
  margin: 0;
}

/* Описание выпуска — как его написали: переносы сохранены, шрифт ровный, без моноширинной сетки. */
.am-up__notes {
  min-width: 0;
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
</style>
