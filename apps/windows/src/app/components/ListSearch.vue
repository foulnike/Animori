<script setup lang="ts">
import { ref } from 'vue'

import TileMark from './TileMark.vue'

withDefaults(
  defineProps<{
    label: string
    expanded?: boolean | undefined
    count?: number | string
    countHint?: string
  }>(),
  { expanded: undefined, count: undefined, countHint: undefined },
)
const emit = defineEmits<{ submit: [] }>()
const query = defineModel<string>({ required: true })
const field = ref<HTMLInputElement | null>(null)

function clear(): void {
  query.value = ''
  field.value?.focus()
}
</script>

<template>
  <div class="am-list-search" role="search" :aria-label="label">
    <TileMark name="search" />
    <input
      ref="field"
      v-model="query"
      class="am-list-search__field"
      type="search"
      :aria-label="label"
      :placeholder="label"
      :role="expanded === undefined ? undefined : 'combobox'"
      :aria-haspopup="expanded === undefined ? undefined : 'dialog'"
      :aria-expanded="expanded"
      :aria-controls="expanded ? 'home-search-results' : undefined"
      @keyup.enter="emit('submit')"
    />
    <span
      v-if="count !== undefined"
      v-tip="countHint"
      class="am-list-search__count"
      role="status"
      :aria-label="countHint ? count + '. ' + countHint : 'Найдено: ' + count"
      >{{ count }}</span
    >
    <button
      v-if="query.trim()"
      v-tip="'Очистить поиск'"
      class="am-list-search__clear"
      type="button"
      aria-label="Очистить поиск"
      @click="clear"
    >
      <TileMark name="close" />
    </button>
  </div>
</template>

<style scoped>
.am-list-search {
  display: flex;
  flex: 1 1 260px;
  gap: 9px;
  align-items: center;
  min-width: 0;
  min-height: 38px;
  padding: 0 9px;
  background: var(--am-fill-1);
  border: 1px solid var(--am-line-soft);
  border-radius: 6px;
  transition: border-color var(--am-fast) var(--am-ease);
}

.am-list-search:focus-within {
  border-color: var(--am-accent);
}

.am-list-search__field {
  flex: 1 1 auto;
  min-width: 0;
  padding: 0;
  border: 0;
  outline: none;
  background: transparent;
  color: var(--am-text);
  font: inherit;
  font-size: 13px;
}

.am-list-search__field::placeholder,
.am-list-search__count {
  color: var(--am-dim);
}

.am-list-search__field::-webkit-search-cancel-button {
  display: none;
}

.am-list-search__count {
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.am-list-search__clear {
  display: grid;
  flex: none;
  place-items: center;
  width: 26px;
  height: 26px;
  padding: 0;
  background: transparent;
  color: var(--am-dim);
  border: 0;
  border-radius: 4px;
  cursor: pointer;
}

.am-list-search__clear:is(:hover, :focus-visible) {
  color: var(--am-text);
  background: var(--am-fill-2);
}

.am-list-search__clear :deep(.am-tile-mark) {
  color: inherit;
}
</style>
