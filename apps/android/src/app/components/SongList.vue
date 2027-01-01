<script setup lang="ts">
import LoadSwap from '../../../../../packages/discovery/shelves/LoadSwap.vue'
import LoadingShape from '../../../../../packages/discovery/shelves/LoadingShape.vue'

import { onBeforeUnmount, onMounted, ref } from 'vue'
import { fetchMalThemes } from '@/api/animethemes'
import { Bridge } from '@/bridge'
import FoldRows from './FoldRows.vue'
import TileMark from '../../../../../packages/discovery/shelves/TileMark.vue'

const props = defineProps<{ malId: number }>()
const state = ref<'idle' | 'loading' | 'ready' | 'error'>('idle')
const songs = ref<{ tag: string; title: string; artist: string; text: string }[]>([])
const open = ref(false)
function toggle() {
  open.value = !open.value
}
const feedback = ref('')
const copied = ref(-1)
let timer: ReturnType<typeof setTimeout> | undefined
onBeforeUnmount(() => clearTimeout(timer))

onMounted(load)

async function load() {
  if (state.value === 'loading' || state.value === 'ready') return
  state.value = 'loading'
  const themes = await fetchMalThemes(props.malId).catch(() => null)
  if (!themes) {
    state.value = 'error'
    return
  }
  songs.value = (['openings', 'endings'] as const).flatMap((kind) =>
    themes[kind].map(({ title, artist, seq }) => ({
      tag: (kind === 'openings' ? 'Опенинг ' : 'Эндинг ') + seq,
      title,
      artist,
      text: [artist, title].filter(Boolean).join(' — '),
    })),
  )
  state.value = 'ready'
}

async function copy(index: number, text: string) {
  try {
    await Bridge.clipboard.writeText(text)
    copied.value = index
    feedback.value = ''
  } catch {
    copied.value = -1
    feedback.value = 'Не удалось скопировать'
  }
  clearTimeout(timer)
  timer = setTimeout(() => {
    feedback.value = ''
    copied.value = -1
  }, 2000)
}
</script>

<template>
  <section class="am-panel songs">
    <h3 class="am-h3">
      <button class="song-toggle" type="button" :aria-expanded="open" @click="toggle">
        Музыкальные темы
        <TileMark name="chevronDown" />
      </button>
    </h3>
    <FoldRows :open="open">
      <LoadSwap>
        <LoadingShape v-if="state === 'loading'" kind="tracks" label="Загрузка тем" />
        <button v-else-if="state === 'error'" class="am-btn" @click="load">
          Повторить загрузку тем
        </button>
        <p v-else-if="state === 'ready' && !songs.length">Для этого аниме нет данных о песнях.</p>
        <div v-else class="tracks">
          <button
            v-for="(song, i) in songs"
            :key="i"
            type="button"
            :aria-label="'Скопировать ' + song.text"
            @click="copy(i, song.text)"
          >
            <span>
              <small>{{ song.tag }}</small>
              <strong>{{ song.title }}</strong>
              <span v-if="song.artist">{{ song.artist }}</span>
            </span>
            <TileMark :name="copied === i ? 'check' : 'copy'" />
          </button>
        </div>
      </LoadSwap>

      <span role="status">{{ feedback }}</span>
    </FoldRows>
  </section>
</template>

<style scoped>
.songs .am-h3 {
  margin: 0;
}
.song-toggle,
.tracks button {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 44px;
  width: 100%;
  text-align: left;
  color: inherit;
  font: inherit;
  background: none;
  border: 0;
  padding: 0;
}
.song-toggle {
  width: calc(100% + 20px);
  margin: -10px;
  padding-inline: 10px;
  border-radius: var(--am-r-m);
}
.song-toggle svg,
.tracks svg {
  flex: none;
  color: var(--am-dim);
}
.song-toggle svg {
  transition: transform 240ms var(--am-ease);
}
.song-toggle[aria-expanded='true'] svg {
  transform: rotate(180deg);
}
.tracks,
.songs .am-btn {
  margin-top: 12px;
}
.tracks {
  display: grid;
  gap: 8px;
  max-height: min(390px, 52dvh);
  overflow: auto;
}
.tracks button {
  padding: 8px 12px;
  font-size: 13px;
  color: var(--am-dim);
  background: var(--am-fill-1);
  border: 1px solid var(--am-line-soft);
  border-radius: var(--am-r-m);
}
.tracks button:active {
  background: var(--am-hover);
}
.tracks button > span {
  display: grid;
  gap: 3px;
  overflow-wrap: anywhere;
}
small {
  font-size: 12px;
}
strong {
  font-size: 15px;
  color: var(--am-text);
}
[role='status'] {
  display: block;
  line-height: 24px;
}
</style>
