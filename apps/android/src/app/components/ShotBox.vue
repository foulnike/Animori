<script setup lang="ts">
import LoadSwap from '../../../../../packages/discovery/shelves/LoadSwap.vue'

import DialogMotion from '../../../../../packages/discovery/DialogMotion.vue'
// Кадры и трейлер тайтла. Два источника, и это не видно: трейлер даёт AniList, кадры — Шикимори. У кого нет страницы встраивания, окно не открывается — сразу наружу.

import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import { fetchMediaShots } from '@/api/media-shots'
import { Bridge } from '@/bridge'
import type { MediaClip, MediaShot, MediaTrailer } from '@/core/types'
import { Logger } from '@/utils/logger'

import { canOpenOutside } from '../platform'
import SettingsSheet from './SettingsSheet.vue'
import { pushBackStop } from '../back-stop'
import { setOrientation } from '../orient'
import { useScrollLock } from '../scroll-lock'

const props = defineProps<{
  mediaId: number
  malId: number | null
  /** Трейлер из карточки; null — сервер его не знает. */
  trailer: MediaTrailer | null
}>()

/** Два ряда по два кадра в портрете. */
const GRID_SHOTS = 4

const shots = ref<MediaShot[]>([])
const clips = ref<MediaClip[]>([])
const busy = ref(false)

/** Ошибка отдельной миниатюры не прячет остальные и не блокирует оригинал. */
const broken = ref(new Set<string>())

/** Номер кадра в просмотре; −1 — просмотр закрыт. */
const look = ref(-1)
const frame = ref<{ index: number; url: string | null } | null>(null)
let frameRequest = 0
const track = ref<HTMLElement | null>(null)
const side = ref(0)
const adjacent = ref<string | null>(null)
let slide: Animation | undefined

function resetTrack(): void {
  slide?.cancel()
  slide = undefined
  swipeX.value = 0
  side.value = 0
  adjacent.value = null
}

const frameGap = 12
function frameOffset(direction: number): string {
  return 'translateX(calc(' + direction * 100 + '% + ' + direction * frameGap + 'px))'
}

async function moveTrack(to: number): Promise<void> {
  const el = track.value
  if (!el?.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const motion = el.animate(
    [{ transform: 'translateX(' + swipeX.value + 'px)' }, { transform: frameOffset(to) }],
    { duration: to ? 240 : 150, easing: 'cubic-bezier(.22,.7,.25,1)', fill: 'forwards' },
  )
  slide = motion
  await motion.finished.catch(() => undefined)
}

const reel = ref(false)
const reelFrame = ref<HTMLIFrameElement | null>(null)

const gal = ref(false)

// У галереи собственный обработчик «Назад» в SettingsSheet.
const dialogOpen = computed(() => reel.value || look.value >= 0)
useScrollLock(() => dialogOpen.value)
watch(dialogOpen, (open, _wasOpen, onCleanup) => {
  if (!open) return
  onCleanup(
    pushBackStop(() => {
      if (!dialogOpen.value) return false
      closeTop()
      return true
    }),
  )
})

/** Картинки, которые уже отработали — приехали или отвалились. Файлы едут с чужого
 *  CDN: без заглушки плитка на секунду показывает пустые клетки. */
const ready = ref<ReadonlySet<string>>(new Set())

/** Ждёт ли картинка своего часа: пока да, на её месте ходит заглушка. */
function pending(url: string | null): boolean {
  return url !== null && !ready.value.has(url)
}

/** Картинка отработала. Отвалившуюся тоже считаем: заглушка на ней ходила бы вечно. */
function markReady(url: string | null): void {
  if (url === null || ready.value.has(url)) return
  const next = new Set(ready.value)
  next.add(url)
  ready.value = next
}

/** Номер показа. Добыча идёт своим ходом, а человек может уйти на другой тайтл:
 * ответ, пришедший после ухода, к показу не относится. */
let run = 0

/** Трейлер к показу: свой из карточки, а без него — анонс из роликов Шикимори. Нет анонсов —
 *  первый встраиваемый ролик любого вида: часть тайтлов зовёт анонсом заставку. */
const reelTrailer = computed<MediaTrailer | null>(() => {
  // Тизера на телевизоре нет: плеер встраивается фреймом с YouTube, а его на ТВ-фреймворке либо нет, либо он тянет весь браузерный вес; без встраивания кнопка уводила бы наружу.
  if (!canOpenOutside()) return null

  if (props.trailer) return props.trailer

  const list = clips.value
  const clip =
    list.find((item) => item.kind === 'pv' && item.embed !== null) ??
    list.find((item) => item.embed !== null)
  if (!clip || clip.embed === null) return null

  return { title: clip.name, thumb: clip.thumb, embed: clip.embed, url: clip.url }
})

/** Превью трейлера не приехало: кадр с YouTube, а сеть его не пустила. Пустая коробка с кнопкой
 *  читалась бы поломкой, поэтому вместо картинки рисуется заглушка с названием. */
const reelBroken = ref(false)

/** Заглушка нужна: картинки нет вовсе или она отвалилась. */
const reelBare = computed<boolean>(() => {
  const trailer = reelTrailer.value
  if (trailer === null) return false
  return trailer.thumb === null || reelBroken.value
})

/** Картинка трейлера отвалилась: показываем заглушку вместо пустой коробки. */
function onReelError(url: string | null): void {
  reelBroken.value = true
  markReady(url)
}

/** Кадры плитки: счётчик остальных занимает последнюю клетку. */
const cells = computed(() =>
  shots.value.slice(0, shots.value.length > GRID_SHOTS ? GRID_SHOTS - 1 : GRID_SHOTS),
)
const rest = computed(() => shots.value.length - cells.value.length)

function onThumbError(url: string): void {
  broken.value.add(url)
  markReady(url)
}

/** Показывать ли плитку: без кадров и без трейлера показывать нечего. */
const empty = computed<boolean>(() => shots.value.length === 0 && reelTrailer.value === null)

/** Подпись счётчика кадров: «12 из 55». */
const lookText = computed(() =>
  look.value < 0 ? '' : `${(frame.value?.index ?? look.value) + 1} из ${shots.value.length}`,
)

/** Открывает просмотр на кадре. Номер зажимается по списку: у тайтла с одним кадром
 * стрелки всё равно показываются, и шаг за край вернул бы пустоту. */
function openLook(at: number): void {
  if (shots.value.length === 0) return
  frame.value = null
  look.value = Math.min(Math.max(at, 0), shots.value.length - 1)
  void stepLook(0)
}

/** Показывает следующий кадр после декодирования, сохраняя предыдущий до этого момента. */
async function stepLook(by: number): Promise<void> {
  const count = shots.value.length
  if (count === 0 || (count === 1 && by !== 0)) return

  if (slide) resetTrack()
  const index = (look.value + by + count) % count
  look.value = index
  const shot = shots.value[index]!
  const request = ++frameRequest
  const image = new Image()
  let url: string | null = null
  for (const candidate of new Set([shot.original, shot.preview])) {
    image.src = candidate
    try {
      await image.decode()
      url = candidate
      break
    } catch {
      if (request !== frameRequest || look.value < 0) return
    }
  }
  if (request !== frameRequest || look.value < 0) return
  if (by && frame.value && url && index !== frame.value.index) {
    side.value = Math.sign(by)
    adjacent.value = url
    await nextTick()
    if (request !== frameRequest) return
    await moveTrack(-side.value)
    if (request !== frameRequest) return
  }
  frame.value = { index, url }
  resetTrack()
}

/** Соседний кадр грузим мимоходом: браузер положит его в свой кэш, и свайп не встанет
 *  на трёхбере. События настоящего <img> всё равно дождёмся сами. */
function warm(at: number): void {
  const shot = shots.value[at]
  if (!shot || ready.value.has(shot.original) || broken.value.has(shot.original)) return

  const img = new Image()
  img.onload = () => markReady(shot.original)
  img.onerror = () => broken.value.add(shot.original)
  img.src = shot.original
}

// Соседи тёплые в обе стороны: назад и вперёд свайпают одинаково часто.
watch(look, (at) => {
  if (at < 0) {
    frameRequest++
    frame.value = null
    resetTrack()
    swiping.value = false
    return
  }
  const count = shots.value.length
  if (count < 2) return
  warm((at - 1 + count) % count)
  if (count > 2) warm((at + 1) % count)
})

/** Свайп по кадру: уезд в сторону пальца, въезд нового кадра с противоположной. Мыши не касаемся. */
const swipeX = ref(0)
const swiping = ref(false)

let swipeFrom = 0

/** Клик после свайпа не должен попасть в кнопку под пальцем. */
let swallowClick = false

function onLookDown(event: PointerEvent): void {
  swallowClick = false
  if (event.pointerType === 'mouse' || look.value < 0 || shots.value.length < 2) return
  if (event.target instanceof Element && event.target.closest('button')) return

  if (!event.isPrimary || slide || frame.value?.index !== look.value) return
  swiping.value = true
  swipeFrom = event.clientX
  swipeX.value = 0
}

function onLookMove(event: PointerEvent): void {
  if (!swiping.value || !event.isPrimary) return
  const dx = event.clientX - swipeFrom
  const width = track.value?.clientWidth || window.innerWidth
  swipeX.value = Math.min(width, Math.max(-width, dx))
  const direction = -Math.sign(dx)
  if (side.value === direction) return
  side.value = direction
  const count = shots.value.length
  const neighbor = shots.value[(look.value + direction + count) % count]
  adjacent.value = neighbor
    ? ready.value.has(neighbor.original)
      ? neighbor.original
      : neighbor.preview
    : null
}

function onLookUp(event: PointerEvent): void {
  if (!swiping.value || !event.isPrimary) return
  swiping.value = false
  const dx = event.clientX - swipeFrom
  if (event.type === 'pointercancel' || Math.abs(dx) < 48) {
    if (swipeX.value) {
      const current = frameRequest
      void moveTrack(0).then(() => {
        if (current === frameRequest) resetTrack()
      })
    } else resetTrack()
    return
  }
  swallowClick = true
  void stepLook(dx < 0 ? 1 : -1)
}

function onLookClickCapture(event: MouseEvent): void {
  if (!swallowClick) return
  swallowClick = false
  event.preventDefault()
  event.stopPropagation()
}

/** Открывает трейлер: окном, если площадка встраивается, иначе наружу. Встраивание
 * проверено ещё при разборе ответа — сюда embed без адреса не приходит. */
function openReel(): void {
  const trailer = reelTrailer.value
  if (!trailer) return

  if (trailer.embed === null) {
    openOut(trailer.url)
    return
  }

  reel.value = true
}

function openGal(): void {
  if (shots.value.length === 0) return
  gal.value = true
}

/** Внешняя ссылка: тот же путь, что у ссылок в описании. */
function openOut(url: string): void {
  void Bridge.shell.openExternal(url).catch((e) => {
    Logger('WARN', `Кадры: внешняя ссылка не открылась (${url})`, e)
  })
}

/** Просмотр закрывается отдельно от галереи. */
function closeTop(): void {
  if (look.value >= 0) look.value = -1
  else reel.value = false
}

/** Ролик развёрнут во весь экран. Тогда экрану можно слушать датчик — фильм смотрят боком, —
 * а с закрытием фулскрина возвращается портретный лок приложения. */
const reelFull = ref(false)

function applyReelOrient(): void {
  setOrientation(reelFull.value ? 'auto' : 'portrait')
}

/** Стандартное событие браузера: разворот iframe доходит до родителя как fullscreenElement. */
function onFsChange(): void {
  if (!reel.value) return

  const doc = document as Document & { webkitFullscreenElement?: Element | null }
  reelFull.value = doc.fullscreenElement != null || doc.webkitFullscreenElement != null
  applyReelOrient()
}

/** YouTube сообщает о фулскрине письмом в родителя: событий страницы из кросс-доменного
 * плеера не бывает, и только это сообщение узнаёт разворот в обоих направлениях. */
function onReelMsg(event: MessageEvent): void {
  if (!reel.value) return

  const frame = reelFrame.value
  const embed = reelTrailer.value?.embed
  if (frame === null || embed === null || embed === undefined) return
  if (event.source !== frame.contentWindow) return

  let origin: string
  try {
    origin = new URL(embed).origin
  } catch {
    return
  }
  if (event.origin !== origin) return

  const data: unknown = event.data
  if (typeof data !== 'string' || !data.includes('onFullscreenChange')) return

  try {
    const note = JSON.parse(data) as { event?: string; info?: { fullscreen?: boolean } }
    if (note.event !== 'onFullscreenChange' || typeof note.info?.fullscreen !== 'boolean') return
    reelFull.value = note.info.fullscreen
    applyReelOrient()
  } catch {
    // Письмо чужое — не наше дело.
  }
}

// Закрыли фулскрин или окно — ориентация портретная. Смотреть за закрытием только по
// событию нельзя: кросс-доменный плеер молчит при уходе, а письмо могло и не дойти.
watch([reel, reelFull], ([open]) => {
  if (!open && reelFull.value) {
    reelFull.value = false
    applyReelOrient()
  }
})

/** Обработать Escape до галереи под открытым кадром. */
function onKey(event: KeyboardEvent): void {
  if (!dialogOpen.value) return
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    closeTop()
    return
  }
  if (look.value < 0) return
  if (event.key === 'ArrowRight') {
    event.preventDefault()
    void stepLook(1)
  } else if (event.key === 'ArrowLeft') {
    event.preventDefault()
    void stepLook(-1)
  }
}

async function load(): Promise<void> {
  const mine = ++run

  shots.value = []
  clips.value = []
  ready.value = new Set()
  look.value = -1
  reel.value = false
  gal.value = false
  broken.value.clear()
  reelBroken.value = false

  if (props.mediaId === 0) return

  busy.value = true

  try {
    const found = await fetchMediaShots(props.mediaId, props.malId, (cached) => {
      if (mine !== run) return
      shots.value = cached.shots
      clips.value = cached.clips
      busy.value = false
    })
    if (mine !== run || found === null) return

    shots.value = found.shots
    clips.value = found.clips
  } catch (e) {
    // Без кадров карточка полноценна: плитка просто не появится.
    Logger('WARN', `Кадры аниме ${props.mediaId}: добыть не вышло`, e)
  } finally {
    if (mine === run) busy.value = false
  }
}

onMounted(() => {
  void load()
  window.addEventListener('keydown', onKey, true)
  document.addEventListener('fullscreenchange', onFsChange)
  document.addEventListener('webkitfullscreenchange', onFsChange)
  window.addEventListener('message', onReelMsg)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey, true)
  document.removeEventListener('fullscreenchange', onFsChange)
  document.removeEventListener('webkitfullscreenchange', onFsChange)
  window.removeEventListener('message', onReelMsg)
  frameRequest++
  resetTrack()
  // Уход с тайтла возвращает портрет, даже если фулскрин не закрылся сам.
  if (reelFull.value) {
    reelFull.value = false
    applyReelOrient()
  }
  // Показ прекращается вместе с уходом с тайтла: ответ, пришедший следом, уже не к месту.
  run++
})

watch(() => [props.mediaId, props.malId], load)
</script>

<template>
  <!-- Плитка молчит, пока кадры едут: заглушки стоят ровно на месте сетки, и появление кадров не перекладывает доску. -->
  <LoadSwap>
    <div data-wait v-if="busy && empty" class="am-panel am-shots">
      <h3 class="am-h3">Кадры</h3>
      <div class="am-shots__grid">
        <span v-for="at in GRID_SHOTS" :key="at" class="am-skeleton am-shots__hold" />
      </div>
    </div>

    <!-- Ни кадров, ни трейлера — плитки нет вовсе: пустая коробка «Кадры» была бы честной, но бесполезной. -->
    <div v-else-if="!empty" class="am-panel am-shots">
      <!-- Кнопки трейлера в шапке нет: кадр ролика стоит тут же, и вторая дверь в него — лишняя. -->
      <div class="am-bar">
        <h3 class="am-h3">Кадры</h3>
        <span v-if="shots.length > 0" class="am-shots__count">{{ shots.length }}</span>
      </div>

      <!-- Трейлер и сетка одной обёрткой: на узкой плитке они друг под другом, на широкой — рядом.
     Обёртка нужна, чтобы раскладку решал один запрос по ширине плитки. -->
      <div class="am-shots__body">
        <!-- Трейлер кадром во всю ширину плитки: кадр ютюба шестнадцать на девять, и в узкой клетке был бы огрызком. Без превью — заглушка с названием: пустая коробка читалась бы поломкой. -->
        <button
          v-if="reelTrailer"
          v-tip="`Смотреть: ${reelTrailer.title}`"
          class="am-shots__reel"
          :aria-label="'Смотреть: ' + reelTrailer.title"
          :class="{
            'am-skeleton': pending(reelTrailer.thumb) && !reelBare,
            'am-shots__reel--bare': reelBare,
          }"
          type="button"
          @click="openReel"
        >
          <img
            v-if="reelTrailer.thumb && !reelBare"
            class="am-shots__reelart"
            :src="reelTrailer.thumb"
            alt=""
            loading="lazy"
            decoding="async"
            @load="markReady(reelTrailer.thumb)"
            @error="onReelError(reelTrailer.thumb)"
          />
          <span v-if="reelBare" class="am-shots__reelname">{{ reelTrailer.title }}</span>
          <span class="am-shots__play" aria-hidden="true">
            <svg viewBox="0 0 16 16">
              <path d="M5.2 3.4 12.4 8l-7.2 4.6z" />
            </svg>
          </span>
        </button>

        <div v-if="shots.length > 0" class="am-shots__grid">
          <button
            v-for="(shot, at) in cells"
            :key="shot.preview"
            :aria-label="'Кадр ' + (at + 1)"
            class="am-shots__cell"
            :class="{ 'am-skeleton': pending(shot.preview) }"
            type="button"
            @click="openLook(at)"
          >
            <span v-if="broken.has(shot.preview)">{{ at + 1 }}</span>
            <img
              v-else
              class="am-shots__art"
              :src="shot.preview"
              alt=""
              loading="lazy"
              decoding="async"
              @load="markReady(shot.preview)"
              @error="onThumbError(shot.preview)"
            />
          </button>

          <button
            v-if="rest > 0"
            aria-label="Открыть все кадры"
            class="am-shots__cell am-shots__more"
            type="button"
            @click="openGal"
          >
            +{{ rest }}
          </button>
        </div>
      </div>
    </div>
  </LoadSwap>

  <SettingsSheet :open="gal" :title="'Кадры · ' + shots.length" hide-footer @close="gal = false">
    <div class="am-shots__wall">
      <button
        v-for="(shot, at) in shots"
        :key="shot.preview"
        :aria-label="'Кадр ' + (at + 1)"
        class="am-shots__cell"
        :class="{ 'am-skeleton': pending(shot.preview) }"
        type="button"
        @click="openLook(at)"
      >
        <span v-if="broken.has(shot.preview)">{{ at + 1 }}</span>
        <img
          v-else
          class="am-shots__art"
          :src="shot.preview"
          alt=""
          loading="lazy"
          decoding="async"
          @load="markReady(shot.preview)"
          @error="onThumbError(shot.preview)"
        />
      </button>
    </div>
  </SettingsSheet>

  <!-- ПРОСМОТР КАДРА. Один кадр во весь экран, шаг по стрелкам и счёт. Полный кадр грузится только здесь. -->
  <Teleport to="body">
    <DialogMotion>
      <div v-if="look >= 0" class="am-look">
        <button class="am-look__veil" type="button" aria-label="Закрыть" @click="look = -1" />

        <div
          class="am-look__box am-dialog-panel"
          role="dialog"
          aria-modal="true"
          aria-label="Кадр"
          @pointerdown.capture="onLookDown"
          @pointermove="onLookMove"
          @pointerup="onLookUp"
          @pointercancel="onLookUp"
          @click.capture="onLookClickCapture"
        >
          <div class="am-look__slide">
            <div
              class="am-look__track"
              ref="track"
              :style="{ transform: 'translateX(' + swipeX + 'px)' }"
            >
              <img
                v-if="side && adjacent"
                class="am-look__art"
                aria-hidden="true"
                :style="{ transform: frameOffset(side) }"
                :src="adjacent"
                alt=""
                draggable="false"
              />
              <span v-if="!frame" class="am-look__hold" role="status" aria-label="Загрузка кадра">
                <span class="am-look__spin" aria-hidden="true" />
              </span>
              <span v-else-if="!frame.url" class="am-look__hold">Кадр недоступен</span>
              <img v-else class="am-look__art" :src="frame.url" alt="" draggable="false" />
            </div>
          </div>

          <div class="am-look__row">
            <button
              v-tip="'Предыдущий кадр'"
              class="am-look__step"
              type="button"
              aria-label="Предыдущий кадр"
              :disabled="shots.length < 2"
              @click="stepLook(-1)"
            >
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path d="M11.9 3.5 6.2 8l5.7 4.5z" />
                <rect x="4" y="3.9" width="1.3" height="8.2" rx="0.65" />
              </svg>
            </button>

            <span class="am-look__num" aria-live="polite">{{ lookText }}</span>

            <button
              v-tip="'Следующий кадр'"
              class="am-look__step"
              type="button"
              aria-label="Следующий кадр"
              :disabled="shots.length < 2"
              @click="stepLook(1)"
            >
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path d="M4.1 3.5 9.8 8l-5.7 4.5z" />
                <rect x="10.7" y="3.9" width="1.3" height="8.2" rx="0.65" />
              </svg>
            </button>

            <button
              class="am-dialog-close am-look__close"
              type="button"
              @click="look = -1"
              aria-label="Закрыть"
            ></button>
          </div>
        </div>
      </div>
    </DialogMotion>
  </Teleport>
  <!-- ОКНО ТРЕЙЛЕРА. Ролик играет здесь же, а ссылка наружу остаётся: ютюб вправе отказать во встраивании. -->
  <Teleport to="body">
    <DialogMotion>
      <div v-if="reel && reelTrailer" class="am-reel">
        <button class="am-reel__veil" type="button" aria-label="Закрыть" @click="reel = false" />

        <div
          class="am-reel__box am-dialog-panel"
          role="dialog"
          aria-modal="true"
          :aria-label="reelTrailer.title"
        >
          <iframe
            v-if="reelTrailer.embed"
            ref="reelFrame"
            class="am-reel__frame"
            :src="reelTrailer.embed"
            :title="reelTrailer.title"
            allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
            referrerpolicy="strict-origin-when-cross-origin"
            allowfullscreen
          />

          <div class="am-reel__row">
            <span class="am-reel__name">{{ reelTrailer.title }}</span>
            <span class="am-bar__gap" />
            <button
              v-tip="'Открыть ролик в браузере'"
              class="am-btn am-btn--ghost"
              type="button"
              @click="openOut(reelTrailer.url)"
            >
              В браузере
            </button>
            <button
              class="am-dialog-close"
              type="button"
              @click="reel = false"
              aria-label="Закрыть"
            ></button>
          </div>
        </div>
      </div>
    </DialogMotion>
  </Teleport>
</template>

<style scoped>
/* Плитка — контейнер запроса: раскладку решает её собственная ширина, а не ширина окна.
   Одно и то же окно даёт разную плитку, и медиазапрос по окну срабатывал бы вразнобой. */
.am-shots {
  container-type: inline-size;
}

/* На телефоне четыре столбца оставляли миниатюры высотой меньше цели касания. */
.am-shots__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
  margin-top: 10px;
}

.am-shots__cell {
  position: relative;
  display: block;
  overflow: hidden;
  width: 100%;
  min-width: 0;
  color: var(--am-dim);
  aspect-ratio: 16 / 9;
  padding: 0;
  cursor: pointer;
  background: var(--am-fill-1);
  /* Кромка пустой клетки: заливка на AMOLED снимается, и отсутствующие
     кадры без неё читались бы дырами в сетке. */
  border: 1px solid transparent;
  border-radius: var(--am-r-m);
  transition: transform var(--am-fast) var(--am-ease);
}

.am-shots__cell:hover:where(:not(.am-lite *)),
.am-shots__cell:focus-visible {
  transform: translateY(-1px);
}

.am-shots__art {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

/* Заглушка на месте кадра: та же пропорция, что у клетки, — появление кадров не перекладывает сетку. */
.am-shots__hold {
  background: var(--am-fill-2);
  aspect-ratio: 16 / 9;
  border: 1px solid transparent;
  border-radius: var(--am-r-m);
}

/* Счётчик остальных: не клетка кадра, а дверь в просмотр. Своим тоном, чтобы не приняли за ещё один кадр. */
.am-shots__more {
  display: grid;
  place-items: center;
  font-size: 15px;
  font-weight: 650;
  color: var(--am-link-text);
  background: rgb(var(--am-accent-rgb) / 0.12);
  font-variant-numeric: tabular-nums;
}

/* Трейлер: кадр во всю ширину плитки с цветком пуска поверх. Подписи поверх кадра нет
   намеренно: кадр ролика и так первый и узнаётся по цветку. */
.am-shots__reel {
  position: relative;
  display: block;
  width: 100%;
  overflow: hidden;
  aspect-ratio: 16 / 9;
  margin-top: 10px;
  padding: 0;
  cursor: pointer;
  background: var(--am-fill-1);
  /* Кромка та же, что у сетки кадров выше: там же описано зачем. */
  border: 1px solid transparent;
  border-radius: var(--am-r-m);
}

/* Заглушка вместо кадра: превью с YouTube не приехало (за границей сети часто не едет),
   и пустая коробка читалась бы поломкой. Градиент той же пары, что у плашки репозитория,
   и подпись — человек понимает, что ролик есть, но его кадр не доехал. */
.am-shots__reel--bare {
  display: grid;
  place-items: center;
  background: linear-gradient(
    135deg,
    rgb(var(--am-accent-2-rgb) / 0.22),
    rgb(var(--am-accent-rgb) / 0.08)
  );
}

/* Подпись заглушки: под цветком пуска, по центру, длинное название усекается одной строкой. */
.am-shots__reelname {
  position: absolute;
  right: 12px;
  bottom: 10px;
  left: 12px;
  overflow: hidden;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--am-dim);
  text-align: center;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.am-shots__reelart {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform var(--am-slow) var(--am-ease);
}

.am-shots__reel:hover:where(:not(.am-lite *)) .am-shots__reelart,
.am-shots__reel:focus-visible .am-shots__reelart {
  transform: scale(1.03);
}

.am-shots__play {
  position: absolute;
  top: 50%;
  left: 50%;
  display: grid;
  place-items: center;
  width: 46px;
  height: 46px;
  color: #0b1017;
  background: rgb(245 179 200 / 0.92);
  border-radius: var(--am-r-blob);
  transform: translate(-50%, -50%);
  transition: transform var(--am-fast) var(--am-ease);
}

.am-shots__play svg {
  width: 20px;
  height: 20px;
  fill: currentcolor;
}

.am-shots__reel:hover:where(:not(.am-lite *)) .am-shots__play,
.am-shots__reel:focus-visible .am-shots__play {
  transform: translate(-50%, -50%) scale(1.08);
}

@container (min-width: 520px) {
  .am-shots__body:has(.am-shots__reel):has(.am-shots__grid) {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 6px;
    align-items: start;
  }

  .am-shots__body:not(:has(.am-shots__reel)) .am-shots__grid {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}

.am-shots__count {
  padding: 2px 8px;
  font-size: 11px;
  font-weight: 650;
  color: var(--am-faint);
  background: var(--am-fill-1);
  border: 1px solid var(--am-line-soft);
  border-radius: var(--am-r-cap);
  font-variant-numeric: tabular-nums;
}

.am-shots__wall {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(126px, 45%), 1fr));
  gap: 8px;
}

/* ПРОСМОТР. Занавес глуше, чем у окон: под кадром не должно читаться содержимое страницы. */
.am-look,
.am-reel {
  position: fixed;
  inset: 0;
  z-index: 70;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: var(--am-sheet-insets);
  overflow: hidden;
  overscroll-behavior: contain;
}

.am-look__veil,
.am-reel__veil {
  position: absolute;
  inset: 0;
  padding: 0;
  cursor: default;
  background: rgb(4 6 10 / 0.9);
  border: 0;
}

.am-look__box {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 12px;
  align-items: center;
  width: min(
    100%,
    max(260px, calc((100dvh - var(--am-modal-top) - var(--am-modal-bottom) - 56px) * 16 / 9))
  );
  max-height: 100%;
}

/* Полный кадр вписан, а не обрезан: смотреть пришли на кадр целиком. */
.am-look__art {
  position: absolute;
  inset: 0;
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
  border-radius: var(--am-r-m);
  box-shadow: var(--am-sh-2);
}

.am-look__row,
.am-reel__row {
  position: relative;
  display: flex;
  gap: 6px;
  align-items: center;
  width: 100%;
  flex: none;
}

.am-look__row .am-btn,
.am-reel__row .am-btn {
  flex: none;
  min-height: var(--am-touch);
  padding-inline: 10px;
  color: #eef3fb;
  background: #ffffff19;
  border-color: transparent;
}

.am-look__step {
  display: grid;
  place-items: center;
  flex: none;
  width: var(--am-touch);
  height: var(--am-touch);
  padding: 0;
  color: #eef3fb;
  cursor: pointer;
  background: rgb(255 255 255 / 0.1);
  border: 0;
  border-radius: var(--am-r-cap);
  transition: background-color var(--am-fast) var(--am-ease);
}

.am-look__step:hover:where(:not(.am-lite *)),
.am-look__step:focus-visible {
  background: rgb(255 255 255 / 0.2);
}

.am-look__step:disabled {
  opacity: 0.4;
  cursor: default;
}

.am-look__step svg {
  width: 16px;
  height: 16px;
  fill: currentcolor;
}

.am-look__num {
  font-size: 13px;
  color: #eef3fb;
  font-variant-numeric: tabular-nums;
}

.am-look__close {
  margin-left: auto;
}

/* ОКНО ТРЕЙЛЕРА. Кадр держит пропорцию сам: у встраиваемой страницы своя разметка, растянуть её нельзя. */
.am-reel__box {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 10px;
  width: min(
    100%,
    max(260px, calc((100dvh - var(--am-modal-top) - var(--am-modal-bottom) - 54px) * 16 / 9))
  );
  max-height: 100%;
}

.am-reel__frame {
  width: 100%;
  min-height: 0;
  aspect-ratio: 16 / 9;
  background: #000;
  border: 0;
  border-radius: var(--am-r-l);
  box-shadow: var(--am-sh-2);
}

.am-reel__name {
  overflow: hidden;
  font-size: 12px;
  color: #eef3fb;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* На AMOLED заливка подложек снимается, и клеткам кадров остаётся лишь рамка.
   Пустая клетка и заглушка держат прозрачную кромку на всех темах: без неё
   появление рамки между темами сдвигала бы соседние клетки. */
:global([data-am-skin='amoled']) .am-shots__cell,
:global([data-am-skin='amoled']) .am-shots__reel,
:global([data-am-skin='amoled']) .am-shots__hold {
  border-color: var(--am-line-soft);
}

/* Горизонтальный свайп в галерее, вертикальный жест остаётся у системы. */
.am-look__slide {
  position: relative;
  width: 100%;
  min-height: 0;
  aspect-ratio: 16 / 9;
  touch-action: pan-y;
  overflow: hidden;
  border-radius: var(--am-r-m);
  user-select: none;
}

.am-look__track {
  position: absolute;
  inset: 0;
}

.am-look__hold {
  display: grid;
  place-items: center;
  height: 100%;
  color: #eef3fb;
  background: rgb(255 255 255 / 0.06);
  border-radius: var(--am-r-m);
}

/* Трёхбер: тонкое кольцо с хвостом, цвет пары темы. */
.am-look__spin {
  width: 34px;
  height: 34px;
  border: 3px solid rgb(255 255 255 / 0.14);
  border-top-color: rgb(245 179 200 / 0.95);
  border-radius: 50%;
}

@media (prefers-reduced-motion: no-preference) {
  .am-look__spin {
    animation: am-look-turn 0.7s linear infinite;
  }
}

@keyframes am-look-turn {
  to {
    transform: rotate(360deg);
  }
}
</style>
