<script setup lang="ts" generic="Key extends string">
import { vFlow } from '../../../../../packages/discovery/selection-motion'
import TileMark from './TileMark.vue'

defineProps<{
  label: string
  modelValue: Key
  options: readonly {
    key: Key
    label: string
    icon: InstanceType<typeof TileMark>['$props']['name']
    hint?: string
  }[]
}>()
const emit = defineEmits<{ 'update:modelValue': [value: Key] }>()
</script>

<template>
  <div v-flow class="am-home-tabs" role="group" :aria-label="label">
    <button
      v-for="option in options"
      :key="option.key"
      v-tip="option.hint"
      class="am-home-tabs__item"
      type="button"
      :aria-pressed="option.key === modelValue"
      @click="emit('update:modelValue', option.key)"
    >
      <TileMark class="am-home-tabs__mark" :name="option.icon" />
      {{ option.label }}
    </button>
  </div>
</template>

<style scoped>
.am-home-tabs {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 3px;
  max-width: 100%;
  padding: 3px;
  border: 1px solid var(--am-line-soft);
  border-radius: 6px;
  background: var(--am-fill-1);
}

.am-home-tabs__item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 28px;
  padding: 4px 8px;
  border: 1px solid transparent;
  border-radius: 3px;
  background: transparent;
  color: var(--am-dim);
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  line-height: 1.15;
  white-space: nowrap;
  cursor: pointer;
  transition:
    background var(--am-fast) var(--am-ease),
    color var(--am-fast) var(--am-ease),
    border-color var(--am-fast) var(--am-ease);
}

.am-home-tabs__item:hover {
  background: var(--am-fill-2);
  color: var(--am-text);
}

.am-home-tabs__item[aria-pressed='true'] {
  border-color: rgb(var(--am-accent-rgb) / 0.34);
  background: rgb(var(--am-accent-rgb) / 0.14);
  color: var(--am-text);
}

.am-home-tabs__mark {
  width: 15px;
  height: 15px;
  color: currentcolor;
}

.am-home-tabs__item[aria-pressed='true'] .am-home-tabs__mark {
  color: var(--am-accent);
}

@media (prefers-reduced-motion: reduce) {
  .am-home-tabs__item {
    transition: none;
  }
}
</style>
