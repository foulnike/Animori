<script setup lang="ts">
import FranchiseTimeline from '../../../../../packages/discovery/shelves/FranchiseTimeline.vue'
import { vPosterArrival } from '../../../../../packages/discovery/poster-motion'
import AgeBadge from '../../../../../packages/discovery/shelves/AgeBadge.vue'
// Карточка аниме. Состояние списка берётся из памяти — она свежее чужого ответа. Данные в media-card.ts, оформление в media-screen.css. Плиток на доске три, любая может не прийти.

import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import ArtworkImage from '../../../../../packages/discovery/shelves/ArtworkImage.vue'
import TileMark from '../../../../../packages/discovery/shelves/TileMark.vue'
import AboutBox from '../components/AboutBox.vue'
import BrandMark from '../components/BrandMark.vue'
import DescriptionLinks from '../components/DescriptionLinks.vue'
import EmptyMark from '../components/EmptyMark.vue'
import EntrySheet from '../components/EntrySheet.vue'
import SongList from '../components/SongList.vue'
import PeopleBox from '../components/PeopleBox.vue'
import RichText from '../components/RichText.vue'
import SettingsSheet from '../components/SettingsSheet.vue'
import ShotBox from '../components/ShotBox.vue'
import { statusList, genreWord } from '../labels'
import { currentRoute, navigate } from '../router'

import { regulatedByTags } from '@/core/adult'

import { scoreText, useMediaCard } from './media-card'

const sheetOpen = ref(false)

/** Открыто ли описание крупным планом: пока окно закрыто, показываем начало текста. */
const aboutOpen = ref(false)

/** Корень обрезанного описания: для замера, не обрезано ли. */
const aboutText = ref<HTMLElement | null>(null)

/** Обрезано ли описание строками: хвост читается в окне крупного плана. */
const aboutMore = ref(false)

function measureAbout(): void {
  const el = aboutText.value
  aboutMore.value = el !== null && el.scrollHeight > el.clientHeight + 2
}

/** Какой знак сервиса ставить ярлычку оценки. Ключи приходят из media-card.ts, а имена
 * знаков — из BrandMark: словарь держит их вместе, чтобы разметка не знала ни о тех, ни о других. */
const MARK_BRAND: Record<string, 'anilist' | 'shikimori' | 'myanimelist'> = {
  al: 'anilist',
  shiki: 'shikimori',
  mal: 'myanimelist',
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
  donePart,
  listed,
  listLabel,
  mainTitle,
  heroStyle,
  about,
  aboutWait,
  aboutLinks,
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

const studiosOpen = ref(false)
function selectStudio(studioId: number): void {
  studiosOpen.value = false
  openStudio(studioId)
}

const studios = computed(() =>
  [...(card.value?.studios ?? [])].sort((a, b) => Number(b.main) - Number(a.main)),
)
const leadStudio = computed(() => studios.value[0])
watch(mediaId, () => {
  studiosOpen.value = false
})

// Просмотр — отдельный экран со своим адресом, а не окно поверх карточки: его можно обновить.
function openPlayer(): void {
  if (mediaId.value > 0) navigate('player', { id: String(mediaId.value) })
}

/** Клик по описанию раскрывает его окном. Нажатие по ссылке или по спойлеру внутри разметки —
 *  это их работа, а не «раскрыть»: такие пропускаем. */
function onAboutHit(e: MouseEvent): void {
  // Описания нет — плитка не цель: взведённое нажатием окно раскрылось бы само, когда текст придёт.
  if (about.value === '') return

  const target = e.target instanceof Element ? e.target.closest('a, button') : null
  if (target !== null) {
    if (target.hasAttribute('aria-expanded')) void nextTick(measureAbout)
    return
  }
  aboutOpen.value = true
}

let resize: ResizeObserver | null = null

onMounted(() => {
  void load()
  if (typeof ResizeObserver !== 'undefined') resize = new ResizeObserver(measureAbout)
})

onBeforeUnmount(() => resize?.disconnect())

// Переход с карточки на карточку не пересобирает экран: грузим сами. Окна закрываются заодно.
watch(mediaId, () => {
  sheetOpen.value = false
  aboutOpen.value = false
  void load()
})

// Описание может поменять высоту после загрузки иллюстраций или поворота экрана.
watch(
  aboutText,
  (el) => {
    resize?.disconnect()
    if (el?.firstElementChild) resize?.observe(el.firstElementChild)
    measureAbout()
  },
  { flush: 'post' },
)
watch(about, () => void nextTick(measureAbout))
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

      <div v-if="busy && !card" class="am-wait">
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
        <div v-poster-arrival="mediaId" class="am-hero">
          <div class="am-hero__art" :style="heroStyle" />
          <div class="am-hero__veil" />

          <div class="am-hero__body">
            <div class="am-hero__stack">
              <span class="am-hero__cover am-poster">
                <ArtworkImage :src="card.cover">
                  <template #placeholder="{ pending }">
                    <span v-if="!pending">{{ mainTitle.slice(0, 1) }}</span>
                  </template>
                </ArtworkImage>
              </span>
            </div>

            <div class="am-hero__text">
              <h2 class="am-hero__title">{{ mainTitle }}</h2>
              <p v-if="card.romaji && card.romaji !== mainTitle" class="am-hero__sub">
                {{ card.romaji }}
              </p>
              <p
                v-if="card.native && card.native !== mainTitle && card.native !== card.romaji"
                class="am-hero__sub"
              >
                {{ card.native }}
              </p>

              <ul class="am-pills">
                <li v-if="score10 > 0" class="am-pill am-pill--mine">
                  <TileMark name="star" /> {{ scoreText(score10) }}
                </li>
                <li v-for="item in facts" :key="item" class="am-pill">{{ item }}</li>
                <li
                  v-if="card.isAdult || (card.tags && regulatedByTags(card.tags))"
                  class="am-fact-age"
                >
                  <AgeBadge :tone="card.isAdult ? 'red' : 'blue'" />
                </li>
              </ul>

              <p v-if="card.genres.length" class="am-hero__genres">
                {{ card.genres.map(genreWord).join(' · ') }}
              </p>
            </div>

            <ul v-if="ratings.length" class="am-hero__marks">
              <li
                v-for="rate in ratings"
                :key="rate.key"
                class="am-hero__mark"
                :aria-label="rate.label + ': ' + rate.value"
              >
                <BrandMark
                  v-if="MARK_BRAND[rate.key]"
                  class="am-hero__markicon"
                  :name="MARK_BRAND[rate.key]!"
                />
                <span>{{ rate.value }}</span>
              </li>
            </ul>
            <div class="am-acts">
              <button class="am-btn am-btn--soft am-acts__play" type="button" @click="openPlayer">
                <TileMark name="play" /> Смотреть
              </button>
              <button class="am-btn am-acts__save" type="button" @click="sheetOpen = true">
                <TileMark name="bookmark" />
                <span>{{ listed ? listLabel : 'В список' }}</span>
              </button>
            </div>
            <div v-if="listed && partsTotal" class="am-media-progress">
              <span>Просмотрено {{ progress }} из {{ partsTotal }}</span>
              <span class="am-line" aria-hidden="true">
                <span class="am-line__fill" :style="{ width: donePart }" />
              </span>
            </div>
          </div>
        </div>

        <div v-if="leadStudio" class="am-studios">
          <button type="button" class="am-studio" @click="openStudio(leadStudio.studioId)">
            <img
              v-if="studioLogo(leadStudio.name)"
              class="am-studio__logo"
              :src="studioLogo(leadStudio.name)!"
              alt=""
            />
            <span class="am-studio__text">
              <small>{{ leadStudio.main ? 'Основная студия' : 'Студия' }}</small>
              <strong>{{ leadStudio.name }}</strong>
            </span>
            <TileMark name="chevron" />
          </button>
          <button
            v-if="studios.length > 1"
            type="button"
            class="am-studios__more"
            aria-haspopup="dialog"
            @click="studiosOpen = true"
          >
            Ещё {{ studios.length - 1 }}
          </button>
          <SettingsSheet
            title="Студии"
            :open="studiosOpen"
            hide-footer
            @close="studiosOpen = false"
          >
            <div class="am-studios__list">
              <button
                v-for="studio in studios"
                :key="studio.studioId"
                class="am-studio"
                type="button"
                @click="selectStudio(studio.studioId)"
              >
                <img
                  v-if="studioLogo(studio.name)"
                  class="am-studio__logo"
                  :src="studioLogo(studio.name)!"
                  alt=""
                  loading="lazy"
                />
                <span class="am-studio__text">
                  <small v-if="studio.main">Основная студия</small>
                  <strong>{{ studio.name }}</strong>
                </span>
                <TileMark name="chevron" />
              </button>
            </div>
          </SettingsSheet>
        </div>

        <div class="am-board">
          <div class="am-panel am-about-box" @click="onAboutHit">
            <h3 class="am-h3">Описание</h3>
            <div v-if="about" ref="aboutText" class="am-about__clip">
              <RichText class="am-about" :text="about" />
            </div>
            <div v-else-if="aboutWait" class="am-about__hold" aria-hidden="true">
              <span class="am-skeleton am-about__hold-line" />
              <span class="am-skeleton am-about__hold-line" />
              <span class="am-skeleton am-about__hold-line am-about__hold-line--short" />
            </div>
            <p v-else class="am-dim">Описание отсутствует</p>

            <button
              v-if="about"
              class="am-about__more"
              type="button"
              @click.stop="aboutOpen = true"
            >
              {{ aboutMore ? 'Читать дальше…' : 'Открыть описание' }}
            </button>

            <DescriptionLinks class="am-about__tail" :links="aboutLinks" />
          </div>

          <ShotBox :media-id="mediaId" :mal-id="card.malId" :trailer="card.trailer" />

          <div v-if="franchisePending || franchiseRows.length" class="am-panel am-fran">
            <FranchiseTimeline
              v-if="franchiseRows.length"
              :key="mediaId"
              platform="android"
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
              class="am-rail am-cards"
              aria-label="Загружаем франшизу"
            >
              <span v-for="i in 4" :key="i" class="am-skeleton am-poster" />
            </div>
          </div>

          <SongList v-if="card.malId" :key="card.malId" :mal-id="card.malId" />
          <PeopleBox :media-id="mediaId" />
        </div>

        <!-- Описание крупным планом: своё окно, а не второй вид той же плитки. -->
        <AboutBox
          v-if="about"
          :open="aboutOpen"
          :text="about"
          :links="aboutLinks"
          @close="aboutOpen = false"
        />

        <!-- Признак онгоинга окну нужен для автозакладки: у идущего сезона потолок счёта — последняя
     вышедшая серия, и дошёдший до края счёт ещё не значит «просмотрено». -->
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
      </template>
    </template>
  </section>
</template>

<style scoped src="./media-screen.css"></style>
