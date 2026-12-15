<script setup lang="ts">
import ArtworkImage from './ArtworkImage.vue'
import TileMark from './TileMark.vue'

defineProps<{
  id: number
  title: string
  cover: string | null
  selected: boolean
  browse?: boolean
}>()
</script>

<template>
  <button
    v-tip="title"
    type="button"
    class="am-tier-poster"
    :class="{ 'is-browse': browse }"
    :data-tier-title="id"
    :aria-label="browse ? 'Открыть персонажей · ' + title : title"
    :aria-pressed="browse ? undefined : selected"
  >
    <span class="am-tier-poster__frame">
      <ArtworkImage :src="cover">
        <template #placeholder>
          <TileMark name="posterRows" />
        </template>
      </ArtworkImage>
    </span>
    <span class="am-tier-poster__name">{{ title }}</span>
  </button>
</template>

<style scoped>
.am-tier-poster {
  display: grid;
  gap: 3px;
  min-width: 0;
  padding: 2px;
  border: 1px solid transparent;
  border-radius: calc(var(--am-poster-radius) + 2px);
  color: var(--am-dim);
  background: transparent;
  cursor: grab;
  text-align: left;
  user-select: none;
}

.am-tier-poster:active {
  cursor: grabbing;
}

.am-tier-poster.is-browse {
  cursor: pointer;
}

.am-tier-poster:is(:hover, [aria-pressed='true']) {
  background: var(--am-hover);
  color: var(--am-text);
}

.am-tier-poster[aria-pressed='true'] {
  border-color: var(--am-accent);
}

.am-tier-poster__frame {
  position: relative;
  display: grid;
  place-items: center;
  aspect-ratio: 2 / 3;
  overflow: hidden;
  border-radius: var(--am-poster-radius);
  background: var(--am-panel-2);
}

.am-tier-poster__name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 11px;
}
</style>
