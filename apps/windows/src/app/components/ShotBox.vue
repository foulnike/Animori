<script setup lang="ts">
import LoadSwap from '../../../../../packages/discovery/shelves/LoadSwap.vue'

import DialogMotion from '../../../../../packages/discovery/DialogMotion.vue'
// Кадры и трейлер тайтла: трейлер — от AniList, кадры — от Шикимори, и разницы между источниками
// показ не знает. Невстраиваемые ролики уходят наружу; в сетке уменьшенные кадры, в просмотре — полный.

import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import { fetchMediaShots } from '@/api/media-shots'
import { Bridge } from '@/bridge'
import type { MediaClip, MediaShot, MediaTrailer } from '@/core/types'
import { Logger } from '@/utils/logger'

import { holdDialog } from '../dialog-focus'
import TileMark from './TileMark.vue'

const props = defineProps<{
  paired?: boolean
  mediaId: number
  malId: number | null
  /** Трейлер из карточки; null — сервер его не знает. */
  trailer: MediaTrailer | null
}>()

/** Последняя клетка открывает галерею, если все кадры не помещаются. */
const GRID_SHOTS = 8

const shots = ref<MediaShot[]>([])
const clips = ref<MediaClip[]>([])
const busy = ref(false)

/** Кадры не загрузились: источник ответил, а картинки не приехали. */
const broken = ref(false)

/** Запрошенный номер кадра; −1 — просмотр закрыт. */
const look = ref(-1)
const frame = ref<{ index: number; url: string } | null>(null)
let frameRequest = 0
const reverseFrame = ref(false)

/** Открыто ли окно трейлера. */
const reel = ref(false)

/** Превью трейлера может быть недоступно отдельно от самого ролика: вместо пустого кадра показываем название. */
const reelBroken = ref(false)

const reelBare = computed<boolean>(() => {
  const trailer = reelTrailer.value
  return trailer !== null && (trailer.thumb === null || reelBroken.value)
})

function onReelError(url: string | null): void {
  reelBroken.value = true
  markReady(url)
}

/** Открыта ли галерея всех кадров. */
const gal = ref(false)

/** Корня трёх окон и снятие их ловушек фокуса: кадр и трейлер открываются поверх галереи. */
const galRoot = ref<HTMLElement | null>(null)
const lookRoot = ref<HTMLElement | null>(null)
const reelRoot = ref<HTMLElement | null>(null)
const galHold = { release: null as (() => void) | null }
const lookHold = { release: null as (() => void) | null }
const reelHold = { release: null as (() => void) | null }

/** Снимает старую ловушку и — если окно открыто — ставит новую. */
function track(
  open: boolean,
  root: HTMLElement | null,
  slot: { release: (() => void) | null },
): void {
  slot.release?.()
  slot.release = open && root !== null ? holdDialog(root) : null
}

/** Картинки, уже отработавшие (приехали или отвалились): файлы едут с чужого CDN,
 *  и без заглушки пустые клетки читались бы поломкой. Ключ — адрес картинки. */
const ready = ref<ReadonlySet<string>>(new Set())

/** Ждёт ли картинка своего часа: пока да, на её месте ходит заглушка. */
function pending(url: string | null): boolean {
  return url !== null && !ready.value.has(url)
}

/** Картинка отработала. Отвалившуюся тоже считаем: заглушка на ней
 *  ходила бы вечно и обещала загрузку, которой уже не будет. */
function markReady(url: string | null): void {
  if (url === null || ready.value.has(url)) return
  const next = new Set(ready.value)
  next.add(url)
  ready.value = next
}

/** Номер показа: ответ, пришедший после ухода с тайтла, к показу не относится. */
let run = 0

/** Трейлер к показу: свой из карточки, а без него — первый встраиваемый анонс (`pv`)
 *  из роликов Шикимори, а без анонсов — первый встраиваемый ролик любого вида. */
const reelTrailer = computed<MediaTrailer | null>(() => {
  if (props.trailer) return props.trailer

  const list = clips.value
  const clip =
    list.find((item) => item.kind === 'pv' && item.embed !== null) ??
    list.find((item) => item.embed !== null)
  if (!clip || clip.embed === null) return null

  return { title: clip.name, thumb: clip.thumb, embed: clip.embed, url: clip.url }
})

/** Кадры плитки: счётчик остальных занимает последнюю клетку. */
const rest = computed<number>(() => Math.max(0, shots.value.length - GRID_SHOTS))
const cells = computed<MediaShot[]>(() =>
  shots.value.slice(0, rest.value > 0 ? GRID_SHOTS - 1 : GRID_SHOTS),
)

/** Показывать ли плитку: без кадров и без трейлера показывать нечего. */
const empty = computed<boolean>(() => shots.value.length === 0 && reelTrailer.value === null)

/** Подпись счётчика кадров: «12 из 55». */
const lookText = computed<string>(() =>
  frame.value ? `${frame.value.index + 1} из ${shots.value.length}` : '',
)

/** Открывает просмотр на кадре; номер зажимается по списку — шаг за край вернул бы пустоту. */
function openLook(at: number): void {
  const index = Math.min(Math.max(at, 0), shots.value.length - 1)
  const shot = shots.value[index]
  if (!shot) return
  frameRequest++
  look.value = index
  frame.value = { index, url: shot.original }
}

/** Текущий кадр виден, пока следующий декодируется. */
async function stepLook(by: number): Promise<void> {
  const count = shots.value.length
  if (count < 2) return
  const index = (look.value + by + count) % count
  const shot = shots.value[index]!
  const request = ++frameRequest
  look.value = index
  if (frame.value?.index === index) return

  const image = new Image()
  image.src = shot.original
  const url = await image.decode().then(
    () => shot.original,
    () => shot.preview,
  )
  if (request === frameRequest && look.value === index) {
    reverseFrame.value = by < 0
    frame.value = { index, url }
  }
}

/** Открывает трейлер: окном, если площадка встраивается, иначе наружу;
 *  `embed` без адреса сюда не приходит — проверено ещё при разборе ответа. */
function openReel(): void {
  const trailer = reelTrailer.value
  if (!trailer) return

  if (trailer.embed === null) {
    openOut(trailer.url)
    return
  }

  reel.value = true
}

/** Открывает галерею всех кадров отдельным окном. */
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

/** Закрывает верхнее из открытого: просмотр, потом трейлер и только затем галерею. */
function closeTop(): void {
  if (look.value >= 0) {
    look.value = -1
    return
  }
  if (reel.value) {
    reel.value = false
    return
  }
  gal.value = false
}

/** Клавиши: Escape закрывает, стрелки ходят по кадрам. Слушаем окно, а не корень
 *  плитки: просмотр и трейлер живут в общем слое, и фокус бывает уже там. */
function onKey(event: KeyboardEvent): void {
  if (gal.value || reel.value || look.value >= 0) {
    if (event.key === 'Escape') {
      event.preventDefault()
      closeTop()
      return
    }
  }

  if (look.value < 0) return

  if (event.key === 'ArrowRight') {
    event.preventDefault()
    stepLook(1)
  } else if (event.key === 'ArrowLeft') {
    event.preventDefault()
    stepLook(-1)
  }
}

async function load(): Promise<void> {
  const mine = ++run

  shots.value = []
  clips.value = []
  ready.value = new Set()
  look.value = -1
  frame.value = null
  reel.value = false
  gal.value = false
  broken.value = false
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
  window.addEventListener('keydown', onKey)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey)
  frameRequest++
  track(false, null, galHold)
  track(false, null, lookHold)
  track(false, null, reelHold)
  // Показ прекращается вместе с уходом с тайтла: ответ, пришедший следом,
  // к показу уже не относится.
  run++
})

watch(() => [props.mediaId, props.malId], load)

// Flush post: корень окна появляется в DOM раньше, чем watch срабатывает.
watch(gal, (open) => track(open, galRoot.value, galHold), { flush: 'post' })
watch(
  () => look.value >= 0 && frame.value !== null,
  (open) => track(open, lookRoot.value, lookHold),
  { flush: 'post' },
)
watch(reel, (open) => track(open, reelRoot.value, reelHold), { flush: 'post' })
</script>

<template>
  <!-- Плитка молчит, пока кадры едут: заглушки стоят ровно на месте сетки,
       и появление кадров не перекладывает доску. -->
  <LoadSwap>
    <div data-wait v-if="busy && empty" class="am-panel am-shots" :class="{ paired }">
      <h3 class="am-h3">Кадры</h3>
      <div class="am-shots__grid">
        <span v-for="at in GRID_SHOTS" :key="at" class="am-skeleton am-shots__hold" />
      </div>
    </div>

    <!-- Ни кадров, ни трейлера — плитки нет вовсе: пустая коробка «Кадры»
       у половины старых тайтлов была бы честной, но бесполезной. -->
    <div v-else-if="!empty" class="am-panel am-shots" :class="{ paired }">
      <!-- Кнопки трейлера в шапке нет: кадр ролика стоит тут же, и вторая
         дверь в него — лишняя. -->
      <div class="am-bar">
        <h3 class="am-h3">Кадры</h3>
        <span v-if="shots.length > 0" class="am-shots__count">{{ shots.length }}</span>
      </div>

      <!-- Трейлер и сетка одной обёрткой: раскладку решает один запрос по ширине плитки. -->
      <div class="am-shots__body">
        <!-- Трейлер кадром во всю ширину плитки: кадр 16:9, и в узкой клетке он был бы огрызком. -->
        <button
          v-if="reelTrailer"
          v-tip="`Смотреть: ${reelTrailer.title}`"
          class="am-shots__reel"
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

        <div v-if="shots.length > 0 && !broken" class="am-shots__grid">
          <button
            v-for="(shot, at) in cells"
            :key="shot.preview"
            class="am-shots__cell"
            :class="{ 'am-skeleton': pending(shot.preview) }"
            type="button"
            @click="openLook(at)"
          >
            <img
              class="am-shots__art"
              :src="shot.preview"
              alt=""
              loading="lazy"
              decoding="async"
              @load="markReady(shot.preview)"
              @error="broken = true"
            />
          </button>

          <button
            v-if="rest > 0"
            v-tip="'Открыть все кадры'"
            class="am-shots__cell am-shots__more"
            type="button"
            @click="openGal"
          >
            +{{ rest }}
          </button>
        </div>

        <p v-else-if="broken" class="am-meta">Не удалось загрузить кадры</p>
      </div>
    </div>
  </LoadSwap>

  <!-- ГАЛЕРЕЯ. Все кадры сеткой в отдельном окне; кадры уменьшенные и грузятся лениво. -->
  <Teleport to="body">
    <DialogMotion>
      <div v-if="gal" ref="galRoot" class="am-card-window am-shots__gal" @click.self="gal = false">
        <div
          class="am-card-window__panel am-dialog-panel"
          role="dialog"
          aria-modal="true"
          aria-label="Кадры тайтла"
          tabindex="-1"
        >
          <header class="am-card-window__bar">
            <h3 class="am-card-window__title">Кадры</h3>
            <span class="am-card-window__count">{{ shots.length }}</span>
            <button
              class="am-dialog-close am-card-window__close"
              type="button"
              aria-label="Закрыть"
              @click="gal = false"
            ></button>
          </header>

          <div class="am-card-window__body">
            <div class="am-shots__wall">
              <button
                v-for="(shot, at) in shots"
                :key="shot.preview"
                class="am-shots__cell"
                :class="{ 'am-skeleton': pending(shot.preview) }"
                type="button"
                :aria-label="`Открыть кадр ${at + 1}`"
                @click="openLook(at)"
              >
                <img
                  class="am-shots__art"
                  :src="shot.preview"
                  alt=""
                  loading="lazy"
                  decoding="async"
                  @load="markReady(shot.preview)"
                  @error="markReady(shot.preview)"
                />
              </button>
            </div>
          </div>
        </div>
      </div>
    </DialogMotion>
  </Teleport>
  <!-- ПРОСМОТР КАДРА. Один кадр во весь экран, шаг по стрелкам и счёт.
       Полный кадр грузится только здесь — в сетке стоят уменьшенные. -->
  <Teleport to="body">
    <DialogMotion>
      <div v-if="look >= 0 && frame" ref="lookRoot" class="am-look">
        <button class="am-look__veil" type="button" aria-label="Закрыть" @click="look = -1" />

        <div class="am-look__box am-dialog-panel" role="dialog" aria-modal="true" aria-label="Кадр">
          <div class="am-look__row">
            <span class="am-look__num">{{ lookText }}</span>
            <button
              class="am-dialog-close am-look__close"
              type="button"
              aria-label="Закрыть"
              @click="look = -1"
            ></button>
          </div>
          <div class="am-look__stage" :class="{ 'am-look__stage--reverse': reverseFrame }">
            <Transition name="am-look-frame">
              <img :key="frame.index" class="am-look__art" :src="frame.url" alt="" />
            </Transition>
            <button
              v-tip="'Предыдущий кадр'"
              class="am-look__step am-look__step--previous"
              type="button"
              aria-label="Предыдущий кадр"
              :disabled="shots.length < 2"
              @click="stepLook(-1)"
            >
              <TileMark name="chevron" />
            </button>
            <button
              v-tip="'Следующий кадр'"
              class="am-look__step am-look__step--next"
              type="button"
              aria-label="Следующий кадр"
              :disabled="shots.length < 2"
              @click="stepLook(1)"
            >
              <TileMark name="chevron" />
            </button>
          </div>
        </div>
      </div>
    </DialogMotion>
  </Teleport>
  <!-- ОКНО ТРЕЙЛЕРА. Ролик играет здесь же, а ссылка наружу остаётся:
       ютюб вправе отказать во встраивании отдельному видео. -->
  <Teleport to="body">
    <DialogMotion>
      <div v-if="reel && reelTrailer" ref="reelRoot" class="am-reel">
        <button class="am-reel__veil" type="button" aria-label="Закрыть" @click="reel = false" />

        <div
          class="am-reel__box am-dialog-panel"
          role="dialog"
          aria-modal="true"
          :aria-label="reelTrailer.title"
        >
          <iframe
            v-if="reelTrailer.embed"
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
              class="am-btn am-btn--ghost am-reel__link"
              type="button"
              @click="openOut(reelTrailer.url)"
            >
              В браузере
            </button>
            <button
              class="am-dialog-close"
              type="button"
              aria-label="Закрыть"
              @click="reel = false"
            ></button>
          </div>
        </div>
      </div>
    </DialogMotion>
  </Teleport>
</template>

<style scoped>
/* Плитка — контейнер запроса: её ширину задаёт доска, и медиазапрос по окну срабатывал бы вразнобой. */
.am-shots {
  container-type: inline-size;
}

/* Сетка кадров: четыре в ряд. Пропорция задана клетке, а не картинке: кадры
   приходят разной ширины, и по картинке ряды вышли бы разной высоты. */
.am-shots__grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 6px;
  margin-top: 10px;
}

.am-shots__cell {
  position: relative;
  display: block;
  overflow: hidden;
  aspect-ratio: 16 / 9;
  padding: 0;
  cursor: pointer;
  background: var(--am-fill-1);
  border: 0;
  border-radius: var(--am-r-m);
  transition: transform var(--am-fast) var(--am-ease);
}

.am-shots__cell:hover,
.am-shots__cell:focus-visible {
  transform: translateY(-1px);
}

.am-shots__art {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

/* Заглушка на месте кадра: та же пропорция, что у клетки, — появление
   кадров не перекладывает сетку. */
.am-shots__hold {
  background: var(--am-fill-2);
  aspect-ratio: 16 / 9;
  border-radius: var(--am-r-m);
}

/* Счётчик остальных: не клетка кадра, а дверь в просмотр. Своим тоном,
   чтобы его не приняли за ещё один кадр. */
.am-shots__more {
  display: grid;
  place-items: center;
  font-size: 15px;
  font-weight: 650;
  color: var(--am-accent);
  background: rgb(var(--am-accent-rgb) / 0.12);
  font-variant-numeric: tabular-nums;
}

/* Трейлер: кадр во всю ширину плитки с цветком пуска; подписи нет — кадр и так узнаётся по цветку. */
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
  border: 0;
  border-radius: var(--am-r-m);
}

/** Заглушка вместо недоступного превью: ролик остаётся кликабельным, а кадр не выглядит пустотой. */
.am-shots__reel--bare {
  display: grid;
  place-items: center;
  background: linear-gradient(
    135deg,
    rgb(var(--am-accent-2-rgb) / 0.22),
    rgb(var(--am-accent-rgb) / 0.08)
  );
}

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

.am-shots__reel:hover .am-shots__reelart,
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
  color: var(--am-on-sakura);
  background: color-mix(in srgb, var(--am-sakura) 92%, transparent);
  border-radius: var(--am-r-blob);
  transform: translate(-50%, -50%);
  transition: transform var(--am-fast) var(--am-ease);
}

.am-shots__play svg {
  width: 20px;
  height: 20px;
  fill: currentcolor;
}

.am-shots__reel:hover .am-shots__play,
.am-shots__reel:focus-visible .am-shots__play {
  transform: translate(-50%, -50%) scale(1.08);
}

/* ШИРОКАЯ ПЛИТКА: трейлер и сетка рядом, кадру треть, сетке две трети — только при
   отношении один к двум высоты сходятся; ниже 820px клетки мелки, плитка в столбик. */
@container (min-width: 820px) {
  .am-shots__body:has(.am-shots__reel) {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 2fr);
    /* Просвет тот же, что между клетками сетки: кадр и сетка читаются
       одним полотном, а не двумя блоками рядом. */
    gap: 6px;
    align-items: start;
    margin-top: 10px;
  }

  /* Поля, которые при столбике разводят кадр и сетку, здесь не нужны:
     их разводит просвет между колонками. */
  .am-shots__body:has(.am-shots__reel) > .am-shots__reel,
  .am-shots__body:has(.am-shots__reel) > .am-shots__grid {
    margin-top: 0;
  }

  /* Строка «кадры не загрузились» — во всю плитку, а не в узкий столбец. */
  .am-shots__body:has(.am-shots__reel) > .am-meta {
    grid-column: 1 / -1;
  }
}

/* В паре с франшизой обе панели занимают один ряд независимо от числа кадров. */
.am-shots.paired {
  height: var(--paired-height, auto);
  box-sizing: border-box;
}
@media (min-width: 1001px) {
  .am-shots.paired {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .paired .am-bar {
    min-height: 32px;
  }
  .paired .am-shots__body,
  .paired .am-shots__grid {
    display: grid;
    flex: 1;
    min-height: 0;
    min-width: 0;
    margin: 0;
    gap: 6px;
    align-items: stretch;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr);
  }
  .paired .am-shots__body:has(.am-shots__reel):has(.am-shots__grid) {
    align-items: stretch;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: minmax(0, 1.35fr) minmax(0, 1fr);
  }
  .paired .am-shots__grid {
    display: flex;
    flex-wrap: wrap;
    align-content: stretch;
  }
  .paired .am-shots__cell,
  .paired .am-shots__hold,
  .paired .am-shots__reel {
    min-width: 0;
    min-height: 0;
    aspect-ratio: auto;
    margin: 0;
    position: relative;
  }
  .paired .am-shots__cell,
  .paired .am-shots__hold {
    flex: 1 0 calc(25% - 5px);
  }
  .paired .am-shots__more {
    line-height: 0;
  }
  .paired .am-shots__art,
  .paired .am-shots__reelart {
    position: absolute;
    inset: 0;
  }
  .paired .am-shots__body:has(.am-shots__reel):not(:has(.am-shots__grid)) {
    grid-template-columns: 1fr;
    align-items: stretch;
  }
  @container (min-width:850px) {
    .paired .am-shots__body:has(.am-shots__reel):has(.am-shots__grid) {
      grid-template-columns: minmax(0, 1fr) minmax(0, 1.08fr);
      grid-template-rows: minmax(0, 1fr);
    }
    .paired .am-shots__reel + .am-shots__grid .am-shots__cell {
      flex-basis: calc(33.333% - 4px);
    }
  }
}

/* Счётчик кадров бледной пилюлей — как у музыки и персонажей. */
.am-shots__count {
  padding: 2px 8px;
  font-size: 11px;
  font-weight: 650;
  color: var(--am-faint);
  background: var(--am-fill-1);
  border-radius: var(--am-r-cap);
  font-variant-numeric: tabular-nums;
}

.am-shots__gal {
  --am-window-width: 1080px;
}

.am-shots__wall {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 206px), 1fr));
  gap: 10px;
}

.am-shots__wall .am-shots__cell {
  border-radius: var(--am-window-radius);
}

/* ПРОСМОТР. Занавес глуше, чем у окон: под кадром не должно читаться
   содержимое страницы — иначе полный кадр спорит с ней за внимание. */
.am-look,
.am-reel {
  position: fixed;
  inset: 0;
  z-index: 70;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: clamp(12px, 3vw, 32px);
}

.am-look__veil,
.am-reel__veil {
  position: absolute;
  inset: 0;
  padding: 0;
  cursor: default;
  background: color-mix(in srgb, var(--am-scrim) 90%, transparent);
  border: 0;
}

.am-look__box {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 8px;
  align-items: center;
  width: min(1400px, 100%, calc((100dvh - clamp(85px, 12vh, 118px)) * 16 / 9));
  max-height: 100%;
}

.am-look__stage {
  position: relative;
  width: 100%;
  aspect-ratio: 16 / 9;
}

/* Полный кадр вписан, а не обрезан: смотреть пришли на кадр целиком. */
.am-look__art {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: scale-down;
  border-radius: 6px;
  box-shadow: var(--am-sh-2);
}

.am-look__stage {
  overflow: hidden;
  --shift: calc(100% + 12px);
}
.am-look__stage--reverse {
  --shift: calc(-100% - 12px);
}
@media (prefers-reduced-motion: no-preference) {
  .am-look-frame-enter-active,
  .am-look-frame-leave-active {
    transition: transform 300ms cubic-bezier(0.22, 0.7, 0.25, 1);
  }
  .am-look-frame-enter-from {
    transform: translateX(var(--shift));
  }
  .am-look-frame-leave-to {
    transform: translateX(calc(-1 * var(--shift)));
  }
}

.am-look__row,
.am-reel__row {
  position: relative;
  display: flex;
  gap: 10px;
  align-items: center;
  width: 100%;
}

.am-look__step {
  display: grid;
  flex: none;
  place-items: center;
  width: 34px;
  height: 34px;
  padding: 0;
  color: #eef3fb;
  cursor: pointer;
  background: rgb(6 9 15 / 0.78);
  border: 1px solid rgb(255 255 255 / 0.18);
  border-radius: 6px;
  transition: background-color var(--am-fast) var(--am-ease);
}

.am-look__step:not(:disabled):is(:hover, :focus-visible) {
  background: rgb(42 57 77 / 0.94);
}

.am-look__step :deep(.am-tile-mark) {
  color: inherit;
}

.am-look__step:disabled {
  opacity: 0.32;
  cursor: default;
}

.am-look__step--previous,
.am-look__step--next {
  position: absolute;
  inset-block-start: 50%;
  inset-inline-start: 8px;
  translate: 0 -50%;
}

.am-look__step--previous :deep(.am-tile-mark) {
  rotate: 180deg;
}

.am-look__step--next {
  inset-inline: auto 8px;
}

.am-look__num {
  font-size: 12px;
  color: #eef3fb;
  font-variant-numeric: tabular-nums;
}

.am-look__close {
  margin-left: auto;
}

/* ОКНО ТРЕЙЛЕРА. Кадр держит пропорцию сам: у встраиваемой страницы своя
   разметка, и растянуть её по высоте нельзя. */
.am-reel__box {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 10px;
  width: min(1100px, 100%);
}

.am-reel__frame {
  width: 100%;
  aspect-ratio: 16 / 9;
  background: #000;
  border: 0;
  border-radius: 6px;
  box-shadow: var(--am-sh-2);
}

.am-reel__name {
  overflow: hidden;
  font-size: 12px;
  color: #eef3fb;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.am-reel__link {
  color: #eef3fb;
  border-radius: 6px;
}
</style>
