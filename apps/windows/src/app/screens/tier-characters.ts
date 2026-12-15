import { computed, onScopeDispose, ref, shallowReactive, shallowRef, watch, type Ref } from 'vue'

import { fetchMediaCharactersPage } from '@/api/anilist-people'
import { peekRussianPerson } from '@/core/person-title'
import { settings } from '@/core/settings'
import { Logger } from '@/utils/logger'

import { translatePersonNames, type PersonNameEntry } from '../person-names'
import {
  placedTierItemIds,
  placedTierItems,
  type TierCharacter,
  type TierList,
  type TierTitle,
} from './tier-lists'

export function useTierCharacters(
  list: Readonly<Ref<TierList | undefined>>,
  allowed: (title: TierTitle) => boolean,
) {
  const anime = shallowRef<TierTitle>()
  const characters = shallowRef<TierCharacter[]>([])
  const busy = ref(false)
  const failed = ref(false)
  const more = ref(false)
  const collecting = ref(false)
  const russian = shallowReactive(new Map<number, string>())
  let nextPage = 1
  let request = 0

  const shelf = computed(() => {
    const placed = placedTierItemIds(list.value)
    return characters.value.filter(({ id }) => !placed.has(id))
  })
  const canCollect = computed(() =>
    Boolean(anime.value && !busy.value && !collecting.value && (shelf.value.length || more.value)),
  )
  const namesToLoad = computed(() => {
    const charactersById = new Map<number, TierCharacter>()
    for (const item of [...characters.value, ...placedTierItems(list.value)]) {
      if (item.kind === 'character' && allowed(item.anime)) charactersById.set(item.id, item)
    }
    return [...charactersById.values()].sort((a, b) => a.id - b.id)
  })

  watch(
    () =>
      settings.translateCharacters
        ? namesToLoad.value.map(({ id, anime }) => `${anime.id}/${id}`).join(',')
        : '',
    async (key, _previous, onCleanup) => {
      if (!key) return
      let active = true
      onCleanup(() => {
        active = false
      })
      const byAnime = new Map<number, PersonNameEntry[]>()
      for (const item of namesToLoad.value) {
        const group = byAnime.get(item.anime.id) ?? []
        group.push({
          kind: 'character',
          person: {
            personId: item.id,
            name: item.title,
            image: item.cover,
            native: item.native ?? null,
            siteUrl: item.siteUrl ?? null,
          },
        })
        byAnime.set(item.anime.id, group)
      }
      for (const [mediaId, group] of byAnime) {
        if (!active) return
        await translatePersonNames(
          mediaId,
          group,
          () => active,
          ({ person }, name) => russian.set(person.personId, name.russian),
        )
      }
    },
    { immediate: true },
  )

  function displayName(item: TierCharacter): string {
    if (!settings.translateCharacters) return item.title
    return russian.get(item.id) ?? peekRussianPerson('character', item.id)?.russian ?? item.title
  }

  async function loadPage(): Promise<boolean> {
    const title = anime.value
    if (!title || !more.value || busy.value) return false
    const current = request
    busy.value = true
    failed.value = false
    try {
      const result = await fetchMediaCharactersPage(title.id, nextPage)
      if (current !== request) return false
      if (!result) throw new Error('AniList не вернул персонажей')
      const byId = new Map(characters.value.map((character) => [character.id, character]))
      for (const { personId, name, image, native, siteUrl } of result.items) {
        if (!byId.has(personId)) {
          byId.set(personId, {
            kind: 'character',
            id: personId,
            title: name,
            cover: image?.startsWith('https://') ? image : null,
            native,
            siteUrl,
            anime: title,
          })
        }
      }
      characters.value = [...byId.values()]
      nextPage++
      more.value = result.hasNext
      return true
    } catch (error) {
      if (current === request) {
        failed.value = true
        Logger('WARN', 'Тир-листы: загрузить персонажей не удалось', error)
      }
      return false
    } finally {
      if (current === request) busy.value = false
    }
  }

  function close(): void {
    request++
    anime.value = undefined
    characters.value = []
    busy.value = false
    failed.value = false
    more.value = false
    collecting.value = false
    nextPage = 1
  }

  function open(title: TierTitle): void {
    close()
    anime.value = title
    more.value = true
    void loadPage()
  }

  async function collect(): Promise<TierCharacter[] | null> {
    if (!canCollect.value) return null
    const current = request
    collecting.value = true
    try {
      while (more.value) {
        if (!(await loadPage()) || current !== request) return null
      }
      return shelf.value
    } finally {
      if (current === request) collecting.value = false
    }
  }

  function loadMore(): void {
    if (!collecting.value) void loadPage()
  }

  onScopeDispose(close)
  return {
    anime,
    characters,
    shelf,
    busy,
    failed,
    more,
    collecting,
    canCollect,
    collect,
    open,
    close,
    loadMore,
    displayName,
  }
}
