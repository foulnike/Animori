<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import { Logger } from '@/utils/logger'

import ActionDialog from '../components/ActionDialog.vue'
import TileMark from '../components/TileMark.vue'
import { saveReportFile } from '../save-file'
import { formatReportDate } from './report-heading'
import {
  makeTierReport,
  tierReportFilename,
  tierReportMarkup,
  tierReportRankColors,
  type TierReport,
  type TierReportFormat,
} from './tier-report'

const props = defineProps<{ report: TierReport }>()
const emit = defineEmits<{ close: [] }>()
const formats: readonly TierReportFormat[] = ['png', 'pdf', 'html']
const format = ref<TierReportFormat>('png')
const nickname = ref('')
const saving = ref(false)
const error = ref('')
const saved = ref('')
const previewElement = ref<HTMLDivElement | null>(null)
const date = formatReportDate()
const report = computed(() => ({ ...props.report, date, nickname: nickname.value.trim() }))
const preview = computed(() => tierReportMarkup(report.value))

watch(
  [previewElement, report],
  ([element, report]) => {
    const ranks = element?.querySelectorAll<HTMLElement>('.tier-report__rank')
    if (!ranks) return
    // The WebView allows CSSOM property changes, but blocks a new inline stylesheet.
    report.rows.forEach((row, index) => {
      const rank = ranks[index]
      if (!rank) return
      const { accent, shade, label, caption } = tierReportRankColors(row)
      rank.style.backgroundColor = shade
      rank.style.borderInlineStartColor = accent
      rank.style.color = label
      rank.style.setProperty('--tier-report-rank-caption', caption)
    })
  },
  { flush: 'post' },
)

watch([format, nickname], () => {
  error.value = ''
  saved.value = ''
})

function close(): void {
  if (!saving.value) emit('close')
}

async function save(): Promise<void> {
  if (saving.value) return
  const type = format.value
  const snapshot = report.value
  saving.value = true
  error.value = ''
  saved.value = ''
  try {
    const { file, missing } = await makeTierReport(snapshot, type)
    if (await saveReportFile(tierReportFilename(snapshot.title, type), file, true)) {
      saved.value = missing
        ? `Файл сохранён. Не удалось загрузить часть изображений (${missing}).`
        : 'Файл сохранён.'
    }
  } catch (reason) {
    Logger('WARN', 'Не удалось сохранить тир-лист', reason)
    error.value =
      typeof reason === 'string'
        ? reason
        : reason instanceof Error
          ? reason.message
          : 'Не удалось сохранить тир-лист.'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <ActionDialog open wide title="Экспорт тир-листа" @close="close">
    <div class="am-tier-export">
      <div class="am-tier-export__options">
        <fieldset :disabled="saving">
          <legend>Формат файла</legend>
          <div class="am-tier-export__formats">
            <label v-for="choice in formats" :key="choice">
              <input v-model="format" type="radio" name="tier-export-format" :value="choice" />
              {{ choice.toUpperCase() }}
            </label>
          </div>
        </fieldset>
        <label class="am-tier-export__name">
          Никнейм <span>Необязательно</span>
          <input
            v-model="nickname"
            class="am-input"
            type="text"
            maxlength="60"
            autocomplete="off"
            :disabled="saving"
          />
        </label>
      </div>
      <div
        ref="previewElement"
        class="am-tier-export__preview"
        aria-label="Предпросмотр"
        tabindex="0"
        v-html="preview"
      />
      <p v-if="error" class="am-tier-export__error" role="alert">{{ error }}</p>
      <p v-else-if="saved" class="am-tier-export__status" role="status">{{ saved }}</p>
    </div>
    <template #actions>
      <button type="button" class="am-btn am-btn--ghost" :disabled="saving" @click="close">
        Закрыть
      </button>
      <button
        type="button"
        class="am-btn am-btn--soft am-tier-export__save"
        :disabled="saving"
        :aria-busy="saving"
        @click="save"
      >
        <span v-if="saving" class="am-tier-export__spinner" aria-hidden="true" />
        <TileMark v-else name="download" />
        {{ saving ? 'Готовим файл…' : 'Сохранить ' + format.toUpperCase() }}
      </button>
    </template>
  </ActionDialog>
</template>

<style src="./report-heading.css"></style>
<style src="./tier-report.css"></style>

<style scoped>
.am-tier-export {
  display: grid;
  gap: 12px;
}

.am-tier-export__options {
  display: flex;
  flex-wrap: wrap;
  align-items: end;
  gap: 12px 20px;
}

.am-tier-export__name {
  display: grid;
  grid-template-columns: auto 1fr;
  align-items: baseline;
  flex: 1 1 200px;
  min-width: 0;
  gap: 5px 8px;
  color: var(--am-dim);
}

.am-tier-export__name span {
  font-size: 0.85em;
}

.am-tier-export__name input {
  grid-column: 1 / -1;
  width: 100%;
  min-width: 0;
  min-height: 34px;
  border-radius: 6px;
}

.am-tier-export__formats,
.am-tier-export__save {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.am-tier-export fieldset {
  min-width: 0;
  padding: 0;
  margin: 0;
  border: 0;
}

.am-tier-export legend {
  margin-bottom: 5px;
  padding: 0;
  color: var(--am-dim);
}

.am-tier-export__formats label {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  border: 1px solid var(--am-line);
  border-radius: 6px;
  background: var(--am-fill-1);
}

.am-tier-export__formats label:has(input:checked) {
  border-color: var(--am-accent);
}

.am-tier-export input {
  accent-color: var(--am-accent);
}

.am-tier-export__preview {
  max-height: min(52vh, 560px);
  overflow: auto;
  border: 1px solid var(--am-line);
  border-radius: 6px;
}

.am-tier-export__error,
.am-tier-export__status {
  margin: 0;
}

.am-tier-export__error {
  color: var(--am-bad);
}
.am-tier-export__status {
  color: var(--am-dim);
}

.am-tier-export__spinner {
  width: 14px;
  height: 14px;
  border: 2px solid currentcolor;
  border-inline-end-color: transparent;
  border-radius: 50%;
  animation: am-tier-export-spin 0.8s linear infinite;
}

@keyframes am-tier-export-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .am-tier-export__spinner {
    animation: none;
  }
}
</style>
