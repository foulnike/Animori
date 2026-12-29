<script setup lang="ts">
import CatalogImage from './CatalogImage.vue'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import type { FranchiseWork } from '../../core/src/core/franchise'
import { franchiseLines } from '../../core/src/core/franchise-lines'
import { getEntry } from '../../core/src/core/collection'
import AgeBadge from './AgeBadge.vue'
import TileMark from './TileMark.vue'
import { vFlow } from '../selection-motion'

const props = defineProps<{
  platform: 'windows' | 'android' | 'android-tv'
  rows: readonly FranchiseWork[]
  current: number
  nameOf: (work: FranchiseWork) => string
  statuses: readonly {
    key: string
    title: string
    glyph: InstanceType<typeof TileMark>['$props']['name']
  }[]
  statusOf: (work: FranchiseWork) => string | null
  hint: (work: FranchiseWork) => string
  play: (work: FranchiseWork) => string | null
  seen: (work: FranchiseWork) => void
  open: (work: FranchiseWork) => void
}>()
const graph = computed(() => franchiseLines(props.rows))
const tabs = computed(() => {
  const { lines, extras } = graph.value
  const list = lines.map((line) => ({ key: line.key, label: line.label, count: line.works.length }))
  if (lines.length && extras.length)
    list.push({
      key: 'extras',
      label: 'Дополнения',
      count: extras.reduce((n, g) => n + g.works.length, 0),
    })
  return list
})
const selected = ref('')
const active = computed(
  () =>
    tabs.value.find((t) => t.key === selected.value)?.key ??
    graph.value.lines.find((line) => line.works.some((w) => w.mediaId === props.current))?.key ??
    (tabs.value.some((t) => t.key === 'extras') ? 'extras' : (tabs.value[0]?.key ?? 'dates')),
)
const dates = ref(false)
const all = ref(false)
const mode = computed(() => (dates.value ? 'dates' : all.value ? 'all' : active.value))
const timeline = computed(() => mode.value !== 'dates' && mode.value !== 'extras')
const groups = computed(() => {
  if (mode.value === 'dates') return [{ key: 'dates', label: 'По дате выхода', works: props.rows }]
  if (mode.value === 'extras') return graph.value.extras
  return graph.value.lines.filter((g) => all.value || g.key === active.value)
})
const sequence = computed(() => groups.value.flatMap((g) => g.works))
const tv = computed(() => props.platform === 'android-tv')
// На ТВ ветки идут подряд. Название и номер внутри ветки сохраняем на самом постере.
const tracks = computed(() =>
  tv.value ? [{ key: mode.value, label: '', works: sequence.value }] : groups.value,
)
const parts = computed(
  () =>
    new Map(
      groups.value.flatMap((g) =>
        g.works.map(
          (work, index) =>
            [work, { label: g.label, index, last: index === g.works.length - 1 }] as const,
        ),
      ),
    ),
)
const focused = new Map<string, number>()
function rememberFocus(event: FocusEvent) {
  if (!tv.value || !(event.target instanceof HTMLElement)) return
  const row = event.target.closest('.track')
  if (!row) return
  row.querySelector('[data-am-resume]')?.removeAttribute('data-am-resume')
  event.target.setAttribute('data-am-resume', '')
  focused.set(mode.value, Array.from(row.children).indexOf(event.target))
}
function entry(w: FranchiseWork) {
  return w.mediaId ? getEntry(w.mediaId) : undefined
}
const jump = computed(() => {
  if (!timeline.value || all.value) return
  const list = sequence.value
  const playing = list.find((w) => ['CURRENT', 'REPEATING'].includes(entry(w)?.status ?? ''))
  if (playing) return playing.mediaId === props.current ? undefined : playing
  return list.find(
    (w, i) =>
      i > 0 &&
      entry(list[i - 1]!)?.status === 'COMPLETED' &&
      entry(w)?.status !== 'COMPLETED' &&
      w.mediaId !== props.current,
  )
})
function toggleAll() {
  dates.value = false
  all.value = !all.value
}
function pick(key: string) {
  selected.value = key
  dates.value = false
  all.value = false
}
const story = ref<HTMLElement>()
let resize: Animation | undefined
let previousHeight = 0
onBeforeUnmount(() => resize?.cancel())

function animateHeight() {
  const panel = story.value
  if (!panel || !previousHeight || !panel.animate) return
  const height = panel.getBoundingClientRect().height
  if (
    Math.abs(height - previousHeight) < 1 ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
    return
  resize = panel.animate([{ height: previousHeight + 'px' }, { height: height + 'px' }], {
    duration: 240,
    easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
  })
}

const viewport = ref<HTMLElement>()
const tabbar = ref<HTMLElement>()
const offsets = new Map<string, number[]>()
function reveal(parent: HTMLElement, child: HTMLElement | undefined | null, vertical = false) {
  if (!child) return
  const box = parent.getBoundingClientRect(),
    item = child.getBoundingClientRect()
  if (vertical) parent.scrollTop += item.top - box.top - (box.height - item.height) / 2
  else parent.scrollLeft += item.left - box.left - (box.width - item.width) / 2
}
watch(
  mode,
  (_, before) => {
    if (props.platform === 'android' && story.value) {
      previousHeight = story.value.getBoundingClientRect().height
      resize?.cancel()
    }
    const box = viewport.value
    if (box)
      offsets.set(before, [
        box.scrollTop,
        ...Array.from(box.querySelectorAll('.track'), (el) => el.scrollLeft),
      ])
  },
  { flush: 'pre' },
)
watch(
  [viewport, mode],
  () => {
    const box = viewport.value
    if (!box) return
    const tabsEl = tabbar.value
    if (tabsEl) reveal(tabsEl, tabsEl.querySelector<HTMLElement>('[aria-pressed=true]'))
    const saved = offsets.get(mode.value)
    const current = box.querySelector<HTMLElement>('[aria-current=true]')
    if (!tv.value) box.scrollTop = saved?.[0] ?? 0
    box.querySelectorAll<HTMLElement>('.track').forEach((el, i) => {
      const resume = focused.get(mode.value)
      if (tv.value && resume !== undefined) el.children[resume]?.setAttribute('data-am-resume', '')
      el.scrollLeft = saved?.[i + 1] ?? 0
      if (!saved && el.contains(current)) reveal(el, current)
    })
    if (!saved && !tv.value) reveal(box, current, true)
    if (props.platform === 'android') animateHeight()
  },
  { flush: 'post', immediate: true },
)
function wheel(e: WheelEvent) {
  if (
    props.platform !== 'windows' ||
    e.ctrlKey ||
    e.deltaX ||
    !e.deltaY ||
    !(e.currentTarget instanceof HTMLElement)
  )
    return
  const el = e.currentTarget
  if (
    el.scrollWidth <= el.clientWidth ||
    (el.classList.contains('track') && (!timeline.value || all.value))
  )
    return
  const before = el.scrollLeft
  el.scrollLeft += e.deltaY * (e.deltaMode === 1 ? 32 : 1)
  if (el.scrollLeft !== before) e.preventDefault()
}
const kinds: Record<string, string> = {
  tv: 'ТВ',
  'tv сериал': 'ТВ',
  спецвыпуск: 'Спешл',
  movie: 'Фильм',
  special: 'Спешл',
  tv_special: 'Спешл',
  music: 'Клип',
}
function details(w: FranchiseWork) {
  const k = w.kind?.toLowerCase()
  return [
    w.year,
    k && (kinds[k] ?? w.kind),
    w.episodes && w.episodes > 1 ? w.episodes + ' сер.' : null,
  ]
    .filter(Boolean)
    .join(' · ')
}
function status(w: FranchiseWork) {
  const value = props.statusOf(w)
  const n = entry(w)?.progress
  return n && entry(w)?.status !== 'COMPLETED'
    ? [value, n + ' эп.'].filter(Boolean).join(' · ')
    : value
}
function badge(work: FranchiseWork) {
  const key = entry(work)?.status
  return key ? props.statuses.find((item) => item.key === key) : undefined
}
const availability: Record<string, string> = {
  yes: 'Можно посмотреть',
  no: 'Нет в каталоге',
  checking: 'Проверяем доступность',
}
</script>

<template>
  <div ref="story" class="story" :class="platform">
    <div :class="tv ? 'am-bar' : 'head'" data-am-row>
      <h3 class="am-h3">Франшиза</h3>
      <span :class="tv ? 'am-board-count' : 'count'">{{ rows.length }}</span>
      <button
        v-if="platform === 'windows' && jump"
        type="button"
        class="jump"
        v-tip="nameOf(jump)"
        @click="open(jump)"
      >
        {{ entry(jump)?.progress ? 'Продолжить' : 'Далее' }} · {{ nameOf(jump) }} →
      </button>
      <button
        v-if="!tv && tabs.length"
        class="date"
        type="button"
        aria-label="По дате выхода"
        :aria-pressed="dates"
        @click="dates = !dates"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <rect x="3" y="5" width="18" height="16" rx="3" />
          <path d="M7 3v5m10-5v5M3 11h18" />
        </svg>
        <span>По дате</span>
      </button>
      <span v-else-if="!tv" class="date">По дате</span>
    </div>
    <div
      v-if="tabs.length"
      ref="tabbar"
      v-flow
      class="tabs"
      @wheel="wheel"
      data-am-row
      role="group"
      aria-label="Линии сюжета"
    >
      <button
        v-if="tv"
        class="date"
        type="button"
        aria-label="По дате выхода"
        :aria-pressed="dates"
        @click="dates = !dates"
      >
        <TileMark name="calendar" />
        По дате
      </button>
      <button
        v-for="tab in tabs"
        :key="tab.key"
        type="button"
        :aria-pressed="mode === tab.key"
        @click="pick(tab.key)"
      >
        {{ tab.label }} <small>{{ tab.count }}</small>
      </button>
      <button
        v-if="graph.lines.length > 1"
        type="button"
        :aria-pressed="mode === 'all'"
        @click="toggleAll"
      >
        {{ graph.lines.length === 2 ? 'Обе линии' : 'Все линии' }}
      </button>
    </div>
    <div
      ref="viewport"
      class="viewport"
      :class="{ linear: tv || (timeline && platform !== 'android') }"
    >
      <div v-for="group in tracks" :key="group.key" class="group">
        <div v-if="!tv && (mode === 'all' || mode === 'extras')" class="caption">
          {{ group.label }} <small>{{ group.works.length }}</small>
        </div>
        <div
          class="track"
          @focusin="rememberFocus"
          @wheel="wheel"
          :data-am-row="tv || (timeline && platform !== 'android') ? '' : undefined"
          :class="{ linked: timeline }"
          :style="{ '--parts': group.works.length }"
        >
          <component
            :is="work.mediaId === current && !tv ? 'div' : 'button'"
            v-for="(work, i) in group.works"
            :key="work.mediaId ?? work.name"
            v-seen="() => seen(work)"
            v-tip="hint(work)"
            class="work"
            :class="{
              done: entry(work)?.status === 'COMPLETED',
              'branch-end': tv && parts.get(work)?.last,
            }"
            :aria-disabled="tv && work.mediaId === current ? true : undefined"
            :type="work.mediaId === current && !tv ? undefined : 'button'"
            :aria-current="work.mediaId === current ? 'true' : undefined"
            @click="work.mediaId !== current && open(work)"
          >
            <span class="step">
              <span
                v-if="timeline && platform === 'windows'"
                class="node"
                aria-hidden="true"
              ></span>
              <span v-else-if="timeline" class="node">
                <TileMark v-if="entry(work)?.status === 'COMPLETED'" name="check" />
                <template v-else>{{ tv ? (parts.get(work)?.index ?? i) + 1 : i + 1 }}</template>
              </span>
              <span class="cover" data-poster>
                <CatalogImage
                  class="franchise-cover-image"
                  :src="work.coverLarge || work.cover || undefined"
                  alt=""
                  loading="lazy"
                  decoding="async"
                />
                <AgeBadge
                  v-if="work.isAdult || work.regulated"
                  class="age"
                  :tone="work.isAdult ? 'red' : 'blue'"
                />
                <span v-if="badge(work) || play(work)" class="edge">
                  <span
                    v-if="badge(work)"
                    class="am-tile__list-status"
                    :data-list-status="badge(work)?.key"
                    v-tip="badge(work)?.title"
                    role="img"
                    :aria-label="badge(work)?.title"
                  >
                    <TileMark :name="badge(work)!.glyph" />
                  </span>
                  <span
                    v-if="play(work)"
                    class="am-tile__play"
                    :class="{
                      'am-tile__play--none': play(work) === 'no',
                      'am-play-checking': platform !== 'android-tv' && play(work) === 'checking',
                      'am-checking': platform === 'android-tv' && play(work) === 'checking',
                    }"
                    v-tip="availability[play(work) ?? '']"
                    role="img"
                    :aria-label="availability[play(work) ?? '']"
                  />
                </span>
                <span v-if="entry(work)?.progress && work.episodes" class="am-tile__line">
                  <span
                    class="am-tile__fill"
                    :style="{
                      width:
                        Math.min(100, ((entry(work)?.progress ?? 0) * 100) / work.episodes) + '%',
                    }"
                  />
                </span>
              </span>
              <span class="info">
                <small v-if="platform === 'windows' && timeline" class="order"
                  >Часть {{ i + 1 }}</small
                >
                <small v-if="tv && (mode === 'all' || mode === 'extras')" class="rel">{{
                  parts.get(work)?.label
                }}</small>
                <small v-else-if="!timeline && graph.labels.get(work)" class="rel">{{
                  graph.labels.get(work)
                }}</small>
                <strong>{{ nameOf(work) }}</strong>
                <small>{{ details(work) }}</small>
                <small v-if="status(work)" class="status">{{ status(work) }}</small>
              </span>
            </span>
          </component>
        </div>
      </div>
    </div>
    <button v-if="platform !== 'windows' && jump" type="button" class="jump" @click="open(jump)">
      {{ entry(jump)?.progress ? 'Продолжить' : 'Далее' }} · {{ nameOf(jump) }} →
    </button>
  </div>
</template>
<style scoped src="./poster-marks.css"></style>
<style scoped src="./franchise-timeline.css"></style>
