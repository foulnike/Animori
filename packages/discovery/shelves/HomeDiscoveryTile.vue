<script setup lang="ts">
import { computed } from 'vue'
import type { EntryLook } from '@/core/collection'
import { useHomePress } from './home-press'

import MediaTile from '@/app/components/MediaTile.vue'
import type { TileRow } from './tile-row'

const props = defineProps<{
  row: Omit<TileRow, 'score'> & { score?: string | null; ownScore?: string | null }
  rank?: number
  look?: EntryLook
}>()
const emit = defineEmits<{ open: [id: number] }>()

const pressEvents = useHomePress()
const tile = computed(() => {
  const { mediaId, ...fields } = props.row
  return { mediaId, fields }
})
</script>

<template>
  <MediaTile
    :preview-id="row.mediaId"
    v-bind="tile.fields"
    v-on="pressEvents({ mediaId: row.mediaId, title: row.title, adult: row.adult, look })"
    :focus-id="tile.mediaId"
    @open="emit('open', tile.mediaId)"
  >
    <template v-if="rank !== undefined" #rank>
      <span class="am-discovery-rank" role="img" :aria-label="`Место ${rank}`">#{{ rank }}</span>
    </template>
  </MediaTile>
</template>

<style scoped>
.am-discovery-rank {
  position: var(--rank-position, absolute);
  flex: none;
  z-index: 2;
  inset: auto auto 8px 6px;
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
    font-size: 11px;
    line-height: 1;
    padding: 3px 4px;
  }
}
</style>
