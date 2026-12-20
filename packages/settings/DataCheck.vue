<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import { updateDatasetNamesInBackground } from '@/core/dataset-names'
import { checkKodikIndex } from '@/core/kodik-index'

const props = defineProps<{ source: 'names' | 'kodik' }>()
const emit = defineEmits<{ checked: [] }>()
const busy = ref(false)
const note = ref('')
const error = ref(false)
const label =
  props.source === 'names'
    ? 'Проверить обновление датасета названий'
    : 'Проверить обновление индекса Kodik'
let timer: ReturnType<typeof setTimeout> | undefined
let closed = false
onBeforeUnmount(() => {
  closed = true
  clearTimeout(timer)
})

async function check() {
  if (busy.value) return
  clearTimeout(timer)
  busy.value = true
  error.value = false
  note.value = 'Проверяем…'
  try {
    const result = await (props.source === 'names'
      ? updateDatasetNamesInBackground(true)
      : checkKodikIndex())
    if (closed) return
    error.value = result === 'failed'
    note.value = error.value
      ? 'Не удалось проверить обновление'
      : result === 'updated'
        ? 'Обновлено'
        : 'Обновлений нет'
    emit('checked')
  } finally {
    busy.value = false
    if (!closed)
      timer = setTimeout(() => {
        note.value = ''
      }, 5000)
  }
}
</script>

<template>
  <span class="data-check">
    <span>
      <slot />
      <span class="data-check__note" :class="{ failed: error }" role="status">{{ note }}</span>
    </span>
    <button
      class="am-btn data-check__btn"
      type="button"
      :aria-label="label"
      :title="label"
      :aria-busy="busy"
      :aria-disabled="busy"
      @click="check"
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="1.7"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d="M20 5v5h-5M4 19v-5h5M20 10a8.3 8.3 0 0 0-15-3M4 14a8.3 8.3 0 0 0 15 3" />
      </svg>
    </button>
  </span>
</template>

<style scoped>
.data-check {
  display: inline-flex;
  gap: 10px;
  align-items: center;
  vertical-align: middle;
}
.data-check .data-check__btn {
  flex: none;
  display: grid;
  place-items: center;
  min-width: 40px;
  min-height: 40px;
  padding: 0 10px;
  border-radius: var(--am-r-s, 6px);
}
.data-check__btn svg {
  width: 18px;
  height: 18px;
}
.data-check__btn[aria-busy='true'] svg {
  animation: data-turn 1s linear infinite;
}
.data-check__note {
  display: block;
  font-size: 0.92em;
  color: var(--am-dim);
  font-weight: 500;
}
.data-check__note.failed {
  color: var(--am-warn);
}
@keyframes data-turn {
  to {
    transform: rotate(360deg);
  }
}
@media (prefers-reduced-motion: reduce) {
  .data-check__btn[aria-busy='true'] svg {
    animation: none;
  }
}
@media (pointer: coarse) {
  .data-check .data-check__btn {
    min-width: 44px;
    min-height: 44px;
  }
}
</style>
