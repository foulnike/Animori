<script setup lang="ts">
import CatalogImage from '../shelves/CatalogImage.vue'
import { computed, ref, onBeforeUnmount, onMounted, watch, nextTick } from 'vue'
import type { MediaBrief } from '@/api/anilist-media'
import { useTonightSession, reset } from './session'
import ActionDialog from '@/app/components/ActionDialog.vue'
import TonightGlyph from './TonightGlyph.vue'
import SakuraMark from '@/app/components/SakuraMark.vue'
import quick from './art/quick.jpg'
import full from './art/detailed.jpg'
import { questions, choices } from './ranking'

const props = defineProps<{ local: () => MediaBrief[]; tv?: boolean; phone?: boolean }>()
const emit = defineEmits<{ close: []; open: [number] }>()
const visible = ref(true)
function dismiss() {
  view.scroll = panel()?.scrollTop ?? view.scroll
  visible.value = false
}
const art = import.meta.glob<string>('./art/*.jpg', { eager: true, import: 'default' })
const icons = [
  ['tea', 'laugh', 'tear', 'heart', 'bolt', 'puzzle', 'ghost', 'portal', 'idea'],
  ['city', 'castle', 'rocket', 'planet', 'torii', 'ruins', 'worlds'],
  ['people', 'sprout', 'compass', 'search', 'swords', 'house', 'balance', 'trophy'],
  [],
  ['feather', 'clock', 'wing', 'flame'],
  [],
  ['film', 'book', 'books', 'layers'],
  ['kiss', 'dagger', 'heart', 'group', 'portal', 'school', 'robot', 'ghost', 'calendar'],
  ['bookmark', 'search', 'clock'],
] as const
const samples = [
  'Принцесса Мононоке · 1997',
  'Унесённые призраками · 2001',
  'Твоё имя · 2016',
  'Одинокий рокер! · 2022',
  'Сказание о принцессе Кагуя · 2013',
]
const modes = [
  { title: 'Быстрый подбор', subtitle: '3 вопроса · настроение, темп и длина', image: quick },
  { title: 'Расширенный подбор', subtitle: '9 вопросов · от мира до рисовки', image: full },
]
const lines = [
  'Шерстим каталоги…',
  'Сопоставляем ответы…',
  'Перебираем тайтлы…',
  'Сверяемся со списками…',
  'Проверяем доступность…',
]
const {
  screen,
  visual,
  mode,
  step,
  steps,
  answers,
  votes,
  pairs,
  shown,
  reserve,
  go,
  start,
  cancel,
  view,
  load,
  finish,
} = useTonightSession(props.local)
const k = computed(() => steps.value[step.value] ?? 0)
const q = computed(() => questions[k.value]!)
const limit = computed(() => q.value[2] ?? 1)
const selected = computed(() => answers.value[k.value] ?? [])
const line = ref(0)
const head = ref<HTMLElement>()
watch(
  screen,
  (value, _, cleanup) => {
    if (value !== 'wait') return
    line.value = 0
    const timer = window.setInterval(() => {
      line.value = (line.value + 1) % lines.length
    }, 1500)
    cleanup(() => window.clearInterval(timer))
  },
  { immediate: true },
)
function panel() {
  return head.value?.parentElement
}
watch(
  [screen, step],
  () => {
    const el = panel()
    if (el) el.scrollTop = 0
    if (props.tv) focusChoice()
    else head.value?.focus({ preventScroll: true })
  },
  { flush: 'post' },
)
function focusChoice() {
  const panelEl = panel()
  const target =
    panelEl?.querySelector<HTMLButtonElement>('.tonight [aria-pressed="true"], .cards .poster') ??
    panelEl?.querySelector<HTMLButtonElement>('.tonight button:not(:disabled)')
  target?.focus({ preventScroll: true })
  if (target) target.scrollIntoView({ block: 'nearest' })
}
onMounted(async () => {
  await nextTick()
  const el = panel()
  if (!el) return
  if (props.tv) focusChoice()
  el.scrollTop = view.scroll
  if (screen.value === 'results' && view.focusId !== null)
    el.querySelector<HTMLButtonElement>('[data-poster="' + view.focusId + '"]')?.focus({
      preventScroll: true,
    })
})
onBeforeUnmount(() => {
  view.scroll = panel()?.scrollTop ?? view.scroll
})
function openPoster(id: number) {
  view.focusId = id
  emit('open', id)
}
function replaceOne(id: number) {
  const index = shown.value.findIndex((x) => x.t.id === id)
  if (index < 0) return
  const next = reserve.value.shift()
  if (!next) return
  shown.value[index] = next
  if (props.tv)
    void nextTick(() => {
      const poster = panel()?.querySelector<HTMLButtonElement>('[data-poster="' + next.t.id + '"]')
      const target =
        poster?.closest('article')?.querySelector<HTMLButtonElement>('.replace') ?? poster
      target?.focus({ preventScroll: true })
      target?.scrollIntoView({ block: 'nearest' })
    })
}
function pick(i: number) {
  const list = selected.value
  answers.value[k.value] = list.includes(i)
    ? list.filter((x) => x !== i)
    : limit.value === 1
      ? [i]
      : [...list, i]
}
function deviceBack() {
  if (screen.value === 'home' || screen.value === 'results') dismiss()
  else back()
}
function back() {
  if (screen.value === 'wait' || screen.value === 'failed') {
    cancel()
    if (screen.value === 'wait' && pairs.value.length && votes.value.length === pairs.value.length)
      go('pairs', pairs.value.length - 1)
    else go('quiz', steps.value.length - 1)
  } else if (step.value) go(screen.value, step.value - 1)
  else if (screen.value === 'pairs') go('quiz', steps.value.length - 1)
  else reset()
}
function advance(skip = false) {
  if (screen.value === 'quiz') {
    if (skip) delete answers.value[k.value]
    if (step.value + 1 < steps.value.length) go('quiz', step.value + 1)
    else void load()
  } else {
    if (skip) votes.value[step.value] = -1
    if (step.value + 1 < pairs.value.length) go('pairs', step.value + 1)
    else void finish()
  }
}
const quiz = computed(() => screen.value === 'quiz')
const total = computed(() => (quiz.value ? steps.value.length : pairs.value.length))
</script>
<template>
  <ActionDialog
    :open="visible"
    @closed="emit('close')"
    wide
    v-bind="phone || tv ? { tv, onBack: deviceBack } : {}"
    title="Что посмотреть сегодня?"
    @close="dismiss()"
  >
    <template #header>
      <div ref="head" class="top" tabindex="-1">
        <strong><TonightGlyph name="popcorn" />Что посмотреть сегодня?</strong>
        <button
          v-if="quiz || screen === 'pairs' || screen === 'failed'"
          class="am-btn am-btn--text restart"
          aria-label="Новый подбор"
          @click="reset"
        >
          <TonightGlyph name="reload" /><span>Новый подбор</span>
        </button>
        <button
          class="am-dialog-close"
          type="button"
          aria-label="Закрыть"
          @click="dismiss()"
        ></button>
      </div>
    </template>
    <div class="tonight">
      <template v-if="screen === 'home'">
        <div class="modes">
          <button v-for="(m, i) in modes" :key="m.title" class="scene" @click="start(i)">
            <img :src="m.image" alt="" /><TonightGlyph :name="i ? 'layers' : 'play'" /><strong>{{
              m.title
            }}</strong
            ><span>{{ m.subtitle }}</span>
          </button>
        </div>
        <button class="switch" role="switch" :aria-checked="visual" @click="visual = !visual">
          <TonightGlyph name="compare" />
          <span
            ><b>Выбор по постерам</b
            ><small
              >После анкеты покажем до четырёх пар аниме. Выбери то, что хочется включить.</small
            ></span
          ><i />
        </button>
      </template>
      <template v-else-if="quiz || screen === 'pairs'">
        <div class="row">
          <small
            ><TonightGlyph :name="quiz ? (mode ? 'layers' : 'play') : 'compare'" />{{
              quiz ? modes[mode]?.title : 'Выбор по постерам'
            }}</small
          ><small>{{ step + 1 }} из {{ total }}</small>
        </div>
        <div class="track">
          <i v-for="n in total" :key="n" :class="{ active: n <= step + 1 }" />
        </div>
        <template v-if="quiz">
          <h2>{{ q[0] }}</h2>
          <p>
            {{
              k === 7
                ? 'Исключим отмеченные темы по данным каталога.'
                : limit > 1
                  ? 'Можно выбрать до ' + limit + ' вариантов.'
                  : k === 8
                    ? 'Если совпадений мало, предложим варианты из всего каталога.'
                    : 'Выбери один вариант.'
            }}
          </p>
          <div
            class="options"
            :class="{ styles: k === 5, scale: k === 3, even: choices(k).length % 2 === 0 }"
          >
            <button
              v-for="(text, i) in choices(k)"
              :key="text"
              :aria-pressed="selected.includes(i)"
              :disabled="limit > 1 && selected.length >= limit && !selected.includes(i)"
              @click="pick(i)"
            >
              <div v-if="k === 5" class="frame">
                <img :src="art['./art/' + i + '.jpg']" alt="" />
              </div>
              <i v-if="k === 3" :style="{ '--phase': i * 7 + 'px' }" />
              <TonightGlyph v-if="k !== 5 && k !== 3" :name="icons[k]?.[i] ?? 'star'" />
              <b>{{ text }}</b><small v-if="k === 5">{{ samples[i] }}</small>
              <TonightGlyph v-if="selected.includes(i)" class="tick" name="check" />
            </button>
          </div>
        </template>
        <template v-else>
          <h2 class="question">Что бы ты включил сейчас?</h2>
          <p class="question">По этим примерам подберём другие аниме с похожими чертами.</p>
          <div class="duel">
            <button
              v-for="(t, i) in pairs[step]"
              :key="t.id"
              class="scene"
              :aria-pressed="votes[step] === i"
              @click="votes[step] = i"
            >
              <CatalogImage class="catalog-cover" :src="t.cover" alt="" /><strong>{{
                t.name
              }}</strong>
              <TonightGlyph v-if="votes[step] === i" class="tick" name="check" />
            </button>
          </div>
          <div class="both">
            <button
              v-for="(text, i) in ['Оба', 'Ни один']"
              :key="text"
              :aria-pressed="votes[step] === i + 2"
              @click="votes[step] = i + 2"
            >
              <TonightGlyph :name="i ? 'close' : 'check'" />{{ text }}
            </button>
          </div>
        </template>
        <div class="nav">
          <button @click="back"><TonightGlyph name="chevron" class="prev" />Назад</button>
          <button @click="advance(true)">
            {{ !quiz ? 'Пропустить' : k === 7 ? 'Ничего' : k === 8 ? 'Весь каталог' : 'Неважно' }}
          </button>
          <button
            class="primary"
            :disabled="quiz ? !selected.length : (votes[step] ?? -1) < 0"
            @click="advance()"
          >
            {{ step + 1 === total ? 'Подобрать' : 'Далее'
            }}<TonightGlyph :name="step + 1 === total ? 'search' : 'chevron'" />
          </button>
        </div>
      </template>
      <div v-else-if="screen === 'wait' || screen === 'failed'" class="wait">
        <template v-if="screen === 'wait'"
          ><div class="wheel"><SakuraMark /></div>
          <h2 role="status">{{ lines[line] }}</h2></template
        >
        <template v-else
          ><h2>Не удалось подтвердить доступность</h2>
          <p>Попробуй ещё раз или измени исключения. Ответы сохранены.</p>
          <button class="primary" @click="load">Повторить поиск</button></template
        >
        <button @click="back">К ответам</button>
      </div>
      <template v-else>
        <div class="row">
          <h2>На этот вечер</h2>
          <button @click="go('quiz')"><TonightGlyph name="pencil" />Изменить ответы</button
          ><button @click="reset"><TonightGlyph name="reload" />Новый подбор</button>
        </div>
        <p v-if="shown.some((r) => r.missed)">
          Точных совпадений мало. Добавили близкие варианты и отметили отличия.
        </p>
        <template
          v-for="(heading, j) in ['В самое настроение', 'Стоит попробовать', 'Неожиданный выбор']"
          :key="heading"
        >
          <h3 v-if="shown.length > j * 4">
            <TonightGlyph :name="j === 0 ? 'star' : j === 1 ? 'play' : 'gem'" />{{ heading }}
          </h3>
          <div v-if="shown.length > j * 4" class="cards">
            <article v-for="{ t, reasons, missed } in shown.slice(j * 4, j * 4 + 4)" :key="t.id">
              <button class="poster" :data-poster="t.id" @click="openPoster(t.id)">
                <CatalogImage class="catalog-cover" :src="t.cover" alt="" />
                <span
                  v-if="t.score !== null"
                  class="rating"
                  :title="`Рейтинг AniList: ${t.score}%`"
                >
                  <TonightGlyph name="star" />{{ t.score }}%
                </span>
                <b :title="t.name">{{ t.name }}</b>
              </button>
              <small>{{
                [t.year, t.movie ? 'Фильм' : t.episodes ? t.episodes + ' эп.' : 'Сериал']
                  .filter(Boolean)
                  .join(' · ')
              }}</small>
              <small>{{ reasons.slice(0, 2).join(' · ') }}</small>
              <small v-if="missed">{{
                ['', 'Другая длина', 'Другой список', 'Другая длина и список'][missed]
              }}</small>
              <button v-if="reserve.length" class="replace" @click="replaceOne(t.id)">
                <TonightGlyph name="repeat" />Заменить
              </button>
            </article>
          </div>
        </template>
      </template>
    </div>
  </ActionDialog>
</template>
<style scoped>
.top,
.top strong,
.row,
.row small,
.nav,
.both,
h3,
.tonight button {
  display: flex;
  align-items: center;
  gap: 9px;
}
.top,
.row,
.nav,
.both {
  flex-wrap: wrap;
}
.top {
  justify-content: space-between;
  padding: 12px 24px;
  border-bottom: 1px solid var(--am-line);
  outline: 0;
  position: sticky;
  top: 0;
  background: var(--am-panel);
  z-index: 3;
}
.top strong,
h2,
h3,
.scene strong,
.poster b {
  font-family: var(--am-display-serif);
  line-height: 1.2;
}
.top strong,
h3 {
  font-size: 21px;
}
.top .am-btn.restart {
  margin-left: auto;
  width: auto;
  gap: 7px;
}
.top .am-btn.restart::after {
  display: none;
}
.top .am-btn {
  width: 36px;
  height: 36px;
  padding: 0;
  justify-content: center;
}
.tonight {
  padding: 22px 26px 26px;
  font-size: 15px;
}
h2 {
  font-size: clamp(23px, 3vw, 31px);
  margin: 0;
  text-wrap: balance;
}
h3 {
  margin: 28px 0 14px;
}
small,
p,
.scene span {
  font-size: 14px;
  color: var(--am-dim);
  line-height: 1.45;
}
small {
  display: block;
}
p {
  margin: 7px 0 0;
}
.tonight button {
  position: relative;
  box-sizing: border-box;
  justify-content: center;
  color: inherit;
  font: inherit;
  font-weight: 550;
  cursor: pointer;
  background: color-mix(in srgb, var(--am-text) 3%, transparent);
  border: 1px solid transparent;
  border-radius: 8px;
  padding: 10px 15px;
  min-width: 0;
  transition:
    background 0.16s,
    border-color 0.16s;
}
.top .tonight-glyph,
.tonight .tonight-glyph {
  color: var(--am-accent);
  width: 19px;
  height: 19px;
}
.top .am-btn .tonight-glyph,
.nav .tonight-glyph,
.both .tonight-glyph,
.row button .tonight-glyph {
  color: inherit;
}
.tonight button:is(:hover, :focus-visible):enabled {
  border-color: rgb(var(--am-accent-rgb) / 0.6);
  background: rgb(var(--am-accent-rgb) / 0.08);
}
.tonight button:focus-visible {
  outline: 2px solid var(--am-accent);
  outline-offset: 2px;
}
.tonight button[aria-pressed='true']:enabled,
.tonight .primary:enabled {
  border-color: var(--am-accent);
  background: rgb(var(--am-accent-rgb) / 0.16);
}
.tonight button:disabled {
  opacity: 0.42;
  cursor: default;
}
.tonight .tick {
  position: absolute;
  right: 10px;
  top: 50%;
  transform: translateY(-50%);
  background: var(--am-accent);
  color: var(--am-bg);
  border-radius: 50%;
  width: 21px;
  height: 21px;
  padding: 2px;
  box-sizing: border-box;
}
.tonight :is(.styles, .scale, .duel) .tick {
  top: 9px;
  right: 9px;
  transform: none;
}
.modes,
.duel,
.options,
.cards {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}
.tonight .scene {
  overflow: hidden;
  text-align: left;
  isolation: isolate;
  flex-direction: column;
  justify-content: end;
  align-items: start;
  gap: 7px;
  height: clamp(225px, 35vh, 300px);
  padding: 24px;
  border-radius: 12px;
  color: #f6f8ff;
  border: 0;
}
.scene img,
.scene .catalog-cover,
.scene:after,
.scene:before {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  z-index: -2;
}
.scene:after {
  content: '';
  z-index: -1;
  background: linear-gradient(transparent 24%, #070b1599 63%, #070b15fa);
}
.scene:before {
  content: '';
  z-index: 1;
  box-sizing: border-box;
  border-radius: inherit;
  border: 1px solid #ffffff20;
  transition:
    border-color 0.18s,
    box-shadow 0.18s;
}
.scene:hover:before,
.scene:focus-visible:before {
  border-color: var(--am-accent);
}
.scene[aria-pressed='true']:before {
  box-shadow: inset 0 0 0 2px var(--am-accent);
}
.scene strong {
  font-size: 26px;
}
.scene span {
  color: #d2deef;
}
.modes .scene .tonight-glyph {
  color: white;
  background: #0c1323a8;
  border: 1px solid #ffffff45;
  padding: 8px;
  width: 38px;
  height: 38px;
  box-sizing: border-box;
  border-radius: 50%;
  margin-bottom: 5px;
}
.tonight .switch {
  margin-top: 16px;
  width: 100%;
  text-align: left;
  gap: 16px;
  padding: 18px;
  border-color: var(--am-line);
}
.switch small {
  margin-top: 4px;
}
.switch i {
  transition: background-color 220ms;
  background: var(--am-line);
  padding: 4px;
  border-radius: 22px;
  width: 44px;
  box-sizing: border-box;
  flex: none;
  margin-left: auto;
}
.switch i:before {
  display: block;
  content: '';
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: var(--am-text);
  transition: transform 260ms var(--am-ease);
}
.switch[aria-checked='true'] i {
  background: rgb(var(--am-accent-rgb) / 0.65);
}
.switch[aria-checked='true'] i:before {
  transform: translateX(20px);
}
.row > :first-child,
.nav > :first-child {
  margin-right: auto;
}
.track {
  display: flex;
  gap: 5px;
  margin: 12px 0 26px;
}
.track i {
  height: 3px;
  flex: 1;
  background: var(--am-line);
  border-radius: 4px;
}
.track i.active {
  background: var(--am-accent);
}
.options {
  grid-template-columns: repeat(3, minmax(0, 1fr));
  margin: 24px 0;
  gap: 12px;
}
.options.even {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.options button {
  justify-content: start;
  padding: 14px 36px 14px 16px;
  gap: 12px;
  text-align: left;
  min-height: 66px;
  border-color: var(--am-line);
}
.options button .tonight-glyph:not(.tick) {
  width: 24px;
  height: 24px;
}
.options b {
  font-weight: 600;
  line-height: 1.35;
}
.tonight .styles button {
  overflow: hidden;
  padding: 0 0 12px;
  flex-direction: column;
  align-items: stretch;
  gap: 3px;
}
.styles b,
.styles small {
  margin: 0 12px;
}
.frame {
  aspect-ratio: 16/9;
  overflow: hidden;
  position: relative;
  margin-bottom: 8px;
}
.frame img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.styles button:nth-child(3) img {
  position: absolute;
  bottom: 0;
  right: 0;
  width: 200%;
  height: 400%;
  max-width: none;
  object-fit: fill;
}
.scale {
  grid-template-columns: repeat(5, minmax(0, 1fr));
}
.tonight .scale button {
  text-align: center;
  padding: 26px 4px 18px;
  font-size: 14px;
  flex-direction: column;
}
.scale i {
  display: block;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  background: #c9e6ff;
  box-shadow: inset var(--phase) 0 #344b69;
}
.nav {
  border-top: 1px solid var(--am-line);
  padding-top: 18px;
  margin-top: 22px;
}
.nav .primary {
  min-width: 142px;
}
.prev {
  transform: rotate(180deg);
}
.question {
  text-align: center;
}
.duel {
  max-width: min(532px, calc(133vh - 490px));
  min-width: min(100%, 354px);
  margin: 20px auto 16px;
  gap: 22px;
}
.duel .scene {
  aspect-ratio: 2/3;
  width: 100%;
  height: auto;
  padding: 16px;
}
.duel strong,
.poster b {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.duel strong {
  font-size: 19px;
  -webkit-line-clamp: 4;
}
.both {
  justify-content: center;
}
.both button {
  min-width: 128px;
}
.wait {
  display: grid;
  justify-items: center;
  gap: 18px;
  text-align: center;
  padding: 60px 0;
}
.wheel {
  position: relative;
  display: grid;
  place-items: center;
  width: 84px;
  height: 84px;
  color: var(--am-accent);
}
.wheel svg {
  width: 48px;
  height: 48px;
}
.wheel:after {
  content: '';
  position: absolute;
  inset: 0;
  border: 3px solid var(--am-line);
  border-top-color: var(--am-accent);
  border-radius: 50%;
  animation: spin 0.9s linear infinite;
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
.cards {
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 20px;
}
.cards article {
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: start;
  gap: 4px;
}
.tonight .poster,
.tonight .poster:is(:hover, :focus-visible):enabled {
  display: block;
  width: 100%;
  padding: 0;
  text-align: left;
  border: 0;
  background: none;
}
.poster .rating {
  position: absolute;
  top: 8px;
  right: 8px;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 22px;
  padding-inline: 6px;
  border-radius: 3px;
  background: #101725eb;
  color: var(--am-on-art);
  font-size: 11px;
  font-weight: 700;
  line-height: 1;
  font-variant-numeric: tabular-nums;
}
.poster .rating .tonight-glyph {
  width: 11px;
  height: 11px;
  color: #d7c08d;
}
.poster .catalog-cover {
  width: 100%;
  aspect-ratio: 2/3;
  object-fit: cover;
  border-radius: 6px;
  display: block;
  margin-bottom: 10px;
  outline: 1px solid transparent;
  outline-offset: 2px;
  transition: outline-color 0.15s;
}
.poster:is(:hover, :focus-visible) .catalog-cover {
  outline-color: var(--am-accent);
}
.poster:is(:hover, :focus-visible) b {
  color: var(--am-accent);
}
.poster b {
  font-size: 17px;
  -webkit-line-clamp: 2;
  min-height: 2.4em;
}
.tonight .replace {
  font-size: 14px;
  color: var(--am-dim);
  padding: 7px 10px;
  margin-top: auto;
  gap: 6px;
}
.replace .tonight-glyph {
  width: 16px;
  height: 16px;
  color: inherit;
}
@media (max-width: 750px) {
  .options,
  .cards {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .modes {
    grid-template-columns: 1fr;
  }
  .modes .scene {
    height: 180px;
  }
}
</style>
