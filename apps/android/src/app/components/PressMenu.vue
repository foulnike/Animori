<script setup lang="ts">
// Меню долгого нажатия на постере: действия над записью вместо открытия карточки.
// Нижняя шторка под палец, тот же путь закрытия, что у прочих окон: тап мимо, Escape, «Назад».
import { ref } from 'vue'
import SettingsSheet from './SettingsSheet.vue'

const props = defineProps<{
  /** Название тайтла: шапка меню. */
  title: string
  /** Показывать ли «Не интересует»: у полки продолжения записи скрытие бессмысленно. */
  hide: boolean
}>()

const visible = ref(true)
const emit = defineEmits<{
  (e: 'edit'): void
  (e: 'hide'): void
  (e: 'close'): void
}>()
</script>

<template>
  <SettingsSheet
    :open="visible"
    @closed="emit('close')"
    :title="props.title"
    hide-footer
    @close="visible = false"
  >
    <button class="am-tap__item" type="button" @click="emit('edit')">Изменить запись</button>

    <button
      v-if="props.hide"
      class="am-tap__item am-tap__item--bad"
      type="button"
      @click="emit('hide')"
    >
      Не интересует
    </button>
  </SettingsSheet>
</template>

<style scoped>
.am-tap__item {
  display: flex;
  align-items: center;
  min-height: 52px;
  padding: 0 14px;
  font: inherit;
  font-size: 16px;
  font-weight: 550;
  color: var(--am-text);
  text-align: left;
  cursor: pointer;
  background: var(--am-fill-1);
  border: 0;
  border-radius: var(--am-r-m);
  transition: background-color var(--am-fast) var(--am-ease);
}

.am-tap__item:active {
  background: var(--am-fill-2);
}

.am-tap__item--bad {
  color: var(--am-bad);
}
</style>
