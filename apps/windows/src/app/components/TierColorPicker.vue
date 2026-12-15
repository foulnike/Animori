<script setup lang="ts">
import { ref, watch } from 'vue'

const color = defineModel<string>({ required: true })
const hue = ref(0)
const saturation = ref(0)
const brightness = ref(1)
const hex = ref('')
let pointer: number | undefined

function normalizedHex(value: string): string | null {
  const digits = value.trim().replace(/^#/, '')
  return /^[\da-f]{6}$/i.test(digits) ? `#${digits.toLowerCase()}` : null
}

function readHex(value: string): void {
  const rgb = Number.parseInt(value.slice(1), 16)
  const r = ((rgb >> 16) & 255) / 255
  const g = ((rgb >> 8) & 255) / 255
  const b = (rgb & 255) / 255
  const max = Math.max(r, g, b)
  const delta = max - Math.min(r, g, b)
  brightness.value = max
  saturation.value = max ? delta / max : 0
  if (!delta) return
  const sector = max === r ? (g - b) / delta : max === g ? 2 + (b - r) / delta : 4 + (r - g) / delta
  hue.value = (sector * 60 + 360) % 360
}

function currentHex(): string {
  const rgb = [5, 3, 1].map((position) => {
    const sector = (position + hue.value / 60) % 6
    const fraction = Math.max(0, Math.min(sector, 4 - sector, 1))
    const channel = brightness.value * (1 - saturation.value * fraction)
    return Math.round(channel * 255)
      .toString(16)
      .padStart(2, '0')
  })
  return `#${rgb.join('')}`
}

watch(
  color,
  (value) => {
    if (value !== currentHex()) readHex(value)
    if (normalizedHex(hex.value) !== value) hex.value = value.toUpperCase()
  },
  { immediate: true },
)

function publish(): void {
  const value = currentHex()
  hex.value = value.toUpperCase()
  color.value = value
}

function enterHex(event: Event): void {
  if (!(event.currentTarget instanceof HTMLInputElement)) return
  hex.value = event.currentTarget.value
  const value = normalizedHex(hex.value)
  if (value) {
    readHex(value)
    color.value = value
  }
}

function clamp(value: number): number {
  return Math.min(1, Math.max(0, value))
}

function pickInPlane(event: PointerEvent): void {
  if (!(event.currentTarget instanceof HTMLElement)) return
  const box = event.currentTarget.getBoundingClientRect()
  saturation.value = clamp((event.clientX - box.left) / box.width)
  brightness.value = clamp(1 - (event.clientY - box.top) / box.height)
  publish()
}

function start(event: PointerEvent): void {
  if (pointer !== undefined || event.button !== 0 || !event.isPrimary) return
  if (!(event.currentTarget instanceof HTMLElement)) return
  pointer = event.pointerId
  event.currentTarget.setPointerCapture(event.pointerId)
  pickInPlane(event)
}

function move(event: PointerEvent): void {
  if (event.pointerId === pointer) pickInPlane(event)
}

function stop(event: PointerEvent): void {
  if (event.pointerId === pointer) pointer = undefined
}

function nudge(event: KeyboardEvent): void {
  const step = event.shiftKey ? 0.1 : 0.01
  switch (event.key) {
    case 'ArrowLeft':
      saturation.value = clamp(saturation.value - step)
      break
    case 'ArrowRight':
      saturation.value = clamp(saturation.value + step)
      break
    case 'ArrowUp':
      brightness.value = clamp(brightness.value + step)
      break
    case 'ArrowDown':
      brightness.value = clamp(brightness.value - step)
      break
    default:
      return
  }
  event.preventDefault()
  publish()
}

function changeHue(event: Event): void {
  if (!(event.currentTarget instanceof HTMLInputElement)) return
  hue.value = event.currentTarget.valueAsNumber
  publish()
}
</script>

<template>
  <fieldset class="am-tier-color">
    <legend>Цвет уровня</legend>
    <div
      class="am-tier-color__plane"
      :style="{ '--tier-color-hue': `hsl(${hue} 100% 50%)` }"
      role="group"
      aria-label="Насыщенность и яркость"
      aria-description="Горизонтальные стрелки меняют насыщенность, вертикальные — яркость"
      tabindex="0"
      @pointerdown="start"
      @pointermove="move"
      @pointerup="stop"
      @pointercancel="stop"
      @lostpointercapture="stop"
      @keydown="nudge"
    >
      <span
        class="am-tier-color__marker"
        :style="{ left: `${saturation * 100}%`, top: `${(1 - brightness) * 100}%` }"
        aria-hidden="true"
      />
    </div>
    <div class="am-tier-color__fields">
      <label>
        <span>Оттенок</span>
        <input
          class="am-tier-color__hue"
          type="range"
          min="0"
          max="359"
          :value="hue"
          @input="changeHue"
        />
      </label>
      <label>
        <span>HEX</span>
        <input
          class="am-input am-tier-color__hex"
          type="text"
          :value="hex"
          required
          maxlength="7"
          pattern="#?[0-9a-fA-F]{6}"
          spellcheck="false"
          @input="enterHex"
        />
      </label>
    </div>
  </fieldset>
</template>

<style scoped>
.am-tier-color {
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}

.am-tier-color legend {
  margin-bottom: 7px;
  padding: 0;
  font-size: 13px;
  font-weight: 650;
}

.am-tier-color__plane {
  position: relative;
  height: clamp(86px, 17vh, 128px);
  overflow: clip;
  border: 1px solid var(--am-line);
  border-radius: 6px;
  background:
    linear-gradient(transparent, #000), linear-gradient(90deg, #fff, var(--tier-color-hue));
  cursor: crosshair;
  touch-action: none;
}

.am-tier-color__marker {
  position: absolute;
  width: 14px;
  height: 14px;
  transform: translate(-50%, -50%);
  border: 2px solid #fff;
  border-radius: 50%;
  box-shadow: 0 0 0 1px #000b;
  pointer-events: none;
}

.am-tier-color__fields {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 100px;
  align-items: end;
  gap: 12px;
  margin-top: 9px;
}

.am-tier-color__fields label {
  display: grid;
  gap: 5px;
  min-width: 0;
  color: var(--am-dim);
  font-size: 12px;
}

.am-tier-color__hue {
  appearance: none;
  width: 100%;
  height: 34px;
  margin: 0;
  background: transparent;
  cursor: pointer;
}

.am-tier-color__hue::-webkit-slider-runnable-track {
  height: 9px;
  border-radius: 5px;
  background: linear-gradient(90deg, #f33, #ff3, #3f3, #3ff, #33f, #f3f, #f33);
}

.am-tier-color__hue::-webkit-slider-thumb {
  appearance: none;
  width: 14px;
  height: 17px;
  margin-top: -4px;
  border: 2px solid var(--am-text);
  border-radius: 4px;
  background: var(--am-panel);
}

.am-tier-color__hex {
  width: 100%;
  min-height: 34px;
  border-radius: 6px;
  font-family: ui-monospace, monospace;
}
</style>
