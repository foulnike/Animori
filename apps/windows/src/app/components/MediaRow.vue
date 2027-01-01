<script setup lang="ts">
import { useCardIntent } from '../../../../../packages/discovery/shelves/card-intent'
import { computed } from 'vue'

import { releaseWord, soonWord, statusGlyph, statusWord } from '../labels'
import ArtworkImage from './ArtworkImage.vue'
import TileMark from './TileMark.vue'

const props = defineProps<{
  previewId?: number
  title: string
  facts?: string
  cover?: string | null
  color?: string | null
  listStatus?: string | null
  mark?: string | null
  repeat?: number
  ongoing?: boolean
  soon?: boolean
  own?: string | null
  done?: number
  adult?: boolean
  regulated?: boolean
  art?: boolean
  editable?: boolean
}>()

const emit = defineEmits<{ open: []; edit: [] }>()

const percent = computed(() => Math.round(Math.min(1, Math.max(0, props.done ?? 0)) * 100))
const bookmark = computed(() => statusWord(props.listStatus ?? null))
const release = computed(() =>
  props.ongoing ? releaseWord('RELEASING') : props.soon ? soonWord() : null,
)
const ageHint = computed(() =>
  props.adult ? '18+. Сексуальный контент' : '18+. Потенциально неприемлемые теги',
)
const intent = useCardIntent(() => props.previewId, 350)
</script>

<template>
  <li class="am-row" :class="{ 'am-row--art': art, 'am-row--progress': own || percent > 0 }">
    <button
      v-tip="title"
      class="am-row__hit"
      @mouseenter="intent.start"
      @mouseleave="intent.cancel"
      type="button"
      @click="emit('open')"
    >
      <span
        v-if="art"
        class="am-poster am-row__art"
        :style="{ backgroundColor: color ?? undefined }"
        aria-hidden="true"
      >
        <ArtworkImage :src="cover">
          <template #placeholder="{ pending }">
            <span v-if="!pending" class="am-row__art-letter">{{ title.slice(0, 1) }}</span>
          </template>
        </ArtworkImage>
      </span>

      <span class="am-row__text">
        <span class="am-row__name">{{ title }}</span>
        <span
          v-if="facts || bookmark || release || adult || regulated || repeat"
          class="am-row__facts"
        >
          <span v-if="facts">{{ facts }}</span>
          <span v-if="bookmark" class="am-row__meta">
            <TileMark :name="statusGlyph(listStatus ?? null)" />{{ bookmark }}
          </span>
          <span v-if="release" :class="{ 'am-row__live': ongoing }">{{ release }}</span>
          <span
            v-if="adult || regulated"
            v-tip="ageHint"
            class="am-row__adult"
            :class="{ 'am-row__adult--regulated': !adult }"
            :aria-label="ageHint"
            >18+</span
          >
          <span v-if="repeat" class="am-row__meta" :aria-label="'Повторных просмотров: ' + repeat">
            <TileMark name="reload" />{{ repeat }}
          </span>
        </span>
      </span>

      <span v-if="own || percent > 0" class="am-row__progress">
        <span v-if="percent > 0" class="am-line am-row__line" aria-hidden="true">
          <span class="am-line__fill" :style="{ width: percent + '%' }" />
        </span>
        <span class="am-row__count">{{ own ?? percent + '%' }}</span>
      </span>

      <span v-if="mark" class="am-row__mark" :aria-label="'Своя оценка: ' + mark">
        <TileMark name="star" />{{ mark }}
      </span>
    </button>

    <button
      v-if="editable"
      v-tip="'Изменить запись'"
      class="am-btn am-row__edit"
      type="button"
      :aria-label="'Изменить запись: ' + title"
      @click="emit('edit')"
    >
      <TileMark name="edit" />
    </button>
  </li>
</template>

<style scoped>
.am-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  border-bottom: 1px solid var(--am-line-soft);
  list-style: none;
  transition: background-color var(--am-fast) var(--am-ease);
}

.am-row:is(:hover, :focus-within) {
  background: var(--am-fill-1);
}

.am-row__hit {
  --am-row-track: clamp(116px, 14cqi, 192px);
  --am-row-metrics: calc(var(--am-row-track) + 110px) 56px;
  display: grid;
  flex: 1;
  grid-template-areas: 'entry progress rating';
  grid-template-columns: minmax(0, 1fr) var(--am-row-metrics);
  gap: 12px;
  align-items: center;
  min-width: 0;
  min-height: 48px;
  padding: 8px;
  color: inherit;
  font: inherit;
  text-align: start;
  background: transparent;
  border: 0;
  cursor: pointer;
}

.am-row--art .am-row__hit {
  grid-template-areas: 'poster entry progress rating';
  grid-template-columns: 41px minmax(0, 1fr) var(--am-row-metrics);
  min-height: 78px;
}

.am-row__hit:is(:hover, :focus-visible) .am-row__name {
  color: var(--am-accent);
}

.am-row__art {
  position: relative;
  grid-area: poster;
  width: 100%;
  background: var(--am-fill-2);
}

.am-row__art-letter {
  font-size: 18px;
  color: var(--am-dim);
}

.am-row__text {
  grid-area: entry;
  display: grid;
  min-width: 0;
  gap: 4px;
}

.am-row__name {
  overflow: hidden;
  font-size: 14px;
  font-weight: 650;
  text-overflow: ellipsis;
  white-space: nowrap;
  transition: color var(--am-fast) var(--am-ease);
}

.am-row__facts {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 9px;
  align-items: center;
  font-size: 12px;
  color: var(--am-dim);
}

.am-row__meta,
.am-row__mark {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.am-row__meta :deep(.am-tile-mark) {
  width: 13px;
  height: 13px;
  color: inherit;
}

.am-row__live {
  color: var(--am-good);
}

.am-row__adult {
  color: var(--am-bad);
  font-weight: 650;
}

.am-row__adult--regulated {
  color: var(--am-accent);
}

.am-row__progress {
  grid-area: progress;
  display: grid;
  grid-template-columns: var(--am-row-track) minmax(0, 1fr);
  gap: 10px;
  align-items: center;
  color: var(--am-dim);
  font-size: 14px;
  font-variant-numeric: tabular-nums;
}

.am-row__count {
  grid-area: 1 / 2;
  overflow: hidden;
  text-align: end;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.am-row__line {
  grid-area: 1 / 1;
  height: 5px;
  margin: 0;
}

.am-row__mark {
  grid-area: rating;
  justify-self: end;
  font-size: 15px;
  font-weight: 700;
  color: var(--am-warn);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.am-row__mark :deep(.am-tile-mark) {
  width: 16px;
  height: 16px;
  color: inherit;
}

.am-row .am-row__edit {
  flex: none;
  width: 34px;
  min-height: 34px;
  padding: 0;
  color: var(--am-dim);
  background: transparent;
  border-color: transparent;
  border-radius: 6px;
  box-shadow: none;
  transform: none;
}

.am-row .am-row__edit:is(:hover, :focus-visible) {
  color: var(--am-accent);
  background: var(--am-accent-soft);
}

.am-row__edit :deep(.am-tile-mark) {
  width: 19px;
  height: 19px;
}

@container am-list-rows (max-width: 550px) {
  .am-row__hit,
  .am-row--art .am-row__hit {
    --am-row-track: clamp(44px, 21cqi, 96px);
    grid-template-columns: minmax(0, 1fr) 56px;
    grid-template-areas: 'entry rating';
    gap: 5px 8px;
  }

  .am-row--art .am-row__hit {
    grid-template-columns: 36px minmax(0, 1fr) 56px;
    grid-template-areas: 'poster entry rating';
  }

  .am-row--progress .am-row__hit {
    grid-template-areas: 'entry rating' 'progress rating';
  }

  .am-row--art.am-row--progress .am-row__hit {
    grid-template-areas: 'poster entry rating' 'poster progress rating';
  }

  .am-row__count {
    text-align: start;
  }
}
</style>
