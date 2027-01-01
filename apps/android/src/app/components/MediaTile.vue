<script setup lang="ts">
import MissingArt from '../../../../../packages/discovery/shelves/MissingArt.vue'
import AgeBadge from '../../../../../packages/discovery/shelves/AgeBadge.vue'
// Плитка аниме. Действия витрины доступны через меню долгого нажатия.
import { computed } from 'vue'

import type { PlayMark } from '@/core/playable'

import { playMarkLabel, releaseWord, soonHint, soonWord, statusGlyph, statusWord } from '../labels'
import ArtworkImage from '../../../../../packages/discovery/shelves/ArtworkImage.vue'
import SakuraBloom from './SakuraBloom.vue'
import TileMark from '../../../../../packages/discovery/shelves/TileMark.vue'

import { useCardIntent } from '../../../../../packages/discovery/shelves/card-intent'
interface Props {
  previewId?: number
  deferArt?: boolean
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
  /** Текущая или несопоставленная часть франшизы без перехода. */
  inactive?: boolean
  /** Кнопка правки записи: только там, где запись уже есть. */
  editable?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  previewId: 0,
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
  inactive: false,
  editable: false,
})

const emit = defineEmits<{ (e: 'open'): void; (e: 'edit'): void }>()

/** Подложка в тон обложки: серый прямоугольник на месте картинки выглядит брошенным. */
const artStyle = computed(() => ({
  background: props.color ?? 'linear-gradient(160deg, var(--am-panel-2), var(--am-bg-2))',
}))

const compactCount = computed(() => props.own?.replace(/\s*\/\s*/g, '/').replace(/\s*эп\.$/, ''))

/** Ширина полосы счёта. За края шкалы не выходим даже при чужом странном счёте. */
const donePart = computed(() => `${Math.round(Math.min(1, Math.max(0, props.done)) * 100)}%`)

/** Подсказка отметки повторов; цифры на плитке нет: она читалась бы второй оценкой. */
const repeatHint = computed(() => `Повторных просмотров: ${props.repeat}`)

/** Метка доступности. У анонса её нет: метка анонса уже сказала то же.
 *  В правом нижнем углу, а не среди меток: она про плеер, а не про аниме. */
const playMark = computed(() => (props.soon ? null : props.play))

/** Подсказка метки: сам знак без подписи, всё словами говорится здесь. */
const playHint = computed(() => playMarkLabel(playMark.value))

const listGlyph = computed(() => statusGlyph(props.listStatus))
const listHint = computed(() => statusWord(props.listStatus))
const intent = useCardIntent(() => props.previewId, 0)
</script>

<template>
  <li class="am-tile" :class="{ 'am-tile--scored': score }">
    <button
      v-tip="title"
      class="am-tile__hit"
      @pointerdown="intent.start"
      @pointercancel="intent.cancel"
      type="button"
      :disabled="inactive"
      @click="emit('open')"
    >
      <span class="am-poster am-tile__art">
        <template v-if="!deferArt">
          <span class="am-tile__visual">
            <ArtworkImage class="am-tile__cover" :src="cover" :style="artStyle">
              <template #placeholder="{ pending }">
                <MissingArt v-if="!pending" />
              </template>
            </ArtworkImage>
            <span class="am-tile__sheen" aria-hidden="true" />
          </span>

          <AgeBadge
            v-if="adult || regulated"
            :tone="adult ? 'red' : 'blue'"
            class="am-tile__age"
            :class="{ 'am-tile__age--regulated': !adult }"
          />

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
          <span
            v-if="$slots.rank || listHint || soon || own || playMark !== null"
            class="am-tile__edge"
            :class="{ 'am-tile__edge--rank': $slots.rank }"
          >
            <slot name="rank" />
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
              <span v-if="own" class="am-tile__own" :aria-label="own">
                <span class="am-tile__full">{{ own }}</span>
                <span class="am-tile__compact">{{ compactCount }}</span>
              </span>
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
        </template>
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

    <!-- Знак ползунков: правятся параметры записи, а не текст (карандаш занят меткой комментария). -->
    <button
      v-if="editable"
      v-tip="'Изменить запись'"
      class="am-tile__edit"
      type="button"
      aria-label="Изменить запись"
      @click="emit('edit')"
    >
      <SakuraBloom v-if="!deferArt" />
      <TileMark class="am-tile__edit-sign" name="edit" />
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
  gap: 6px;
  width: 100%;
  padding: 0;
  font: inherit;
  color: var(--am-text);
  text-align: left;
  cursor: pointer;
  background: none;
  border: 0;
}

.am-tile__hit:disabled {
  cursor: default;
  opacity: 1;
  -webkit-text-fill-color: currentcolor;
}

.am-tile__art {
  /* Одна скруглённая маска для всех слоёв, в том числе во время масштабирования. */
  isolation: isolate;
  --poster-bleed: 2px;
  --poster-cut: calc(var(--am-poster-radius) + 1px);
  container: poster / inline-size;
  width: 100%;
  position: relative;
  display: block;
  transition:
    box-shadow var(--am-mid) var(--am-ease),
    border-color var(--am-mid) var(--am-ease);
}

/* Запас под обрезку при округлении дробных размеров в WebView. */
.am-tile__visual {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

/* Не смешиваем цвет обложки с полупрозрачными пикселями скругления. */
.am-tile__art:has(> .am-tile__edge) > .am-tile__visual {
  clip-path: inset(0 0 var(--poster-cut));
}

.am-tile__visual > .am-tile__cover {
  inset: calc(-1 * var(--poster-bleed));
}

/* Обратная связь по нажатию задаётся общей темой, без наведения мыши. */
.am-tile__sheen {
  position: absolute;
  pointer-events: none;
  display: none;
}

@media (hover: hover) and (prefers-reduced-motion: no-preference) {
  .am-tile__hit:enabled:hover .am-tile__sheen {
    display: block;
  }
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
}

.am-tile__score {
  right: 8px;
  background: #101725eb;
}

.am-tile__edge {
  isolation: isolate;
  position: absolute;
  inset: auto 0 0;
  display: flex;
  gap: 7px;
  align-items: center;
  padding: 18px 8px 8px;
  color: var(--am-on-art);
  font-size: 11px;
  line-height: 1.3;
}

.am-tile__edge::before {
  content: '';
  position: absolute;
  z-index: -1;
  inset: 0 calc(-1 * var(--poster-bleed)) calc(-1 * var(--poster-bleed));
  background: linear-gradient(
    transparent,
    #090e19ed 62%,
    #090e19 calc(100% - var(--poster-bleed) - var(--poster-cut) - 2px)
  );
  pointer-events: none;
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

.am-tile :is(.am-tile__score, .am-tile__soon, .am-tile__extras) .am-tile-mark {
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

/* «Нет в каталоге»: погашенный перечёркнутый знак. Это про наш плеер, а не про аниме,
   поэтому метка молчит — ни ореола, ни роста под курсором. */
.am-tile__play--none {
  color: color-mix(in srgb, var(--am-on-art) 40%, transparent);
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
  font-family: var(--am-heading-font);
  font-size: 13.5px;
  font-weight: 700;
  line-height: 1.35;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  transition: color var(--am-fast) var(--am-ease);
}

html[data-am-family='standard'] .am-tile__name {
  font-size: 15px;
}

.am-tile__meta {
  display: flex;
  gap: 4px;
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

/* Сама кнопка занимает 44 px, а её подложка и значок остаются компактными. */
.am-tile__edit {
  --am-bloom-deep: var(--am-art-deep);
  --am-bloom-petal: color-mix(in srgb, var(--am-sakura) 34%, var(--am-art-deep));
  --am-bloom-out: -6px;

  position: absolute;
  inset: 0 0 auto auto;
  z-index: 2;
  display: grid;
  place-items: center;
  width: var(--am-touch);
  height: var(--am-touch);
  padding: 0;
  color: var(--am-on-art);
  cursor: pointer;
  background: none;
  border: 0;
  border-radius: 50%;
}

.am-tile--scored .am-tile__edit {
  top: 28px;
}

.am-tile__edit-sign {
  position: relative;
  color: inherit;
}

.am-tile__compact {
  display: none;
}

@container poster (max-width: 156px) {
  .am-tile__edge {
    padding-inline: 5px;
    gap: 3px;
  }
  .am-tile__details {
    gap: 3px;
  }
  .am-tile__age,
  .am-tile__score {
    top: 5px;
    padding-inline: 4px;
    gap: 2px;
  }
  .am-tile__age {
    left: 5px;
  }
  .am-tile__score {
    right: 5px;
  }
}
@container poster (max-width: 136px) {
  .am-tile__age,
  .am-tile__score {
    top: 4px;
    min-height: 18px;
    padding-inline: 4px;
    font-size: 10px;
  }

  .am-tile__age {
    left: 4px;
  }
  .am-tile__score {
    right: 4px;
  }
  .am-tile__full {
    display: none;
  }
  .am-tile__compact {
    display: inline;
  }
  .am-tile__edge {
    padding: 14px 4px 6px;
    gap: 2px;
    font-size: 10px;
  }
  .am-tile__states {
    flex: none;
    gap: 3px;
  }
  .am-tile__list-status,
  .am-tile__list-status .am-tile-mark {
    width: 14px;
    height: 14px;
  }
  .am-tile__details {
    gap: 2px;
  }
}

@container poster (max-width: 99px) {
  .am-tile__age + .am-tile__score {
    top: 25px;
    right: auto;
    left: 4px;
  }
  .am-tile__edge {
    flex-wrap: wrap;
  }
  .am-tile__details {
    min-width: max-content;
  }
}
.am-tile__edge--rank {
  --rank-position: static;
  flex-wrap: nowrap;
}
.am-tile__edge--rank .am-tile__states {
  position: absolute;
  bottom: calc(100% - 12px);
  left: 5px;
  max-width: calc(100% - 10px);
  padding: 2px;
  background: rgb(10 14 23 / 75%);
  border-radius: 4px;
}
.am-tile__edge--rank .am-tile__details {
  min-width: 0;
}
</style>
