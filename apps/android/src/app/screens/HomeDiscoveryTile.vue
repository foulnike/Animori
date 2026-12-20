<script setup lang="ts">
import { computed } from 'vue'

import MediaTile from '../components/MediaTile.vue'
import type { TileRow } from '../tile-row'

const props = defineProps<{
  row: Omit<TileRow, 'score'> & { score?: string | null; ownScore?: string | null }
  rank?: number
}>()
const emit = defineEmits<{ open: [id: number] }>()

const tile = computed(() => {
  const { mediaId, ...fields } = props.row
  return { mediaId, fields }
})
</script>

<template>
  <MediaTile v-bind="tile.fields" @open="emit('open', tile.mediaId)">
    <template v-if="rank !== undefined" #poster>
      <span class="am-discovery-rank" role="img" :aria-label="`Место ${rank}`">#{{ rank }}</span>
    </template>
  </MediaTile>
</template>

<style scoped>
.am-discovery-rank {
  position: absolute;
  z-index: 2;
  inset: auto auto 27px 7px;
  padding: 3px 6px;
  border: 1px solid rgb(255 255 255 / 22%);
  border-radius: 4px;
  background: rgb(10 14 23 / 87%);
  color: #fff;
  font-size: clamp(14px, 1.5vw, 22px);
  font-weight: 750;
  font-variant-numeric: tabular-nums;
  line-height: 1;
}
@container poster (max-width: 136px) {
  .am-discovery-rank {
    inset: auto auto 24px 4px;
    font-size: 11px;
    line-height: 1;
    padding: 3px 4px;
  }
}
@container poster (max-width: 99px) {
  .am-discovery-rank {
    bottom: 40px;
  }
}
</style>
