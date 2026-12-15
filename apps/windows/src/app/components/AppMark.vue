<script setup lang="ts">
import { useId } from 'vue'

import markSrc from '../../../src-tauri/icons/128x128.png'

const outlineId = useId()
</script>

<template>
  <svg class="am-mark" viewBox="0 0 128 128" aria-hidden="true" focusable="false">
    <defs>
      <filter :id="outlineId" color-interpolation-filters="sRGB">
        <!-- Синий канал отличает тёмную заливку #0b0716 от фиолетового контура.
             Исходная альфа сохраняет сглаживание по внешнему краю лепестков. -->
        <feColorMatrix
          values="0 0 0 0 0
                  0 0 0 0 0
                  0 0 0 0 0
                  0 0 1.095 0 -0.095"
        />
        <feComposite in2="SourceAlpha" operator="in" result="outline" />
        <feFlood flood-color="currentColor" />
        <feComposite in2="outline" operator="in" />
      </filter>
    </defs>
    <image :href="markSrc" width="128" height="128" :filter="`url(#${outlineId})`" />
  </svg>
</template>

<style scoped>
.am-mark {
  display: block;
  flex: none;
  color: var(--am-accent-2);
}
</style>
