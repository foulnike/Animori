<script setup lang="ts">
defineProps<{ mediaId: number }>()
// Источники атрибуции — в home-art/README.md.
const artists: Partial<Record<number, string>> = {
  30: 'JiaYuan Song',
  199: 'Exhozt',
  10087: 'zhano_kun',
  21507: 'TetraOrb',
  99426: 'yayan',
  120377: 'WhiteFireCc',
  154587: 'Q晴叔',
}
</script>

<template>
  <span v-if="artists[mediaId]" class="am-art-credit" dir="auto">
    <span class="am-art-credit__label">Арт · </span>{{ artists[mediaId] }}
  </span>
</template>

<style scoped>
.am-art-credit {
  position: absolute;
  z-index: 2;
  right: 20px;
  bottom: 18px;
  pointer-events: none;
  color: var(--am-dim);
  font:
    500 12px/1.2 system-ui,
    sans-serif;
  white-space: nowrap;
}
.am-art-credit__label {
  opacity: 0.75;
}
</style>
