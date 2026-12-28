<script setup lang="ts">
import FranchiseTimeline from '../../../../../packages/discovery/shelves/FranchiseTimeline.vue'
import { vPosterArrival } from '../../../../../packages/discovery/poster-motion'
import DialogMotion from '../../../../../packages/discovery/DialogMotion.vue'
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import { visualTheme } from '../appearance'
import BrandMark from '../components/BrandMark.vue'
import EmptyMark from '../components/EmptyMark.vue'
import EntrySheet from '../components/EntrySheet.vue'
import PeopleBox from '../components/PeopleBox.vue'
import RichText from '../components/RichText.vue'
import ShotBox from '../components/ShotBox.vue'
import TileMark from '../components/TileMark.vue'
import TuneBox from '../components/TuneBox.vue'
import { statusList, genreWord, releaseWord } from '../labels'
import { openDescriptionLink } from '../rich-open'
import { currentRoute, navigate } from '../router'

import type { StudioRef } from '@/api/anilist-media'
import { regulatedByTags } from '@/core/adult'

import { scoreText, useMediaCard } from './media-card'

/** Открыто ли окно правки записи. */
const sheetOpen = ref(false)
const studio = ref<StudioRef | null>(null)
const StudioDialog = defineAsyncComponent(() => import('../components/StudioDialog.vue'))

/** Знак сервиса для ярлычка оценки: словарь сводит ключи media-card.ts и знаки BrandMark. */
const MARK_BRAND: Record<string, 'anilist' | 'shikimori' | 'myanimelist'> = {
  al: 'anilist',
  shiki: 'shikimori',
  mal: 'myanimelist',
}

/** Граница «широкого окна»: та же, что у раскладки шапки в CSS. */
const WIDE_AT = '(min-width: 1400px)'

/** Широкое ли окно: от этого зависит, где живёт описание. */
const wide = ref(false)

let watchWide: MediaQueryList | null = null

function onWide(event: MediaQueryListEvent): void {
  wide.value = event.matches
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
  partsText,
  listed,
  listLabel,
  mainTitle,
  heroStyle,
  heroCover,
  about,
  aboutWait,
  aboutLinks,
  facts,
  ratings,
  franchiseRows,
  franchisePending,
  load,
  studioLogo,
  franchiseName,
  franchiseStatus,
  franchiseHint,
  franchisePlay,
  onPartSeen,
  openFranchiseWork,
  onPickStatus,
  onPickScore,
  onPickProgress,
  onPickRepeat,
  onPickStarted,
  onPickCompleted,
  onPickNotes,
  onPickRemove,
} = useMediaCard(mediaId)

const alternateTitles = computed(() =>
  [...new Set([card.value?.romaji, card.value?.native])].filter(
    (title): title is string => !!title && title !== mainTitle.value,
  ),
)
const listProgress = computed(() =>
  listed.value && (progress.value > 0 || partsTotal.value) ? partsText.value : '',
)
const releaseStatus = computed(() => releaseWord(card.value?.status ?? null))
const regulated = computed(() => regulatedByTags(card.value?.tags))
// Просмотр — отдельный экран со своим адресом, а не окно поверх карточки: его можно обновить, а тяжёлая карточка не висит в памяти под видео.
function openPlayer(): void {
  if (mediaId.value > 0) navigate('player', { id: String(mediaId.value) })
}

onMounted(() => {
  const mq = window.matchMedia(WIDE_AT)
  wide.value = mq.matches
  mq.addEventListener('change', onWide)
  watchWide = mq

  void load()
})

onBeforeUnmount(() => {
  watchWide?.removeEventListener('change', onWide)
  watchWide = null
})

// Переход с карточки на карточку не пересобирает экран: грузим сами. Окно правки закрывается заодно: оно про запись прошлого аниме.
watch(mediaId, () => {
  sheetOpen.value = false
  studio.value = null
  void load()
})
</script>

<template>
  <section class="am-page am-media" :class="{ 'am-media--standard': visualTheme === 'standard' }">
    <div v-if="mediaId === 0" class="am-empty">
      <span class="am-empty__mark"><EmptyMark name="question" /></span>
      <span>Аниме не выбрано</span>
      <span>Карточка открывается из списков или поиска.</span>
    </div>

    <template v-else>
      <p v-if="trouble" class="am-error">{{ trouble }}</p>

      <div v-if="busy && !card" class="am-wait" aria-busy="true">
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
        <span class="am-skeleton am-wait__hero" />
        <span class="am-skeleton am-wait__line" />
        <span class="am-skeleton am-wait__line am-wait__line--short" />
      </div>

      <template v-if="card">
        <header
          v-poster-arrival="mediaId"
          class="am-hero"
          :class="{ 'am-hero--told': wide }"
          aria-labelledby="am-media-title"
        >
          <div class="am-hero__art" :style="heroStyle" />
          <div class="am-hero__veil" />

          <div class="am-hero__body">
            <!-- Постер и текст — одной группой: иначе текст рос по содержимому
                 и вытеснял описание в узкую полосу справа. -->
            <div class="am-hero__lead">
              <!-- Постер и оценки площадок одной колонкой: ярлычки стоят под
                   картинкой и читаются её подписью, а не рядом пилюль у названия. -->
              <div class="am-hero__stack">
                <img
                  v-if="heroCover"
                  class="am-poster am-hero__cover"
                  :src="heroCover"
                  :alt="mainTitle"
                  decoding="async"
                />
                <span
                  v-else
                  class="am-poster am-hero__cover am-hero__cover--empty"
                  aria-hidden="true"
                  >?</span
                >

                <!-- Площадка названа знаком, а не словом: так ярлычок вдвое короче,
                     название осталось в подсказке. -->
                <ul v-if="ratings.length > 0" class="am-hero__marks" aria-label="Рейтинги">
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
                    <span class="am-hero__markval" :aria-label="`${rate.label}: ${rate.value}`">{{
                      rate.value
                    }}</span>
                  </li>
                </ul>
              </div>

              <div class="am-hero__text">
                <h2 id="am-media-title" class="am-hero__title">{{ mainTitle }}</h2>
                <p v-if="alternateTitles.length" class="am-hero__sub">
                  {{ alternateTitles.join(' · ') }}
                </p>

                <ul class="am-pills am-pills--facts">
                  <li v-if="score10 > 0" v-tip="'Моя оценка'" class="am-pill am-pill--mine">
                    <TileMark name="star" />
                    {{ scoreText(score10) }}
                  </li>
                  <li v-for="item in facts" :key="item" class="am-pill--fact">{{ item }}</li>
                  <li v-if="releaseStatus" class="am-pill--fact">{{ releaseStatus }}</li>
                  <li
                    v-if="card.isAdult || regulated"
                    class="am-pill am-pill--age"
                    :class="{ 'am-pill--regulated': !card.isAdult }"
                    :aria-label="
                      card.isAdult
                        ? '18+. Сексуальный контент'
                        : '18+. Потенциально неприемлемые теги'
                    "
                  >
                    <TileMark v-if="!card.isAdult" name="tag" />
                    18+
                  </li>
                </ul>

                <ul
                  v-if="card.genres.length > 0"
                  class="am-pills am-pills--genres"
                  aria-label="Жанры"
                >
                  <li v-for="genre in card.genres" :key="genre">
                    {{ genreWord(genre) ?? genre }}
                  </li>
                </ul>

                <ul
                  v-if="card.studios.length > 0"
                  class="am-pills am-pills--studios"
                  aria-label="Студии"
                >
                  <li v-for="credit in card.studios" :key="credit.studioId">
                    <button
                      v-tip="`Работы студии ${credit.name}`"
                      class="am-pill--studio"
                      :class="{ 'am-pill--studio-main': credit.main }"
                      type="button"
                      aria-haspopup="dialog"
                      @click="studio = credit"
                    >
                      <img
                        v-if="studioLogo(credit.name)"
                        class="am-pill__logo"
                        :src="studioLogo(credit.name)!"
                        alt=""
                        loading="lazy"
                        decoding="async"
                      />
                      {{ credit.name }}
                      <TileMark name="chevron" />
                    </button>
                  </li>
                </ul>

                <div class="am-acts">
                  <button class="am-acts__play" type="button" @click="openPlayer">
                    <TileMark name="play" />
                    <span>Смотреть</span>
                  </button>

                  <button
                    class="am-acts__save"
                    :class="{ 'am-acts__save--listed': listed }"
                    :aria-label="
                      listProgress ? `${listLabel}. Просмотрено серий: ${listProgress}` : undefined
                    "
                    type="button"
                    aria-haspopup="dialog"
                    @click="sheetOpen = true"
                  >
                    <TileMark name="bookmark" />
                    {{ listLabel }}
                    <span v-if="listProgress" class="am-acts__count" aria-hidden="true">{{
                      listProgress
                    }}</span>
                  </button>
                </div>
              </div>
            </div>

            <!-- Описание в шапке только на широком окне, иначе остаётся панелью ниже.
                 Текст со своей прокруткой: баннер не должен вытягиваться из-за болтливого источника. -->
            <div v-if="wide" class="am-hero__note">
              <h3 class="am-h3 am-hero__noteh">Описание</h3>

              <div class="am-hero__scroll">
                <RichText v-if="about" class="am-about am-about--art" :text="about" />
                <div v-else-if="aboutWait" class="am-about__hold" aria-hidden="true">
                  <span class="am-skeleton am-about__hold-line" />
                  <span class="am-skeleton am-about__hold-line" />
                  <span class="am-skeleton am-about__hold-line am-about__hold-line--short" />
                </div>
                <p v-else class="am-hero__sub">Описание отсутствует</p>
              </div>

              <p v-if="aboutLinks.length > 0" class="am-about__tail am-about__tail--art">
                <template v-for="(link, at) in aboutLinks" :key="link.key">
                  <span v-if="at > 0" class="am-about__dot" aria-hidden="true">·</span>
                  <a
                    v-tip="link.hint"
                    class="am-about__link"
                    :href="link.url"
                    @click.prevent="openDescriptionLink(link.url)"
                    >{{ link.text }}</a
                  >
                </template>
              </p>
            </div>
          </div>
        </header>

        <div v-settle-layout class="am-board">
          <!-- На широком окне панели описания здесь нет: текст ушёл в шапку.
               Обёртка сквозная: плиткой сетка считает саму панель. -->
          <div v-if="!wide" class="am-split__main">
            <div class="am-panel am-about-box">
              <h3 class="am-h3">Описание</h3>
              <!-- Разметка источника живая: ссылки, спойлеры и начертания рисует
                   компонент, а типографика .am-about остаётся на его корне. -->
              <RichText v-if="about" class="am-about" :text="about" />
              <div v-else-if="aboutWait" class="am-about__hold" aria-hidden="true">
                <span class="am-skeleton am-about__hold-line" />
                <span class="am-skeleton am-about__hold-line" />
                <span class="am-skeleton am-about__hold-line am-about__hold-line--short" />
              </div>
              <p v-else class="am-dim">Описание отсутствует</p>

              <p v-if="aboutLinks.length > 0" class="am-about__tail">
                <template v-for="(link, at) in aboutLinks" :key="link.key">
                  <span v-if="at > 0" class="am-about__dot" aria-hidden="true">·</span>
                  <a
                    v-tip="link.hint"
                    class="am-about__link"
                    :href="link.url"
                    @click.prevent="openDescriptionLink(link.url)"
                    >{{ link.text }}</a
                  >
                </template>
              </p>
            </div>
          </div>

          <ShotBox
            :paired="franchisePending || franchiseRows.length > 0"
            :media-id="mediaId"
            :mal-id="card.malId"
            :trailer="card.trailer"
          />

          <div
            v-if="franchisePending || franchiseRows.length > 0"
            v-settle-layout
            class="am-panel am-fran"
            :aria-busy="franchisePending && franchiseRows.length === 0"
          >
            <FranchiseTimeline
              v-if="franchiseRows.length"
              :key="mediaId"
              platform="windows"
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
            <h3 v-else class="am-h3">Франшиза</h3>
            <div
              v-if="!franchiseRows.length && franchisePending"
              class="am-fran__hold"
              aria-hidden="true"
            >
              <span v-for="row in 3" :key="row" class="am-skeleton" />
            </div>
          </div>

          <div v-settle-layout class="am-board__folk">
            <PeopleBox :media-id="mediaId" />
          </div>
        </div>

        <!-- Музыка последним в странице и липнет к низу окна: место в раскладке
             карточки ей не отведено, а под низом окна оставлено поле (padding у .am-view). -->
        <TuneBox :mal-id="card.malId" />
        <Teleport to="body">
          <DialogMotion>
            <StudioDialog
              v-if="studio"
              :studio="studio"
              :logo="studioLogo(studio.name)"
              @close="studio = null"
            />
          </DialogMotion>
        </Teleport>
        <!-- Признак онгоинга нужен окну для автозакладки: у идущего сезона потолок счёта —
             последняя вышедшая серия, и дошедший до края счёт ещё не значит «просмотрено». -->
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

<!-- Основное оформление в media-screen.css. Здесь метка доступности, ярлычки оценок
     и раскладка доски: правила рядом с разметкой, которая их завела. -->
<style scoped>
/* Колонка постера: ширина живёт здесь, а не на картинке, чтобы ярлычки
   под ней переносились ровно по её краю, а не по своей сумме. */
.am-hero__stack {
  display: flex;
  flex: none;
  flex-direction: column;
  gap: 8px;
  width: clamp(150px, 13vw, 226px);
}

.am-hero__marks {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  justify-content: center;
  margin: 0;
  padding: 0;
  list-style: none;
}

.am-hero__mark {
  display: flex;
  flex: 0 1 auto;
  gap: 4px;
  align-items: center;
  min-width: 0;
  padding: 3px 5px;
  background: color-mix(in srgb, var(--am-veil) 62%, transparent);
  border: 1px solid color-mix(in srgb, var(--am-on-art) 14%, transparent);
  border-radius: 4px;
  transition: border-color var(--am-fast) var(--am-ease);
}

.am-hero__mark:hover {
  border-color: color-mix(in srgb, var(--am-warn) 52%, transparent);
}

/* Знак мелкий, но не мельче: ниже 14 пикселей буквы плит перестают
   различаться и все три ярлычка выглядят одинаковыми. */
.am-hero__markicon {
  width: 15px;
  height: 15px;
}

.am-hero__markval {
  font-size: 12px;
  font-weight: 700;
  line-height: 1.15;
  color: var(--am-on-art);
  font-variant-numeric: tabular-nums;
}

/* Проба вида: описание стоит по оси баннера, как постер и название, а не тянется
   во всю его высоту — иначе короткий текст прижимался к верху, оставляя пустоту снизу. */
.am-hero--told .am-hero__note {
  align-self: center;
  justify-content: center;
  height: auto;
}

/* Прокрутка у описания остаётся, но блок больше не занимает всю
   свободную высоту: растёт только до своего потолка и стоит по центру. */
.am-hero--told .am-hero__scroll {
  flex: 0 1 auto;
}

/* Стекло гаснет ко всем трём краям блока, а не только влево: иначе оставались резкие полосы кадра.
   Масок две пересечением: одним градиентом не задать разную длину растворения по осям. */
.am-hero--told .am-hero__note::before {
  -webkit-mask-image:
    linear-gradient(90deg, transparent 0%, #000 34%),
    linear-gradient(180deg, transparent 0%, #000 18%, #000 82%, transparent 100%);
  mask-image:
    linear-gradient(90deg, transparent 0%, #000 34%),
    linear-gradient(180deg, transparent 0%, #000 18%, #000 82%, transparent 100%);
  -webkit-mask-composite: source-in;
  mask-composite: intersect;
}

.am-board {
  grid-auto-flow: row;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-items: stretch;
}

/* Описание и люди — полосы во всю ширину: текст в половину доски
   читался столбиком, а ряд портретов в одной колонке вставал лестницей. */
.am-board .am-about-box,
.am-board .am-board__folk {
  grid-column: 1 / -1;
}

/* Плитка-одиночка занимает весь ряд: у половины тайтлов нет кадров или франшизы,
   и вторая колонка оставалась бы дырой. Проверяем панели, а не обёртки. */
.am-board:not(:has(.am-shots)) .am-fran {
  grid-column: 1 / -1;
}

.am-fran__hold {
  display: grid;
  gap: 8px;
}

.am-fran__hold > span {
  height: 45px;
  border-radius: 4px;
}

@media (min-width: 1001px) {
  /* Одинаковое число колонок позволяет доске плавно занять ширину после пустого ответа. */
  .am-board {
    grid-template-columns: minmax(0, 1fr) minmax(0, 0fr);
    column-gap: 0;
  }

  .am-board:has(> .am-shots):has(> .am-fran) {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    column-gap: var(--am-gap);
    --paired-height: clamp(420px, 17vw, 480px);
    --story-height: calc(var(--paired-height) - 34px);
  }
  .am-board:has(> .am-shots) > .am-fran {
    height: var(--paired-height);
    box-sizing: border-box;
  }
}

@media (min-width: 1001px) and (prefers-reduced-motion: no-preference) {
  .am-board {
    transition:
      grid-template-columns 250ms var(--am-ease),
      column-gap 250ms var(--am-ease);
  }
}

@media (max-width: 1000px) {
  .am-board {
    grid-template-columns: minmax(0, 1fr);
  }
}
@media (max-width: 1180px) {
  .am-hero__stack {
    width: clamp(108px, 16vw, 168px);
  }
}
</style>
