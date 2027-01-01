<script setup lang="ts">
import { useCardIntent } from '../../../../../packages/discovery/shelves/card-intent'
import AgeBadge from '../../../../../packages/discovery/shelves/AgeBadge.vue'
import ArtworkImage from '../../../../../packages/discovery/shelves/ArtworkImage.vue'
import TileMark from '../../../../../packages/discovery/shelves/TileMark.vue'
import { releaseWord, soonWord, statusGlyph, statusWord } from '../labels'

// Строка списка: то же аниме, что на плитке, но в один этаж; два вида — без постера и с миниатюрой.
// Кнопка правки — сестра строки, а не её содержимое: кнопку в кнопку вложить нельзя, браузер выкидывает её наружу.

const props = withDefaults(
  defineProps<{
    previewId?: number
    title: string
    facts?: string
    cover?: string | null
    color?: string | null
    ownScore?: string | null
    listStatus?: string | null
    repeat?: number
    ongoing?: boolean
    /** Анонс: аниме объявлено, но ни одной серии ещё не вышло. */
    soon?: boolean
    own?: string | null
    done?: number
    adult?: boolean
    regulated?: boolean
    /** Показывать ли миниатюру постера слева. */
    art?: boolean
    /** Есть ли что править: вне своих списков записи нет и кнопки тоже. */
    editable?: boolean
  }>(),
  {
    previewId: 0,
    facts: '',
    cover: null,
    color: null,
    ownScore: null,
    listStatus: null,
    repeat: 0,
    ongoing: false,
    soon: false,
    own: null,
    done: 0,
    adult: false,
    regulated: false,
    art: false,
    editable: false,
  },
)

const emit = defineEmits<{
  (e: 'open'): void
  (e: 'edit'): void
}>()

/** Ширина полосы пройденного, зажата в 0..1: пересмотр даёт больше единицы. */
function barWidth(): string {
  const part = Math.min(1, Math.max(0, props.done))
  return `${Math.round(part * 100)}%`
}

/** Подпись полосы: свой счёт, когда он есть, иначе доля процентами. */
function barHint(): string {
  return props.own === null ? `Пройдено ${barWidth()}` : `Пройдено: ${props.own}`
}
const intent = useCardIntent(() => props.previewId, 0)
</script>

<template>
  <li
    class="am-row"
    :class="{ 'am-row--art': art, 'am-row--bar': done > 0, 'am-row--edit': editable }"
  >
    <button
      v-tip="title"
      class="am-row__hit"
      @pointerdown="intent.start"
      @pointercancel="intent.cancel"
      type="button"
      @click="emit('open')"
    >
      <span v-if="art" class="am-row__art am-row__art--empty am-poster" aria-hidden="true">
        <ArtworkImage :src="cover">
          <template #placeholder="{ pending }">
            <span v-if="!pending">{{ title.slice(0, 1) }}</span>
          </template>
        </ArtworkImage>
      </span>

      <span class="am-row__text">
        <span class="am-row__name">{{ title }}</span>

        <span class="am-row__facts">
          <span
            v-if="listStatus"
            class="am-row__status"
            :data-list-status="listStatus"
            role="img"
            :aria-label="statusWord(listStatus) ?? undefined"
            ><TileMark
              :name="statusGlyph(listStatus)"
              class="am-status-glyph"
              :data-list-status="listStatus"
          /></span>
          <span v-if="facts">{{ facts }}</span>
          <span v-if="own">{{ own }}</span>
          <span
            v-if="repeat > 0"
            class="am-row__repeat"
            :aria-label="'Повторных просмотров: ' + repeat"
            ><TileMark name="reload" />{{ repeat }}</span
          >
          <span v-if="ongoing" class="am-row__live">{{ releaseWord('RELEASING') }}</span>
          <span v-else-if="soon" class="am-row__soon">{{ soonWord() }}</span>
          <AgeBadge v-if="adult || regulated" :tone="adult ? 'red' : 'blue'" />
        </span>
      </span>

      <span v-if="ownScore" class="am-row__mark">{{ ownScore }}</span>

      <!-- Полоса лежит по нижней кромке строки, а не в колонке текста: шкала во всю ширину сама показывает, где у пройденного конец. -->
      <span v-if="done > 0" v-tip="barHint()" class="am-line am-row__line">
        <span class="am-line__fill" :style="{ width: barWidth() }" />
      </span>
    </button>

    <!-- Знак ползунков, а не карандаш: правятся параметры записи, а не текст. `data-am-beside` говорит
         обходу пульта, что кнопка — спутник строки: к ней ходят вправо, а вверх и вниз водят по строкам. -->
    <button
      v-if="editable"
      v-tip="'Изменить запись'"
      class="am-row__edit"
      type="button"
      data-am-beside
      aria-label="Изменить запись"
      @click="emit('edit')"
    >
      <TileMark name="edit" />
    </button>
  </li>
</template>

<style scoped>
/* Якорь для правки: без него кнопка уехала бы к краю экрана. */
.am-row {
  position: relative;
  list-style: none;
}

/* Цель нажатия — вся строка: в закладке на сотни записей целиться в само название невозможно. */
.am-row__hit {
  position: relative;
  display: flex;
  gap: 8px;
  align-items: center;
  width: 100%;
  min-height: 56px;
  padding: 8px 10px;
  font: inherit;
  color: inherit;
  text-align: left;
  cursor: pointer;
  background: var(--am-fill-1);
  border: 1px solid var(--am-line-soft);
  border-radius: var(--am-r-m);
  transition:
    color var(--am-fast) var(--am-ease),
    background-color var(--am-fast) var(--am-ease),
    border-color var(--am-fast) var(--am-ease),
    transform var(--am-fast) var(--am-ease);
}

/* Полоса стоит над кромкой, а не на ней: без запаса снизу она легла бы на границу строки и читалась как подчёркивание. */
.am-row--bar .am-row__hit {
  padding-bottom: 14px;
}

/* Отступ под правку держится всегда, а не только под курсором: иначе название с оценкой дёргались при наведении. */
.am-row--edit .am-row__hit {
  padding-right: 50px;
}

.am-row__art {
  position: relative;
  flex: none;
  width: 46px;
  background: var(--am-fill-2);
  border: 1px solid var(--am-line-soft);
}

.am-row__art--empty {
  display: grid;
  place-items: center;
  font-size: 18px;
  color: var(--am-faint);
}

.am-row__text {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.am-row__name {
  overflow: hidden;
  font-family: var(--am-heading-font);
  font-size: 15px;
  font-weight: 700;
  line-height: 1.25;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.am-row--art .am-row__name {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  white-space: normal;
  overflow-wrap: anywhere;
}

.am-row__facts {
  display: flex;
  flex-wrap: wrap;
  gap: 1px 6px;
  align-items: center;
  font-size: 12px;
  color: var(--am-dim);
}

.am-row__repeat {
  display: inline-flex;
  align-items: center;
  gap: 3px;
}
.am-row__repeat .am-tile-mark {
  width: 1em;
  height: 1em;
  color: inherit;
}
.am-row__live {
  color: var(--am-good);
}

/* Анонс тише идущего сезона: событие будущее, а не сегодняшнее. */
.am-row__soon {
  color: var(--am-link-text);
}

/* Полоса пройденного тянется до правого края строки: короткий отрезок посреди не давал
   шкалы. Поток разметки не трогает — иначе строка с полосой была бы выше. */
.am-row__line {
  position: absolute;
  right: 18px;
  bottom: 7px;
  left: 10px;
  width: auto;
  height: 4px;
  border-radius: var(--am-r-cap);
}

/* В строке с постером полоса начинается от текста, а не из-под обложки: постер выше полосы и перекрывал её левый конец.
   Край здесь не капсула, а мягкий угол, поэтому справа хватает шестнадцати. */
.am-row--art .am-row__line {
  right: 16px;
  left: 64px;
}

/* При кнопке правки полоса не дотягивается до края: иначе её конец уходит под круг и сто процентов от девяноста не отличить. */
.am-row--edit .am-row__line {
  right: 50px;
}

.am-row__mark {
  flex: none;
  white-space: nowrap;
  font-size: 12.5px;
  font-weight: 700;
  color: var(--am-warn);
  font-variant-numeric: tabular-nums;
}

.am-row__edit {
  position: absolute;
  top: 50%;
  right: 3px;
  display: grid;
  place-items: center;
  width: var(--am-touch);
  height: var(--am-touch);
  padding: 0;
  color: var(--am-dim);
  cursor: pointer;
  background: transparent;
  border: 0;
  border-radius: var(--am-r-s);
  transform: translateY(-50%);
}

.am-row__edit :deep(svg) {
  color: inherit;
}

.am-row__status {
  display: inline-flex;
}
.am-row__status :deep(svg) {
  width: 14px;
  height: 14px;
}
</style>
