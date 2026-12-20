<script setup lang="ts">
defineProps<{ open: boolean }>()
</script>

<template>
  <div class="fold" :class="{ expanded: open }" :inert="!open">
    <div><slot /></div>
  </div>
</template>

<style scoped>
.fold {
  display: grid;
  grid-template-rows: 0fr;
  opacity: 0;
  transition:
    grid-template-rows 260ms var(--am-ease),
    opacity 180ms ease;
}
.fold.expanded {
  grid-template-rows: 1fr;
  opacity: 1;
}
.fold > div {
  min-height: 0;
  overflow: hidden;
}
@media (prefers-reduced-motion: reduce) {
  .fold {
    transition: none;
  }
}
</style>
