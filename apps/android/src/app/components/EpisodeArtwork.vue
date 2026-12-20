<script setup lang="ts">
import ArtworkImage from './ArtworkImage.vue'
import TileMark from './TileMark.vue'

defineProps<{ src: string | null }>()
const emit = defineEmits<{ failed: [url: string] }>()
</script>

<template>
  <ArtworkImage class="am-episode-artwork" :src="src" @failed="emit('failed', $event)">
    <template #placeholder>
      <TileMark class="am-episode-artwork__play" name="play" />
    </template>
  </ArtworkImage>
</template>

<style scoped>
.am-episode-artwork {
  --am-artwork-fit: contain;
}

.am-episode-artwork__play {
  width: 18px;
  height: 18px;
}
</style>
