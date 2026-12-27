<script setup lang="ts">
import { computed } from 'vue'

// Порядок ячеек в растровом атласе 5 × 10, по 96 пикселей на знак.
const glyphs = [
  'tea',
  'laugh',
  'tear',
  'heart',
  'bolt',
  'puzzle',
  'ghost',
  'portal',
  'idea',
  'city',
  'castle',
  'rocket',
  'planet',
  'torii',
  'ruins',
  'worlds',
  'people',
  'sprout',
  'compass',
  'search',
  'swords',
  'house',
  'balance',
  'trophy',
  'popcorn',
  'feather',
  'clock',
  'wing',
  'flame',
  'film',
  'books',
  'kiss',
  'dagger',
  'group',
  'school',
  'robot',
  'calendar',
  'bookmark',
  'close',
  'check',
  'chevron',
  'pencil',
  'reload',
  'star',
  'repeat',
  'compare',
  'layers',
  'play',
  'gem',
  'book',
] as const
const props = defineProps<{ name: (typeof glyphs)[number] }>()
const position = computed(() => {
  const index = glyphs.indexOf(props.name)
  return (index % 5) * 25 + '% ' + (Math.floor(index / 5) * 100) / 9 + '%'
})
</script>
<template>
  <span class="tonight-glyph" aria-hidden="true" :style="{ '--glyph-position': position }"></span>
</template>
<style scoped>
.tonight-glyph {
  display: inline-flex;
  flex: none;
  width: 19px;
  height: 19px;
  box-sizing: border-box;
}
.tonight-glyph::before {
  content: '';
  width: 100%;
  height: 100%;
  background-color: currentColor;
  mask: url('./art/glyphs.png') var(--glyph-position) / 500% 1000% no-repeat;
}
</style>
