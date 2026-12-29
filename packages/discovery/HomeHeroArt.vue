<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  slide: { mediaId: number; image: string; focus: string; artWidth: string }
}>()

// Координата фокуса от верха в долях ширины исходника и предельное отношение
// ширины кадра к высоте. Чем дальше друг от друга детали, тем меньше предел.
const frames: Record<number, [number, number]> = {
  1: [0.246, 2.6], // Эд и Айн
  30: [0.19, 3.55],
  199: [0.3, 3.1],
  457: [0.176, 4.1],
  1535: [0.152, 3.45], // Рюк и яблоки
  9253: [0.16, 3.2],
  10087: [0.186, 3.4],
  10165: [0.298, 2.95],
  20464: [0.132, 3.55],
  20722: [0.24, 2.24],
  21087: [0.145, 3.25],
  21202: [0.269, 3.2],
  21507: [0.211, 3.35],
  21519: [0.094, 4.75], // Таки и Мицуха по сторонам кометы
  99426: [0.239, 3.65],
  120377: [0.217, 3.1],
  154587: [0.247, 3.15],
}

const framing = computed(() => {
  const { mediaId, image, focus, artWidth } = props.slide
  const [y, limit] = frames[mediaId] ?? [0.27, 3]
  return {
    '--art-image': 'url(' + image + ')',
    '--art-focus': focus,
    '--art-base': artWidth,
    '--art-width': artWidth.replace(/%/g, 'cqw'),
    '--art-x': focus.split(' ')[0],
    '--art-y': y,
    '--art-limit': limit * 100 + 'cqh',
  }
})
</script>

<template>
  <div class="am-hero-frame" :style="framing" aria-hidden="true" />
</template>

<style scoped>
.am-hero-frame {
  container-type: size;
  overflow: hidden;
  pointer-events: none;
}

/* Базовое кадрирование для ТВ со старым WebView. */
.am-hero-frame::after {
  content: '';
  position: absolute;
  inset: 0 0 0 auto;
  width: var(--art-base);
  background: var(--art-image) var(--art-focus) / cover no-repeat;
  -webkit-mask-image: linear-gradient(90deg, transparent, black 21%);
  mask-image: linear-gradient(90deg, transparent, black 21%);
}

@supports (width: 1cqw) {
  .am-hero-frame::after {
    --span: min(calc(var(--art-width) + clamp(0px, 12cqw - 38cqh, 6cqw)), var(--art-limit));
    --shift: max(0px, (var(--art-width) - var(--span)) / 2);
    inset: 0 var(--shift) 0 auto;
    width: var(--span);

    /* У cover 100% по вертикали — крайнее отрицательное смещение, 0 — верх кадра. */
    background-position: var(--art-x) clamp(100%, 46cqh - var(--span) * var(--art-y), 0px);
    mask-image: linear-gradient(
      90deg,
      transparent,
      black 21%,
      black calc(100% - min(12%, var(--shift))),
      transparent
    );
  }
}
</style>
