<script setup lang="ts">
import { computed, onMounted, shallowRef } from 'vue'

import { initCollection } from '@/core/collection'
import { peekLook, warmLooks } from '@/core/media-looks'
import { peekRussianName, prefetchRussianNames } from '@/core/media-title'
import { Logger } from '@/utils/logger'

import { useHomePress } from './home-press'
import EpisodeArtwork from './EpisodeArtwork.vue'
import HomeRail from '@/app/components/HomeRail.vue'
import { navigate } from '@/app/router'
import { peekHistory, whenWatchReady, type WatchRow } from '@/app/screens/player-keep'
import { useWatchArtwork } from './watch-artwork'
import {
  openWatch,
  watchAllowed,
  watchProgress,
  watchResumeText,
  watchTitle,
} from './watch-history'

const pressEvents = useHomePress()
const EPISODE_LIMIT = 10
const history = shallowRef<WatchRow[]>([])
const { requestArtwork, previewFor, voiceFor, markBroken } = useWatchArtwork()

const recent = computed(() => {
  const seen = new Set<number>()
  const episodes: WatchRow[] = []

  // История уже отсортирована от свежих записей к старым.
  for (const watch of history.value) {
    if (seen.has(watch.mediaId) || !watchAllowed(watch)) continue
    seen.add(watch.mediaId)
    episodes.push(watch)
    if (episodes.length === EPISODE_LIMIT) break
  }

  return episodes.map((watch) => {
    const progress = watchProgress(watch)
    const percent = progress === null ? null : Math.round(progress * 100)
    const title = watchTitle(watch)
    const resume = `Продолжить с ${watchResumeText(watch)}`
    const voiceLabel = voiceFor(watch)
    const label = [title, `серия ${watch.episode}`]
    if (voiceLabel) label.push(voiceLabel)
    label.push(resume)
    if (percent !== null) label.push(`просмотрено ${percent}%`)
    return {
      watch,
      title,
      image: previewFor(watch),
      voiceLabel,
      percent,
      resume,
      label: label.join(', '),
    }
  })
})

async function loadRecent(): Promise<void> {
  try {
    await Promise.all([whenWatchReady(), initCollection()])
    history.value = peekHistory()

    const ids = recent.value.map(({ watch }) => watch.mediaId)
    const missing = ids.filter((id) => !peekRussianName(id))
    if (missing.length) {
      void prefetchRussianNames(missing)
        .then(() => {
          history.value = [...history.value]
        })
        .catch((error) => Logger('WARN', 'Недавние серии: названия', error))
    }
    const wanted = ids.filter((id) => {
      const look = peekLook(id)
      return look === null || !('regulated' in look)
    })
    if (wanted.length > 0) {
      await warmLooks(wanted)
      history.value = peekHistory()
    }

    for (const { watch } of recent.value) requestArtwork(watch)
  } catch (error) {
    Logger('WARN', 'Недавние серии: история недоступна', error)
  }
}

onMounted(() => void loadRecent())
</script>

<template>
  <section v-if="recent.length > 0" class="am-discovery am-recent">
    <div class="am-bar">
      <h2 class="am-h2 am-shelf-heading">Недавние серии</h2>
      <button class="am-btn am-btn--text" type="button" @click="navigate('history')">
        Вся история
      </button>
    </div>

    <HomeRail
      :items="recent"
      v-slot="{ item: item }"
      flat
      class="am-recent__list"
      label="Недавние серии"
    >
      <li :key="item.watch.mediaId">
        <button
          v-tip="item.voiceLabel ? item.title + ' · ' + item.voiceLabel : item.title"
          class="am-recent__hit"
          type="button"
          :aria-label="item.label"
          v-on="pressEvents({ mediaId: item.watch.mediaId, title: item.title })"
          @click="openWatch(item.watch)"
        >
          <span class="am-recent__art">
            <EpisodeArtwork
              :key="`${item.watch.voiceKey}:${item.watch.episode}`"
              :src="item.image"
              @failed="markBroken"
            />
          </span>
          <span class="am-recent__text">
            <span class="am-recent__title">{{ item.title }}</span>
            <span class="am-recent__episode">
              <span>Серия {{ item.watch.episode }}</span>
              <span v-if="item.voiceLabel" class="am-recent__voice">{{ item.voiceLabel }}</span>
            </span>
            <span class="am-recent__timing">{{ item.resume }}</span>
            <span
              v-if="item.percent !== null"
              class="am-line am-recent__progress"
              aria-hidden="true"
            >
              <span class="am-line__fill" :style="{ width: item.percent + '%' }" />
            </span>
          </span>
        </button>
      </li>
    </HomeRail>
  </section>
</template>

<style scoped>
.am-recent {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
}

.am-recent__list {
  --am-home-rail-columns: 100%;
  --am-home-rail-gap: 12px;
  --am-home-rail-pad: 3px 0 4px;
}

.am-recent__list > li {
  min-width: 0;
  scroll-snap-align: center;
  scroll-snap-stop: always;
}

.am-recent__hit {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  height: 100%;
  padding: 3px 0;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--am-text);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: background var(--am-fast) var(--am-ease);
}

.am-recent__hit:is(:active, :focus-visible) {
  background: var(--am-fill-2);
}

.am-recent__art {
  position: relative;
  display: grid;
  width: clamp(96px, 38%, 196px);
  flex: 0 0 auto;
  aspect-ratio: 16 / 9;
  overflow: hidden;
  border-radius: 4px;
  background: var(--am-fill-2);
  color: var(--am-dim);
  place-items: center;
}

.am-recent__text {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: auto auto 1fr 4px;
  align-self: stretch;
  min-width: 0;
  flex: 1;
  gap: 4px;
}

.am-recent__title {
  display: -webkit-box;
  block-size: 2lh;
  overflow: hidden;
  overflow-wrap: anywhere;
  font-family: var(--am-heading-font);
  font-weight: 700;
  line-height: 1.35;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.am-recent__episode {
  display: flex;
  gap: 5px;
  color: var(--am-dim);
  font-size: 13px;
  white-space: nowrap;
}

.am-recent__voice {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.am-recent__voice::before {
  margin-inline-end: 5px;
  content: '·';
}

.am-recent__timing {
  color: var(--am-text);
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
}

.am-recent__progress {
  width: 100%;
}
</style>
