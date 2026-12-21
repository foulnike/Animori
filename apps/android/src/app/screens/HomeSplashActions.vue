<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'

import { Bridge } from '@/bridge'
import { Logger } from '@/utils/logger'

import AppMark from '../components/AppMark.vue'
import SettingsSheet from '../components/SettingsSheet.vue'
import TileMark from '../../../../../packages/discovery/shelves/TileMark.vue'
import HomeInk from './HomeInk.vue'

const props = defineProps<{
  catalogLoading: boolean
  findRandomAnime: () => Promise<number | null>
}>()
const emit = defineEmits<{ open: [mediaId: number] }>()

const REPO = 'https://github.com/foulnike/Animori'
const SUPPORT_LINKS = [
  { title: 'Поставить звезду', destination: 'GitHub', url: REPO, icon: 'star', primary: true },
  {
    title: 'Предложить идею',
    destination: 'Discussions',
    url: `${REPO}/discussions`,
    icon: 'discussion',
  },
  { title: 'Сообщить об ошибке', destination: 'Issues', url: `${REPO}/issues`, icon: 'bug' },
] as const
const HEART_PATH = 'M8 14.5 2.6 9.1A3.5 3.5 0 0 1 8 4.7a3.5 3.5 0 0 1 5.4 4.4Z'
const DICE_REST = 'rotateX(-24deg) rotateY(-34deg) rotateZ(-8deg)'
const DICE_FACES = [
  { side: 'front', pips: [4] },
  { side: 'right', pips: [0, 4, 8] },
  { side: 'back', pips: [0, 2, 3, 5, 6, 8] },
  { side: 'left', pips: [0, 2, 6, 8] },
  { side: 'top', pips: [0, 2, 4, 6, 8] },
  { side: 'bottom', pips: [2, 6] },
]

const supporting = ref(false)
const supportError = ref(false)
const rolling = ref(false)
const rollError = ref('')
const dice = ref<HTMLElement | null>(null)
let motion: Animation | undefined
let alive = true

function openSupport(): void {
  supportError.value = false
  supporting.value = true
}

async function openSupportLink(url: string): Promise<void> {
  supportError.value = false
  try {
    await Bridge.shell.openExternal(url)
  } catch (error) {
    Logger('WARN', 'Поддержка проекта: не удалось открыть ссылку', error)
    supportError.value = true
  }
}

async function roll(): Promise<void> {
  if (props.catalogLoading || rolling.value) return

  rolling.value = true
  rollError.value = ''
  try {
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      motion = dice.value?.animate?.(
        [
          { transform: DICE_REST },
          { transform: 'translateY(-7px) rotateX(124deg) rotateY(95deg) rotateZ(58deg)' },
          { transform: 'translateY(-3px) rotateX(258deg) rotateY(242deg) rotateZ(202deg)' },
          { transform: 'rotateX(336deg) rotateY(326deg) rotateZ(352deg)' },
        ],
        { duration: 460, easing: 'cubic-bezier(.3,.02,.28,1)' },
      )
    }
    const [mediaId] = await Promise.all([props.findRandomAnime(), motion?.finished])
    if (!alive) return

    if (mediaId === null)
      rollError.value = 'Не удалось найти доступное аниме. Можно бросить кубик ещё раз.'
    else emit('open', mediaId)
  } catch (error) {
    if (!alive) return
    Logger('WARN', 'Случайное аниме: не удалось подобрать тайтл', error)
    rollError.value = 'Не удалось подобрать аниме. Можно бросить кубик ещё раз.'
  } finally {
    rolling.value = false
  }
}

onBeforeUnmount(() => {
  alive = false
  motion?.cancel()
})
</script>

<template>
  <div class="am-splash-actions">
    <button
      class="am-btn am-splash-actions__support"
      type="button"
      aria-haspopup="dialog"
      :disabled="rolling"
      @click="openSupport"
    >
      <TileMark name="star" />
      Поддержать проект
    </button>
    <button
      v-tip="rolling ? 'Подбираем аниме' : 'Случайное аниме'"
      class="am-btn am-splash-actions__dice"
      type="button"
      aria-label="Случайное аниме"
      :aria-busy="rolling"
      :aria-disabled="rolling"
      :disabled="catalogLoading"
      @click="roll"
    >
      <span ref="dice" class="am-die" :style="{ '--am-die-rest': DICE_REST }" aria-hidden="true">
        <span
          v-for="face in DICE_FACES"
          :key="face.side"
          class="am-die__face"
          :class="`am-die__face--${face.side}`"
        >
          <span
            v-for="pip in face.pips"
            :key="pip"
            class="am-die__pip"
            :style="{ gridColumn: (pip % 3) + 1, gridRow: Math.floor(pip / 3) + 1 }"
          />
        </span>
      </span>
    </button>
    <p v-if="rollError" class="am-splash-actions__feedback" role="status">{{ rollError }}</p>
  </div>

  <SettingsSheet
    :open="supporting"
    hide-footer
    title="Поддержать проект"
    @close="supporting = false"
  >
    <header class="am-splash-support__hero">
      <HomeInk compact />
      <div class="am-splash-support__intro">
        <p>
          AniMori — некоммерческий проект. Звезда на GitHub, идея или сообщение об ошибке помогут
          ему развиваться.
        </p>
      </div>
      <div class="am-splash-support__art" aria-hidden="true">
        <AppMark />
        <svg class="am-splash-support__hearts" viewBox="0 0 160 136" focusable="false">
          <path :d="HEART_PATH" transform="translate(20 22) rotate(-16 8 8) scale(.85)" />
          <path :d="HEART_PATH" transform="translate(125 30) rotate(14 8 8) scale(1.25)" />
          <path :d="HEART_PATH" transform="translate(8 93) rotate(-18 8 8) scale(1.2)" />
          <path :d="HEART_PATH" transform="translate(119 104) rotate(16 8 8) scale(.9)" />
          <path :d="HEART_PATH" transform="translate(102 8) scale(.7)" />
        </svg>
      </div>
    </header>
    <div class="am-splash-support__actions">
      <button
        v-for="link in SUPPORT_LINKS"
        :key="link.url"
        class="am-btn am-splash-support__link"
        :class="{ 'am-splash-support__link--primary': 'primary' in link }"
        type="button"
        @click="openSupportLink(link.url)"
      >
        <span class="am-splash-support__icon"><TileMark :name="link.icon" /></span>
        <span class="am-splash-support__label">
          {{ link.title }}
          <small>{{ link.destination }}</small>
        </span>
        <TileMark class="am-splash-support__external" name="external" />
      </button>
      <p v-if="supportError" class="am-error" role="status">Не удалось открыть ссылку.</p>
    </div>
  </SettingsSheet>
</template>

<style scoped>
.am-splash-actions {
  display: grid;
  grid-template-columns: minmax(0, 1fr) var(--am-touch);
  gap: 8px;
}

.am-splash-actions__dice {
  width: var(--am-touch);
  padding: 0;
  perspective: 96px;
}

.am-die {
  --am-die-depth: 8px;

  position: relative;
  width: calc(2 * var(--am-die-depth));
  height: calc(2 * var(--am-die-depth));
  transform: var(--am-die-rest);
  transform-style: preserve-3d;
  transition: transform var(--am-fast) var(--am-ease);
}

.am-splash-actions__dice:is(:active, :focus-visible) .am-die {
  transform: rotateX(-31deg) rotateY(-43deg) rotateZ(-4deg);
}

.am-splash-actions__dice[aria-busy='true'] {
  color: var(--am-accent);
  cursor: progress;
}

.am-die__face {
  position: absolute;
  inset: 0;
  display: grid;
  grid-template: repeat(3, 1fr) / repeat(3, 1fr);
  place-items: center;
  padding: 2px;
  border: 1px solid currentcolor;
  border-radius: 2px;
  background: color-mix(in srgb, var(--am-panel) 87%, var(--am-accent));
  backface-visibility: hidden;
  transform: var(--am-die-side, rotateY(0deg)) translateZ(var(--am-die-depth));
}

.am-die__face--right {
  --am-die-side: rotateY(90deg);

  background: var(--am-panel);
}

.am-die__face--back {
  --am-die-side: rotateY(180deg);
}

.am-die__face--left {
  --am-die-side: rotateY(-90deg);

  background: var(--am-panel);
}

.am-die__face--top {
  --am-die-side: rotateX(90deg);

  background: color-mix(in srgb, var(--am-panel) 70%, var(--am-accent));
}

.am-die__face--bottom {
  --am-die-side: rotateX(-90deg);
}

.am-die__pip {
  width: 2px;
  height: 2px;
  border-radius: 50%;
  background: currentcolor;
}

.am-splash-actions__feedback {
  grid-column: 1 / -1;
  margin: 0;
  color: var(--am-dim);
  font-size: 12px;
}

.am-splash-support__hero {
  position: relative;
  isolation: isolate;
  display: grid;
  grid-template-columns: minmax(0, 1fr) clamp(60px, 20vw, 125px);
  flex: none;
  gap: 10px;
  align-items: center;
  padding: 12px;
  overflow: hidden;
  border: 1px solid var(--am-line-soft);
  border-radius: var(--am-r-m);
  background: var(--am-panel-2);
}

.am-splash-support__intro {
  position: relative;
  min-width: 0;
  overflow-wrap: anywhere;
}

.am-splash-support__intro p {
  margin: 0;
  color: var(--am-dim);
  font-size: 14px;
  line-height: 1.45;
}

.am-splash-support__art {
  position: relative;
  display: grid;
  place-items: center;
  width: min(100%, 160px);
  aspect-ratio: 160 / 136;
}

.am-splash-support__art .am-mark {
  width: 66%;
  height: auto;
}

.am-splash-support__hearts {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  color: var(--am-sakura);
  fill: currentcolor;
  pointer-events: none;
}

.am-splash-support__hearts path:nth-child(odd) {
  opacity: 0.76;
}

.am-splash-support__actions {
  display: grid;
  flex: none;
}

.am-splash-support__link {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  justify-content: stretch;
  gap: 10px;
  min-width: 0;
  min-height: 46px;
  padding: 7px 10px;
  background: transparent;
  border-color: transparent;
  border-bottom-color: var(--am-line-soft);
  border-radius: 6px 6px 0 0;
  text-align: start;
  overflow-wrap: anywhere;
}

.am-splash-support__link--primary {
  margin-block-end: 6px;
  background: var(--am-accent-soft);
  border-color: rgb(var(--am-accent-rgb) / 0.48);
  border-radius: 6px;
}

.am-splash-support__link:not(.am-splash-support__link--primary) + .am-splash-support__link {
  border-bottom-color: transparent;
  border-radius: 0 0 6px 6px;
}

.am-splash-support__actions > .am-error {
  margin-block-start: 6px;
}

.am-splash-support__link:is(:active, :focus-visible) {
  background: var(--am-accent-soft);
  box-shadow: none;
  transform: none;
}

.am-splash-support__icon {
  display: grid;
  place-items: center;
  width: 29px;
  height: 29px;
  color: var(--am-accent);
  background: color-mix(in srgb, var(--am-panel) 42%, var(--am-accent-soft));
  border-radius: 5px;
}

.am-splash-support__label small {
  display: block;
  margin-top: 2px;
  color: var(--am-dim);
  font-size: 11px;
  font-weight: 400;
}

.am-splash-support__link .am-splash-support__external {
  color: var(--am-dim);
}

@media (prefers-reduced-motion: no-preference) {
  .am-splash-support__hearts {
    animation: am-hearts-in 460ms var(--am-ease) both;
  }
}

@keyframes am-hearts-in {
  from {
    opacity: 0;
    transform: translateY(4px) scale(0.9);
  }
}

@media (prefers-reduced-motion: reduce) {
  .am-die {
    transition: none;
  }
}
</style>
