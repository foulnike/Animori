<script setup lang="ts">
import LoadSwap from './LoadSwap.vue'
import LoadingShape from './LoadingShape.vue'

import { computed, onMounted, ref, shallowRef, watch } from 'vue'

import {
  fetchFeaturedStudios,
  fetchStudioWorks,
  type MediaBrief,
  type StudioRef,
} from '@/api/anilist-media'
import { keepAllowed } from '@/core/adult'
import { studioLogos } from '@/core/studio-logos'
import { Logger } from '@/utils/logger'

import ArtworkImage from './ArtworkImage.vue'
import HomeRail from '@/app/components/HomeRail.vue'
import { navigate } from '@/app/router'
import { useHomeDiscovery } from './home-discovery'
import HomeDiscoveryTile from './HomeDiscoveryTile.vue'

const emit = defineEmits<{ open: [id: number] }>()
const studioId = defineModel<number>('studioId')
const discovery = useHomeDiscovery()
const worksLimit = 24
const studios = shallowRef<StudioRef[]>([])
const logos = shallowRef(new Map<string, string>())
const failedLogos = ref(new Set<number>())
const selected = shallowRef<StudioRef>()
const works = shallowRef<MediaBrief[]>([])
const loadingStudios = ref(false)
const loadingWorks = ref(false)
const studiosFailed = ref(false)
const worksFailed = ref(false)
const cache = new Map<number, MediaBrief[]>()
let stamp = 0

function allowedWorks(items: readonly MediaBrief[]): readonly MediaBrief[] {
  return keepAllowed(
    items,
    (brief) => brief.isAdult,
    (brief) => brief.tags,
  )
}

const shown = computed(() => allowedWorks(works.value).slice(0, worksLimit))

async function loadStudios(): Promise<void> {
  if (loadingStudios.value) return
  loadingStudios.value = true
  studiosFailed.value = false
  void studioLogos().then((items) => {
    if (items) logos.value = items
  })
  try {
    studios.value = await fetchFeaturedStudios()
    selected.value =
      studios.value.find((studio) => studio.studioId === studioId.value) ?? studios.value[0]
  } catch (error) {
    studiosFailed.value = true
    Logger('WARN', 'Главная: список студий', error)
  } finally {
    loadingStudios.value = false
  }
}

onMounted(loadStudios)

async function loadWorks(studio: StudioRef): Promise<void> {
  const request = ++stamp
  const saved = cache.get(studio.studioId)
  works.value = saved ?? []
  worksFailed.value = false
  loadingWorks.value = saved === undefined
  if (saved !== undefined) return
  try {
    const ranked: MediaBrief[] = []
    for (let number = 1; ; number++) {
      const page = await fetchStudioWorks(studio.studioId, number, ranked, 'SCORE_DESC')
      if (!page) throw new Error('AniList не вернул работы студии.')
      const scored = page.items.filter((brief) => (brief.averageScore ?? 0) > 0)
      ranked.push(...scored)
      if (
        !page.hasNext ||
        scored.length < page.items.length ||
        allowedWorks(ranked).length >= worksLimit
      ) {
        cache.set(studio.studioId, ranked)
        if (request === stamp) works.value = ranked
        break
      }
      if (request !== stamp) return
      if (number === 1) works.value = ranked.slice()
    }
  } catch (error) {
    if (request === stamp) worksFailed.value = true
    Logger('WARN', 'Главная: работы студии', error)
  } finally {
    if (request === stamp) loadingWorks.value = false
  }
}

function logo(studio: StudioRef): string | undefined {
  return failedLogos.value.has(studio.studioId)
    ? undefined
    : logos.value.get(studio.name.toLowerCase().trim())
}

watch(selected, (studio) => {
  if (!studio) return
  studioId.value = studio.studioId
  void loadWorks(studio)
})
</script>

<template>
  <section class="am-discovery am-home-studios" aria-labelledby="am-home-studios">
    <h2 id="am-home-studios" class="am-h2 am-shelf-heading">Студии</h2>
    <LoadSwap>
      <HomeRail
        finite
        :items="studios"
        v-slot="{ item: studio }"
        flat
        v-if="studios.length"
        class="am-home-studios__logos"
        label="Студии"
      >
        <li :key="studio.studioId">
          <button
            type="button"
            class="am-home-studios__studio"
            :aria-pressed="selected?.studioId === studio.studioId"
            @click="selected = studio"
          >
            <span class="am-home-studios__mark">
              <ArtworkImage
                v-if="logo(studio)"
                class="am-home-studios__logo"
                :src="logo(studio)"
                @failed="failedLogos.add(studio.studioId)"
              />
              <span v-else class="am-home-studios__monogram" aria-hidden="true">{{
                studio.name.slice(0, 2).toUpperCase()
              }}</span>
            </span>
            <span class="am-home-studios__name">{{ studio.name }}</span>
          </button>
        </li>
      </HomeRail>
      <button
        v-else-if="studiosFailed"
        class="am-btn am-btn--text"
        type="button"
        @click="loadStudios"
      >
        Загрузить студии снова
      </button>
      <LoadingShape v-else kind="logos" label="Загрузка студий" />
    </LoadSwap>

    <template v-if="selected">
      <div class="am-bar am-home-studios__head">
        <h3 class="am-h3 am-shelf-heading">Лучшее у {{ selected.name }}</h3>
        <button
          class="am-btn am-btn--text"
          type="button"
          @click="navigate('studio', { id: String(selected.studioId) })"
        >
          Все работы
        </button>
      </div>
      <LoadSwap>
        <HomeRail
          :items="shown"
          v-slot="{ item: brief }"
          v-if="shown.length"
          :reset-key="selected.studioId"
          :label="`Лучшее у ${selected.name}`"
        >
          <HomeDiscoveryTile
            :key="brief.mediaId"
            v-seen="() => discovery.seen(brief)"
            :row="discovery.row(brief)"
            :look="brief"
            @open="emit('open', $event)"
          />
        </HomeRail>
        <button
          v-else-if="worksFailed"
          class="am-btn am-btn--text"
          type="button"
          @click="loadWorks(selected)"
        >
          Загрузить работы снова
        </button>
        <LoadingShape v-else-if="loadingWorks" label="Загрузка работ студии" />
        <p v-else class="am-discovery__note" role="status">
          Нет работ с оценками и текущими настройками.
        </p>
      </LoadSwap>
    </template>
  </section>
</template>

<style src="./home-discovery.css"></style>

<style scoped>
.am-home-studios__logos {
  --am-home-rail-columns: var(--am-home-poster);
  --am-home-rail-gap: 10px;
  --am-home-rail-pad: 10px 4px 8px;
}

.am-home-studios__studio {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  isolation: isolate;
  width: 100%;
  justify-items: center;
  gap: 7px;
  padding: 8px 7px 7px;
  border: 1px solid var(--am-line-soft);
  border-radius: 6px;
  background: var(--am-panel);
  color: var(--am-dim);
  font: inherit;
  font-size: 12px;
  font-weight: 650;
  cursor: pointer;
  transition:
    background var(--am-fast),
    border-color var(--am-fast),
    color var(--am-fast);
}

.am-home-studios__studio:active,
.am-home-studios__studio[aria-pressed='true'] {
  background: color-mix(in srgb, var(--am-panel) 92%, var(--am-text));
  color: var(--am-text);
}

.am-home-studios__studio[aria-pressed='true'] {
  border-color: var(--am-accent);
}

.am-home-studios__mark {
  position: relative;
  display: grid;
  width: 100%;
  height: 56px;
  place-items: center;
  overflow: hidden;
  border-radius: 3px;
}

.am-home-studios__logo {
  --am-artwork-fit: contain;
  mix-blend-mode: multiply;
}

.am-home-studios__logo :deep(img) {
  padding: 4px 3px;
}

/* У тёмных знаков Шикимори светлеют штрихи, а исходный белый фон сливается с плиткой. */
html:is([data-am-skin='dark'], [data-am-skin='amoled']) .am-home-studios__logo {
  filter: invert(1) hue-rotate(180deg);
  mix-blend-mode: screen;
}

.am-home-studios__monogram {
  color: var(--am-accent);
  font-size: 21px;
  font-weight: 750;
  letter-spacing: 0.06em;
}

.am-home-studios__name {
  width: 100%;
  min-width: 0;
  overflow: hidden;
  text-align: center;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.am-home-studios__head {
  padding-block-start: 4px;
}

.am-home-studios__head .am-h3 {
  margin: 0;
}
</style>
