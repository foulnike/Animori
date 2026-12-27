<script setup lang="ts">
import { isTauri } from '@tauri-apps/api/core'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { Logger } from '@/utils/logger'
import { flushTierLists } from '../screens/tier-lists'

const appWindow = isTauri() ? getCurrentWindow() : null
const ready = ref(false)
const maximized = ref(false)
const sizeLabel = computed(() => (maximized.value ? 'Восстановить' : 'Развернуть'))
let resizeTimer: number | undefined

async function updateSize() {
  if (!appWindow) return
  try {
    maximized.value = await appWindow.isMaximized()
  } catch (error) {
    Logger('WARN', 'Не удалось определить состояние окна', error)
  }
}

function resized() {
  window.clearTimeout(resizeTimer)
  resizeTimer = window.setTimeout(updateSize, 80)
}

onMounted(async () => {
  if (!appWindow) return
  // До появления оболочки (включая первое знакомство) окно управляется штатной рамкой.
  window.addEventListener('resize', resized)
  try {
    if (await appWindow.isDecorated()) await appWindow.setDecorations(false)
    ready.value = true
    await updateSize()
  } catch (error) {
    Logger('WARN', 'Не удалось включить панорамную шапку', error)
  }
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', resized)
  window.clearTimeout(resizeTimer)
})

async function control(action: 'minimize' | 'toggleMaximize' | 'close') {
  if (!appWindow) return
  try {
    if (action === 'close') await flushTierLists()
    await appWindow[action]()
    if (action === 'toggleMaximize') await updateSize()
  } catch (error) {
    Logger('ERROR', 'Не удалось изменить состояние окна', error)
  }
}
</script>

<template>
  <div v-if="ready" class="am-caption" role="group" aria-label="Управление окном">
    <button type="button" aria-label="Свернуть" @click="control('minimize')">
      <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5h10" /></svg>
    </button>
    <button type="button" :aria-label="sizeLabel" @click="control('toggleMaximize')">
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <path v-if="maximized" d="M5.5 5.5v-3h8v8h-3 M2.5 5.5h8v8h-8z" />
        <path v-else d="M3.5 3.5h9v9h-9z" />
      </svg>
    </button>
    <button
      type="button"
      class="am-caption__close"
      aria-label="Закрыть окно"
      @click="control('close')"
    >
      <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3 3 10 10M13 3 3 13" /></svg>
    </button>
  </div>
</template>

<style scoped>
.am-caption {
  display: flex;
  align-self: stretch;
  align-items: center;
  color: var(--am-text);
}
.am-caption::before {
  content: '';
  width: 1px;
  height: 16px;
  background: color-mix(in srgb, currentColor 20%, transparent);
  margin-right: 5px;
}
.am-caption button {
  display: grid;
  place-items: center;
  width: 46px;
  height: 100%;
  padding: 0;
  background: transparent;
  color: inherit;
  border: none;
  border-radius: 0;
  cursor: default;
  outline-offset: -3px;
  transition: background-color var(--am-fast) var(--am-ease);
}
.am-caption svg {
  width: 16px;
  height: 16px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.15;
  opacity: 0.88;
}
.am-caption button:hover {
  background: color-mix(in srgb, currentColor 12%, transparent);
}
.am-caption .am-caption__close:hover {
  background: #c42b3b;
  color: white;
}
.am-caption button:active {
  opacity: 0.72;
}
</style>
