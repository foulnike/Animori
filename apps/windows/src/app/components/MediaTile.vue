<script setup lang="ts">
// Плитка аниме: постер, название, метки; данных сама не добывает. Отклик наведения — на <li>,
// а не на кнопке открытия, чтобы переход к крестику не гасил постер. Правка справа, крестик слева.
import { computed } from 'vue'

import type { PlayMark } from '@/core/playable'

import { playMarkLabel, releaseWord, soonHint, soonWord, statusGlyph, statusWord } from '../labels'
import ArtworkImage from './ArtworkImage.vue'
import SakuraBloom from './SakuraBloom.vue'
import TileMark from './TileMark.vue'

interface Props {
  title: string
  /** Короткая подпись под названием: вид, год, части. */
  facts?: string
  cover?: string | null
  /** Цвет обложки для подложки, пока картинка едет. */
  color?: string | null
  /** Оценка сервера: правый верхний угол постера. */
  score?: string | null
  /** Статус в своём списке. */
  listStatus?: string | null
  /** Своя оценка с обозначением шкалы. */
  ownScore?: string | null
  /** Сколько раз пройдено повторно: знак без цифры, счёт — в подсказке. */
  repeat?: number
  /** Свой комментарий: знак с текстом в подсказке. */
  note?: string | null
  /** Идёт ли сезон прямо сейчас. */
  ongoing?: boolean
  /** Ни одной части ещё не вышло: метка анонса. */
  soon?: boolean
  /** Состояние проверки у источников видео. */
  play?: PlayMark | null
  /** Свой счёт частей строкой вида «7 / 12». */
  own?: string | null
  /** Доля пройденного от нуля до единицы: полоса внизу постера. */
  done?: number
  adult?: boolean
  /** Регулируемое содержимое по тегам: синяя плашка 18+. */
  regulated?: boolean
  /** Крестик «не интересует» поверх постера: только для плиток витрины. */
  hidable?: boolean
  /** Кнопка правки записи: только там, где запись уже есть. */
  editable?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  facts: '',
  cover: null,
  color: null,
  score: null,
  listStatus: null,
  ownScore: null,
  repeat: 0,
  note: null,
  ongoing: false,
  soon: false,
  play: null,
  own: null,
  done: 0,
  adult: false,
  regulated: false,
  hidable: false,
  editable: false,
})

const emit = defineEmits<{ (e: 'open'): void; (e: 'hide'): void; (e: 'edit'): void }>()

/** Подложка в тон обложки: серый прямоугольник на месте картинки выглядит брошенным. */
const artStyle = computed(() => ({
  background: props.color ?? 'linear-gradient(160deg, var(--am-panel-2), var(--am-bg-2))',
}))

/** Первая буква названия — для аниме без обложки. */
const letter = computed(() => props.title.trim().charAt(0).toUpperCase() || '?')

/** Ширина полосы счёта. За края шкалы не выходим даже при чужом странном счёте. */
const donePart = computed(() => `${Math.round(Math.min(1, Math.max(0, props.done)) * 100)}%`)

/** Подсказка отметки повторов; цифры на плитке нет: она читалась бы второй оценкой. */
const repeatHint = computed(() => `Повторных просмотров: ${props.repeat}`)

/** Метка доступности. У анонса её нет: метка анонса уже сказала то же.
 *  В правом нижнем углу, а не среди меток: она про плеер, а не про аниме. */
const playMark = computed(() => (props.soon ? null : props.play))

/** Подсказка метки: сам знак без подписи, всё словами говорится здесь. */
const playHint = computed(() => playMarkLabel(playMark.value))

const ageHint = computed(() =>
  props.adult ? '18+. Сексуальный контент' : '18+. Потенциально неприемлемые теги',
)

const listGlyph = computed(() => statusGlyph(props.listStatus))
const listHint = computed(() => statusWord(props.listStatus))
</script>

<template>
  <li
    class="am-tile"
    :class="{
      'am-tile--age': adult || regulated,
      'am-tile--scored': score,
    }"
  >
    <button v-tip="title" class="am-tile__hit" type="button" @click="emit('open')">
      <span class="am-poster am-tile__art" :style="artStyle">
        <ArtworkImage :src="cover">
          <template #placeholder="{ pending }">
            <span v-if="!pending" class="am-tile__letter" aria-hidden="true">{{ letter }}</span>
          </template>
        </ArtworkImage>

        <span class="am-tile__sheen" aria-hidden="true" />

        <span
          v-if="adult || regulated"
          v-tip="ageHint"
          class="am-tile__age"
          :class="{ 'am-tile__age--regulated': !adult }"
          role="img"
          :aria-label="ageHint"
        >
          <TileMark v-if="!adult" name="tag" />
          18+
        </span>

        <span
          v-if="score"
          v-tip="`Рейтинг AniList: ${score}`"
          class="am-tile__score"
          role="img"
          :aria-label="`Рейтинг AniList: ${score}`"
        >
          <TileMark name="star" />
          {{ score }}
        </span>

        <slot name="poster" />
        <span v-if="listHint || soon || own || playMark !== null" class="am-tile__edge">
          <span v-if="listHint || soon" class="am-tile__states">
            <span
              v-if="listHint"
              v-tip="listHint"
              class="am-tile__list-status"
              :data-list-status="listStatus"
              role="img"
              :aria-label="listHint"
            >
              <TileMark :name="listGlyph" />
            </span>
            <span v-if="soon" v-tip="soonHint()" class="am-tile__soon">
              <TileMark name="calendar" />
              <span>{{ soonWord() }}</span>
            </span>
          </span>
          <span v-if="own || playMark !== null" class="am-tile__details">
            <span v-if="own" class="am-tile__own">{{ own }}</span>
            <span
              v-if="playMark !== null"
              v-tip="playHint"
              class="am-tile__play"
              :class="{
                'am-tile__play--none': playMark === 'no',
                'am-play-checking': playMark === 'checking',
              }"
              role="img"
              :aria-label="playHint"
            />
          </span>
        </span>

        <span v-if="done > 0" class="am-tile__line">
          <span class="am-tile__fill" :style="{ width: donePart }" />
        </span>
      </span>

      <span class="am-tile__caption">
        <span class="am-tile__name">{{ title }}</span>
        <span class="am-tile__meta">
          <span v-if="facts" class="am-tile__facts">{{ facts }}</span>
          <span v-if="ownScore" v-tip="'Моя оценка'" class="am-tile__my-score">{{ ownScore }}</span>
          <span v-if="repeat > 0 || note" class="am-tile__extras">
            <span v-if="repeat > 0" v-tip="repeatHint" role="img" :aria-label="repeatHint">
              <TileMark name="repeat" />
            </span>
            <span v-if="note" v-tip="note" role="img" aria-label="Есть заметка">
              <TileMark name="note" />
            </span>
          </span>
        </span>
        <span v-if="ongoing && !soon" class="am-tile__live">{{ releaseWord('RELEASING') }}</span>
      </span>
    </button>

    <!-- Имя даёт aria-label: знак спрятан от чтецов, подсказка слоем в body имя не даёт.
         Подложка — цветок SakuraBloom.vue, а не фон и не рамка. -->
    <button
      v-if="hidable"
      v-tip="'Не интересует'"
      class="am-tile__hide"
      type="button"
      aria-label="Не интересует"
      @click="emit('hide')"
    >
      <SakuraBloom />
      <span class="am-tile__hide-sign" aria-hidden="true">✕</span>
    </button>

    <!-- Знак ползунков: правятся параметры записи, а не текст (карандаш занят меткой комментария). -->
    <button
      v-if="editable"
      v-tip="'Изменить запись'"
      class="am-tile__edit"
      type="button"
      aria-label="Изменить запись"
      @click="emit('edit')"
    >
      <SakuraBloom />
      <svg class="am-tile__edit-sign" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
        <path d="M2.2 5.4h6.1M11.3 5.4h2.5M2.2 10.6h2.5M7.6 10.6h6.2" />
        <circle cx="9.8" cy="5.4" r="1.7" />
        <circle cx="6.1" cy="10.6" r="1.7" />
      </svg>
    </button>
  </li>
</template>

<style scoped>
/* Цвета поверх постера не тематические: завеса тёмная во всех темах.
   --am-art-deep — плотный вариант: полупрозрачный фон у самоналоженных фигур шёл бы швами. */
.am-tile {
  --am-on-art: #eef3fb;
  --am-art-deep: #0b1017;

  position: relative;
  min-width: 0;
}

.am-tile__hit {
  display: flex;
  flex-direction: column;
  gap: 10px;
  width: 100%;
  padding: 0;
  font: inherit;
  color: var(--am-text);
  text-align: left;
  cursor: pointer;
  background: none;
  border: 0;
}

html[data-am-family='standard'] .am-tile__hit {
  gap: 6px;
}

.am-tile__art {
  position: relative;
  display: block;
  transition:
    box-shadow var(--am-mid) var(--am-ease),
    border-color var(--am-mid) var(--am-ease);
}

@media (prefers-reduced-motion: no-preference) {
  .am-tile:is(:hover, :has(:focus-visible)) .am-tile__art :deep(.am-artwork__image) {
    transform: scale(1.025);
  }
}

.am-tile:hover .am-tile__name {
  color: var(--am-accent);
}

.am-tile__letter {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 34px;
  font-weight: 700;
  color: color-mix(in srgb, var(--am-on-art) 30%, transparent);
}

/* Блик пробегает по постеру один раз на наведение: постоянное свечение
   в сетке на сотню плиток было бы рябью. */
.am-tile__sheen {
  position: absolute;
  inset: -40% -20%;
  background: linear-gradient(
    104deg,
    transparent 44%,
    color-mix(in srgb, var(--am-on-art) 20%, transparent) 50%,
    transparent 56%
  );
  transform: translateX(-130%);
  transition: transform var(--am-slow) var(--am-ease);
  pointer-events: none;
}

.am-tile:hover .am-tile__sheen {
  transform: translateX(130%);
}

.am-tile__age,
.am-tile__score {
  position: absolute;
  top: 8px;
  display: inline-flex;
  gap: 4px;
  align-items: center;
  min-height: 22px;
  padding-inline: 6px;
  border-radius: 3px;
  font-size: 11px;
  font-weight: 700;
  line-height: 1;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
  color: var(--am-on-art);
}

.am-tile__age {
  left: 8px;
  background: #a82d43;
}

.am-tile__age--regulated {
  background: #254c83;
}

.am-tile__score {
  right: 8px;
  background: #101725eb;
}

.am-tile__edge {
  position: absolute;
  inset: auto 0 0;
  display: flex;
  gap: 7px;
  align-items: center;
  padding: 18px 8px 8px;
  background: linear-gradient(transparent, #090e19ed 66%);
  color: var(--am-on-art);
  font-size: 11px;
  line-height: 1.3;
}

.am-tile__states {
  display: flex;
  gap: 6px;
  align-items: center;
  min-width: 0;
}

.am-tile__soon,
.am-tile__details {
  display: inline-flex;
  gap: 4px;
  align-items: center;
  min-width: 0;
}

.am-tile__list-status {
  display: grid;
  flex: none;
  place-items: center;
  width: 18px;
  height: 18px;
  color: #c5cedd;
}

.am-tile__list-status .am-tile-mark {
  width: 17px;
  height: 17px;
  color: inherit;
  stroke-width: 2;
}

.am-tile__list-status[data-list-status='CURRENT'] {
  color: #8bc5ff;
}

.am-tile__list-status[data-list-status='REPEATING'] {
  color: #c6adff;
}

.am-tile__list-status[data-list-status='PLANNING'] {
  color: #f5d17b;
}

.am-tile__list-status[data-list-status='COMPLETED'] {
  color: #87dcab;
}

.am-tile__list-status[data-list-status='PAUSED'] {
  color: #ffad7b;
}

.am-tile__list-status[data-list-status='DROPPED'] {
  color: #ff91a4;
}

.am-tile__soon > span,
.am-tile__own {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.am-tile__soon {
  font-weight: 650;
  color: #b7c8ff;
}

.am-tile__details {
  gap: 7px;
  margin-inline-start: auto;
  color: #c5cedd;
  font-variant-numeric: tabular-nums;
}

.am-tile :is(.am-tile__age, .am-tile__score, .am-tile__soon, .am-tile__extras) .am-tile-mark {
  width: 11px;
  height: 11px;
  color: inherit;
}

.am-tile .am-tile__score .am-tile-mark {
  color: #d7c08d;
}

/* Метка доступности: голый Play с тенью, без слов и без оправы — объёмная монета перетягивала
 * взгляд с обложек. */
.am-tile__play {
  --am-play-shade: drop-shadow(0 1px 3px var(--am-veil));

  display: grid;
  flex: none;
  place-items: center;
  width: 12px;
  height: 14px;
  color: color-mix(in srgb, var(--am-on-art) 86%, transparent);
  filter: var(--am-play-shade);
  transition:
    color var(--am-fast) var(--am-ease),
    filter var(--am-mid) var(--am-ease),
    transform var(--am-mid) var(--am-ease);
}

/* Сам знак: clip-path держит треугольник в центре и позволяет перечёркивание поверх;
   полпикселя вправо — оптическая правка центра тяжести. */
.am-tile__play:not(.am-play-checking)::before {
  grid-area: 1 / 1;
  width: 9px;
  height: 11px;
  content: '';
  background: currentcolor;
  clip-path: polygon(0 0, 100% 50%, 0 100%);
  transform: translateX(0.5px);
}

.am-tile:is(:hover, :has(:focus-visible)) .am-tile__play:where(:not(.am-play-checking)) {
  color: var(--am-on-art);
  filter: var(--am-play-shade) drop-shadow(0 0 7px rgb(var(--am-accent-rgb) / 0.55));
  transform: scale(1.12);
}

/* «Нет в каталоге»: погашенный перечёркнутый знак. Это про наш плеер, а не про аниме,
   поэтому метка молчит — ни ореола, ни роста под курсором. */
.am-tile__play--none {
  color: color-mix(in srgb, var(--am-on-art) 40%, transparent);
}

.am-tile:hover .am-tile__play--none,
.am-tile:has(:focus-visible) .am-tile__play--none {
  color: color-mix(in srgb, var(--am-on-art) 62%, transparent);
  filter: var(--am-play-shade);
  transform: none;
}

/* Черта от края до края: короткий штрих читался царапиной. Тёмная обводка
   отделяет её от знака: два светлых слоя одного цвета слиплись бы в пятно. */
.am-tile__play--none::after {
  grid-area: 1 / 1;
  width: 17px;
  height: 1.5px;
  content: '';
  background: currentcolor;
  border-radius: 1px;
  box-shadow: 0 0 0 1.5px color-mix(in srgb, var(--am-veil) 78%, transparent);
  transform: rotate(-45deg);
}

.am-tile__line {
  position: absolute;
  right: 0;
  bottom: 0;
  left: 0;
  height: 3px;
  background: color-mix(in srgb, var(--am-on-art) 18%, transparent);
}

.am-tile__fill {
  display: block;
  height: 100%;
  background: linear-gradient(90deg, var(--am-accent), var(--am-accent-2));
  box-shadow: 0 0 10px rgb(var(--am-accent-rgb) / 0.5);
  transition: width var(--am-slow) var(--am-ease);
}

.am-tile__caption {
  display: grid;
  grid-template-rows: auto 1lh;
  gap: 3px;
  font-size: 11.5px;
  line-height: 1.5;
}

.am-tile__name {
  display: -webkit-box;
  min-block-size: 2lh;
  overflow: hidden;
  overflow-wrap: anywhere;
  font-size: 13.5px;
  font-weight: 600;
  line-height: 1.35;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  transition: color var(--am-fast) var(--am-ease);
}

html[data-am-family='standard'] .am-tile__name {
  font-family: var(--am-display-serif);
  font-size: 15px;
}

.am-tile__meta {
  display: flex;
  gap: 7px;
  align-items: center;
  min-width: 0;
  color: var(--am-dim);
}

.am-tile__facts {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.am-tile__live,
.am-tile__extras {
  display: inline-flex;
  gap: 4px;
  align-items: center;
  white-space: nowrap;
}

.am-tile__live {
  color: var(--am-good);
}

.am-tile__live::before {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: currentcolor;
  content: '';
}

.am-tile__my-score {
  color: var(--am-text);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.am-tile__extras {
  gap: 7px;
  margin-inline-start: auto;
}

.am-tile__extras > span {
  display: inline-flex;
}

/* Действия появляются под угловыми метками, когда эти углы заняты. */
.am-tile__hide {
  --am-bloom-deep: var(--am-art-deep);
  --am-bloom-petal: color-mix(in srgb, var(--am-sakura) 34%, var(--am-art-deep));
  --am-bloom-out: 2px;

  position: absolute;
  top: 8px;
  left: 8px;
  z-index: 2;
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  padding: 0;
  font: inherit;
  font-size: 12px;
  line-height: 1;
  color: var(--am-on-art);
  visibility: hidden;
  cursor: pointer;
  background: none;
  border: 0;
  border-radius: var(--am-r-cap);
  opacity: 0;
  transform: translate(-4px, -4px) scale(0.84);
  transform-origin: top left;
  transition:
    opacity var(--am-fast) var(--am-ease),
    visibility var(--am-fast) var(--am-ease),
    color var(--am-fast) var(--am-ease),
    transform var(--am-mid) var(--am-ease);
}

/* Цель нажатия расширена до 44 пикселей невидимой окантовкой. */
.am-tile__hide::before {
  position: absolute;
  inset: -8px;
  content: '';
}

.am-tile:hover .am-tile__hide,
.am-tile:has(:focus-visible) .am-tile__hide {
  visibility: visible;
  opacity: 1;
  transform: none;
}

/* Символ поверх цветка: без z-index позиционированный цветок накрыл бы знак. */
.am-tile__hide-sign {
  position: relative;
  z-index: 1;
  display: block;
  transition: transform var(--am-fast) var(--am-ease);
}

.am-tile__hide:hover > .am-tile__hide-sign,
.am-tile__hide:focus-visible > .am-tile__hide-sign {
  transform: translateY(-1px);
}

/* Правка записи собрана как крестик витрины, но растёт из верхнего правого угла. */
.am-tile__edit {
  --am-bloom-deep: var(--am-art-deep);
  --am-bloom-petal: color-mix(in srgb, var(--am-sakura) 34%, var(--am-art-deep));
  --am-bloom-out: 2px;

  position: absolute;
  top: 8px;
  right: 8px;
  z-index: 2;
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  padding: 0;
  font: inherit;
  line-height: 1;
  color: var(--am-on-art);
  visibility: hidden;
  cursor: pointer;
  background: none;
  border: 0;
  border-radius: var(--am-r-cap);
  opacity: 0;
  transform: translate(4px, -4px) scale(0.84);
  transform-origin: top right;
  transition:
    opacity var(--am-fast) var(--am-ease),
    visibility var(--am-fast) var(--am-ease),
    color var(--am-fast) var(--am-ease),
    transform var(--am-mid) var(--am-ease);
}

.am-tile__edit::before {
  position: absolute;
  inset: -8px;
  content: '';
}

.am-tile--age .am-tile__hide,
.am-tile--scored .am-tile__edit {
  top: 41px;
}

.am-tile:hover .am-tile__edit,
.am-tile:has(:focus-visible) .am-tile__edit {
  visibility: visible;
  opacity: 1;
  transform: none;
}

/* Знак поверх цветка — та же причина, что у крестика. Линии рисуются
   цветом текста, поэтому оттенки знака живут в одном правиле с кнопкой. */
.am-tile__edit-sign {
  position: relative;
  z-index: 1;
  display: block;
  width: 16px;
  height: 16px;
  fill: none;
  stroke: currentcolor;
  stroke-width: 1.5;
  stroke-linecap: round;
  transition: transform var(--am-fast) var(--am-ease);
}

.am-tile__edit:hover > .am-tile__edit-sign,
.am-tile__edit:focus-visible > .am-tile__edit-sign {
  transform: translateY(-1px);
}

/* Без курсора правка видна сразу: навести пальцем нельзя. Крестик сюда не входит:
   «не интересует» необратимо, и постоянный крестик ловился бы пальцем случайно. */
@media (hover: none) {
  .am-tile__edit {
    visibility: visible;
    opacity: 1;
    transform: none;
  }
}

/* Спокойное движение: системная просьба сильнее наших красот. */
@media (prefers-reduced-motion: reduce) {
  .am-tile:hover .am-tile__play,
  .am-tile:has(:focus-visible) .am-tile__play,
  .am-tile__hide,
  .am-tile__hide:hover > .am-tile__hide-sign,
  .am-tile__hide:focus-visible > .am-tile__hide-sign,
  .am-tile__edit,
  .am-tile__edit:hover > .am-tile__edit-sign,
  .am-tile__edit:focus-visible > .am-tile__edit-sign {
    transform: none;
  }

  .am-tile:hover .am-tile__sheen {
    transform: translateX(-130%);
  }
}
</style>
