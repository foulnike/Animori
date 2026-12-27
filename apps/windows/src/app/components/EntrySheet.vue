<script setup lang="ts">
// Окно правки записи. Правит черновик, наружу — только «Готово»; телепорт в body, чтобы fixed не мерился от предка с трансформом. Потолок счёта сам ставит «Просмотрено».
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import { partsWord, statusList, statusWord } from '../labels'
import { holdDialog } from '../dialog-focus'

import DateField from './DateField.vue'
import SakuraBloom from './SakuraBloom.vue'
import TileMark from './TileMark.vue'

/** Шаг оценки. Десятибалльная шкала у AniList дробная, половины достаточно. */
const SCORE_STEP = 0.5

/** Сколько кнопка «Готово» держит подтверждение, прежде чем закрыть шторку. */
const SAVE_HOLD = 900

/** Сколько держится взведённая кнопка удаления, прежде чем разоружится. */
const REMOVE_ARM_MS = 5000

/** Быстрые оценки одним нажатием: целые баллы шкалы. */
const QUICK_MARKS: ReadonlyArray<number> = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]

/** Крайние тона шкалы оценок: единица красная, десятка зелёная. */
const MARK_TONE_MAX = 132

const props = defineProps<{
  title: string
  status: string
  score10: number
  progress: number
  partsTotal: number | null
  /** Идёт ли показ: у онгоинга потолок счёта — вышедшее, а не итог истории. */
  ongoing?: boolean
  repeat: number
  startedAt: string | null
  completedAt: string | null
  notes: string | null
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'status', value: string): void
  (e: 'score', value: number): void
  (e: 'progress', value: number): void
  (e: 'repeat', value: number): void
  (e: 'startedAt', value: string): void
  (e: 'completedAt', value: string): void
  (e: 'notes', value: string): void
  (e: 'remove'): void
}>()

// Закладки и подпись счёта теперь одни и те же: выбора вида больше нет, и пересчитывать их на каждую правку нечего.
const statuses = statusList()
const partsName = partsWord()

// Черновик записи: наружу уходит по «Готово». Даты — строками, как отдаёт DateField, где пустая строка — «даты нет», поэтому сравнение с входом идёт через ?? ''.
const pickStatus = ref(props.status)
const pickScore = ref(props.score10)
const pickProgress = ref(props.progress)
const pickRepeat = ref(props.repeat)
const pickStarted = ref(props.startedAt ?? '')
const pickCompleted = ref(props.completedAt ?? '')

const nowStatus = computed(() => statusWord(pickStatus.value === '' ? null : pickStatus.value))

/** Строка счёта вида «7 из 12». Неизвестный итог не выдумывается. */
const partsText = computed(() =>
  props.partsTotal === null
    ? String(pickProgress.value)
    : `${pickProgress.value} из ${props.partsTotal}`,
)

/** Подпись прыжка к потолку: у онгоинга это край вышедшего, а не конец. */
const endHint = computed(() => (props.ongoing === true ? 'До вышедшего' : 'До конца'))

/** Доля пройденного для полосы. */
const donePart = computed(() => {
  const total = props.partsTotal
  if (total === null || total <= 0) return pickStatus.value === 'COMPLETED' ? '100%' : '0%'

  const part = Math.min(1, Math.max(0, pickProgress.value / total))
  return `${Math.round(part * 100)}%`
})

/** Черновик комментария: часть общего черновика, наружу уходит по «Готово». */
const draft = ref(props.notes ?? '')
let lastSent = props.notes ?? ''

/** Кнопка «Готово» отвечает «Сохранено» и держит ответ SAVE_HOLD. */
const saved = ref(false)
let hold: number | null = null

/** Убрать взведено: второе нажатие убирает запись, первое только спрашивает. */
const removing = ref(false)

/** Таймер разоружения кнопки удаления. */
let armTimer = 0

// Значение сверху могло измениться обновлением списка: подхватываем, но не затираем то, что человек уже набрал в поле.
watch(
  () => props.notes,
  (fresh) => {
    const known = fresh ?? ''
    if (draft.value.trim() === lastSent) draft.value = known
    lastSent = known
  },
)

function markText(value: number): string {
  return value > 0 ? value.toFixed(1) : '—'
}

/** Цвет балла по шкале от красного к зелёному; считается здесь, чтобы не плодить правила в стилях. */
function markStyle(mark: number): Record<string, string> {
  const tone = Math.round(((mark - 1) / (QUICK_MARKS.length - 1)) * MARK_TONE_MAX)

  return {
    '--am-mark': `hsl(${tone} 64% 46%)`,
  }
}

/** Оценка шагом шкалы, с обрезкой по краям: шкала списка — от 0 до 10. */
function bumpScore(delta: number): void {
  const next = Math.round((pickScore.value + delta) / SCORE_STEP) * SCORE_STEP
  pickScore.value = Math.min(10, Math.max(0, Math.round(next * 10) / 10))
}

function setScore(value: number): void {
  pickScore.value = value
}

/** Закладка и дата конца по достижении потолка счёта. Чужую дату не затираем;
 *  онгоинг сюда не доходит: его потолок — последняя вышедшая серия. */
function finishParts(): void {
  if (props.ongoing === true) return
  if (pickStatus.value !== 'COMPLETED') pickStatus.value = 'COMPLETED'
  if (pickCompleted.value === '') pickCompleted.value = today()
}

/** Счёт серий шагом. Выше известного итога не пускаем: больше, чем есть, не посмотришь. */
function bumpProgress(delta: number): void {
  const total = props.partsTotal
  const next = pickProgress.value + delta
  pickProgress.value = Math.max(0, total === null ? next : Math.min(total, next))

  if (total !== null && pickProgress.value >= total) finishParts()
}

/** Прыжок к началу счёта. Закладку не трогает: ноль серий — это не «брошено». */
function resetParts(): void {
  pickProgress.value = 0
}

/** Прыжок к потолку: счёт до края и закладка вслед — ⇥ и есть просьба закончить. */
function fillParts(): void {
  const total = props.partsTotal
  if (total === null) return

  pickProgress.value = total
  finishParts()
}

/** Пересмотры. Потолка у них нет, а ниже нуля уходить бессмысленно. */
function bumpRepeat(delta: number): void {
  pickRepeat.value = Math.max(0, pickRepeat.value + delta)
}

/** Сегодняшний день в виде ГГГГ-ММ-ДД. Через метку времени день съезжал бы. */
function today(): string {
  const now = new Date()
  const month = now.getMonth() + 1
  const day = now.getDate()
  const pad = (value: number): string => (value < 10 ? `0${value}` : String(value))
  return `${now.getFullYear()}-${pad(month)}-${pad(day)}`
}

function onStarted(value: string): void {
  pickStarted.value = value
}

function onCompleted(value: string): void {
  pickCompleted.value = value
}

/** Разошёлся ли черновик с тем, что пришло сверху. */
function hasEdits(): boolean {
  return (
    pickStatus.value !== props.status ||
    pickScore.value !== props.score10 ||
    pickProgress.value !== props.progress ||
    pickRepeat.value !== props.repeat ||
    pickStarted.value !== (props.startedAt ?? '') ||
    pickCompleted.value !== (props.completedAt ?? '') ||
    draft.value.trim() !== lastSent
  )
}

/** Отдаёт наружу только разошедшиеся поля: лишняя правка — лишняя запись в журнал.
 *  Пустая строка в датах значит «стереть». */
function commit(): void {
  if (pickStatus.value !== props.status) emit('status', pickStatus.value)
  if (pickScore.value !== props.score10) emit('score', pickScore.value)
  if (pickProgress.value !== props.progress) emit('progress', pickProgress.value)
  if (pickRepeat.value !== props.repeat) emit('repeat', pickRepeat.value)
  if (pickStarted.value !== (props.startedAt ?? '')) emit('startedAt', pickStarted.value)
  if (pickCompleted.value !== (props.completedAt ?? '')) emit('completedAt', pickCompleted.value)

  const asked = draft.value.trim()
  if (asked === lastSent) return
  lastSent = asked
  emit('notes', asked)
}

/** «Готово»: сохраняет черновик и отвечает на кнопке. */
function onDone(): void {
  // Повторное нажатие во время подтверждения: закрытие уже назначено.
  if (saved.value) return

  if (!hasEdits()) {
    emit('close')
    return
  }

  commit()
  saved.value = true
  hold = window.setTimeout(() => emit('close'), SAVE_HOLD)
}

/** Крестик, подложка и Escape: черновик выбрасывается — потеря набранного и есть смысл пути. */
function onDrop(): void {
  emit('close')
}

/** Убрать тайтл из списка. Запись исчезает целиком и из списка, и из статистики: обе считают по
 * коллекции.  На сервере AniList ничего не пропадает. В два нажатия — удаление не должно случиться от щелчка рядом. */
function onRemove(): void {
  // Нечего убирать, если тайтла в списке нет: кнопки при такой записи и не видно.
  if (props.status === '') return

  if (!removing.value) {
    removing.value = true

    if (armTimer !== 0) window.clearTimeout(armTimer)
    armTimer = window.setTimeout(() => {
      armTimer = 0
      removing.value = false
    }, REMOVE_ARM_MS)

    return
  }

  if (armTimer !== 0) window.clearTimeout(armTimer)
  armTimer = 0
  removing.value = false

  emit('remove')
  emit('close')
}

/** Закрытие по Escape: окно поверх экрана без этого раздражает. */
function onKey(event: KeyboardEvent): void {
  if (event.key === 'Escape') onDrop()
}

/** Корень окна и снятие ловушки фокуса. */
const root = ref<HTMLElement | null>(null)
let unhold: (() => void) | null = null

onMounted(() => {
  window.addEventListener('keydown', onKey)
  if (root.value !== null) unhold = holdDialog(root.value)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey)
  unhold?.()
  unhold = null
  // Таймер держит ссылку на шторку: без снятия он дотянет до закрытия уже убранного окна, а emit('close') после этого — лишний.
  if (hold !== null) clearTimeout(hold)

  // Взведённое удаление разоружается тем же ходом: висящий таймер дёрнул бы уже несуществующее окно.
  if (armTimer !== 0) clearTimeout(armTimer)
})
</script>

<template>
  <!-- Перенос в body: причина в шапке файла, коротко — fixed внутри экрана
       мерился от списка, а не от окна браузера. -->
  <Teleport to="body">
    <div
      ref="root"
      class="am-sheet am-sheet--veil"
      role="dialog"
      aria-modal="true"
      aria-label="Правка записи"
      @click.self="onDrop"
    >
      <div class="am-sheet__box">
        <header class="am-sheet__top">
          <div class="am-sheet__text">
            <span class="am-sheet__kicker">{{ nowStatus ?? 'Не в списке' }}</span>
            <h3 class="am-sheet__name">{{ title }}</h3>
          </div>

          <!-- Подпись своя: знак спрятан от чтецов, а подсказка отдельным слоем именем не становится.
               Говорит «без сохранения»: крестик выбрасывает правки, и молчать об этом нельзя. -->
          <button
            v-tip="'Закрыть без сохранения'"
            class="am-sheet__round am-sheet__close"
            type="button"
            aria-label="Закрыть без сохранения"
            @click="onDrop"
          >
            <SakuraBloom />
            <TileMark name="close" />
          </button>
        </header>

        <div class="am-sheet__body">
          <section class="am-field am-field--wide">
            <span class="am-field__name">Закладка</span>
            <div class="am-sheet__tabs" role="group" aria-label="Закладка">
              <button
                v-for="item in statuses"
                :key="item.key"
                class="am-sheet__segment"
                :aria-pressed="item.key === pickStatus"
                type="button"
                @click="pickStatus = item.key"
              >
                {{ item.title }}
              </button>
            </div>
          </section>

          <section class="am-field am-field--wide am-field--score">
            <span class="am-field__name">Оценка</span>
            <div class="am-step-row">
              <button
                v-tip="'Меньше'"
                class="am-sheet__round"
                type="button"
                aria-label="Меньше"
                @click="bumpScore(-SCORE_STEP)"
              >
                <SakuraBloom />
                <span aria-hidden="true">−</span>
              </button>
              <span class="am-step__value">{{ markText(pickScore) }}</span>
              <button
                v-tip="'Больше'"
                class="am-sheet__round"
                type="button"
                aria-label="Больше"
                @click="bumpScore(SCORE_STEP)"
              >
                <SakuraBloom />
                <span aria-hidden="true">+</span>
              </button>
            </div>

            <div class="am-score" role="group" aria-label="Быстрая оценка">
              <button
                v-for="mark in QUICK_MARKS"
                :key="mark"
                class="am-sheet__segment am-score__mark"
                :style="markStyle(mark)"
                :aria-pressed="mark === pickScore"
                type="button"
                @click="setScore(mark)"
              >
                {{ mark }}
              </button>
            </div>
          </section>

          <section class="am-field">
            <span class="am-field__name">{{ partsName }}</span>

            <!-- Прыжок к потолку живёт только при известном потолке: без итога
                 ехать некуда, и кнопка-обманка в ряду хуже её отсутствия. -->
            <div class="am-step-row">
              <button
                v-tip="'В начало'"
                class="am-sheet__round"
                type="button"
                aria-label="В начало"
                @click="resetParts"
              >
                <SakuraBloom />
                <span aria-hidden="true">
                  <!-- Свой знак вместо глифа: системный ⇤ живёт по раскладке, а здесь нужно то же,
                       что в прочих иконках — упор слева и два шеврона влево одним штрихом. -->
                  <svg class="am-step__jump" viewBox="0 0 20 20">
                    <path d="M4 5.5v9" />
                    <path d="M17 6l-4.5 4 4.5 4" />
                    <path d="M12 6l-4.5 4 4.5 4" />
                  </svg>
                </span>
              </button>
              <button
                v-tip="'Меньше'"
                class="am-sheet__round"
                type="button"
                aria-label="Меньше"
                @click="bumpProgress(-1)"
              >
                <SakuraBloom />
                <span aria-hidden="true">−</span>
              </button>
              <span class="am-step__value">{{ partsText }}</span>
              <button
                v-tip="'Больше'"
                class="am-sheet__round"
                type="button"
                aria-label="Больше"
                @click="bumpProgress(1)"
              >
                <SakuraBloom />
                <span aria-hidden="true">+</span>
              </button>
              <button
                v-if="partsTotal !== null"
                v-tip="endHint"
                class="am-sheet__round"
                type="button"
                :aria-label="endHint"
                @click="fillParts"
              >
                <SakuraBloom />
                <span aria-hidden="true">
                  <!-- Тот же знак, что «В начало», зеркальный: упор справа и два шеврона вправо. -->
                  <svg class="am-step__jump" viewBox="0 0 20 20">
                    <path d="M16 5.5v9" />
                    <path d="M3 6l4.5 4L3 14" />
                    <path d="M8 6l4.5 4L8 14" />
                  </svg>
                </span>
              </button>
            </div>

            <span class="am-line">
              <span class="am-line__fill" :style="{ width: donePart }" />
            </span>
          </section>

          <section class="am-field">
            <span class="am-field__name">Пересмотры</span>
            <div class="am-step-row">
              <button
                v-tip="'Меньше'"
                class="am-sheet__round"
                type="button"
                aria-label="Меньше"
                @click="bumpRepeat(-1)"
              >
                <SakuraBloom />
                <span aria-hidden="true">−</span>
              </button>
              <span class="am-step__value">{{ pickRepeat }}</span>
              <button
                v-tip="'Больше'"
                class="am-sheet__round"
                type="button"
                aria-label="Больше"
                @click="bumpRepeat(1)"
              >
                <SakuraBloom />
                <span aria-hidden="true">+</span>
              </button>
            </div>
          </section>

          <section class="am-field">
            <span class="am-field__name">Начато</span>
            <DateField :value="pickStarted" title="Начато" @pick="onStarted" />
          </section>

          <section class="am-field">
            <span class="am-field__name">Закончено</span>
            <DateField :value="pickCompleted" title="Закончено" @pick="onCompleted" />
          </section>

          <label class="am-field am-field--wide">
            <span class="am-field__name">Комментарий</span>
            <textarea v-model="draft" class="am-input am-note" rows="3" />
          </label>
        </div>

        <footer class="am-sheet__foot">
          <!--
            Убрать из списка: запись исчезает целиком — закладка, оценка, счёт, даты и заметка, —
            и из списка, и из статистики. Запись местная: на сервере AniList ничего не пропадает,
            и об этом говорит подпись кнопки. В два нажатия: первое взводит, второе убирает.
            У тайтла вне списка кнопки нет — убирать нечего.
          -->
          <button
            v-if="status !== ''"
            v-tip="removing ? 'Ещё раз — и запись уйдёт' : 'Убрать запись с этого устройства'"
            class="am-btn am-btn--ghost am-sheet__action am-sheet__action--quiet"
            :class="{ 'am-sheet__action--armed': removing }"
            type="button"
            @click="onRemove"
          >
            <TileMark name="trash" />
            {{ removing ? 'Подтвердить удаление' : 'Удалить из списка' }}
          </button>

          <button
            class="am-btn am-sheet__action am-sheet__action--primary"
            :class="{ 'am-btn--done': saved }"
            type="button"
            @click="onDone"
          >
            <svg v-if="saved" class="am-btn__tick" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M3.4 8.5 6.4 11.5 12.6 5" />
            </svg>
            {{ saved ? 'Сохранено' : 'Готово' }}
          </button>
        </footer>
      </div>
    </div>
  </Teleport>
</template>

<style scoped src="./editor-sheet.css"></style>

<style scoped>
.am-sheet {
  position: fixed;
  inset: 0;
  /* Правка из открытого рейтинга (ActionDialog). */
  z-index: 110;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: clamp(12px, 3vw, 32px);
  animation: am-veil-in var(--am-mid) var(--am-ease-soft) both;
}

.am-sheet::before {
  position: absolute;
  z-index: -1;
  /* Запас подложки закрывает нижний край при дробном масштабе окна. */
  inset: 0 0 -3px;
  content: '';
  background: var(--am-veil);
  backdrop-filter: blur(8px);
}

.am-sheet__box {
  width: min(880px, 100%);
  animation: am-sheet-in var(--am-mid) var(--am-ease) both;
}

@keyframes am-veil-in {
  from {
    opacity: 0;
  }
}

@keyframes am-sheet-in {
  from {
    opacity: 0;
    transform: translateY(14px) scale(0.985);
  }
}

.am-sheet__top {
  align-items: flex-start;
}

.am-sheet__text {
  display: grid;
  gap: 4px;
  min-width: 0;
}

.am-sheet__kicker {
  font-size: 11.5px;
  font-weight: 700;
  letter-spacing: 0.06em;
  color: var(--am-accent);
  text-transform: uppercase;
}

.am-sheet__name {
  margin: 0;
  font-size: clamp(18px, 1.8vw, 24px);
  font-weight: 700;
  line-height: 1.22;
  letter-spacing: -0.02em;
  overflow-wrap: anywhere;
}

.am-sheet__body {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-content: start;
  column-gap: var(--am-sheet-gutter);
}

.am-field {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 9px;
  padding-block: 12px;
  border-block-end: 1px solid var(--am-line-soft);
}

.am-field--wide {
  grid-column: 1 / -1;
}

.am-field:last-child {
  border-block-end: 0;
}

.am-field__name {
  font-size: 13px;
  font-weight: 650;
  color: var(--am-dim);
}

.am-field--score {
  display: grid;
  grid-template-columns: minmax(0, 1fr) max-content;
  align-items: center;
}

.am-field--score .am-step__value {
  min-inline-size: 4ch;
}

.am-score {
  display: grid;
  grid-column: 1 / -1;
  grid-template-columns: repeat(auto-fit, minmax(30px, 1fr));
  gap: 4px;
  padding-inline: 5px;
}

.am-step-row {
  display: flex;
  gap: 6px;
  align-items: center;
}

.am-score__mark {
  --am-segment-color: var(--am-mark);
  --am-segment-bg: color-mix(in srgb, var(--am-mark) 9%, var(--am-panel));
  --am-segment-border: color-mix(in srgb, var(--am-mark) 34%, var(--am-line));

  padding-inline: 0;
  color: var(--am-text);
  font-weight: 700;
}

.am-step__value {
  flex: 1;
  font-size: 16px;
  font-weight: 700;
  text-align: center;
  font-variant-numeric: tabular-nums;
}

.am-step__jump {
  display: block;
  width: 18px;
  height: 18px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.am-note {
  min-height: 74px;
  padding: 9px 12px;
  line-height: 1.5;
  border-radius: var(--am-sheet-radius);
  resize: vertical;
}

.am-btn--done,
.am-btn--done:hover {
  color: var(--am-good);
}

.am-sheet__action--armed,
.am-sheet__action--armed:hover {
  color: var(--am-bad);
  background: color-mix(in srgb, var(--am-bad) 10%, var(--am-panel));
  border-color: color-mix(in srgb, var(--am-bad) 45%, transparent);
}

.am-btn__tick {
  width: 15px;
  height: 15px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.9;
  stroke-linecap: round;
  stroke-linejoin: round;
}

@media (max-width: 760px) {
  .am-sheet__body {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (prefers-reduced-motion: reduce) {
  .am-sheet,
  .am-sheet__box {
    animation: none;
  }
}
</style>
