import { ref, shallowRef } from 'vue'

import { Bridge } from '@/bridge'
import { Logger } from '@/utils/logger'

export interface TierTitle {
  kind?: 'anime'
  id: number
  title: string
  cover: string | null
  isAdult: boolean
  regulated: boolean
  tags?: { name: string; rank: number }[] | null
}

export interface TierCharacter {
  kind: 'character'
  id: number
  title: string
  cover: string | null
  native?: string | null
  siteUrl?: string | null
  anime: TierTitle
}

export type TierItem = TierTitle | TierCharacter
export type TierListKind = 'anime' | 'character'

export interface TierRow {
  id: string
  label: string
  name: string
  tone: number
  color?: string
  titles: TierItem[]
}

export interface TierList {
  id: string
  name: string
  kind?: TierListKind
  tiers: TierRow[]
  table?: TierItem[]
}

export const TIER_TABLE = Symbol('tier-table')
export type TierDestination = string | typeof TIER_TABLE | null

interface TierListsState {
  version: 1
  activeId: string | null
  lists: TierList[]
}

const STORAGE_KEY = 'desktop.tierLists'
const EMPTY: TierListsState = { version: 1, activeId: null, lists: [] }
const START_TIERS = [
  { label: 'S', anime: 'Любимое', character: 'Обожаю' },
  { label: 'A', anime: 'Сильное', character: 'Нравятся' },
  { label: 'B', anime: 'Хорошее', character: 'Неплохие' },
  { label: 'C', anime: 'На раз', character: 'Не зацепили' },
  { label: 'D', anime: 'Не моё', character: 'Не нравятся' },
] as const

const state = shallowRef(EMPTY)
const ready = ref(false)
const loadFailed = ref(false)
const saveFailed = ref(false)
let loadTask: Promise<void> | null = null
let writes = Promise.resolve()
let revision = 0

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function validPoster(
  value: unknown,
): value is Pick<TierItem, 'id' | 'title' | 'cover'> & Record<string, unknown> {
  return (
    isRecord(value) &&
    typeof value.id === 'number' &&
    Number.isSafeInteger(value.id) &&
    value.id > 0 &&
    typeof value.title === 'string' &&
    (value.cover === null ||
      (typeof value.cover === 'string' && value.cover.startsWith('https://')))
  )
}

function validTitle(value: unknown): value is TierTitle {
  return (
    validPoster(value) &&
    (value.kind === undefined || value.kind === 'anime') &&
    typeof value.isAdult === 'boolean' &&
    typeof value.regulated === 'boolean' &&
    (value.tags == null ||
      (Array.isArray(value.tags) &&
        value.tags.every(
          (tag) => isRecord(tag) && typeof tag.name === 'string' && typeof tag.rank === 'number',
        )))
  )
}

function validItem(value: unknown, kind: TierListKind): value is TierItem {
  return kind === 'anime'
    ? validTitle(value)
    : validPoster(value) &&
        value.kind === 'character' &&
        (value.native == null || typeof value.native === 'string') &&
        (value.siteUrl == null || typeof value.siteUrl === 'string') &&
        validTitle(value.anime)
}

function validRow(value: unknown, kind: TierListKind): value is TierRow {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.label === 'string' &&
    typeof value.name === 'string' &&
    typeof value.tone === 'number' &&
    (value.color === undefined ||
      (typeof value.color === 'string' && /^#[\da-f]{6}$/i.test(value.color))) &&
    Array.isArray(value.titles) &&
    value.titles.every((item) => validItem(item, kind))
  )
}

function validList(value: unknown): value is TierList {
  if (!isRecord(value)) return false
  const kind = value.kind === undefined ? 'anime' : value.kind
  if (kind !== 'anime' && kind !== 'character') return false
  return (
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    (value.table === undefined ||
      (Array.isArray(value.table) && value.table.every((item) => validItem(item, kind)))) &&
    Array.isArray(value.tiers) &&
    value.tiers.length > 0 &&
    value.tiers.every((row) => validRow(row, kind))
  )
}

function validState(value: unknown): value is TierListsState {
  return (
    isRecord(value) &&
    value.version === 1 &&
    (value.activeId === null || typeof value.activeId === 'string') &&
    Array.isArray(value.lists) &&
    value.lists.every(validList)
  )
}

function load(): Promise<void> {
  if (ready.value) return Promise.resolve()
  loadTask ??= (async () => {
    loadFailed.value = false
    try {
      const saved = await Bridge.storage.get<unknown>(STORAGE_KEY, null)
      if (saved !== null && !validState(saved)) throw new Error('Неизвестный формат тир-листов')
      state.value = saved ?? EMPTY
      ready.value = true
    } catch (error) {
      loadFailed.value = true
      Logger('ERROR', 'Не удалось прочитать тир-листы', error)
    } finally {
      loadTask = null
    }
  })()
  return loadTask
}

function persist(snapshot = state.value): void {
  const saving = ++revision
  writes = writes.then(async () => {
    try {
      await Bridge.storage.set(STORAGE_KEY, snapshot)
      if (saving === revision) saveFailed.value = false
    } catch (error) {
      if (saving === revision) saveFailed.value = true
      Logger('ERROR', 'Не удалось сохранить тир-листы', error)
    }
  })
}

function update(next: TierListsState): void {
  if (!ready.value || next === state.value) return
  state.value = next
  persist(next)
}

function create(name: string, kind: TierListKind = 'anime'): void {
  const id = crypto.randomUUID()
  const list = {
    id,
    name,
    kind,
    tiers: START_TIERS.map((tier, tone) => ({
      id: tier.label,
      label: tier.label,
      name: tier[kind],
      tone,
      titles: [],
    })),
  }
  update({ ...state.value, activeId: id, lists: [...state.value.lists, list] })
}

function select(id: string): void {
  if (id === state.value.activeId || !state.value.lists.some((list) => list.id === id)) return
  update({ ...state.value, activeId: id })
}

function replace(list: TierList): void {
  const old = state.value.lists.findIndex(({ id }) => id === list.id)
  if (old < 0 || state.value.lists[old] === list) return
  const lists = state.value.lists.slice()
  lists[old] = list
  update({ ...state.value, lists })
}

function remove(id: string): void {
  const lists = state.value.lists.filter((list) => list.id !== id)
  if (lists.length === state.value.lists.length) return
  const activeId = state.value.activeId === id ? (lists[0]?.id ?? null) : state.value.activeId
  update({ ...state.value, activeId, lists })
}

export async function flushTierLists(): Promise<void> {
  let pending: Promise<void>
  do {
    pending = writes
    await pending
  } while (pending !== writes)
}

export function placedTierItems(list: TierList | undefined): TierItem[] {
  const tiers = list?.tiers ?? []
  const table = list?.table ?? []
  return [...tiers.flatMap(({ titles }) => titles), ...table]
}

export function placedTierItemIds(list: TierList | undefined): Set<number> {
  return new Set(placedTierItems(list).map(({ id }) => id))
}

export function appendToTierTable(list: TierList, titles: readonly TierItem[]): TierList {
  const placed = placedTierItemIds(list)
  const kind = list.kind ?? 'anime'
  const added = titles.filter((item) => {
    if ((item.kind ?? 'anime') !== kind || placed.has(item.id)) return false
    placed.add(item.id)
    return true
  })
  return added.length ? { ...list, table: [...(list.table ?? []), ...added] } : list
}

export function placeTierTitle(
  list: TierList,
  title: TierItem,
  destination: TierDestination,
  anchor?: number,
  after = false,
): TierList {
  if ((title.kind ?? 'anime') !== (list.kind ?? 'anime') || anchor === title.id) return list
  if (typeof destination === 'string' && !list.tiers.some(({ id }) => id === destination))
    return list

  function move(titles: TierItem[], insert: boolean): TierItem[] {
    const remaining = titles.filter(({ id }) => id !== title.id)
    if (!insert) return remaining.length === titles.length ? titles : remaining
    const index = remaining.findIndex(({ id }) => id === anchor)
    remaining.splice(index < 0 ? remaining.length : index + Number(after), 0, title)
    return remaining
  }

  const table = list.table ?? []
  const nextTable = move(table, destination === TIER_TABLE)
  const tiers = list.tiers.map((tier) => {
    const titles = move(tier.titles, tier.id === destination)
    return titles === tier.titles ? tier : { ...tier, titles }
  })
  if (nextTable === table && tiers.every((tier, index) => tier === list.tiers[index])) return list
  return nextTable === table ? { ...list, tiers } : { ...list, tiers, table: nextTable }
}

export function moveTier(list: TierList, id: string, anchor: string, after: boolean): TierList {
  if (id === anchor) return list
  const from = list.tiers.findIndex((tier) => tier.id === id)
  const at = list.tiers.findIndex((tier) => tier.id === anchor)
  if (from < 0 || at < 0) return list
  const to = at + Number(after) - Number(at > from)
  if (from === to) return list
  const tiers = list.tiers.slice()
  const [tier] = tiers.splice(from, 1)
  if (!tier) return list
  tiers.splice(to, 0, tier)
  return { ...list, tiers }
}

export const tierLists = {
  state,
  ready,
  loadFailed,
  saveFailed,
  load,
  persist,
  create,
  select,
  replace,
  remove,
}
