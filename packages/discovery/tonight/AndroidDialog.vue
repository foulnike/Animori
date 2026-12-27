<script setup lang="ts">
import DialogMotion from '../DialogMotion.vue'
import { onMounted, onBeforeUnmount, ref } from 'vue'
import { pushBackStop } from '@/app/back-stop'

defineProps<{ open: boolean; title: string; tv?: boolean; wide?: boolean }>()
const emit = defineEmits<{ closed: []; close: []; back: [] }>()
const root = ref<HTMLElement>()
let release: (() => void) | undefined
const opener = document.activeElement
onMounted(() => {
  release = pushBackStop(() => {
    emit('back')
    return true
  })
  root.value?.focus({ preventScroll: true })
})
onBeforeUnmount(() => {
  release?.()
  if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true })
})
</script>
<template>
  <Teleport to="body">
    <DialogMotion @after-leave="emit('closed')">
      <div
        v-if="open"
        ref="root"
        role="dialog"
        aria-modal="true"
        :aria-label="title"
        tabindex="-1"
        class="picker-overlay"
        :class="tv ? 'picker-tv' : 'picker-phone'"
        @keydown.esc.stop.prevent="emit('back')"
        @click.self="emit('close')"
      >
        <div class="picker-panel am-dialog-panel"><slot name="header" /><slot /></div>
      </div>
    </DialogMotion>
  </Teleport>
</template>
<style scoped>
.picker-overlay {
  position: fixed;
  inset: 0;
  z-index: 2000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: var(--am-sheet-insets, 3vh 4vw);
  box-sizing: border-box;
  outline: none;
  background: rgb(0 0 0 / 72%);
  color: var(--am-text);
  --am-on-art: #eef3fb;
}
.picker-panel {
  width: min(100%, 660px);
  max-height: 100%;
  overflow: auto;
  overscroll-behavior: contain;
  border: 1px solid var(--am-line);
  border-radius: 14px;
  background: var(--am-panel);
  box-sizing: border-box;
  scroll-padding-block: 66px 12px;
}
.picker-panel :deep(button) {
  touch-action: manipulation;
}
.picker-phone :deep(.top) {
  padding: 4px 8px 4px 14px;
  gap: 2px;
  flex-wrap: nowrap;
}
.picker-phone :deep(.top strong) {
  font-size: clamp(15px, 4.4vw, 20px);
  gap: 6px;
  flex: 1;
}
.picker-phone :deep(.top .am-btn) {
  min-width: 44px;
  min-height: 44px;
  flex: none;
  margin: 0;
}
.picker-phone :deep(.restart span) {
  display: none;
}
.picker-phone :deep(.tonight) {
  padding: 12px;
  font-size: 14px;
}
.picker-phone :deep(.tonight button) {
  min-height: 44px;
  overflow-wrap: anywhere;
}
.picker-phone :deep(.tonight button:enabled:active) {
  filter: brightness(1.2);
  border-color: var(--am-accent);
}
.picker-phone :deep(.tonight .modes) {
  gap: 10px;
  grid-template-columns: 1fr;
}
.picker-phone :deep(.modes .scene) {
  height: clamp(142px, 23vh, 208px);
  padding: 14px;
  gap: 4px;
}
.picker-phone :deep(.modes .scene strong) {
  font-size: 21px;
}
.picker-phone :deep(.tonight .switch) {
  padding: 12px;
  gap: 10px;
  margin-top: 10px;
}
.picker-phone :deep(.track) {
  margin: 8px 0 16px;
}
.picker-phone :deep(.tonight h2) {
  font-size: 22px;
}
.picker-phone :deep(.tonight small),
.picker-phone :deep(.scene span) {
  font-size: 13px;
}
.picker-phone :deep(.tonight .options),
.picker-phone :deep(.tonight .cards) {
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  margin: 14px 0;
}
.picker-phone :deep(.options:not(.styles) button) {
  flex-direction: column;
  justify-content: center;
  text-align: center;
  padding: 10px 6px;
  gap: 5px;
  font-size: 13px;
}
.picker-phone :deep(.options:not(.styles) .tick) {
  top: 5px;
  right: 5px;
  transform: none;
  width: 17px;
  height: 17px;
}
.picker-phone :deep(.styles button small) {
  font-size: 12px;
}
.picker-phone :deep(.tonight .nav) {
  display: grid;
  grid-template-columns: 0.9fr 1.15fr 1fr;
  position: sticky;
  bottom: 0;
  margin: 12px -12px -12px;
  padding: 8px;
  gap: 5px;
  background: var(--am-panel);
  z-index: 2;
}
.picker-phone :deep(.tonight .nav button),
.picker-phone :deep(.tonight .row button) {
  width: 100%;
  min-width: 0;
  padding: 6px 3px;
  gap: 3px;
  font-size: 13px;
}
.picker-phone :deep(.row:has(h2)) {
  display: grid;
  grid-template-columns: 1fr 1fr;
}
.picker-phone :deep(.row h2) {
  grid-column: 1/-1;
}
.picker-phone :deep(.tonight .duel) {
  min-width: 0;
  max-width: 400px;
  gap: 10px;
  margin: 12px auto;
}
.picker-phone :deep(.duel .scene) {
  padding: 8px;
}
.picker-phone :deep(.duel strong),
.picker-phone :deep(.poster b) {
  font-size: 15px;
}
.picker-phone :deep(.both button) {
  min-width: 0;
  flex: 1;
}
.picker-phone :deep(.cards .replace) {
  width: 100%;
  background: var(--am-fill-1);
}
.picker-tv {
  padding: 3vh 5vw;
  --am-display-serif: Georgia, 'Times New Roman', serif;
}
.picker-tv .picker-panel {
  width: min(88vw, 132vh);
  border-radius: 8px;
  scroll-padding-top: 76px;
}
.picker-tv :deep(.tonight) {
  font-size: clamp(16px, 1.45vw, 26px);
  padding: 2vh 2vw;
}
.picker-tv :deep(.top) {
  position: static;
  padding: 1vh 2vw;
}
.picker-tv :deep(.top strong),
.picker-tv :deep(.tonight h3) {
  font-size: clamp(20px, 1.9vw, 36px);
}
.picker-tv :deep(.tonight h2) {
  font-size: clamp(22px, 2.25vw, 42px);
}
.picker-tv :deep(.tonight small),
.picker-tv :deep(.tonight p),
.picker-tv :deep(.scene span),
.picker-tv :deep(.replace) {
  font-size: clamp(14px, 1.24vw, 25px);
}
.picker-tv :deep(.top .am-btn) {
  min-width: 38px;
  min-height: 38px;
}
.picker-tv :deep(.tonight .options) {
  gap: 1.3vh;
  margin: 2vh 0;
}
.picker-tv :deep(.options:not(.styles) button) {
  min-height: 9vh;
  padding-block: 1.4vh;
}
.picker-tv :deep(.tonight .styles) {
  grid-template-columns: repeat(5, minmax(0, 1fr));
}
.picker-tv :deep(.tonight .styles button) {
  overflow-wrap: anywhere;
}
.picker-tv :deep(.track) {
  margin: 1vh 0 2vh;
}
.picker-tv :deep(.tonight .nav) {
  padding-top: 1.4vh;
  margin-top: 1.5vh;
}
.picker-tv :deep(.tonight .poster b) {
  font-size: clamp(16px, 1.55vw, 28px);
}
.picker-tv :deep(.tonight .cards) {
  grid-template-columns: repeat(4, minmax(0, 1fr));
}

/* На ТВ окно телепортируется за пределы .am-tv-ui. Повторяем внутреннюю
   рамку пульта, оставляя выбранный ответ отмеченным заливкой и галочкой. */
.picker-tv {
  --tv-focus: clamp(2px, 0.19vw, 4px);
}
.picker-tv :deep(button:focus),
.picker-tv :deep(.tonight .poster:focus img) {
  outline: var(--tv-focus) solid var(--am-accent) !important;
  outline-offset: calc(-1 * var(--tv-focus)) !important;
  box-shadow: none;
}
.picker-tv :deep(.tonight .poster:focus),
.picker-tv :deep(.tonight .poster:not(:focus) img) {
  outline: none !important;
}
.picker-tv :deep(.tonight .scene::before) {
  display: none;
}
.picker-tv :deep(.tonight button:not(.scene)[aria-pressed='true']),
.picker-tv :deep(.tonight button.primary:enabled) {
  border-color: transparent;
  background: rgb(var(--am-accent-rgb) / 22%);
}
.picker-tv :deep(.tonight button:focus) {
  border-color: transparent;
}
.picker-tv :deep(.tonight .scene .tick) {
  width: clamp(26px, 4.6vh, 52px);
  height: clamp(26px, 4.6vh, 52px);
  box-shadow: 0 1px 5px #0008;
}
.picker-tv :deep(.top .am-btn.restart) {
  padding-inline: 12px;
  border-radius: 6px;
}

/* Два постера слева во всю высоту блока, действия отдельной колонкой справа. */
.picker-tv :deep(.tonight:has(> .duel)) {
  display: grid;
  grid-template-columns: minmax(0, 84vh) minmax(0, 1fr);
  column-gap: 3vh;
  grid-template-areas:
    'progress progress'
    'track track'
    'pair heading'
    'pair hint'
    'pair other'
    'pair actions';
  grid-template-rows: auto auto 1fr auto auto 1fr;
}
.picker-tv :deep(.tonight:has(> .duel) .row) {
  grid-area: progress;
}
.picker-tv :deep(.tonight:has(> .duel) .track) {
  grid-area: track;
}
.picker-tv :deep(.tonight .duel) {
  grid-area: pair;
  min-width: 0;
  max-width: none;
  align-self: center;
  gap: 2vh;
  margin: 0;
}
.picker-tv :deep(.tonight .duel .scene) {
  padding: 1.8vh;
  border-radius: 8px;
  aspect-ratio: 2/3;
}
.picker-tv :deep(.duel strong) {
  font-size: clamp(16px, 1.65vw, 32px);
  -webkit-line-clamp: 3;
}
.picker-tv :deep(h2.question) {
  grid-area: heading;
  align-self: end;
  text-align: left;
}
.picker-tv :deep(p.question) {
  grid-area: hint;
  text-align: left;
  margin: 1.2vh 0 2.5vh;
}
.picker-tv :deep(.tonight .both) {
  grid-area: other;
  display: grid;
  grid-template-columns: 1fr 1fr;
}
.picker-tv :deep(.tonight .both button),
.picker-tv :deep(.tonight:has(> .duel) .nav button) {
  min-width: 0;
  margin: 0;
  padding: 1.4vh 4px;
  gap: 5px;
  font-size: clamp(14px, 1.32vw, 24px);
}
.picker-tv :deep(.tonight:has(> .duel) .nav) {
  grid-area: actions;
  display: grid;
  align-self: start;
  grid-template-columns: 1fr 1.4fr;
}
.picker-tv :deep(.tonight:has(> .duel) .nav .primary) {
  grid-column: 1/-1;
  grid-row: 1;
}
@media (max-aspect-ratio: 3/2) {
  .picker-tv :deep(.tonight:has(> .duel)) {
    grid-template-columns: 58% 1fr;
  }
}
</style>
