import { computed, onMounted, onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue'

import type { MediaBrief } from '@/api/anilist-media'
import { adultAllowed, regulatedByTags } from '@/core/adult'
import { getEntry, initCollection, watchCollection } from '@/core/collection'
import { selectEntries } from '@/core/collection-view'
import { hydrateLooks, peekLook, rememberBrief, warmLooks } from '@/core/media-looks'
import { isSearchable, searchCatalog, searchOwnList, tidyWord } from '@/core/media-search'
import { peekRussianName, prefetchRussianNames } from '@/core/media-title'
import type { SnapshotEntry } from '@/core/snapshot'
import { Logger } from '@/utils/logger'

import { watchCovers } from '../covers'
import { placedTierItemIds, placedTierItems, type TierList, type TierTitle } from './tier-lists'

const SHELF_PAGE = 24
const PAUSE = 350

function remoteCover(url: string | null | undefined): string | null {
  return url?.startsWith('https://') ? url : null
}

function fromEntry(entry: SnapshotEntry): TierTitle {
  const look = peekLook(entry.mediaId)
  return {
    id: entry.mediaId,
    title: peekRussianName(entry.mediaId) ?? entry.romaji ?? entry.english ?? `#${entry.mediaId}`,
    cover: remoteCover(look?.cover),
    isAdult: entry.isAdult,
    regulated: look?.regulated === true,
  }
}

function fromBrief(brief: MediaBrief): TierTitle {
  return {
    id: brief.mediaId,
    title: peekRussianName(brief.mediaId) ?? brief.romaji ?? brief.english ?? `#${brief.mediaId}`,
    cover: remoteCover(brief.cover),
    isAdult: brief.isAdult,
    regulated: regulatedByTags(brief.tags),
    tags: brief.tags,
  }
}

export function useTierTitles(list: Readonly<Ref<TierList | undefined>>) {
  const source = ref<'mine' | 'catalog'>('mine')
  const ownWord = ref('')
  const catalogWord = ref('')
  const query = computed({
    get: () => (source.value === 'mine' ? ownWord.value : catalogWord.value),
    set: (value: string) => {
      if (source.value === 'mine') ownWord.value = value
      else catalogWord.value = value
    },
  })
  const term = computed(() => tidyWord(query.value))
  const own = shallowRef<SnapshotEntry[]>([])
  const ownMatches = shallowRef<SnapshotEntry[]>([])
  const found = shallowRef<MediaBrief[]>([])
  const collectionBusy = ref(true)
  const collectionFailed = ref(false)
  const searching = ref(false)
  const collecting = ref(false)
  const searchFailed = ref(false)
  const hasNext = ref(false)
  const next = ref(1)
  const limit = ref(SHELF_PAGE)
  const stamp = ref(0)
  let request = 0
  let timer: ReturnType<typeof setTimeout> | undefined

  function describe(title: TierTitle) {
    watchCovers()
    void stamp.value
    const look = peekLook(title.id)
    return {
      title:
        peekRussianName(title.id) ??
        (title.title === `#${title.id}` ? (look?.romaji ?? look?.english) : null) ??
        title.title,
      cover: look?.cover ?? title.cover,
    }
  }

  function allowed(title: TierTitle): boolean {
    void stamp.value
    const look = peekLook(title.id)
    return adultAllowed(
      title.isAdult || look?.isAdult || getEntry(title.id)?.isAdult,
      title.tags ?? (title.regulated || look?.regulated === true),
    )
  }

  const placedIds = computed(() =>
    placedTierItemIds(list.value?.kind === 'character' ? undefined : list.value),
  )
  const visible = computed(() => {
    void stamp.value
    const titles =
      source.value === 'mine'
        ? (term.value ? ownMatches.value : own.value).map(fromEntry)
        : found.value.map(fromBrief)
    return titles.filter((title) => !placedIds.value.has(title.id) && allowed(title))
  })
  const shelf = computed(() => visible.value.slice(0, limit.value))
  const busy = computed(() => searching.value || (source.value === 'mine' && collectionBusy.value))
  const failed = computed(
    () => searchFailed.value || (source.value === 'mine' && collectionFailed.value),
  )
  const more = computed(
    () => visible.value.length > limit.value || (source.value === 'catalog' && hasNext.value),
  )
  const canCollect = computed(
    () => !busy.value && !collecting.value && (visible.value.length > 0 || hasNext.value),
  )

  async function search(page = 1): Promise<boolean> {
    if (timer !== undefined) clearTimeout(timer)
    timer = undefined
    const word = term.value
    if (!word) return false
    const current = ++request
    searching.value = true
    searchFailed.value = false
    try {
      if (source.value === 'mine') {
        const { entries } = await searchOwnList(word, own.value.length)
        if (current === request) ownMatches.value = entries
      } else {
        const answer = await searchCatalog(word, page)
        if (current !== request) return false
        if (!answer) throw new Error('Каталог не ответил')
        answer.items.forEach(rememberBrief)
        const byId = new Map((page > 1 ? found.value : []).map((item) => [item.mediaId, item]))
        for (const item of answer.items) byId.set(item.mediaId, item)
        found.value = [...byId.values()]
        hasNext.value = answer.hasNext
        next.value = page + 1
      }
      return current === request
    } catch (error) {
      if (current === request) searchFailed.value = true
      Logger('WARN', 'Тир-листы: поиск тайтлов не удался', error)
      return false
    } finally {
      if (current === request) searching.value = false
    }
  }

  async function collectTitles(): Promise<TierTitle[] | null> {
    if (!canCollect.value) return null
    const listId = list.value?.id
    collecting.value = true
    try {
      while (source.value === 'catalog' && hasNext.value) {
        if (!(await search(next.value)) || list.value?.id !== listId) return null
      }
      return visible.value
    } finally {
      collecting.value = false
    }
  }

  function schedule(): void {
    if (timer !== undefined) clearTimeout(timer)
    request++
    ownMatches.value = []
    found.value = []
    limit.value = SHELF_PAGE
    hasNext.value = false
    next.value = 1
    searchFailed.value = false
    const ready = term.value !== '' && (source.value === 'mine' || isSearchable(term.value))
    searching.value = ready
    if (ready)
      timer = setTimeout(() => {
        void search()
      }, PAUSE)
  }

  function collectionChanged(): void {
    own.value = selectEntries({}, { key: 'updated' })
    if (source.value === 'mine' && term.value) schedule()
  }

  async function loadCollection(): Promise<void> {
    collectionBusy.value = true
    collectionFailed.value = false
    try {
      await initCollection()
      collectionChanged()
    } catch (error) {
      collectionFailed.value = true
      Logger('WARN', 'Тир-листы: не удалось загрузить коллекцию', error)
    } finally {
      collectionBusy.value = false
    }
  }

  function loadMore(): void {
    if (busy.value || failed.value || collecting.value) return
    if (visible.value.length > limit.value) limit.value += SHELF_PAGE
    else if (hasNext.value) {
      limit.value += SHELF_PAGE
      void search(next.value)
    }
  }

  function retry(): void {
    if (collecting.value) return
    if (source.value === 'mine' && collectionFailed.value) void loadCollection()
    else void search(next.value)
  }

  let stopCollection: (() => void) | undefined
  onMounted(() => {
    stopCollection = watchCollection(collectionChanged)
    void loadCollection()
  })
  onScopeDispose(() => {
    request++
    stopCollection?.()
    if (timer !== undefined) clearTimeout(timer)
  })

  watch([source, term], schedule, { flush: 'sync' })
  watch(
    () =>
      [
        ...new Set([
          ...placedTierItems(list.value).map((item) =>
            item.kind === 'character' ? item.anime.id : item.id,
          ),
          ...shelf.value.map(({ id }) => id),
        ]),
      ]
        .sort((a, b) => a - b)
        .join(','),
    async (key, _old, onCleanup) => {
      if (!key) return
      let active = true
      onCleanup(() => {
        active = false
      })
      const ids = key.split(',').map(Number)
      const refresh = () => {
        if (active) stamp.value++
      }
      await Promise.allSettled([
        hydrateLooks(ids)
          .then(refresh)
          .then(() => (active ? warmLooks(ids).then(refresh) : undefined)),
        prefetchRussianNames(ids).then(refresh),
      ])
    },
  )

  return {
    source,
    query,
    term,
    shelf,
    busy,
    failed,
    more,
    collecting,
    canCollect,
    collectTitles,
    allowed,
    describe,
    search: () => {
      if (!collecting.value) void search()
    },
    retry,
    loadMore,
  }
}
