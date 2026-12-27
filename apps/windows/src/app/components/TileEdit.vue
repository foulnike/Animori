<script setup lang="ts">
import SakuraBloom from './SakuraBloom.vue'
defineProps<{ below?: boolean }>()
const emit = defineEmits<{ edit: [] }>()
</script>

<template>
  <button
    :class="{ 'am-tile__edit--below': below }"
    v-tip="'Изменить запись'"
    class="am-tile__edit"
    type="button"
    aria-label="Изменить запись"
    @click="emit('edit')"
  >
    <SakuraBloom />
    <svg class="am-tile__edit-sign" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path d="M2.2 5.4h6.1M11.3 5.4h2.5M2.2 10.6h2.5M7.6 10.6h6.2" />
      <circle cx="9.8" cy="5.4" r="1.7" />
      <circle cx="6.1" cy="10.6" r="1.7" />
    </svg>
  </button>
</template>

<style scoped>
/* Правка записи собрана как крестик витрины, но растёт из верхнего правого угла. */
.am-tile__edit {
  --am-bloom-deep: var(--am-art-deep);
  --am-bloom-petal: color-mix(in srgb, var(--am-sakura) 34%, var(--am-art-deep));
  --am-bloom-out: 2px;

  position: absolute;
  top: 8px;
  right: 8px;
  z-index: 2;
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  padding: 0;
  font: inherit;
  line-height: 1;
  color: var(--am-on-art);
  visibility: hidden;
  cursor: pointer;
  background: none;
  border: 0;
  border-radius: var(--am-r-cap);
  opacity: 0;
  transform: translate(4px, -4px) scale(0.84);
  transform-origin: top right;
  transition:
    opacity var(--am-fast) var(--am-ease),
    visibility var(--am-fast) var(--am-ease),
    color var(--am-fast) var(--am-ease),
    transform var(--am-mid) var(--am-ease);
}

.am-tile__edit::before {
  position: absolute;
  inset: -8px;
  content: '';
}

.am-tile__edit--below {
  top: 41px;
}

:global(.am-edit-host:is(:hover, :focus-within) > .am-tile__edit) {
  visibility: visible;
  opacity: 1;
  transform: none;
}

/* Знак поверх цветка — та же причина, что у крестика. Линии рисуются
   цветом текста, поэтому оттенки знака живут в одном правиле с кнопкой. */
.am-tile__edit-sign {
  position: relative;
  z-index: 1;
  display: block;
  width: 16px;
  height: 16px;
  fill: none;
  stroke: currentcolor;
  stroke-width: 1.5;
  stroke-linecap: round;
  transition: transform var(--am-fast) var(--am-ease);
}

.am-tile__edit:hover > .am-tile__edit-sign,
.am-tile__edit:focus-visible > .am-tile__edit-sign {
  transform: translateY(-1px);
}

/* Без курсора правка видна сразу: навести пальцем нельзя. Крестик сюда не входит:
   «не интересует» необратимо, и постоянный крестик ловился бы пальцем случайно. */
@media (hover: none) {
  .am-tile__edit {
    visibility: visible;
    opacity: 1;
    transform: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .am-tile__edit,
  .am-tile__edit:hover > .am-tile__edit-sign,
  .am-tile__edit:focus-visible > .am-tile__edit-sign {
    transform: none;
  }
}
</style>
