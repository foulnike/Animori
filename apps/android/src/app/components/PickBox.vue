<script setup lang="ts">
import { computed, ref } from 'vue'
import SettingsSheet from './SettingsSheet.vue'
import EmptyMark from './EmptyMark.vue'

/** Строка выбора: ключ уходит наружу, подпись видна человеку. */
export interface PickItem {
  key: string
  title: string
}

const props = withDefaults(
  defineProps<{
    modelValue: string
    items: ReadonlyArray<PickItem>
    /** Значок слева от текущего значения. */
    mark?: string | null
    /** Значок утилиты (EmptyMark) вместо текстового mark. */
    icon?: 'sort' | null
    /** Подпись для читалок экрана. */
    label?: string | null
    /** Ширина во всю полосу: для рядов настроек. */
    wide?: boolean
  }>(),
  { mark: null, icon: null, label: null, wide: false },
)

const emit = defineEmits<{ (e: 'update:modelValue', value: string): void }>()

const open = ref(false)

const nowTitle = computed<string>(
  () => props.items.find((item) => item.key === props.modelValue)?.title ?? '',
)

function pick(key: string): void {
  open.value = false
  if (key !== props.modelValue) emit('update:modelValue', key)
}
</script>

<template>
  <div class="am-roll" :class="{ 'am-roll--wide': wide }">
    <button
      class="am-roll__hit"
      type="button"
      :aria-label="label ? label + ', ' + nowTitle : nowTitle"
      :aria-expanded="open"
      aria-haspopup="dialog"
      @click="open = true"
    >
      <EmptyMark v-if="icon" :name="icon" class="am-roll__mark" />
      <span v-else-if="mark" class="am-roll__mark" aria-hidden="true">{{ mark }}</span>
      <span class="am-roll__now">{{ nowTitle }}</span>
      <svg
        width="16"
        height="16"
        viewBox="0 0 16 16"
        stroke="currentColor"
        fill="none"
        stroke-width="1.5"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d="M4 6l4 4 4-4" />
      </svg>
    </button>
    <SettingsSheet
      :open="open"
      :title="label ?? 'Выбор'"
      hide-footer
      initial-focus=".am-roll__item--on"
      @close="open = false"
    >
      <div class="am-roll__options">
        <button
          v-for="item in items"
          :key="item.key"
          type="button"
          class="am-roll__item"
          :class="{ 'am-roll__item--on': item.key === modelValue }"
          :aria-pressed="item.key === modelValue"
          @click="pick(item.key)"
        >
          {{ item.title }}
          <span v-if="item.key === modelValue" class="am-roll__tick" aria-hidden="true">✓</span>
        </button>
      </div>
    </SettingsSheet>
  </div>
</template>

<style scoped>
.am-roll {
  position: relative;
  display: inline-flex;
  max-width: 100%;
  min-width: 0;
}

.am-roll--wide {
  display: flex;
  flex: 1 1 auto;
}

.am-roll__hit {
  display: inline-flex;
  flex: 1 1 auto;
  gap: 9px;
  align-items: center;
  min-width: 0;
  min-height: var(--am-ctl);
  padding: 0 13px;
  font: inherit;
  font-size: 14px;
  color: var(--am-text);
  text-align: left;
  cursor: pointer;
  background: var(--am-fill-1);
  border: 1px solid var(--am-line-soft);
  border-radius: var(--am-r-s);
  transition:
    border-color var(--am-fast) var(--am-ease),
    background-color var(--am-fast) var(--am-ease),
    box-shadow var(--am-mid) var(--am-ease);
}

.am-roll__hit:hover:where(:not(.am-lite *)) {
  background: var(--am-fill-2);
}

.am-roll__hit[aria-expanded='true'] {
  border-color: rgb(var(--am-accent-rgb) / 0.5);
  box-shadow: var(--am-sh-ring);
}

/* Значок слева — тоже в своём квадрате: символы вроде ⚑ и ◆ имеют разную высоту коробки и без рамки сдвигали строку. */
.am-roll__mark {
  display: grid;
  flex: 0 0 auto;
  place-items: center;
  width: 16px;
  height: 16px;
  font-size: 14px;
  line-height: 1;
  color: var(--am-faint);
}

.am-roll__now {
  flex: 1 1 auto;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.am-roll__options {
  display: grid;
  gap: 4px;
}

.am-roll__item {
  display: flex;
  flex: 1 1 auto;
  gap: 10px;
  align-items: center;
  min-height: var(--am-touch);
  padding: 0 11px;
  font: inherit;
  font-size: 14px;
  color: var(--am-dim);
  text-align: left;
  cursor: pointer;
  background: none;
  border: 0;
  border-radius: var(--am-r-s);
  transition:
    color var(--am-fast) var(--am-ease),
    background-color var(--am-fast) var(--am-ease);
}

.am-roll__item--on {
  color: var(--am-text);
  background: linear-gradient(
    100deg,
    rgb(var(--am-accent-rgb) / 0.2),
    rgb(var(--am-accent-2-rgb) / 0.1)
  );
}

.am-roll__tick {
  margin-left: auto;
  color: var(--am-accent);
}
</style>
