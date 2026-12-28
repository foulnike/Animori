<script setup lang="ts">
import { ref, watch } from 'vue'
import { isDefaultArt } from './catalog-art'
import MissingArt from './MissingArt.vue'

const props = defineProps<{ src?: string | null; alt?: string | null }>()
const failed = ref(false)
watch(
  () => props.src,
  () => {
    failed.value = false
  },
)
</script>

<template>
  <img
    v-if="src && !isDefaultArt(src) && !failed"
    :key="src"
    :src="src"
    :alt="alt ?? ''"
    @error="failed = true"
  />
  <span v-else class="am-catalog-fallback" aria-hidden="true"><MissingArt /></span>
</template>

<style scoped>
.am-catalog-fallback {
  position: relative;
  display: block;
}
</style>
