<script setup lang="ts">
import { computed } from 'vue'

import type { HomeEntry } from '../../../../../packages/discovery/shelves/home-entry'
import MediaTile from '../components/MediaTile.vue'
import type { TileRow } from '../tile-row'

const props = defineProps<{
  row: Omit<TileRow, 'score'> & { score?: string | null; ownScore?: string | null }
  rank?: number
  editable?: boolean
  look?: HomeEntry['look']
}>()
const emit = defineEmits<{ open: [id: number]; edit: [row: HomeEntry] }>()

const tile = computed(() => {
  const { mediaId, ...fields } = props.row
  return { mediaId, fields }
})
</script>

<template>
  <MediaTile
    :preview-id="row.mediaId"
    v-bind="tile.fields"
    :editable="editable"
    @open="emit('open', tile.mediaId)"
    @edit="emit('edit', { mediaId: row.mediaId, title: row.title, adult: row.adult, look })"
  >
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
</style>
