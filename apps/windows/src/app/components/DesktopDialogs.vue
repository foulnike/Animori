<script setup lang="ts">
import { Channel, invoke, isTauri } from '@tauri-apps/api/core'
import { computed, onMounted, ref, shallowRef } from 'vue'

import { Bridge } from '@/bridge'
import { Logger } from '@/utils/logger'

import { answerExternalLink, externalPrompt } from '../external-link'
import ActionDialog from './ActionDialog.vue'

interface UpdateOffer {
  version: string
  notes: string | null
}

type Downloading = { state: 'downloading'; received: number; total: number | null }
type UpdateProgress = Downloading | { state: 'preparing' }
type Phase = 'offer' | 'connecting' | UpdateProgress['state'] | 'failed'

const RELEASES_URL = 'https://github.com/foulnike/Animori/releases'
const DEFERRED_KEY = 'am_desktop_update_deferred'
const offer = shallowRef<UpdateOffer | null>(null)
const phase = ref<Phase>('offer')
const download = shallowRef<Downloading | null>(null)

const busy = computed(
  () =>
    phase.value === 'connecting' || phase.value === 'downloading' || phase.value === 'preparing',
)
const percentage = computed(() => {
  const current = download.value
  if (!current?.total) return undefined
  return Math.min(100, Math.floor((current.received / current.total) * 100))
})
const installLabel = computed(() => {
  switch (phase.value) {
    case 'connecting':
    case 'downloading':
      return 'Скачиваем…'
    case 'preparing':
      return 'Устанавливаем…'
    case 'failed':
      return 'Повторить'
    default:
      return 'Установить'
  }
})

const notes = computed(() =>
  (offer.value?.notes?.trim() ?? '').split(/\r?\n/).map((text) => {
    const heading = /^#{1,6}[ \t]+(.+)$/.exec(text)
    return { heading: heading !== null, text: heading?.[1] ?? text.replace(/^[-*][ \t]+/, '• ') }
  }),
)
const hasNotes = computed(() => !!offer.value?.notes?.trim())

function isDeferred(version: string): boolean {
  try {
    return sessionStorage.getItem(DEFERRED_KEY) === version
  } catch {
    return false
  }
}

async function checkUpdate(): Promise<void> {
  if (!isTauri()) return
  try {
    const available = await invoke<UpdateOffer | null>('animori_check_update')
    if (available && !isDeferred(available.version)) offer.value = available
  } catch (error) {
    Logger('WARN', 'Проверка обновлений не удалась', error)
  }
}

function deferUpdate(): void {
  if (busy.value || !offer.value) return
  const { version } = offer.value
  offer.value = null
  try {
    sessionStorage.setItem(DEFERRED_KEY, version)
  } catch {
    // Само окно уже закрыто, даже если хранилище недоступно.
  }
}

async function installUpdate(): Promise<void> {
  if (!offer.value || busy.value) return
  const { version } = offer.value
  phase.value = 'connecting'
  const progress = new Channel<UpdateProgress>()
  progress.onmessage = (event) => {
    download.value = event.state === 'downloading' ? event : null
    phase.value = event.state
  }
  try {
    await invoke('animori_install_update', { version, progress })
  } catch (error) {
    download.value = null
    phase.value = 'failed'
    Logger('ERROR', `Установка обновления ${version} не удалась`, error)
  } finally {
    progress.onmessage = () => {}
  }
}

function openReleases(): void {
  void Bridge.shell.openExternal(RELEASES_URL).catch((error) => {
    Logger('WARN', 'Страница выпусков не открылась', error)
  })
}

onMounted(() => void checkUpdate())
</script>

<template>
  <ActionDialog
    :open="!!externalPrompt"
    title="Открыть сторонний сайт?"
    compact
    @close="answerExternalLink(false)"
  >
    <template #summary>
      <p class="am-desktop-dialog__summary">Адрес внешнего сайта</p>
    </template>
    <p class="am-desktop-dialog__domain">
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="1.7"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="9" />
        <ellipse cx="12" cy="12" rx="4" ry="9" />
        <path d="M3 12h18" />
      </svg>
      <span>{{ externalPrompt?.origin }}</span>
    </p>
    <template #actions>
      <button
        class="am-btn am-desktop-dialog__button"
        type="button"
        data-initial-focus
        @click="answerExternalLink(false)"
      >
        Отмена
      </button>
      <button
        class="am-btn am-desktop-dialog__button is-primary"
        type="button"
        @click="answerExternalLink(true)"
      >
        Открыть
      </button>
    </template>
  </ActionDialog>

  <ActionDialog :open="!!offer && !externalPrompt" title="Обновление AniMori" @close="deferUpdate">
    <template #summary>
      <p class="am-desktop-dialog__summary is-version">{{ offer?.version }}</p>
    </template>

    <section
      v-if="hasNotes"
      class="am-desktop-dialog__notes"
      aria-labelledby="am-desktop-update-notes"
    >
      <h3 id="am-desktop-update-notes">Что нового</h3>
      <div class="am-desktop-dialog__changelog" tabindex="0">
        <template v-for="(line, index) in notes" :key="index">
          <h4 v-if="line.heading">{{ line.text }}</h4>
          <p v-else-if="line.text">{{ line.text }}</p>
        </template>
      </div>
    </section>

    <div v-if="busy" class="am-desktop-dialog__download">
      <div class="am-desktop-dialog__download-label">
        <span role="status">{{
          phase === 'preparing' ? 'Подготовка к установке' : 'Скачивание обновления'
        }}</span>
        <span v-if="phase === 'downloading' && percentage !== undefined">{{ percentage }}%</span>
      </div>
      <progress
        v-if="phase === 'downloading'"
        :value.attr="percentage"
        max="100"
        aria-label="Скачивание обновления"
      />
    </div>

    <div v-if="phase === 'failed'" class="am-desktop-dialog__error">
      <p role="alert">Не удалось установить обновление.</p>
      <button type="button" class="am-desktop-dialog__releases" @click="openReleases">
        Страница выпусков
      </button>
    </div>

    <template #actions>
      <button
        class="am-btn am-desktop-dialog__button"
        type="button"
        :disabled="busy"
        @click="deferUpdate"
      >
        Позже
      </button>
      <button
        class="am-btn am-desktop-dialog__button is-primary"
        type="button"
        :disabled="busy"
        @click="installUpdate"
      >
        <span v-if="busy" class="am-desktop-dialog__spinner" aria-hidden="true" />
        {{ installLabel }}
      </button>
    </template>
  </ActionDialog>
</template>

<style scoped>
.am-desktop-dialog__summary {
  margin: 5px 0 0;
  color: var(--am-dim);
}

.am-desktop-dialog__summary.is-version {
  color: var(--am-accent);
  font-weight: 650;
  font-variant-numeric: tabular-nums;
}

.am-desktop-dialog__domain,
.am-desktop-dialog__notes {
  min-width: 0;
  border: 1px solid var(--am-line);
  border-radius: var(--am-r-m);
  background: var(--am-bg-2);
}

.am-desktop-dialog__domain {
  display: flex;
  align-items: center;
  gap: 9px;
  margin: 0;
  padding: 11px 13px;
  font:
    500 15px / 1.4 ui-monospace,
    monospace;
  overflow-wrap: anywhere;
}

.am-desktop-dialog__domain svg {
  width: 15px;
  height: 15px;
  flex: none;
  color: var(--am-dim);
}

.am-desktop-dialog__notes {
  display: grid;
  gap: 7px;
  padding: 13px 10px 13px 14px;
}

.am-desktop-dialog__notes h3,
.am-desktop-dialog__changelog h4 {
  margin: 0;
  font-size: 13px;
  font-weight: 650;
}

.am-desktop-dialog__changelog {
  max-height: min(28vh, 176px);
  overflow: auto;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;
  scrollbar-width: thin;
  padding-inline-end: 8px;
  color: var(--am-dim);
  font-size: 13px;
  overflow-wrap: anywhere;
}

.am-desktop-dialog__changelog h4:not(:first-child) {
  margin-top: 10px;
}

.am-desktop-dialog__changelog p {
  margin: 3px 0;
}

.am-desktop-dialog__button {
  min-width: 86px;
  min-height: 38px;
  border-radius: var(--am-r-s);
}

.am-desktop-dialog__button.is-primary {
  border-color: transparent;
  background: var(--am-accent);
  color: var(--am-on-accent);
}

.am-desktop-dialog__button.is-primary:hover:enabled {
  background: color-mix(in srgb, var(--am-accent) 86%, var(--am-on-accent));
}

.am-desktop-dialog__button.is-primary:disabled {
  opacity: 0.76;
}

.am-desktop-dialog__download {
  display: grid;
  gap: 7px;
}

.am-desktop-dialog__download-label {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 4px 8px;
  color: var(--am-dim);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.am-desktop-dialog__download progress {
  width: 100%;
  height: 5px;
  border: 0;
  border-radius: var(--am-r-cap);
  overflow: hidden;
  accent-color: var(--am-accent);
}

.am-desktop-dialog__spinner {
  width: 12px;
  height: 12px;
  border: 2px solid currentColor;
  border-inline-end-color: transparent;
  border-radius: 50%;
  animation: am-desktop-dialog-spin 0.75s linear infinite;
}

.am-desktop-dialog__error {
  display: grid;
  justify-items: start;
  gap: 3px;
  color: var(--am-bad);
}

.am-desktop-dialog__error p {
  margin: 0;
}

.am-desktop-dialog__releases {
  padding: 0;
  border: 0;
  background: none;
  color: var(--am-accent);
  font: inherit;
  text-decoration: underline;
  cursor: pointer;
}

@keyframes am-desktop-dialog-spin {
  to {
    transform: rotate(1turn);
  }
}

@media (prefers-reduced-motion: reduce) {
  .am-desktop-dialog__spinner {
    animation: none;
  }
}
</style>
