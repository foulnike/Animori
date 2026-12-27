<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { partsWord, statusList } from '../labels'
import DateField from './DateField.vue'
import PickBox, { type PickItem } from './PickBox.vue'
import SettingsSheet from './SettingsSheet.vue'

/** Сколько кнопка «Готово» держит подтверждение, прежде чем закрыть шторку. */
const SAVE_HOLD = 900

const REMOVE_ARM_MS = 5000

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

const visible = ref(true)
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

const statuses = statusList()
const partsName = partsWord()

/** Строки выбора закладки: «Не в списке» первым, как в прежнем списке оболочки. */
const statusPicks = computed<PickItem[]>(() => [{ key: '', title: 'Не в списке' }, ...statuses])

// Черновик записи: правится только он, наружу уходит по «Готово». Даты держатся строкой, а не string | null: пустая строка у DateField — законный ответ «даты нет».
const pickStatus = ref(props.status)
const pickScore = ref(props.score10)
const pickProgress = ref(props.progress)
const pickRepeat = ref(props.repeat)
const pickStarted = ref(props.startedAt ?? '')
const pickCompleted = ref(props.completedAt ?? '')

const donePart = computed(() => {
  const total = props.partsTotal
  if (total === null || total <= 0) return pickStatus.value === 'COMPLETED' ? '100%' : '0%'

  const part = Math.min(1, Math.max(0, pickProgress.value / total))
  return `${Math.round(part * 100)}%`
})

/** Черновик комментария: уходит наружу вместе со всем остальным по «Готово». */
const draft = ref(props.notes ?? '')
let lastSent = props.notes ?? ''

const saved = ref(false)
let hold: number | null = null

/** Убрать взведено: второе нажатие убирает запись, первое только спрашивает. */
const removing = ref(false)
let armTimer = 0

// Значение сверху могло измениться: подхватываем, но не затираем набранное.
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

/** Ручной ввод серий: тот же зажим по краям, что у кнопок шага, и ровный показ числа. */
function onPartsInput(event: Event): void {
  const el = event.target
  if (!(el instanceof HTMLInputElement)) return

  const raw = Number.parseInt(el.value, 10)
  const top = props.partsTotal ?? Number.MAX_SAFE_INTEGER
  const next = Number.isFinite(raw) ? Math.min(Math.max(raw, 0), top) : 0

  pickProgress.value = next
  el.value = String(next)
}

function addEpisode(): void {
  if (props.partsTotal !== null && pickProgress.value >= props.partsTotal) return
  pickProgress.value += 1
  if (!props.ongoing && pickProgress.value === props.partsTotal) {
    pickStatus.value = 'COMPLETED'
    if (!pickCompleted.value) pickCompleted.value = today()
  }
}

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

/** Отдаёт наружу все разошедшиеся поля разом. Неизменённые не трогает: лишняя
 * правка — лишняя запись в журнал. Пустая строка в датах значит «стереть». */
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

function onDone(): void {
  // Повторное нажатие во время подтверждения: закрытие уже назначено.
  if (saved.value) return

  if (!hasEdits()) {
    visible.value = false
    return
  }

  commit()
  saved.value = true
  hold = window.setTimeout(() => (visible.value = false), SAVE_HOLD)
}

/** Крестик, подложка и Escape: черновик выбрасывается, наружу не уходит ничего. */
function onDrop(): void {
  visible.value = false
}

/** Убрать тайтл из списка. Запись исчезает целиком — из списка и из статистики, поэтому счёт
 * пересобирать вручную не нужно. Местная запись: на сервере AniList она ничего не пропадает. Черновик наружу не уходит. */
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
  visible.value = false
}

onBeforeUnmount(() => {
  if (hold !== null) clearTimeout(hold)
  if (armTimer !== 0) window.clearTimeout(armTimer)
})
</script>

<template>
  <SettingsSheet
    :open="visible"
    @closed="emit('close')"
    :title="title || 'Правка записи'"
    @close="onDrop"
  >
    <section class="am-field">
      <span class="am-field__name">Закладка</span>
      <PickBox v-model="pickStatus" :items="statusPicks" wide label="Закладка" />
    </section>
    <label class="am-field">
      <span class="am-field__name">Оценка</span>
      <span class="am-range">
        <span class="am-range__val">{{ markText(pickScore) }}</span>
        <input
          v-model.number="pickScore"
          class="am-range__in"
          type="range"
          min="0"
          max="10"
          step="0.5"
          aria-label="Оценка"
        />
      </span>
    </label>
    <section class="am-field">
      <span class="am-field__name">{{ partsName }}</span>
      <div class="am-counter">
        <button
          type="button"
          class="am-btn"
          aria-label="На серию меньше"
          :disabled="pickProgress <= 0"
          @click="pickProgress--"
        >
          −
        </button>
        <div class="am-count">
          <input
            class="am-input am-count__in"
            type="number"
            inputmode="numeric"
            min="0"
            :max="partsTotal ?? undefined"
            :value="pickProgress"
            :aria-label="partsName"
            @change="onPartsInput"
          />
          <span v-if="partsTotal !== null" class="am-dim">из {{ partsTotal }}</span>
        </div>
        <button
          type="button"
          class="am-btn"
          aria-label="На серию больше"
          :disabled="partsTotal !== null && pickProgress >= partsTotal"
          @click="addEpisode"
        >
          +
        </button>
      </div>
      <span class="am-line"><span :style="{ width: donePart }" /></span>
    </section>
    <section class="am-field">
      <span class="am-field__name">Пересмотры</span>
      <div class="am-counter">
        <button
          type="button"
          class="am-btn"
          aria-label="На пересмотр меньше"
          :disabled="pickRepeat <= 0"
          @click="bumpRepeat(-1)"
        >
          −
        </button>
        <span>{{ pickRepeat }}</span>
        <button
          type="button"
          class="am-btn"
          aria-label="На пересмотр больше"
          @click="bumpRepeat(1)"
        >
          +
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
    <label class="am-field">
      <span class="am-field__name">Комментарий</span>
      <textarea v-model="draft" class="am-input am-note" rows="3" placeholder="Личная заметка" />
    </label>

    <template #footer>
      <button
        v-if="status !== ''"
        class="am-btn am-btn--ghost am-remove"
        :class="{ 'am-remove--armed': removing }"
        :aria-label="removing ? 'Подтвердить удаление' : 'Удалить из списка'"
        :disabled="saved"
        type="button"
        @click="onRemove"
      >
        {{ removing ? 'Удалить?' : 'Удалить' }}
      </button>

      <button class="am-btn am-btn--soft am-save" :disabled="saved" type="button" @click="onDone">
        {{ saved ? 'Сохранено' : 'Готово' }}
      </button>
    </template>
  </SettingsSheet>
</template>

<style scoped>
.am-field {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 6px;
  min-width: 0;
}

.am-field + .am-field {
  padding-top: 10px;
  border-top: 1px solid var(--am-line-soft);
}

.am-field__name {
  color: var(--am-dim);
  font-size: 13px;
  font-weight: 600;
}

.am-range,
.am-count {
  display: flex;
  gap: 10px;
  align-items: center;
  justify-content: center;
  min-width: 0;
}

.am-range__val {
  flex: none;
  width: 52px;
  text-align: center;
  font-size: 20px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.am-range__in {
  min-width: 0;
  flex: 1;
  height: var(--am-touch);
  margin: 0;
  accent-color: var(--am-accent);
}

.am-counter {
  display: grid;
  grid-template-columns: var(--am-touch) minmax(0, 1fr) var(--am-touch);
  align-items: center;
  text-align: center;
  font-size: 17px;
  font-variant-numeric: tabular-nums;
}

.am-count__in {
  width: min(45%, 90px);
  padding-inline: 5px;
  text-align: center;
  font-size: 17px;
}

.am-count__in::-webkit-inner-spin-button,
.am-count__in::-webkit-outer-spin-button {
  appearance: none;
}

.am-count .am-dim {
  font-size: 14px;
}

.am-counter button {
  padding: 0;
  font-size: 22px;
}

.am-line {
  display: block;
  height: 4px;
  background: var(--am-fill-2);
  border-radius: 2px;
}

.am-line > span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, var(--am-accent), var(--am-accent-2));
}

.am-note {
  padding: 10px;
  resize: none;
}

.am-remove--armed {
  color: var(--am-bad);
  border-color: currentColor;
}

.am-save {
  flex: 1;
}
</style>
