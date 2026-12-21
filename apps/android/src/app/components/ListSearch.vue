<script setup lang="ts">
import { ref } from 'vue'

import TileMark from '../../../../../packages/discovery/shelves/TileMark.vue'

defineProps<{ label: string; count?: number | string; countHint?: string }>()
const emit = defineEmits<{ submit: [] }>()
const query = defineModel<string>({ required: true })
const field = ref<HTMLInputElement | null>(null)

function submit(): void {
  field.value?.blur()
  emit('submit')
}

function clear(): void {
  query.value = ''
  field.value?.focus()
}
</script>

<template>
  <form class="am-list-search" role="search" :aria-label="label" @submit.prevent="submit">
    <TileMark name="search" />
    <input
      ref="field"
      v-model="query"
      class="am-list-search__field"
      type="search"
      :aria-label="label"
      :placeholder="label"
      enterkeyhint="search"
      autocomplete="off"
      autocapitalize="none"
      :spellcheck="false"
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
      v-if="query"
      v-tip="'Очистить поиск'"
      class="am-list-search__clear"
      type="button"
      aria-label="Очистить поиск"
      @click="clear"
    >
      <TileMark name="close" />
    </button>
  </form>
</template>

<style scoped>
.am-list-search {
  display: flex;
  flex: 1 1 180px;
  gap: 9px;
  align-items: center;
  min-width: 0;
  min-height: var(--am-touch);
  padding: 0 10px;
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
  min-height: var(--am-touch);
  padding: 0;
  border: 0;
  outline: none;
  background: transparent;
  color: var(--am-text);
  font: inherit;
  font-size: 14px;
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
  width: var(--am-touch);
  height: var(--am-touch);
  margin-inline: -7px -10px;
  padding: 0;
  background: transparent;
  color: var(--am-dim);
  border: 0;
  border-radius: 4px;
  cursor: pointer;
}

.am-list-search__clear:is(:active, :focus-visible) {
  color: var(--am-text);
  background: var(--am-fill-2);
}

.am-list-search__clear :deep(.am-tile-mark) {
  color: inherit;
}
</style>
