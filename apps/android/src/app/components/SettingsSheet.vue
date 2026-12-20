<script lang="ts">
// Порядок Teleport в DOM зависит от монтирования. Вложенная панель должна
// получать «Назад» и фокус поверх уже открытой независимо от места в шаблоне.
const layers = shallowReactive<symbol[]>([])
</script>

<script setup lang="ts">
import { computed, nextTick, ref, shallowReactive, watch } from 'vue'
import { pushBackStop } from '../back-stop'
import { useScrollLock } from '../scroll-lock'

const props = defineProps<{
  open: boolean
  title: string
  initialFocus?: string
  hideFooter?: boolean
}>()
const emit = defineEmits<{ close: [] }>()
const layer = Symbol('sheet')
const level = ref(0)
const topmost = computed(() => layers.at(-1) === layer)
const sheet = ref<HTMLElement | null>(null)
const body = ref<HTMLElement | null>(null)

useScrollLock(() => props.open)

function close(): void {
  if (topmost.value) emit('close')
}

function onKey(e: KeyboardEvent): void {
  if (e.key !== 'Escape' || !topmost.value || e.defaultPrevented) return
  e.preventDefault()
  e.stopPropagation()
  close()
}

watch(
  () => props.open,
  (open, _, cleanup) => {
    if (!open) return
    const previous = document.activeElement
    level.value = layers.push(layer)
    const stop = pushBackStop(() => {
      close()
      return true
    })
    document.addEventListener('keydown', onKey)

    // Автофокус на поле ввода поднял бы клавиатуру до первого касания.
    void nextTick(() => {
      if (!topmost.value) return
      const target = props.initialFocus
        ? sheet.value?.querySelector<HTMLElement>(props.initialFocus)
        : null
      if (target && !target.matches('input,textarea,[contenteditable]')) {
        target.focus({ preventScroll: true })
        target.scrollIntoView?.({ block: 'nearest' })
      } else {
        body.value?.focus({ preventScroll: true })
      }
    })

    cleanup(() => {
      stop()
      document.removeEventListener('keydown', onKey)
      const wasTop = topmost.value
      layers.splice(layers.indexOf(layer), 1)
      if (wasTop && previous instanceof HTMLElement && !previous.matches('input,textarea')) {
        void nextTick(() => {
          if (previous.isConnected && !previous.closest('[inert]'))
            previous.focus({ preventScroll: true })
        })
      }
    })
  },
  { immediate: true },
)
</script>

<template>
  <Teleport to="body">
    <Transition name="am-sheet" appear>
      <div v-if="open" class="am-sheet" :style="{ zIndex: 59 + level }" :inert="!topmost">
        <div class="am-sheet__veil" aria-hidden="true" @click="close" />
        <div ref="sheet" class="am-sheet__box" role="dialog" aria-modal="true" :aria-label="title">
          <header class="am-sheet__top">
            <h2 class="am-sheet__title">{{ title }}</h2>
            <slot name="tools" />
            <button type="button" class="am-sheet__close" aria-label="Закрыть" @click="close">
              <svg
                width="18"
                height="18"
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                stroke-width="1.7"
                stroke-linecap="round"
                aria-hidden="true"
              >
                <path d="M5 5l10 10M15 5 5 15" />
              </svg>
            </button>
          </header>
          <div ref="body" class="am-sheet__body" tabindex="-1">
            <slot />
          </div>
          <footer v-if="!hideFooter" class="am-sheet__foot">
            <slot name="footer">
              <button class="am-btn am-btn--soft am-btn--wide" type="button" @click="close">
                Готово
              </button>
            </slot>
          </footer>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.am-sheet {
  position: fixed;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: var(--am-sheet-insets);
}

.am-sheet__veil {
  position: absolute;
  inset: 0;
  background: var(--am-veil);
  animation: am-sheet-veil var(--am-mid) var(--am-ease) both;
}

.am-sheet__box {
  position: relative;
  display: flex;
  flex-direction: column;
  width: min(600px, 100%);
  min-width: 0;
  max-height: 100%;
  overflow: hidden;
  color: var(--am-text);
  background: var(--am-panel);
  border: 1px solid var(--am-line);
  border-radius: var(--am-r-l);
  box-shadow: var(--am-sh-2);
  animation: am-sheet-in var(--am-mid) var(--am-ease) both;
}

@keyframes am-sheet-veil {
  from {
    opacity: 0;
  }
}
@keyframes am-sheet-in {
  from {
    opacity: 0;
    transform: translateY(24px);
  }
}

.am-sheet__top {
  display: flex;
  flex: none;
  gap: 4px;
  align-items: center;
  padding: 4px 6px 4px 14px;
  border-bottom: 1px solid var(--am-line-soft);
}

.am-sheet__title {
  display: -webkit-box;
  flex: 1;
  min-width: 0;
  margin: 0;
  overflow: hidden;
  font: 700 19px/1.2 var(--am-heading-font);
  overflow-wrap: anywhere;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.am-sheet__close {
  display: grid;
  flex: none;
  place-items: center;
  width: var(--am-touch);
  height: var(--am-touch);
  padding: 0;
  color: var(--am-dim);
  background: none;
  border: 0;
  border-radius: var(--am-r-cap);
}

.am-sheet__close:active {
  color: var(--am-text);
  background: var(--am-fill-2);
}

.am-sheet__body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-height: 0;
  padding: 12px 14px 16px;
  overflow-y: auto;
  overscroll-behavior: contain;
  overflow-wrap: anywhere;
  scroll-padding-block: 12px;
  outline: none;
}

.am-sheet__body > :deep(*) {
  flex-shrink: 0;
  min-width: 0;
}

.am-sheet__body :deep(.am-panel > .am-h3:first-child) {
  display: none;
}

.am-sheet__foot {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  padding: 10px 14px;
  border-top: 1px solid var(--am-line-soft);
}

.am-sheet__foot :deep(.am-btn) {
  min-height: var(--am-touch);
}

@media (max-height: 440px) {
  .am-sheet__top {
    padding-block: 0;
  }
  .am-sheet__title {
    -webkit-line-clamp: 1;
  }
  .am-sheet__body {
    padding-block: 8px;
  }
  .am-sheet__foot {
    padding-block: 5px;
  }
}
</style>
