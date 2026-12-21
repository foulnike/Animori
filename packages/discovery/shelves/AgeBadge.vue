<script setup lang="ts">
import TileMark from './TileMark.vue'

defineProps<{ tone: 'red' | 'blue' | 'muted' }>()
const labels = {
  red: '18+. Сексуальный контент',
  blue: '18+. Потенциально неприемлемые теги',
  muted: 'Контент 18+ скрыт',
}
</script>

<template>
  <span
    class="am-adult-chip"
    :class="'am-adult-chip--' + tone"
    role="img"
    :aria-label="labels[tone]"
  >
    <TileMark v-if="tone === 'blue'" name="tag" />18+
  </span>
</template>

<style scoped>
.am-adult-chip {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  vertical-align: middle;
  gap: 0.3em;
  padding-inline: 0.5em;
  min-height: 2em;
  border-radius: 3px;
  color: #eef3fb;
  font:
    700 var(--age-size, 11px)/1 system-ui,
    sans-serif;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  text-shadow: none;
}
.am-adult-chip .am-tile-mark {
  width: 1em;
  height: 1em;
  color: inherit;
}
.am-adult-chip--red {
  background: #a82d43;
}
.am-adult-chip--blue {
  background: #254c83;
}
.am-adult-chip--muted {
  position: relative;
  background: #565f70;
  overflow: hidden;
}
.am-adult-chip--muted::after {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(150deg, transparent 47%, currentColor 48% 52%, transparent 53%);
}
</style>
