<script setup lang="ts">
import SakuraMark from '@/app/components/SakuraMark.vue'
</script>

<template>
  <span class="am-missing-art" aria-hidden="true">
    <SakuraMark />
  </span>
</template>

<style scoped>
.am-missing-art {
  position: absolute;
  inset: 0;
  display: grid;
  grid-template: 100% / 100%;
  place-items: center;
  pointer-events: none;
  border-radius: inherit;
  background:
    radial-gradient(ellipse at 30% 0%, rgb(var(--am-accent-rgb) / 0.14), transparent 78%),
    var(--am-panel-2);
  color: color-mix(in srgb, var(--am-accent) 48%, var(--am-panel-2));
  --am-sakura-size: 41%;
}
.am-missing-art .am-sakura {
  max-width: 62px;
  max-height: 62px;
}
</style>
