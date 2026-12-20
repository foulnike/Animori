<script setup lang="ts">
import type { MediaLink } from '@/core/media-links'
import DescriptionLinks from './DescriptionLinks.vue'
import RichText from './RichText.vue'
import SettingsSheet from './SettingsSheet.vue'

defineProps<{ open: boolean; text: string; links: readonly MediaLink[] }>()
const emit = defineEmits<{ close: [] }>()
</script>

<template>
  <SettingsSheet :open="open" title="Описание" hide-footer @close="emit('close')">
    <RichText class="am-about--zoom" :text="text" @inside="emit('close')" @person="emit('close')" />
    <DescriptionLinks :links="links" />
  </SettingsSheet>
</template>

<style scoped>
.am-about--zoom {
  font-size: 16px;
  line-height: 1.6;
}
</style>
