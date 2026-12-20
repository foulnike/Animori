<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import SettingsSheet from './SettingsSheet.vue'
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
}

/** Отдаёт файл системе. Ответ false означает не отказ, а первый шаг: права
 * установки из неизвестных источников у приложения ещё нет. */
function onInstall(): void {
  const offer = updateOffer.value
  if (offer === null || downloading.value) return

  away.value = !installUpdate(offer.url)
}

// Готовое предложение не переспрашивается: его уже показала проверка при старте.
watch(
  () => props.open,
  (open) => {
    if (open && updateOffer.value === null && !busy.value) void onCheck()
  },
  { immediate: true },
)

onBeforeUnmount(() => stopDownload?.())
</script>

<template>
  <SettingsSheet
    :open="open"
    :title="updateOffer ? `Обновление до ${updateOffer.version}` : 'Обновление'"
    @close="onClose"
  >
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
    <p v-if="updateOffer && installNotice" class="am-up__warn" role="status">
      {{ installNotice }}
    </p>
    <template #footer>
      <div class="am-modal__actions">
        <button v-if="updateOffer" class="am-btn am-btn--ghost" type="button" @click="onClose">
          {{ downloading ? 'Свернуть' : 'Позже' }}
        </button>
        <button
          v-if="updateOffer"
          class="am-btn am-btn--soft am-up__go"
          type="button"
          :aria-busy="downloading || undefined"
          :aria-disabled="downloading || undefined"
          @click="onInstall"
        >
          <span v-if="downloading" class="am-up__spinner" aria-hidden="true" />
          {{ downloading ? 'Скачивание…' : 'Установить' }}
        </button>
        <button v-else class="am-btn am-btn--soft am-up__go" type="button" @click="onClose">
          Понятно
        </button>
      </div>
    </template>
  </SettingsSheet>
</template>

<style scoped>
p {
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

.am-modal__actions {
  display: flex;
  flex-wrap: wrap;
  width: 100%;
  gap: 8px;
}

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
  .am-up__spinner {
    animation: none;
  }
}
</style>
