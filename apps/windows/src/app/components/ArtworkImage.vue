<script setup lang="ts">
import { vPosterLoad } from '../../../../../packages/discovery/shelves/poster-load'
import { isDefaultArt } from '../../../../../packages/discovery/shelves/catalog-art'
import MissingArt from '../../../../../packages/discovery/shelves/MissingArt.vue'
import { computed, ref, watch } from 'vue'

const props = defineProps<{ src?: string | null }>()
const emit = defineEmits<{ failed: [url: string] }>()
const shown = ref<string | null>(null)
const failed = ref<string | null>(null)
const source = computed(() => (isDefaultArt(props.src) ? null : props.src))
const pending = computed(() => {
  const url = source.value
  return url && url !== shown.value && url !== failed.value ? url : null
})
const layers = computed(() => [shown.value, pending.value].filter((url): url is string => !!url))

watch(source, (url) => {
  failed.value = null
  if (!url) shown.value = null
})

async function show(url: string, event: Event): Promise<void> {
  const image = event.currentTarget
  if (!(image instanceof HTMLImageElement) || pending.value !== url) return
  // Пока следующий файл декодируется, предыдущий кадр остаётся видимым.
  await image.decode?.().catch(() => undefined)
  if (image.isConnected && pending.value === url && image.naturalWidth > 0) shown.value = url
}

function reject(url: string): void {
  if (pending.value !== url) return
  failed.value = url
  emit('failed', url)
}
</script>

<template>
  <span class="am-artwork" aria-hidden="true">
    <MissingArt v-if="isDefaultArt(src)" />
    <slot v-else-if="!shown" name="placeholder" :pending="!!pending" />
    <TransitionGroup name="am-artwork">
      <img
        v-for="url in layers"
        :key="url"
        class="am-artwork__image"
        :class="{ 'am-artwork__image--shown': url === shown }"
        data-artwork-layer
        v-poster-load="url"
        alt=""
        decoding="async"
        draggable="false"
        @load="show(url, $event)"
        @error="reject(url)"
      />
    </TransitionGroup>
  </span>
</template>

<style scoped>
.am-artwork {
  --am-artwork-duration: 240ms;
  position: absolute;
  inset: 0;
  isolation: isolate;
  display: grid;
  place-items: center;
  pointer-events: none;
}

.am-artwork__image {
  position: absolute;
  inset: 0;
  display: block;
  width: 100%;
  height: 100%;
  object-fit: var(--am-artwork-fit, cover);
  object-position: var(--am-artwork-position, center);
  opacity: 0;
}

.am-artwork__image--shown {
  z-index: 1;
  opacity: 1;
}

@media (prefers-reduced-motion: no-preference) {
  .am-artwork__image {
    transition:
      opacity var(--am-artwork-duration) ease-out,
      transform var(--am-mid) var(--am-ease);
  }

  @starting-style {
    .am-artwork__image--shown {
      opacity: 0;
    }
  }

  .am-artwork__image.am-artwork-leave-active {
    z-index: 0;
    transition: opacity 1ms linear var(--am-artwork-duration);
  }

  .am-artwork__image.am-artwork-leave-to {
    opacity: 0;
  }
}
</style>
