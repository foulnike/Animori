import { computed, ref, watch, type Ref } from 'vue'
import { adultAllowed, regulatedByTags } from '@/core/adult'
import { homeSlides, reserveSlides } from './home-slides'

export const HERO_STEP_MS = 15_000

// Замещаем на месте, чтобы смена фильтра не сдвигала остальные слайды.
export function selectHomeSlides() {
  const available = reserveSlides.filter((slide) => adultAllowed(false, slide.tags))
  return homeSlides.flatMap((slide) =>
    adultAllowed(false, slide.tags) ? slide : (available.shift() ?? []),
  )
}

export function useHomeHero(filtered: Ref<boolean>, phone = false) {
  const heroSlides = computed(selectHomeSlides)
  const position = ref(0)
  const heroIndex = computed(() => position.value % (heroSlides.value.length || 1))
  const hero = computed(() => heroSlides.value[heroIndex.value])
  const regulated = computed(() => regulatedByTags(hero.value?.tags))

  function changeHero(step: 1 | -1) {
    const size = heroSlides.value.length
    if (size > 1) position.value = (heroIndex.value + step + size) % size
  }

  watch(
    [hero, filtered],
    ([current, hidden], _, cleanup) => {
      if (!current || hidden || heroSlides.value.length < 2) return
      const timer = setTimeout(() => changeHero(1), HERO_STEP_MS)
      cleanup(() => clearTimeout(timer))
      // Прогреваем только соседние локальные файлы.
      const count = heroSlides.value.length
      for (const step of [-1, 1]) {
        const slide = heroSlides.value[(heroIndex.value + step + count) % count]!
        for (const url of phone ? [slide.image, slide.poster] : [slide.image]) {
          const image = new Image()
          image.src = url
          void image.decode?.().catch(() => undefined)
        }
      }
    },
    { immediate: true },
  )

  return { hero, heroSlides, heroIndex, changeHero, regulated }
}
