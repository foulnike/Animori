<script setup lang="ts">
import { computed, ref, onBeforeUnmount, onMounted, watch } from 'vue'
import BrandMark from '@/app/components/BrandMark.vue'
import TileMark from '../../discovery/shelves/TileMark.vue'
import type { Scene } from './content'
import opening from '../assets/sakura-opening.webp'
import hover from '../assets/sakura-hover.webp'
import still from '../assets/sakura.webp'
import p20 from '../assets/covers/20.webp'
import p21 from '../assets/covers/21.webp'
import p30 from '../../discovery/home-art/30-cover.webp'
import p43 from '../assets/covers/43.webp'
import p164 from '../assets/covers/164.webp'
import p199 from '../../discovery/home-art/199-cover.webp'
import p205 from '../assets/covers/205.webp'
import p245 from '../assets/covers/245.webp'
import p269 from '../assets/covers/269.webp'
import p431 from '../assets/covers/431.webp'
import p457 from '../../discovery/home-art/457-cover.webp'
import p1535 from '../../discovery/home-art/1535-cover.webp'
import p1575 from '../assets/covers/1575.webp'
import p2001 from '../assets/covers/2001.webp'
import p4224 from '../assets/covers/4224.webp'
import p5081 from '../assets/covers/5081.webp'
import p5114 from '../assets/covers/5114.webp'
import p5680 from '../assets/covers/5680.webp'
import p6547 from '../assets/covers/6547.webp'
import p6594 from '../assets/covers/6594.webp'
import p6746 from '../assets/covers/6746.webp'
import p9253 from '../../discovery/home-art/9253-cover.webp'
import p9989 from '../assets/covers/9989.webp'
import p10087 from '../../discovery/home-art/10087-cover.webp'
import p10165 from '../../discovery/home-art/10165-cover.webp'
import p11061 from '../assets/covers/11061.webp'
import p11757 from '../assets/covers/11757.webp'
import p12189 from '../assets/covers/12189.webp'
import p13601 from '../assets/covers/13601.webp'
import p14719 from '../assets/covers/14719.webp'
import p15335 from '../assets/covers/15335.webp'
import p16498 from '../assets/covers/16498.webp'
import p20464 from '../../discovery/home-art/20464-cover.webp'
import p20596 from '../assets/covers/20596.webp'
import p20623 from '../assets/covers/20623.webp'
import p20665 from '../assets/covers/20665.webp'
import p20722 from '../../discovery/home-art/20722-cover.webp'
import p21087 from '../../discovery/home-art/21087-cover.webp'
import p21459 from '../assets/covers/21459.webp'
import p21507 from '../../discovery/home-art/21507-cover.webp'
import p21519 from '../../discovery/home-art/21519-cover.webp'
import p97940 from '../assets/covers/97940.webp'
import p97986 from '../assets/covers/97986.webp'
import p99426 from '../../discovery/home-art/99426-cover.webp'
import p101280 from '../assets/covers/101280.webp'
import p101922 from '../assets/covers/101922.webp'
import p108465 from '../assets/covers/108465.webp'
import p110349 from '../assets/covers/110349.webp'
import p113415 from '../assets/covers/113415.webp'
import p120377 from '../../discovery/home-art/120377-cover.webp'
import p125367 from '../assets/covers/125367.webp'
import p127230 from '../assets/covers/127230.webp'
import p140960 from '../assets/covers/140960.webp'
import p151807 from '../assets/covers/151807.webp'
import p154587 from '../../discovery/home-art/154587-cover.webp'
import p21202 from '../../discovery/home-art/21202-cover.webp'
import p21699 from '../assets/covers/21699.webp'
import p102976 from '../assets/covers/102976.webp'
import p136804 from '../assets/covers/136804.webp'
import backdrop from '../../discovery/home-art/199-art.webp'
import art30 from '../../discovery/home-art/30-art.webp'
import art1535 from '../../discovery/home-art/1535-art.webp'
import art9253 from '../../discovery/home-art/9253-art.webp'
import art21202 from '../../discovery/home-art/21202-art.webp'
import art120377 from '../../discovery/home-art/120377-art.webp'
import art21507 from '../../discovery/home-art/21507-art.webp'
import art457 from '../../discovery/home-art/457-art.webp'
import art20722 from '../../discovery/home-art/20722-art.webp'
import art99426 from '../../discovery/home-art/99426-art.webp'
import art10165 from '../../discovery/home-art/10165-art.webp'
import art21087 from '../../discovery/home-art/21087-art.webp'
import art10087 from '../../discovery/home-art/10087-art.webp'
import volleyball from '../../discovery/home-art/20464-art.webp'
import sky from '../../discovery/home-art/21519-art.webp'
import sun from '../../discovery/home-art/1-art.webp'
import stars from '../../discovery/home-art/154587-art.webp'

const props = defineProps<{ scene: Scene; tv?: boolean }>()
const columns = [
  [p12189, p20, p431, p10087],
  [p21087, p1575, p20665, p110349],
  [p269, p30, null, p10165, p9253],
  [p164, p140960, p2001, p20722],
  [p9989, p97986, p21459, p14719],
]
const reels = [
  [p21, p20596, p127230, p99426],
  [p101280, p113415, p20464, p20623],
  [p21507, p125367, p16498, p108465],
  [p151807, p15335, p11757, p97940],
]
const choices = [p1535, p21519, p154587, p5114, p199]
const ranking = [p43, p5081, p4224, p205, p6547, p6594, p6746]
const shifts = [6, -7, 0, -5, 7]
const marks = ['eye', 'bookmark', 'check', 'reload', 'pause', 'close'] as const
const colors = ['#73c6ff', '#ffdb71', '#51e4a5', '#c6a9ff', '#ffab5d', '#ff807f']
const saga = [
  [p21202, 'Сезон 1'],
  [p21699, 'Сезон 2'],
  [p102976, 'Фильм'],
  [p136804, 'Сезон 3'],
] as const
// Демонстрационная неделя. Одна дата управляет и выделением дня, и обеими строками.
const week = [
  [
    'Пн',
    [stars, 'Провожающая в последний путь Фрирен', '18:00'],
    [volleyball, 'Волейбол!!', '20:30'],
  ],
  ['Вт', [art457, 'Мастер муси', '17:30'], [art1535, 'Тетрадь смерти', '21:00']],
  ['Ср', [art21507, 'Моб Психо 100', '18:15'], [art9253, 'Врата Штейна', '20:00']],
  ['Чт', [art20722, 'Баракамон', '16:30'], [art10087, 'Судьба/Начало', '21:30']],
  ['Пт', [art10165, 'Мелочи жизни', '17:00'], [art120377, 'Киберпанк: Бегущие по краю', '22:00']],
  ['Сб', [art99426, 'Место за пределами Вселенной', '14:30'], [art21087, 'Ванпанчмен', '19:00']],
  [
    'Вс',
    [art21202, 'Этот замечательный мир!', '15:00'],
    [art30, 'Евангелион нового поколения', '20:15'],
  ],
] as const
const dayIndex = ref(0)
const airings = computed(() => {
  const [, first, second] = week[dayIndex.value]!
  return [first, second]
})
const coordinates: Record<Scene, [number, number, number]> = {
  welcome: [50, 50, 89],
  agreement: [71, 79, 31],
  player: [83, 22, 29],
  lists: [50, 50, 20],
  transfer: [50, 83, 26],
  cloud: [80, 74, 30],
  pick: [50, 78, 32],
  calendar: [83, 75, 29],
  franchise: [50, 23, 31],
  stats: [29.4, 41.2, 24],
  finish: [50, 50, 51],
}
function place(x: number, y: number, width: number, height: number, angle = 0) {
  return {
    left: x + '%',
    top: y + '%',
    width: width + '%',
    height: height + '%',
    '--ang': angle + 'deg',
  }
}
const position = computed(() => {
  const [x, y, size] = coordinates[props.scene]
  // На ТВ перемещаем готовый слой без пересчёта размеров изображения на каждом кадре.
  if (props.tv)
    return {
      transform:
        'translate(-50%, -50%) translate(' +
        (x - 50) +
        '%, ' +
        (y - 50) / 1.23 +
        '%) scale(' +
        size / 100 +
        ')',
    }
  return { left: x + '%', top: y + '%', width: size + '%' }
})
const fan = computed(() => {
  const cloud = props.scene === 'cloud'
  const posters = cloud ? [p5680, p457, p13601, p11061] : [p245, p101922, p120377]
  const w = cloud ? 21 : 19
  return posters.map((src, i) => {
    const delta = i - (posters.length - 1) / 2
    return {
      src,
      style: place(
        50 + delta * w * 0.79,
        (cloud ? 38 : 64) + Math.abs(delta) * 3,
        w,
        w * 1.845,
        (cloud ? 10 : 14) * delta,
      ),
    }
  })
})

// Оба клипа остаются вне сменяемого слоя. Второй начинается с позы последнего кадра первого.
const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)')
const phase = ref<'opening' | 'hover' | 'still'>(props.tv || motion?.matches ? 'still' : 'opening')
const ready = ref(false)
const reducedMotion = ref(motion?.matches ?? false)
watch(
  [() => props.scene, reducedMotion],
  ([scene, reduced], _, onCleanup) => {
    if (scene !== 'calendar') return
    dayIndex.value = 0
    if (reduced) return
    const interval = window.setInterval(() => {
      dayIndex.value = (dayIndex.value + 1) % week.length
    }, 2400)
    onCleanup(() => window.clearInterval(interval))
  },
  { immediate: true },
)
let timer: ReturnType<typeof setTimeout> | undefined
function opened() {
  clearTimeout(timer)
  timer = setTimeout(() => {
    if (phase.value === 'opening') phase.value = 'hover'
  }, 2500)
}
function fallback() {
  clearTimeout(timer)
  phase.value = 'still'
  ready.value = false
}
function changeMotion() {
  reducedMotion.value = motion?.matches ?? false
  if (props.tv || reducedMotion.value) fallback()
  else phase.value = 'hover'
}
onMounted(() => motion?.addEventListener('change', changeMotion))
onBeforeUnmount(() => {
  clearTimeout(timer)
  motion?.removeEventListener('change', changeMotion)
})
</script>
<template>
  <div class="stage" :class="{ 'stage--tv': tv }" aria-hidden="true">
    <div class="artboard">
      <Transition name="gallery">
        <div :key="scene" class="layer" :data-scene="scene">
          <template v-if="scene === 'agreement'">
            <div class="pos paper" :style="place(44, 49, 46, 78, -16)">
              <img :src="sky" alt="" />
            </div>
            <div class="pos paper" :style="place(55, 50, 45, 75, 8)">
              <div class="letter">
                <b>AniMori</b>
                <hr />
                <i
                  v-for="(w, i) in [100, 90, 100, 64, 0, 85, 96, 55]"
                  :key="i"
                  :style="{ width: w + '%', animationDelay: i * 0.08 + 's' }"
                />
              </div>
            </div>
          </template>
          <template v-else-if="scene === 'player'">
            <div class="pos paper" :style="place(50, 47, 83, 56, -12)">
              <img :src="backdrop" alt="" />
            </div>
            <div class="pos paper film" :style="place(49, 50, 82, 57, 5)">
              <img :src="sun" alt="" />
              <div class="play"><TileMark name="play" class="icon" /></div>
              <div class="status">Ковбой Бибоп<span>15:36 / 24:43</span></div>
              <div class="meter" />
            </div>
          </template>
          <div v-else-if="scene === 'lists'" class="wall">
            <div class="tilt">
              <div
                v-for="(column, i) in columns"
                :key="i"
                class="strip"
                :style="{ '--shift': shifts[i] + '%' }"
              >
                <div class="strip-track">
                  <template v-for="(src, j) in column" :key="j">
                    <div v-if="src" class="cover" :style="{ '--delay': 0.04 * (i + j) + 's' }">
                      <img :src="src" alt="" /><span
                        class="badge"
                        :style="{ color: colors[(i + 2 * j) % 6] }"
                        ><TileMark :name="marks[(i + 2 * j) % 6]!" class="icon"
                      /></span>
                    </div>
                    <div v-else class="nest" />
                  </template>
                </div>
              </div>
            </div>
          </div>
          <template v-else-if="scene === 'transfer' || scene === 'cloud'">
            <template v-if="scene === 'transfer'">
              <svg class="arch" viewBox="0 0 400 325">
                <path
                  d="M68 110 C68 162 150 136 166 192 M200 110 V192 M332 110 C332 162 250 136 234 192"
                />
              </svg>
              <div class="pos" :style="place(17, 18, 32, 28)">
                <div class="logoWall"><BrandMark class="plate" name="anilist" />AniList</div>
              </div>
              <div class="pos" :style="place(50, 18, 32, 28)">
                <div class="logoWall"><BrandMark class="plate" name="myanimelist" />MAL</div>
              </div>
              <div class="pos" :style="place(83, 18, 32, 28)">
                <div class="logoWall"><BrandMark class="plate" name="shikimori" />Shikimori</div>
              </div>
            </template>
            <div v-else class="pos paper" :style="place(50, 56, 70, 53)" />
            <div v-for="({ src, style }, i) in fan" :key="src" class="pos" :style="style">
              <div class="medium" :style="{ '--delay': i * 0.09 + 's' }">
                <div class="cover"><img :src="src" alt="" /></div>
              </div>
            </div>
            <div v-if="scene === 'cloud'" class="pos paper" :style="place(50, 69, 72, 37)">
              <div class="folder">
                <div class="service"><BrandMark class="plate" name="yandex-disk" />Яндекс Диск</div>
              </div>
            </div>
          </template>
          <div v-else-if="scene === 'pick'" class="choices">
            <div
              v-for="(src, i) in choices"
              :key="src"
              class="cover"
              :style="{
                '--spread': i - 2,
                '--drop': Math.abs(i - 2),
                'z-index': 3 - Math.abs(i - 2),
              }"
            >
              <img :src="src" alt="" />
            </div>
          </div>
          <div
            v-else-if="scene === 'calendar'"
            class="pos paper schedule"
            :style="place(49, 49, 82, 72, -6)"
          >
            <div class="week">
              <span v-for="([day], i) in week" :key="day" :class="{ active: i === dayIndex }"
                >{{ day }}<b>{{ 12 + i }}</b></span
              >
            </div>
            <div class="airing-slot" v-for="(entry, i) in airings" :key="i">
              <Transition name="program">
                <div :key="entry[0]" class="airing">
                  <img :src="entry[0]" alt="" /><span>{{ entry[1] }}</span
                  ><b>{{ entry[2] }}</b>
                </div>
              </Transition>
            </div>
          </div>
          <div v-else-if="scene === 'franchise'" class="story">
            <div
              v-for="([src, label], i) in saga"
              :key="src"
              class="chapter"
              :style="{ '--delay': i * 0.33 + 's' }"
            >
              <b>{{ i + 1 }}</b>
              <div class="cover"><img :src="src" alt="" /></div>
              {{ label }}
            </div>
          </div>
          <div
            v-else-if="scene === 'stats'"
            class="pos paper report"
            :style="place(50, 50, 87, 64, -4)"
          >
            <div class="ring" />
            <div class="histogram">
              <i
                v-for="(v, i) in [7, 11, 6, 18, 24, 51, 75, 95, 54, 30]"
                :key="i"
                :style="{ height: v + '%', animationDelay: i * 0.085 + 's' }"
              />
            </div>
            <div class="ranking">
              <span v-for="src in ranking" :key="src" class="cover"><img :src="src" alt="" /></span>
            </div>
          </div>
          <div v-else-if="scene === 'finish'" class="cinereel">
            <div v-for="(posters, index) in reels" :key="index" class="reel">
              <div v-for="copy in 2" :key="copy" class="reel-run">
                <div v-for="src in posters" :key="src" class="cover">
                  <img :src="src" alt="" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </Transition>
      <div class="gem" :class="{ alive: ready }" :style="position">
        <div class="float">
          <img
            v-if="phase === 'opening' || (phase === 'hover' && !ready && !motion?.matches)"
            class="open"
            :src="opening"
            alt=""
            @load="opened"
            @error="fallback"
          />
          <img
            v-if="phase === 'hover'"
            class="hover"
            :src="hover"
            alt=""
            @load="ready = true"
            @error="fallback"
          />
          <img v-if="phase === 'still'" :src="still" alt="" />
        </div>
      </div>
    </div>
  </div>
</template>
<style scoped src="./feature-scene.css"></style>
