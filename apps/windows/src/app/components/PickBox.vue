<script setup lang="ts">
// Свой выпадающий список на место <select>: список у нативного выбора рисует оболочка
// окна, а не наши стили, и на тёмных темах он выпадал белым и нечитаемым.
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'

/** Строка выбора: ключ уходит наружу, подпись видна человеку. */
export interface PickItem {
  key: string
  title: string
  detail?: string
}

const DROP_LIMIT = 320
const EDGE_GAP = 15

const props = withDefaults(
  defineProps<{
    modelValue: string
    items: ReadonlyArray<PickItem>
    /** Подпись для читалок экрана. */
    label?: string | null
    caption?: string
    /** Ширина во всю доступную полосу: для рядов настроек. */
    wide?: boolean
    fitViewport?: boolean
  }>(),
  { label: null, caption: '', wide: false },
)

const emit = defineEmits<{ (e: 'update:modelValue', value: string): void }>()

const open = ref(false)
const opensUp = ref(false)
const maxHeight = ref(DROP_LIMIT)
const listId = useId()

/** Подсвеченная строка при ходьбе стрелками. */
const hot = ref(0)

/** Корень компонента: по нему отличается клик внутри от клика снаружи. */
const root = ref<HTMLElement | null>(null)
const trigger = ref<HTMLButtonElement | null>(null)
const list = ref<HTMLElement | null>(null)

const nowTitle = computed<string>(
  () => props.items.find((item) => item.key === props.modelValue)?.title ?? '',
)

function close(): void {
  open.value = false
}

function fitDrop(): void {
  if (!props.fitViewport || !open.value || !trigger.value || !list.value) return

  const box = trigger.value.getBoundingClientRect()
  const above = box.top - EDGE_GAP
  const below = window.innerHeight - box.bottom - EDGE_GAP
  const desired = Math.min(DROP_LIMIT, list.value.scrollHeight + 2)
  opensUp.value = below < desired && above > below
  maxHeight.value = Math.max(0, Math.min(DROP_LIMIT, opensUp.value ? above : below))
}

function revealHot(): void {
  const menu = list.value
  const row = menu?.children[hot.value]
  if (!menu || !row) return

  const viewport = menu.getBoundingClientRect()
  const option = row.getBoundingClientRect()
  if (option.top < viewport.top) menu.scrollTop += option.top - viewport.top
  else if (option.bottom > viewport.bottom) menu.scrollTop += option.bottom - viewport.bottom
}

/** Открытие ведёт подсветку на текущее значение, а не на первую строку. */
function show(): void {
  const at = props.items.findIndex((item) => item.key === props.modelValue)
  hot.value = at >= 0 ? at : 0
  open.value = true
  void nextTick(async () => {
    fitDrop()
    await nextTick()
    revealHot()
  })
}

function toggle(): void {
  if (open.value) close()
  else show()
}

function pick(key: string): void {
  trigger.value?.focus({ preventScroll: true })
  close()
  if (key !== props.modelValue) emit('update:modelValue', key)
}

/** Шаг подсветки с упором в края: прокрутка кольцом здесь только сбивает. */
function move(step: number): void {
  if (props.items.length === 0) return

  if (!open.value) {
    show()
    return
  }

  const next = hot.value + step
  hot.value = Math.min(props.items.length - 1, Math.max(0, next))
  void nextTick(revealHot)
}

/** Enter и пробел на открытом списке берут подсвеченную строку. */
function onEnter(): void {
  if (!open.value) {
    show()
    return
  }

  const item = props.items[hot.value]
  if (item) pick(item.key)
}

function onEscape(event: KeyboardEvent): void {
  if (!open.value) return
  event.preventDefault()
  event.stopPropagation()
  close()
}

function onFocusOut(event: FocusEvent): void {
  if (!(event.relatedTarget instanceof Node) || !root.value?.contains(event.relatedTarget)) close()
}

/** Клик мимо закрывает список: без этого он жил бы поверх экрана вечно. */
function onOutside(e: PointerEvent): void {
  if (!open.value) return

  const box = root.value
  if (box !== null && e.target instanceof Node && !box.contains(e.target)) close()
}

onMounted(() => {
  document.addEventListener('pointerdown', onOutside)
  if (props.fitViewport) {
    window.addEventListener('resize', fitDrop)
    window.addEventListener('scroll', fitDrop, { passive: true })
  }
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onOutside)
  window.removeEventListener('resize', fitDrop)
  window.removeEventListener('scroll', fitDrop)
})

// Смена состава снаружи не должна оставлять подсветку за краем списка.
watch(
  () => props.items.length,
  (count) => {
    if (hot.value >= count) hot.value = Math.max(0, count - 1)
  },
)
</script>

<template>
  <div ref="root" class="am-roll" :class="{ 'am-roll--wide': wide }" @focusout="onFocusOut">
    <button
      ref="trigger"
      class="am-roll__hit"
      type="button"
      role="combobox"
      :aria-label="label ? [label, nowTitle].filter(Boolean).join(': ') : undefined"
      :aria-expanded="open"
      :aria-controls="open ? listId : undefined"
      :aria-activedescendant="open && items[hot] ? `${listId}-${hot}` : undefined"
      aria-haspopup="listbox"
      @click="toggle"
      @keydown.down.prevent="move(1)"
      @keydown.up.prevent="move(-1)"
      @keydown.enter.prevent="onEnter"
      @keydown.space.prevent="onEnter"
      @keydown.esc="onEscape"
    >
      <span v-if="caption" class="am-roll__caption" aria-hidden="true">{{ caption }}</span>
      <span class="am-roll__now">{{ nowTitle }}</span>
      <svg class="am-roll__arrow" viewBox="0 0 16 16" aria-hidden="true">
        <path d="m4 6 4 4 4-4" />
      </svg>
    </button>

    <!-- Список только в раскрытом виде: скрытый слой перехватывал бы клики
         по плиткам под собой. -->
    <Transition name="am-roll">
      <ul
        v-if="open"
        :id="listId"
        ref="list"
        class="am-roll__drop"
        :class="{ 'am-roll__drop--up': opensUp }"
        :style="fitViewport ? { maxHeight: maxHeight + 'px' } : undefined"
        role="listbox"
        :aria-label="label ?? undefined"
      >
        <li v-for="(item, at) in items" :key="item.key" class="am-roll__line" role="presentation">
          <button
            :id="`${listId}-${at}`"
            class="am-roll__item"
            :class="{
              'am-roll__item--on': item.key === modelValue,
              'am-roll__item--hot': at === hot,
            }"
            type="button"
            role="option"
            tabindex="-1"
            :aria-selected="item.key === modelValue"
            @click="pick(item.key)"
            @mouseenter="hot = at"
          >
            <span class="am-roll__text">
              <span>{{ item.title }}</span>
              <small v-if="item.detail" class="am-roll__detail">{{ item.detail }}</small>
            </span>
            <span v-if="item.key === modelValue" class="am-roll__tick" aria-hidden="true">✓</span>
          </button>
        </li>
      </ul>
    </Transition>
  </div>
</template>

<style scoped>
.am-roll {
  position: relative;
  display: inline-flex;
  flex: none;
  min-width: 0;
}

.am-roll--wide {
  display: flex;
  flex: 1 1 auto;
}

/* Закрытый вид повторяет пилюлю поля рядом: свой выбор не должен
   выглядеть гостем среди остальных органов управления. */
.am-roll__hit {
  display: inline-flex;
  flex: 1 1 auto;
  gap: 9px;
  align-items: center;
  min-width: 0;
  min-height: var(--am-ctl);
  padding: 0 13px;
  font: inherit;
  font-size: 13px;
  color: var(--am-text);
  text-align: left;
  cursor: pointer;
  background: var(--am-fill-1);
  border: 1px solid var(--am-line-soft);
  border-radius: var(--am-r-cap);
  transition:
    border-color var(--am-fast) var(--am-ease),
    background-color var(--am-fast) var(--am-ease),
    box-shadow var(--am-mid) var(--am-ease);
}

.am-roll__hit:hover {
  background: var(--am-fill-2);
}

.am-roll__hit[aria-expanded='true'] {
  border-color: rgb(var(--am-accent-rgb) / 0.5);
  box-shadow: var(--am-sh-glow);
}

.am-roll__now {
  flex: 1 1 auto;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.am-roll__caption {
  flex: none;
  color: var(--am-dim);
  font-size: 12px;
}

.am-roll__arrow {
  flex: none;
  width: 16px;
  height: 16px;
  color: var(--am-dim);
  fill: none;
  stroke: currentcolor;
  stroke-width: 1.5;
  stroke-linecap: round;
  stroke-linejoin: round;
  transition: transform var(--am-mid) var(--am-ease);
}

.am-roll__hit[aria-expanded='true'] .am-roll__arrow {
  transform: rotate(180deg);
}

/* Раскрытый список — стекло на плотной подложке. Плотность обязательна:
   сквозь полупрозрачный список читалась сетка постеров под ним. */
.am-roll__drop {
  position: absolute;
  top: calc(100% + 7px);
  left: 0;
  z-index: 20;
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 100%;
  max-height: 320px;
  padding: 6px;
  margin: 0;
  overflow-y: auto;
  list-style: none;
  background: var(--am-panel-2);
  border: 1px solid var(--am-line);
  border-radius: var(--am-r-m);
  box-shadow: var(--am-sh-2);
  backdrop-filter: blur(var(--am-blur-strong)) saturate(1.4);
  animation: am-roll-in var(--am-fast) var(--am-ease) both;
}

.am-roll__drop--up {
  top: auto;
  bottom: calc(100% + 7px);
}

@keyframes am-roll-in {
  from {
    opacity: 0;
    transform: translateY(-6px) scale(0.98);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

.am-roll-leave-active {
  pointer-events: none;
  animation: am-roll-out var(--am-fast) var(--am-ease) both;
}

@keyframes am-roll-out {
  from {
    opacity: 1;
    transform: none;
  }
  to {
    opacity: 0;
    transform: translateY(-6px) scale(0.98);
  }
}

.am-roll__line {
  display: flex;
  flex: none;
}

.am-roll__item {
  display: flex;
  flex: 1 1 auto;
  gap: 10px;
  align-items: center;
  min-width: 0;
  min-height: 34px;
  padding: 0 11px;
  font: inherit;
  font-size: 13px;
  color: var(--am-dim);
  text-align: left;
  white-space: nowrap;
  cursor: pointer;
  background: none;
  border: 0;
  border-radius: var(--am-r-s);
  transition:
    color var(--am-fast) var(--am-ease),
    background-color var(--am-fast) var(--am-ease);
}

/* Подсветка одна и та же для курсора и для ходьбы стрелками. */
.am-roll__item--hot {
  color: var(--am-text);
  background: var(--am-fill-2);
}

.am-roll__item--on {
  color: var(--am-text);
  background: linear-gradient(
    100deg,
    rgb(var(--am-accent-rgb) / 0.2),
    rgb(var(--am-accent-2-rgb) / 0.1)
  );
}

.am-roll__text {
  display: grid;
  flex: 1 1 auto;
  gap: 2px;
  min-width: 0;
}

.am-roll__text > span {
  overflow: hidden;
  text-overflow: ellipsis;
}

.am-roll__detail {
  color: var(--am-dim);
  font-size: 11px;
}

/* Галка тоже в квадрате: без него она тянула строку вниз на пиксель. */
.am-roll__tick {
  display: grid;
  flex: 0 0 auto;
  place-items: center;
  width: 14px;
  height: 14px;
  font-size: 12px;
  line-height: 1;
  color: var(--am-accent);
}

@media (prefers-reduced-motion: reduce) {
  .am-roll__drop,
  .am-roll-leave-active {
    animation: none;
  }

  .am-roll__arrow {
    transition: none;
  }
}
</style>
