<script setup lang="ts">
import CatalogImage from '../../../../../packages/discovery/shelves/CatalogImage.vue'
import AgeBadge from '../../../../../packages/discovery/shelves/AgeBadge.vue'
// Строка списка: то же аниме, что на плитке, но в один этаж; два вида — без постера и с миниатюрой.
// Кнопка правки — сестра строки, а не её содержимое: кнопку в кнопку вложить нельзя, браузер выкидывает её наружу.

import { useCardIntent } from '../../../../../packages/discovery/shelves/card-intent'
import { computed } from 'vue'
import { statusList } from '../labels'
import TileMark from '../../../../../packages/discovery/shelves/TileMark.vue'

const props = withDefaults(
  defineProps<{
    previewId?: number
    title: string
    facts?: string
    cover?: string | null
    color?: string | null
    status?: string | null
    mark?: string | null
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
    status: null,
    mark: null,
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
const badge = computed(() => statusList().find((status) => status.key === props.status))
const intent = useCardIntent(() => props.previewId, 500)
</script>

<template>
  <li class="am-row" :class="{ 'am-row--art': art, 'am-row--edit': editable }">
    <button
      v-tip="title"
      class="am-row__hit"
      @focus="intent.start"
      @blur="intent.cancel"
      type="button"
      @click="emit('open')"
    >
      <CatalogImage
        v-if="art"
        class="am-row__art"
        :src="cover"
        :alt="title"
        loading="lazy"
        decoding="async"
      />

      <span v-if="badge" role="img" :aria-label="badge.title" :data-status="badge.key"
        ><TileMark :name="badge.glyph"
      /></span>
      <span class="am-row__text">
        <span class="am-row__name">{{ title }}</span>

        <span class="am-row__facts">
          <span v-if="facts">{{ facts }}</span>

          <span v-if="repeat > 0">↻ {{ repeat }}</span>
          <span v-if="ongoing" class="am-row__live">идёт</span>
          <span v-else-if="soon" class="am-row__soon">анонс</span>
          <AgeBadge v-if="adult || regulated" :tone="adult ? 'red' : 'blue'" />
        </span>
      </span>

      <span class="am-row__progress">
        <span>{{ own }}</span>
        <span v-if="done > 0" v-tip="barHint()" class="am-line">
          <span class="am-line__fill" :style="{ width: barWidth() }" />
        </span>
      </span>
      <span class="am-row__mark">{{ mark || '—' }}</span>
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
      <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
        <path d="M2.2 5.4h6.1M11.3 5.4h2.5M2.2 10.6h2.5M7.6 10.6h6.2" />
        <circle cx="9.8" cy="5.4" r="1.7" />
        <circle cx="6.1" cy="10.6" r="1.7" />
      </svg>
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
  gap: 12px;
  align-items: center;
  width: 100%;
  min-height: 46px;
  padding: 7px 14px;
  font: inherit;
  color: inherit;
  text-align: left;
  cursor: pointer;
  background: var(--am-fill-1);
  border: 1px solid var(--am-line-soft);
  border-radius: var(--am-r-cap);
  transition:
    color var(--am-fast) var(--am-ease),
    background-color var(--am-fast) var(--am-ease),
    border-color var(--am-fast) var(--am-ease),
    transform var(--am-fast) var(--am-ease);
}

/* Строка с миниатюрой выше и уже не капсула: капсула высотой в 74 пикселя читается таблеткой, и прямоугольный постер в неё не вписывается. */
.am-row--art .am-row__hit {
  min-height: 74px;
  padding: 8px 16px 8px 10px;
  border-radius: var(--am-r-m);
}

/* Отступ под правку держится всегда, а не только под курсором: иначе название с оценкой дёргались при наведении. */
.am-row--edit .am-row__hit {
  padding-right: 48px;
}

.am-row__hit:hover:where(:not(.am-lite *)),
.am-row__hit:focus-visible {
  background: var(--am-hover);
  border-color: rgb(var(--am-accent-rgb) / 0.45);
  transform: translateY(-1px);
}

.am-row__hit:hover:where(:not(.am-lite *)) .am-row__name,
.am-row__hit:focus-visible .am-row__name {
  color: var(--am-accent);
}

.am-row__art {
  flex: none;
  width: 40px;
  height: 58px;
  object-fit: cover;
  background: var(--am-fill-2);
  border: 1px solid var(--am-line-soft);
  border-radius: var(--am-r-s);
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

/* Название в одну строку с отсечкой: ровный шаг строк важнее полного имени — полное покажет подпись. */
.am-row__name {
  overflow: hidden;
  font-size: 13.5px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
  transition: color var(--am-fast) var(--am-ease);
}

.am-row__facts {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  font-size: 12px;
  color: var(--am-faint);
}

.am-row__live {
  color: var(--am-good);
}

/* Анонс тише идущего сезона: событие будущее, а не сегодняшнее. */
.am-row__soon {
  color: var(--am-accent);
}

.am-row__mark {
  flex: none;
  font-size: 12.5px;
  font-weight: 700;
  color: var(--am-warn);
  font-variant-numeric: tabular-nums;
}

/* Правка лежит поверх правого края строки и просыпается под курсором. Полностью прятать нельзя:
   с клавиатуры до неё надо доезжать, поэтому гаснет она прозрачностью, а не display: none. */
.am-row__edit {
  position: absolute;
  top: 50%;
  right: 9px;
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  padding: 0;
  color: var(--am-dim);
  cursor: pointer;
  background: var(--am-fill-2);
  border: 1px solid var(--am-line-soft);
  border-radius: var(--am-r-cap);
  opacity: 0;
  transition:
    color var(--am-fast) var(--am-ease),
    background-color var(--am-fast) var(--am-ease),
    border-color var(--am-fast) var(--am-ease),
    opacity var(--am-fast) var(--am-ease);
  transform: translateY(-50%);
}

.am-row:hover:where(:not(.am-lite *)) .am-row__edit,
.am-row:focus-within .am-row__edit {
  opacity: 1;
}

.am-row__edit:hover:where(:not(.am-lite *)),
.am-row__edit:focus-visible {
  color: var(--am-accent);
  background: var(--am-hover);
  border-color: rgb(var(--am-accent-rgb) / 0.55);
  opacity: 1;
}

.am-row__edit svg {
  width: 16px;
  height: 16px;
  fill: none;
  stroke: currentcolor;
  stroke-width: 1.5;
  stroke-linecap: round;
}

/* Где курсора нет вовсе — кнопка видна сразу: навести пальцем нельзя. */
@media (hover: none) {
  .am-row__edit {
    opacity: 1;
  }
}

@media (prefers-reduced-motion: reduce) {
  .am-row__hit:hover:where(:not(.am-lite *)),
  .am-row__hit:focus-visible {
    transform: none;
  }
}
</style>
