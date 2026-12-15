<script setup lang="ts">
import { onBeforeUnmount, onMounted, useTemplateRef } from 'vue'

import type { StudioRef } from '@/api/anilist-media'

import { holdDialog } from '../dialog-focus'
import StudioScreen from '../screens/StudioScreen.vue'
import TileMark from './TileMark.vue'

defineProps<{ studio: StudioRef; logo: string | null }>()
const emit = defineEmits<{ close: [] }>()
const root = useTemplateRef<HTMLElement>('root')
let release: (() => void) | undefined

onMounted(() => {
  if (root.value) release = holdDialog(root.value)
})
onBeforeUnmount(() => release?.())
</script>

<template>
  <Teleport to="body">
    <div
      ref="root"
      class="am-card-window am-studio-dialog"
      @click.self="emit('close')"
      @keydown.esc.stop="emit('close')"
    >
      <section
        class="am-card-window__panel"
        role="dialog"
        aria-modal="true"
        :aria-label="studio.name"
        tabindex="-1"
      >
        <header class="am-card-window__bar">
          <img v-if="logo" class="am-studio-dialog__logo" :src="logo" alt="" decoding="async" />
          <h2 class="am-card-window__title">{{ studio.name }}</h2>
          <button
            class="am-card-window__icon am-card-window__close"
            type="button"
            aria-label="Закрыть"
            @click="emit('close')"
          >
            <TileMark name="close" />
          </button>
        </header>
        <StudioScreen :embedded-id="studio.studioId" @open="emit('close')" />
      </section>
    </div>
  </Teleport>
</template>

<style scoped>
.am-studio-dialog {
  --am-window-width: 1080px;
}

.am-studio-dialog__logo {
  flex: none;
  width: 66px;
  height: 40px;
  padding: 4px 6px;
  object-fit: contain;
  background: #fff;
  border: 1px solid var(--am-line-soft);
  border-radius: var(--am-window-radius);
}
</style>
