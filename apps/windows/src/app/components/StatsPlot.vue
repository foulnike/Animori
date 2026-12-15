<script setup lang="ts">
// Столбцы и деления шкалы для оценок, итогов года и эпох.
import { computed } from 'vue'

interface PlotBar {
  key: string
  /** Подпись под столбиком. */
  label: string
  /** Значение над столбиком. */
  valueText: string
  /** Доля от потолка шкалы, 0..1. */
  share: number
  tip: string
  /** Год для раскрытия; 0 — столбик не раскрывается. */
  year: number
}

interface PlotTick {
  value: number
  text: string
}

/**
 * Оттенок краски. Три соседних цвета палитры — синий, фиолетовый, розовый: они смотрятся вместе в трёх темах. Зелёный с красным не занимаются: у темы они значат «хорошо» и «плохо».
 */
type PlotTone = 'accent' | 'violet' | 'sakura'

const props = defineProps<{
  bars: PlotBar[]
  ticks: PlotTick[]
  /** Оттенок краски; без него — синий. */
  tone?: PlotTone
  compact?: boolean
  selected?: number
}>()

const emit = defineEmits<{ pick: [year: number] }>()

/** Потолок шкалы: последнее деление, от него считаются высоты столбиков и положение сетки. */
const ceiling = computed(() => props.ticks[props.ticks.length - 1]?.value ?? 0)

/** Положение деления по вертикали, проценты от низа поля. */
function tickTop(tick: PlotTick): number {
  return ceiling.value > 0 ? (tick.value / ceiling.value) * 100 : 0
}

const axisWidth = computed(() => Math.max(3, ...props.ticks.map((tick) => tick.text.length + 1)))

/** Подписи оси X через одну на длинных рядах: иначе год и столбик не разойдутся. */
const labelStep = computed(() => {
  const count = props.bars.length
  if (count > 40) return 5
  if (count > 20) return 2
  return 1
})

const plotStyle = computed(() => {
  const minColumn = props.compact ? 24 : props.bars.length > 26 ? 30 : 46
  const labelWidth = Math.max(0, ...props.bars.map((bar) => bar.valueText.length)) + 1
  return {
    '--am-plot-col': `max(${minColumn}px, ${labelWidth}ch)`,
    minWidth: `calc(${props.bars.length} * var(--am-plot-col))`,
  }
})
</script>

<template>
  <div class="am-plot" :class="tone ? `am-plot--${tone}` : ''">
    <!-- Деления стоят вне прокручиваемого ряда: подписи оси не должны уезжать с годами. -->
    <div class="am-plot__axis" :style="{ inlineSize: `${axisWidth}ch` }" aria-hidden="true">
      <span
        v-for="tick in ticks"
        :key="tick.value"
        class="am-plot__tick"
        :style="{ bottom: `${tickTop(tick)}%` }"
      >
        {{ tick.text }}
      </span>
    </div>

    <div class="am-plot__scroll">
      <div class="am-plot__plot" :style="plotStyle">
        <div class="am-plot__tracks">
          <span
            v-for="tick in ticks"
            :key="tick.value"
            class="am-plot__grid-line"
            :style="{ bottom: `${tickTop(tick)}%` }"
            aria-hidden="true"
          />

          <ol class="am-plot__cols">
            <li v-for="bar in bars" :key="bar.key" class="am-plot__col">
              <!-- Раскрываемый год — кнопка: по клавиатуре до него было не дойти. -->
              <component
                :is="bar.year > 0 ? 'button' : 'div'"
                class="am-plot__hit"
                v-tip="bar.tip"
                :type="bar.year > 0 ? 'button' : undefined"
                :aria-label="bar.year > 0 ? bar.tip : undefined"
                :aria-pressed="
                  bar.year > 0 && selected !== undefined ? selected === bar.year : undefined
                "
                :style="{ '--am-plot-share': `${(bar.share * 100).toFixed(2)}%` }"
                @click="bar.year > 0 && emit('pick', bar.year)"
              >
                <span class="am-plot__bar" />
                <span class="am-plot__value" :aria-hidden="bar.year > 0 ? true : undefined">
                  {{ bar.valueText }}
                </span>
              </component>
            </li>
          </ol>
        </div>

        <ol class="am-plot__keys">
          <li
            v-for="(bar, at) in bars"
            :key="bar.key"
            :class="{ 'am-plot__key--selected': bar.year > 0 && bar.year === selected }"
          >
            {{ at % labelStep === 0 || (bar.year > 0 && bar.year === selected) ? bar.label : '' }}
          </li>
        </ol>
      </div>
    </div>
  </div>
</template>

<style scoped>
.am-plot {
  --am-plot-h: 180px;
  --am-plot-top: 24px;
  --am-plot-ink: var(--am-accent);
  display: flex;
  gap: 10px;
  width: 100%;
  /* Мышью область не выделяется: клик по столбику оставлял бы на краске прямоугольник
     выделения, а подсказка и раскрытие года от него не зависят. */
  user-select: none;
}

/* Фиолетовый и розовый — соседи синего по кругу, поэтому три графика в ряд читаются как
   одна палитра, а не как три разных графика. Зелёный с красным не занимаем: у темы они
   значат «хорошо» и «плохо», а красить ими график значило бы выдавать его за оценку. */
.am-plot--violet {
  --am-plot-ink: var(--am-accent-2);
}

/* Розовый у темы пастельный: на светлой подложке к низу столбика он бы рассыпался, поэтому
   подмешиваем немного красного. На тёмной подложке это лишь чуть плотнее того же тона. */
.am-plot--sakura {
  --am-plot-ink: color-mix(in srgb, var(--am-sakura) 78%, var(--am-bad));
}

/* Деления шкалы стоят вне прокручиваемого ряда и на своих линиях. */
.am-plot__axis {
  position: relative;
  flex: none;
  min-inline-size: 24px;
  height: var(--am-plot-h);
  margin-block-start: var(--am-plot-top);
  font-size: var(--am-stats-caption, 13px);
}

.am-plot__tick {
  position: absolute;
  right: 0;
  line-height: 1;
  color: var(--am-stats-secondary, var(--am-dim));
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  transform: translateY(50%);
}

.am-plot__scroll {
  flex: 1;
  min-width: 0;
  overflow-x: auto;
}

.am-plot__plot {
  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  font-size: var(--am-stats-caption, 13px);
  font-variant-numeric: tabular-nums;
}

.am-plot__value {
  position: absolute;
  inset-inline: 0;
  bottom: calc(var(--am-plot-share) + 5px);
  font-size: inherit;
  font-weight: 600;
  line-height: 1.2;
  color: var(--am-stats-secondary, var(--am-dim));
  text-align: center;
  white-space: nowrap;
  pointer-events: none;
  transition: bottom var(--am-mid) var(--am-ease);
}

.am-plot__hit[aria-pressed='true'] .am-plot__value {
  color: var(--am-text);
}

.am-plot__tracks {
  position: relative;
  height: var(--am-plot-h);
  margin-block-start: var(--am-plot-top);
}

.am-plot__grid-line {
  position: absolute;
  inset-inline: 0;
  border-block-start: 1px solid var(--am-line);
  pointer-events: none;
}

.am-plot__cols {
  position: relative;
  z-index: 1;
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: minmax(var(--am-plot-col, 46px), 1fr);
  height: 100%;
  margin: 0;
  padding: 0;
  list-style: none;
}

.am-plot__col {
  display: flex;
  align-items: flex-end;
  justify-content: center;
  height: 100%;
  min-width: 0;
}

.am-plot__hit {
  position: relative;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  width: 100%;
  height: 100%;
  padding: 0;
  background: none;
  border: 0;
  font: inherit;
}

button.am-plot__hit {
  cursor: pointer;
}

button.am-plot__hit:focus-visible {
  outline: none;
}

button.am-plot__hit:focus-visible::after {
  position: absolute;
  inset-block-end: 2px;
  width: 14px;
  height: 2px;
  border-radius: 2px;
  background: var(--am-text);
  content: '';
}

.am-plot__bar {
  width: 68%;
  max-width: 40px;
  height: var(--am-plot-share);
  background: var(--am-plot-ink);
  border-radius: 2px 2px 0 0;
  opacity: 0.8;
  transition:
    height var(--am-mid) var(--am-ease),
    opacity var(--am-fast) var(--am-ease);
}

.am-plot__hit:is(:hover, :focus-visible, [aria-pressed='true']) .am-plot__bar {
  opacity: 1;
}

.am-plot__hit[aria-pressed='true'] .am-plot__bar {
  box-shadow: inset 0 2px 0 color-mix(in srgb, var(--am-plot-ink) 60%, var(--am-text));
}

.am-plot__keys {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: minmax(var(--am-plot-col, 46px), 1fr);
  justify-items: center;
  margin: 7px 0 0;
  padding: 0;
  list-style: none;
  font-size: var(--am-stats-caption, 13px);
  color: var(--am-stats-secondary, var(--am-dim));
  font-variant-numeric: tabular-nums;
}

.am-plot__keys li {
  padding-block-end: 4px;
}

.am-plot__key--selected {
  position: relative;
  color: var(--am-text);
  font-weight: 650;
}

.am-plot__key--selected::after {
  position: absolute;
  inset: auto 0 0;
  height: 2px;
  border-radius: 2px;
  background: var(--am-plot-ink);
  content: '';
}
</style>
