// Состояние одного окна приложения. Смена маршрута размонтирует диалог,
// но не должна сбрасывать ответы или прерывать поиск.
import { computed, ref, shallowRef } from 'vue'
import type { MediaBrief } from '@/api/anilist-media'
import { settings } from '@/core/settings'
import { Logger } from '@/utils/logger'
import { collect, fromVotes } from './catalog'
import { questions, makePairs, rank, type Answers, type Pair, type Candidate } from './ranking'
const view: { scroll: number; focusId: number | null } = { scroll: 0, focusId: null }
const screen = ref<'home' | 'quiz' | 'pairs' | 'wait' | 'failed' | 'results'>('home')
const visual = ref(true)
const mode = ref(0)
const step = ref(0)
const steps = computed(() => (mode.value ? questions.map((_, i) => i) : [0, 4, 6]))
const answers = ref<Answers>({})
const votes = ref<number[]>([])
const pairs = shallowRef<Pair[]>([])
const pool = shallowRef<Candidate[]>([])
const shown = ref<ReturnType<typeof rank>>([])
const reserve = ref<ReturnType<typeof rank>>([])
function fill() {
  const ranked = rank(pool.value, answers.value, pairs.value, votes.value)
  const count = 12
  shown.value = ranked.slice(0, count)
  reserve.value = ranked.slice(count)
}

let job = 0
function cancel() {
  job++
}
function policyKey() {
  return JSON.stringify([settings.showAdult, settings.adultMode, settings.adultTagRules])
}
let policy = ''
function go(to: typeof screen.value, index = 0) {
  if (to === 'results') fill()
  screen.value = to
  step.value = index
  view.scroll = 0
  view.focusId = null
}
function start(i: number) {
  reset()
  mode.value = i
  go('quiz')
}
async function load(local: MediaBrief[]) {
  cancel()
  const token = job
  const active = () => token === job
  policy = policyKey()
  pairs.value = []
  votes.value = []
  go('wait')
  try {
    const found = await collect({ ...answers.value }, local, active)
    if (!active()) return
    if (!found.length) {
      go('failed')
      return
    }
    pool.value = found

    pairs.value = visual.value ? makePairs(found, answers.value) : []
    votes.value = []
    go(pairs.value.length ? 'pairs' : 'results')
  } catch (e) {
    if (active()) {
      Logger('WARN', 'Не удалось собрать подборку', e)
      go('failed')
    }
  }
}

async function finish() {
  cancel()
  const token = job
  const active = () => token === job
  go('wait')
  const extra = await fromVotes(pairs.value, votes.value, answers.value, active)
  if (!active()) return
  const combined = new Map(pool.value.map((t) => [t.id, t]))
  for (const t of extra) combined.set(t.id, t)
  // Новые связи не должны убирать все исходные варианты при очень узком запросе.
  const expanded = [...combined.values()]
  if (rank(expanded, answers.value, pairs.value, votes.value).length) pool.value = expanded
  go('results')
}

export function reset() {
  cancel()
  answers.value = {}
  votes.value = []
  pairs.value = []
  pool.value = []
  shown.value = []
  reserve.value = []
  go('home')
}
export function useTonightSession(local: () => MediaBrief[]) {
  if (['results', 'pairs', 'wait'].includes(screen.value) && policy !== policyKey()) {
    void load(local())
  }
  return {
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
    finish,
    load: () => load(local()),
  }
}
