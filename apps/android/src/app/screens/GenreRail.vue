<script setup lang="ts">
import { computed } from 'vue'

import ArtworkImage from '../components/ArtworkImage.vue'
import HomeRail from '../components/HomeRail.vue'
import { genreWord } from '../labels'
import { FALLBACK_GENRE, GENRE_DESIGNS } from '../../../../../packages/discovery/genre-design'

const props = defineProps<{ genres: readonly string[]; selected: readonly string[] }>()
const emit = defineEmits<{ toggle: [genre: string] }>()

const artwork = import.meta.glob<string>('../../../../../packages/discovery/genre-art/*.jpg', {
  eager: true,
  import: 'default',
  query: '?url',
})

const lettering = import.meta.glob<string>(
  '../../../../../packages/discovery/genre-lettering/*.png',
  {
    eager: true,
    import: 'default',
    query: '?url',
  },
)

const cards = computed(() =>
  props.genres.map((genre) => {
    const design = GENRE_DESIGNS[genre] ?? FALLBACK_GENRE
    const wordmark =
      lettering[`../../../../../packages/discovery/genre-lettering/${design.art}.png`]
    return {
      genre,
      name: genreWord(genre) ?? genre,
      art: artwork[`../../../../../packages/discovery/genre-art/${design.art}.jpg`],
      wordmark,
      style: {
        '--am-genre-wordmark': wordmark ? `url("${wordmark}")` : undefined,
        '--am-genre-color': design.color,
        '--am-genre-font': design.font,
        '--am-genre-weight': design.weight,
        '--am-genre-slant': design.italic ? 'italic' : undefined,
        '--am-genre-lettering': design.lettering,
        '--am-genre-tracking': design.tracking,
      },
    }
  }),
)
</script>

<template>
  <HomeRail finite :items="cards" v-slot="{ item: card }" flat class="am-genres" label="Жанры">
    <li :key="card.genre">
      <button
        class="am-genre"
        type="button"
        :aria-label="card.name"
        :aria-pressed="selected.includes(card.genre)"
        :style="card.style"
        @click="emit('toggle', card.genre)"
      >
        <ArtworkImage class="am-genre__art" :src="card.art" />
        <span v-if="card.wordmark" class="am-genre__wordmark" aria-hidden="true" />
        <span
          class="am-genre__name"
          :class="{ 'am-genre__name--fallback': card.wordmark }"
          aria-hidden="true"
          >{{ card.name }}</span
        >
      </button>
    </li>
  </HomeRail>
</template>

<style scoped>
.am-genres {
  --am-home-rail-columns: 164px;
  --am-home-rail-gap: 9px;
  --am-home-rail-pad: 3px 4px 4px;
  --am-genre-art-mask: linear-gradient(90deg, transparent 4%, rgb(0 0 0 / 0.18) 30%, #000 80%);
  --am-genre-art-filter: saturate(0.9) brightness(0.94);
  --am-genre-text-shadow: #090b12;

  flex: 1;
}

:global(html[data-am-skin='amoled']) .am-genres {
  --am-genre-art-mask: linear-gradient(90deg, transparent 14%, rgb(0 0 0 / 0.12) 36%, #000 86%);
  --am-genre-art-filter: saturate(1.02) brightness(0.9);
  --am-genre-text-shadow: #000;
}

:global(html[data-am-skin='light']) .am-genres {
  --am-genre-art-mask: linear-gradient(90deg, transparent 8%, rgb(0 0 0 / 0.16) 33%, #000 85%);
  --am-genre-art-filter: saturate(0.82) brightness(1.08);
  --am-genre-text-shadow: #fff;
}

.am-genre {
  --am-genre-highlight: color-mix(in srgb, var(--am-genre-color) 65%, var(--am-text));

  position: relative;
  isolation: isolate;
  display: flex;
  width: 100%;
  min-height: 86px;
  align-items: flex-end;
  padding: 10px 11px;
  overflow: hidden;
  border: 1px solid var(--am-line);
  border-radius: 7px;
  background: var(--am-panel);
  color: var(--am-text);
  font: inherit;
  cursor: pointer;
  text-align: left;
  transition:
    border-color var(--am-fast) var(--am-ease),
    box-shadow var(--am-fast) var(--am-ease);
}

.am-genre:is(:hover, [aria-pressed='true']) {
  border-color: var(--am-genre-highlight);
}

.am-genre[aria-pressed='true'] {
  box-shadow: inset 0 0 0 1px var(--am-genre-highlight);
}

.am-genre__name {
  max-width: 100%;
  font-family: var(--am-genre-font);
  font-size: 15px;
  font-style: var(--am-genre-slant, normal);
  font-weight: var(--am-genre-weight, 700);
  line-height: 1.15;
  letter-spacing: var(--am-genre-tracking, normal);
  overflow-wrap: anywhere;
  text-transform: var(--am-genre-lettering, none);
  text-shadow:
    0 1px 4px var(--am-genre-text-shadow),
    0 0 9px var(--am-genre-text-shadow);
}

.am-genre__wordmark {
  display: none;
}

@supports (mask-image: linear-gradient(black, black)) {
  .am-genre__name--fallback {
    display: none;
  }

  .am-genre__wordmark {
    display: grid;
    width: 100%;
    height: 22px;
    filter: drop-shadow(0 1px 3px var(--am-genre-text-shadow));
  }

  .am-genre__wordmark::before {
    background: currentcolor;
    content: '';
    mask: var(--am-genre-wordmark) left center / contain no-repeat;
  }
}

@media (forced-colors: active) {
  .am-genre__wordmark {
    display: none;
  }

  .am-genre__name--fallback {
    display: block;
  }
}

.am-genre__art {
  --am-artwork-position: right center;
  position: absolute;
  z-index: -1;
  inset: 0;
  width: 100%;
  height: 100%;
  mask-image: var(--am-genre-art-mask);
  filter: var(--am-genre-art-filter);
  pointer-events: none;
}

.am-genre::after {
  position: absolute;
  z-index: -1;
  inset: 0;
  background: linear-gradient(
    24deg,
    var(--am-panel) 1%,
    color-mix(in srgb, var(--am-panel) 75%, transparent) 27%,
    transparent 66%
  );
  content: '';
  pointer-events: none;
}
</style>
