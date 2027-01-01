<script setup lang="ts">
import LoadSwap from '../../../../../packages/discovery/shelves/LoadSwap.vue'
import LoadingShape from '../../../../../packages/discovery/shelves/LoadingShape.vue'

import CatalogImage from '../../../../../packages/discovery/shelves/CatalogImage.vue'
import FranchiseTimeline from '../../../../../packages/discovery/shelves/FranchiseTimeline.vue'
import { vPosterArrival } from '../../../../../packages/discovery/poster-motion'
import DialogMotion from '../../../../../packages/discovery/DialogMotion.vue'
import AgeBadge from '../../../../../packages/discovery/shelves/AgeBadge.vue'
// Карточка аниме. Состояние списка берётся из памяти — она свежее чужого ответа. Данные в media-card.ts, оформление в media-screen.css. Плиток на доске три, любая может не прийти.

import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import AboutBox from '../components/AboutBox.vue'
import BrandMark from '../components/BrandMark.vue'
import EmptyMark from '../components/EmptyMark.vue'
import EntrySheet from '../components/EntrySheet.vue'
import PeopleBox from '../components/PeopleBox.vue'
import RichText from '../components/RichText.vue'
import ShotBox from '../components/ShotBox.vue'
import { statusList, genreWord } from '../labels'
import { isWeakPlatform } from '../platform'
import { currentRoute, navigate } from '../router'

import { regulatedByTags } from '@/core/adult'

import { scoreText, useMediaCard } from './media-card'

const sheetOpen = ref(false)

/** Открыто ли описание крупным планом: в плитке карточки текст идёт 11.5px. */
const aboutOpen = ref(false)

/** Какой знак сервиса ставить ярлычку оценки. Ключи приходят из media-card.ts, а имена
 * знаков — из BrandMark: словарь держит их вместе, чтобы разметка не знала ни о тех, ни о других. */
const MARK_BRAND: Record<string, 'anilist' | 'shikimori' | 'myanimelist'> = {
  al: 'anilist',
  shiki: 'shikimori',
  mal: 'myanimelist',
}

/** Граница «широкого окна»: та же, что у раскладки шапки в CSS. */
const WIDE_AT = '(min-width: 1400px)'

/** Широкое ли окно: от этого зависит, где живёт описание. На телевизоре описание в баннер не
 * переезжает никогда: часть приставок отдаёт 1920 при dpr 1, и баннер вырастал с 263 до 340 — съедал на треть кадра больше, чем экономил. */
const wide = ref(false)

/// Слабая ли платформа: на ней описание остаётся панелью при любой ширине.
const lite = isWeakPlatform()

let watchWide: MediaQueryList | null = null

function onWide(event: MediaQueryListEvent): void {
  wide.value = event.matches && !lite
}

const mediaId = computed<number>(() => {
  const raw = Number(currentRoute.value.params.id ?? '')
  return Number.isFinite(raw) && raw > 0 ? raw : 0
})

const {
  card,
  busy,
  trouble,
  status,
  score10,
  progress,
  repeat,
  startedAt,
  completedAt,
  notes,
  partsTotal,
  listed,
  listLabel,
  mainTitle,
  heroStyle,
  about,
  aboutWait,
  aboutSource,
  facts,
  ratings,
  franchisePending,
  franchiseRows,
  load,
  studioLogo,
  franchiseName,
  franchiseStatus,
  franchiseHint,
  franchisePlay,
  onPartSeen,
  openFranchiseWork,
  openStudio,
  onPickStatus,
  onPickScore,
  onPickProgress,
  onPickRepeat,
  onPickStarted,
  onPickCompleted,
  onPickNotes,
  onPickRemove,
} = useMediaCard(mediaId)

// Просмотр — отдельный экран со своим адресом, а не окно поверх карточки: его можно обновить.
function openPlayer(): void {
  if (mediaId.value > 0) navigate('player', { id: String(mediaId.value) })
}

/** Клик по описанию раскрывает его окном. Нажатие по ссылке или по спойлеру внутри разметки —
 *  это их работа, а не «раскрыть»: такие пропускаем. */
function onAboutHit(e: MouseEvent): void {
  // Описания нет — плитка не цель: взведённое нажатием окно раскрылось бы само, когда текст придёт.
  if (about.value === '') return

  const spot = e.target
  if (spot instanceof HTMLElement && spot.closest('a, button') !== null) return
  aboutOpen.value = true
}

/** Пульт: на цели с ролью кнопки браузер сам не кликает — раскрытие зовём руками.
 *  Ссылка в тексте и здесь остаётся ссылкой: её нажатие браузер разбирает сам. */
function onAboutKey(e: KeyboardEvent): void {
  if (e.key !== 'Enter' && e.key !== ' ') return
  if (about.value === '') return

  const spot = e.target
  if (spot instanceof HTMLElement && spot.closest('a, button') !== null) return
  e.preventDefault()
  aboutOpen.value = true
}

onMounted(() => {
  const mq = window.matchMedia(WIDE_AT)
  wide.value = mq.matches && !lite
  mq.addEventListener('change', onWide)
  watchWide = mq

  void load()
})

onBeforeUnmount(() => {
  watchWide?.removeEventListener('change', onWide)
  watchWide = null
})

// Переход с карточки на карточку не пересобирает экран: грузим сами. Окна закрываются заодно.
watch(mediaId, () => {
  sheetOpen.value = false
  aboutOpen.value = false
  void load()
})

// На пульте карточка открывается сразу на «Смотреть»: пока фокус ни на ком, стрелки ведёт оболочка, и первое нажатие уходит первому по разметке (dpad.ts). Прокрутку не трогаем.
const playHit = ref<HTMLElement | null>(null)

watch(card, (now) => {
  if (!lite || now === null) return
  void nextTick(() => playHit.value?.focus({ preventScroll: true }))
})
</script>

<template>
  <section class="am-page">
    <div v-if="mediaId === 0" class="am-empty">
      <span class="am-empty__mark"><EmptyMark name="question" /></span>
      <span>Аниме не выбрано</span>
      <span>Карточка открывается из списков или поиска.</span>
    </div>

    <template v-else>
      <p v-if="trouble" class="am-error">{{ trouble }}</p>
      <LoadSwap>
        <div data-wait v-if="busy && !card" class="am-wait">
          <div
            v-poster-arrival.preview="mediaId"
            class="am-hero am-flight-preview"
            aria-hidden="true"
          >
            <div class="am-hero__body">
              <div class="am-hero__stack">
                <span class="am-hero__cover am-poster" />
              </div>
            </div>
          </div>
          <LoadingShape kind="hero" label="Загрузка карточки" />
        </div>
        <div
          v-else-if="card"
          v-poster-arrival="mediaId"
          class="am-hero"
          :class="{ 'am-hero--told': wide }"
        >
          <div class="am-hero__art" :style="heroStyle" />
          <div class="am-hero__veil" />

          <div class="am-hero__body">
            <!-- Постер и текст — одной группой: половину шапки занимают они вдвоём. Иначе текст рос по
     содержимому: при десятке студий ряд пилюль не переносился, а вытеснял описание в узкую полосу. -->
            <div class="am-hero__lead">
              <!-- Постер и оценки площадок одной колонкой: ярлычки стоят под картинкой и по её ширине, как подпись. -->
              <div class="am-hero__stack">
                <CatalogImage
                  class="am-hero__cover"
                  :src="card.cover"
                  :alt="mainTitle"
                  decoding="async"
                />

                <!-- Площадка названа знаком, а не словом: так ярлычок вдвое короче, и три встают в ряд под постером. -->
                <ul v-if="ratings.length > 0" class="am-hero__marks">
                  <li
                    v-for="rate in ratings"
                    :key="rate.key"
                    v-tip="`Средняя оценка на ${rate.label}`"
                    class="am-hero__mark"
                  >
                    <BrandMark
                      v-if="MARK_BRAND[rate.key]"
                      class="am-hero__markicon"
                      :name="MARK_BRAND[rate.key]!"
                    />
                    <span class="am-hero__markval">{{ rate.value }}</span>
                  </li>
                </ul>
              </div>

              <div class="am-hero__text">
                <h2 class="am-hero__title">{{ mainTitle }}</h2>
                <p v-if="card.romaji || card.native" class="am-hero__sub">
                  {{
                    [card.romaji, card.native]
                      .filter((name) => name && name !== mainTitle)
                      .join(' · ')
                  }}
                </p>

                <ul class="am-pills am-tv-facts">
                  <li v-if="score10 > 0" class="am-pill am-pill--mine">
                    ★ {{ scoreText(score10) }}
                  </li>
                  <li v-for="item in facts" :key="item">{{ item }}</li>
                  <li
                    v-if="card.isAdult || (card.tags && regulatedByTags(card.tags))"
                    class="am-fact-age"
                  >
                    <AgeBadge :tone="card.isAdult ? 'red' : 'blue'" />
                  </li>
                </ul>

                <ul v-if="card.genres.length > 0" class="am-pills am-tv-genres">
                  <li v-for="genre in card.genres" :key="genre">
                    {{ genreWord(genre) }}
                  </li>
                </ul>

                <ul
                  v-if="card.studios.length > 0"
                  class="am-pills am-tv-studios"
                  aria-label="Студии"
                >
                  <li v-for="studio in card.studios" :key="studio.studioId">
                    <button
                      class="am-pill am-pill--studio"
                      :class="{ 'am-pill--studio-main': studio.main }"
                      type="button"
                      @click="openStudio(studio.studioId)"
                    >
                      <img
                        v-if="studioLogo(studio.name)"
                        class="am-pill__logo"
                        :src="studioLogo(studio.name)!"
                        alt=""
                        loading="lazy"
                        decoding="async"
                      />
                      {{ studio.name }}
                    </button>
                  </li>
                </ul>

                <div class="am-acts">
                  <!-- Подписи-всплывки у кнопки нет: на пульте плашка всплывает на каждом подведении, а «Смотреть» говорит само за себя. -->
                  <button ref="playHit" class="am-acts__play" type="button" @click="openPlayer">
                    <span aria-hidden="true">▶</span>
                    <span>Смотреть</span>
                  </button>

                  <button class="am-acts__save" type="button" @click="sheetOpen = true">
                    <span v-if="listed" class="am-acts__dot" aria-hidden="true" />
                    {{ listLabel }}
                  </button>
                </div>
              </div>
            </div>

            <div
              v-if="wide"
              class="am-hero__note am-about__hit"
              :role="about ? 'button' : undefined"
              :tabindex="about ? 0 : undefined"
              @click="onAboutHit"
              @keydown="onAboutKey"
            >
              <h3 class="am-h3 am-hero__noteh">Описание</h3>

              <div class="am-hero__scroll">
                <LoadSwap>
                  <RichText
                    v-if="about"
                    class="am-about am-about--art"
                    :text="about"
                    plain
                    preview
                  />
                  <LoadingShape v-else-if="aboutWait" kind="lines" label="Загрузка описания" />
                  <p v-else class="am-hero__sub">Описание отсутствует</p>
                </LoadSwap>
              </div>

              <p v-if="aboutSource !== ''" class="am-about__tail am-about__tail--art">
                {{ aboutSource }}
              </p>
            </div>
          </div>
        </div>
      </LoadSwap>

      <template v-if="card">
        <div class="am-board">
          <!-- На широком окне панели описания здесь нет: текст ушёл в шапку, а его место заняли виджеты. Обёртка сквозная. -->
          <div v-if="!wide" class="am-split__main">
            <div
              class="am-panel am-about-box am-about__hit"
              :role="about ? 'button' : undefined"
              :tabindex="about ? 0 : undefined"
              @click="onAboutHit"
              @keydown="onAboutKey"
            >
              <h3 class="am-h3">Описание</h3>
              <!-- Разметка источника живая: спойлеры и начертания рисует компонент, а типографика .am-about остаётся на его корне. -->
              <!-- Текст раскрывается окном крупным планом: в плитке он идёт 11.5px, и с трёх метров его не читают.
     Цель — вся плитка, а не абзац: кромка фокуса обходит её контур, а не строки текста (см. `__hit`).
     Сплошным текстом: описания с Шикимори набиты ссылками на персонажей и другие аниме, и на
     приставке каждая становилась целью обхода посреди абзаца — пульт вставал на неё, а толку
     не было. На ПК те же ссылки живые, там на них есть куда идти. -->
              <LoadSwap>
                <RichText v-if="about" class="am-about" :text="about" plain preview />
                <LoadingShape v-else-if="aboutWait" kind="lines" label="Загрузка описания" />
                <p v-else class="am-dim">Описание отсутствует</p>
              </LoadSwap>

              <p v-if="aboutSource !== ''" class="am-about__tail">
                {{ aboutSource }}
              </p>
            </div>
          </div>

          <!-- Музыка и франшиза делят ряд поровну. Обёртка сквозная: блок молчит, когда тем нет, и пустой
     колонки после себя не оставляет — оставшаяся плитка растягивается на ряд. -->
          <!-- Кадры и трейлер стоят там, где раньше был плеер: музыка ушла полосой вниз, её место заняла плитка кадров. -->
          <ShotBox :media-id="mediaId" :mal-id="card.malId" :trailer="card.trailer" />
          <LoadSwap>
            <div v-if="franchiseRows.length" class="am-panel am-fran">
              <FranchiseTimeline
                :key="mediaId"
                platform="android-tv"
                :rows="franchiseRows"
                :current="mediaId"
                :name-of="franchiseName"
                :status-of="franchiseStatus"
                :statuses="statusList()"
                :hint="franchiseHint"
                :play="franchisePlay"
                :seen="onPartSeen"
                :open="openFranchiseWork"
              />
            </div>
            <div v-else-if="franchisePending" data-wait class="am-panel am-fran" aria-busy="true">
              <h3 class="am-h3">Франшиза</h3>
              <LoadingShape kind="story" label="Загрузка франшизы" />
            </div>
          </LoadSwap>

          <div class="am-board__folk">
            <PeopleBox :media-id="mediaId" />
          </div>
        </div>

        <!-- Описание крупным планом: своё окно, а не второй вид той же плитки. -->
        <AboutBox v-if="about" :open="aboutOpen" :text="about" @close="aboutOpen = false" />

        <!-- Признак онгоинга окну нужен для автозакладки: у идущего сезона потолок счёта — последняя
     вышедшая серия, и дошёдший до края счёт ещё не значит «просмотрено». -->
        <Teleport to="body">
          <DialogMotion>
            <EntrySheet
              v-if="sheetOpen"
              :title="mainTitle"
              :status="status"
              :score10="score10"
              :progress="progress"
              :parts-total="partsTotal"
              :ongoing="card.airingEpisode !== null"
              :repeat="repeat"
              :started-at="startedAt"
              :completed-at="completedAt"
              :notes="notes"
              @close="sheetOpen = false"
              @status="onPickStatus"
              @score="onPickScore"
              @progress="onPickProgress"
              @repeat="onPickRepeat"
              @started-at="onPickStarted"
              @completed-at="onPickCompleted"
              @notes="onPickNotes"
              @remove="onPickRemove"
            />
          </DialogMotion>
        </Teleport>
      </template>
    </template>
  </section>
</template>

<style scoped src="./media-screen.css"></style>

<!-- Основное оформление живёт в media-screen.css. Здесь метка доступности, ярлычки оценок и
     новая раскладка доски: правила рядом с разметкой, которая их завела. -->
<style scoped>
/* Колонка постера: ширина живёт здесь, а не на картинке, чтобы ярлычки переносились по её краю, а не по своей сумме. */
.am-hero__stack {
  display: flex;
  flex: none;
  flex-direction: column;
  gap: 12px;
  width: clamp(150px, 13vw, 226px);
}

.am-hero__stack .am-hero__cover {
  width: 100%;
}

/* Оценки площадок — ярлычки под постером: четыре цифры не стоили целой плитки. Ряд не растягивается
   и стоит по центру: когда третий знак не влезает, он переносится под два первых и остаётся посередине. */
.am-hero__marks {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  justify-content: center;
  margin: 0;
  padding: 0;
  list-style: none;
}

/* Стекло той же выделки, что пилюли у названия: плотная заливка на светлом кадре читалась заплатками.
   Знак и цифра в одну строку: имена площадок словами разгоняли ярлычки на два этажа по две штуки. */
.am-hero__mark {
  display: flex;
  flex: 0 1 auto;
  gap: 6px;
  align-items: center;
  min-width: 0;
  padding: 5px 8px;
  background: color-mix(in srgb, var(--am-veil) 44%, transparent);
  border: 1px solid color-mix(in srgb, var(--am-on-art) 14%, transparent);
  border-radius: var(--am-r-cap);
  backdrop-filter: blur(10px) saturate(1.2);
  transition: border-color var(--am-fast) var(--am-ease);
}

.am-hero__mark:hover:where(:not(.am-lite *)) {
  border-color: color-mix(in srgb, var(--am-warn) 52%, transparent);
}

/* Знак мелкий, но не мельче: ниже 14 пикселей буквы плит перестают различаться и все три ярлычка одинаковы. */
.am-hero__markicon {
  width: 18px;
  height: 18px;
}

.am-hero__markval {
  font-size: 15.5px;
  font-weight: 700;
  line-height: 1.15;
  color: var(--am-on-art);
  font-variant-numeric: tabular-nums;
}

/* Проба вида: описание стоит по горизонтальной оси баннера, как постер и название, а не тянется во всю высоту. */
.am-hero--told .am-hero__note {
  align-self: center;
  justify-content: center;
  height: auto;
}

.am-hero--told .am-hero__scroll {
  flex: none;
  overflow: visible;
}
.am-hero__note:focus {
  outline: 2px solid var(--am-accent);
  outline-offset: -3px;
  border-radius: 6px;
}

/* Плитки доски берут свою высоту, а не тянутся по соседу: растянутая панель оставляет под содержимым
   пустую полосу. `:deep` у кадров нужен потому, что плитка кадров — чужой компонент с пятью корнями. */
.am-board > :deep(.am-shots),
.am-board > .am-fran {
  align-self: start;
}

/* Доска — одна колонка: кадры, франшиза и персонажи идут полосами во всю ширину, как полки главной.
   Две колонки оставляли франшизу в половине экрана, и её полка показывала четыре обложки в узкой
   полосе — ряд читался сжатым рядом с широкой полкой персонажей под ним. */
.am-board {
  grid-template-columns: minmax(0, 1fr);
  align-items: start;
}
</style>
