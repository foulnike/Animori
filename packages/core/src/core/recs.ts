// Рекомендации главной: профиль вкуса, советы «по мотивам», лента подбора и список «не интересует».
// Снимки и запас в памяти проходят отбор заново при каждой выдаче.

import { Bridge } from '@/bridge'
import type { MediaBrief } from '../api/anilist-media'
import {
  fetchFeed,
  fetchTasteMap,
  emptyPick,
  pickIsSet,
  fetchRecsFor,
  fetchShelf,
  fetchShelfPack,
  readHomeShelf,
  fetchTags,
  type BriefPage,
  type CatalogPick,
  type CatalogTag,
  type PackKind,
  type ShelfPack,
} from '../api/anilist-catalog'
import { Logger } from '../utils/logger'
import { adultAllowed, adultMode, keepAllowed } from './adult'
import { buildTaste, families, sampleTaste, type Taste } from './preferences'
import { dbGet, dbSet } from './db'
import type { MediaCacheRecord } from './types'
import { currentUserId, getEntry } from './collection'
import { selectEntries } from './collection-view'

const SEED_COUNT = 2

/** Сколько страниц берётся за один «Показать ещё». Потолок обязателен:
    узкий отбор вроде «меха до 1990» иначе уведёт в десятки запросов подряд. */
const FEED_TRIES = 3

/** Сколько страниц добирает полка за одну просьбу о наполнении. Запас страницы закрывает отметки
 * «не интересно» без сети, так что второй заход нужен лишь когда подчистили и его. */
const SHELF_TRIES = 6

/** Сколько кругов семян «по мотивам» опрашивается, прежде чем полка
    признаёт советы исчерпанными: каждый круг — новая пара любимых. */
const SEED_ROUNDS = 4

/** Ключ хранилища скрытого. Пользовательские данные, а не настройка. */
const HIDE_KEY = 'am_recs_hidden'

/** Потолок списка скрытого: без него годы «не интересует» раздуют запись. */
const HIDE_LIMIT = 500

/** Скрытые номера. Пустота до подъёма значит «ещё не читали». */
let hidden: Set<number> | null = null

let profile: { key: string; pending: Promise<Taste> } | undefined

/** Общее обещание пачки полок: три полки ждут один и тот же ответ. */
let packRun: Promise<ShelfPack> | null = null

/** Справочник тэгов запуска: меню отбора открывают много раз за сеанс. */
let tagsRun: Promise<CatalogTag[]> | null = null

/** Полки витрины: по имени экран просит наполнение, а не ходит в сеть сам. */
export type ShelfName = 'taste' | 'motif' | 'airing' | 'trending' | 'top'

/**
 * Запас полки: сырые плитки взятых страниц; отбор показа — на выдаче, поэтому запас не устаревает.
 */
interface Stock {
  bonus?: Map<number, number>
  raw: MediaBrief[]
  /** Сколько страниц выборки уже взято. */
  page: number
  /** Каталог кончился: добирать нечего. */
  over: boolean
  /** Страница выборки по номеру. Номер идёт от единицы и растёт подряд. */
  more: (page: number, needed: () => boolean) => Promise<BriefPage>
}

/** Запасы полок этого запуска: одна полка — один запас на весь сеанс. */
const stocks = new Map<ShelfName, Stock>()

/** Поднимает список скрытого из хранилища один раз за запуск. */
async function loadHidden(): Promise<Set<number>> {
  if (hidden !== null) return hidden

  try {
    const stored = await Bridge.storage.get<number[]>(HIDE_KEY, [])
    hidden = new Set(Array.isArray(stored) ? stored.filter((id) => Number.isFinite(id)) : [])
  } catch (e) {
    // Без списка скрытого витрина работает: просто покажет всё.
    Logger('WARN', 'Рекомендации: скрытое не поднялось', e)
    hidden = new Set()
  }

  return hidden
}

/** Прячет аниме из рекомендаций насовсем. Запись идёт вдогонку за памятью. */
export async function hideRec(mediaId: number): Promise<void> {
  const known = await loadHidden()
  known.add(mediaId)

  // Старые вытесняются: древнее «не интересует» давно неактуально.
  const list = Array.from(known).slice(-HIDE_LIMIT)
  hidden = new Set(list)

  try {
    await Bridge.storage.set(HIDE_KEY, list)
  } catch (e) {
    Logger('WARN', 'Рекомендации: скрытое не записалось', e)
  }
}

/** Снимает метку «не интересно» со всех: отметка лежит в хранилище настроек, своей очисткой не снять. */
export async function clearHidden(): Promise<void> {
  hidden = new Set()

  try {
    await Bridge.storage.set(HIDE_KEY, [])
  } catch (e) {
    Logger('WARN', 'Рекомендации: скрытое не снялось', e)
  }
}

function completed(id: number) {
  const entry = getEntry(id)
  return entry?.status === 'COMPLETED' || entry?.status === 'REPEATING'
}

export function recommendationKey() {
  return (
    adultMode() +
    JSON.stringify(
      selectEntries({ hideAdult: true }).map((e) => [
        e.mediaId,
        e.status,
        e.score10,
        e.repeat,
        e.progress > 0,
        e.updatedAt,
      ]),
    )
  )
}

// Полки, планы и лента делят один запрос. При смене списка старые страницы советов
// не смешиваются с новым профилем, а общие полки остаются в кэше.
function preferences() {
  const key = recommendationKey()
  if (profile?.key === key) return profile.pending
  stocks.delete('taste')
  stocks.delete('motif')
  const sample = sampleTaste(selectEntries({ hideAdult: true }))
  const pending = (async () => {
    if (!sample.length) return buildTaste([], new Map())
    const info = await fetchTasteMap(sample.map((e) => e.mediaId))
    if (!info.size) throw new Error('Пустой ответ AniList')
    return buildTaste(
      sample.filter((e) => {
        const t = info.get(e.mediaId)
        return !t || adultAllowed(t.isAdult, t.tags)
      }),
      info,
    )
  })().catch((e) => {
    Logger('WARN', 'Не удалось получить признаки любимых аниме', e)
    if (profile?.pending === pending) profile = undefined
    return buildTaste(sample, new Map())
  })
  profile = { key, pending }
  return pending
}

// Не исключаем записи из планов. При равной близости сохраняем порядок добавления.
export async function planOrder(ids: number[]) {
  const taste = await preferences()
  if (!taste.genres.length || ids.length < 2) return ids
  const head = ids.slice(0, 50)
  const info = await fetchTasteMap(head)
  const family = families(
    head.map((mediaId) => ({ mediaId, franchiseIds: info.get(mediaId)?.franchiseIds })),
  )
  const used = new Set<number>()
  const sorted = head
    .map((id, index) => {
      const t = info.get(id)
      return { id, points: (t ? taste.score(t, completed) : 0) - index / 20 }
    })
    .sort((a, b) => b.points - a.points)
  const first: number[] = [],
    rest: number[] = []
  for (const { id } of sorted) {
    const key = family(id)
    if (used.has(key)) rest.push(id)
    else first.push(id)
    used.add(key)
  }
  return [...first, ...rest, ...ids.slice(head.length)]
}

function ranked(items: MediaBrief[], taste: Taste, bonus?: Map<number, number>) {
  const family = families(items)
  const used = new Set<number>()
  return items
    .filter((t) => t.status !== 'NOT_YET_RELEASED')
    .map((t) => ({ t, score: taste.score(t, completed) + (bonus?.get(t.mediaId) ?? 0) }))
    .sort((a, b) => b.score - a.score)
    .flatMap(({ t }) => {
      const id = family(t.mediaId)
      if (used.has(id)) return []
      used.add(id)
      return [t]
    })
}

/** Что не показываем: своё, скрытое и взрослое при выключенном показе. */
async function visible(
  briefs: MediaBrief[],
  excluded: ReadonlySet<number> = new Set(),
  includeListed = false,
): Promise<MediaBrief[]> {
  const hiddenSet = await loadHidden()
  return keepAllowed(
    briefs.filter(
      (brief) =>
        (includeListed || getEntry(brief.mediaId) === undefined) &&
        !hiddenSet.has(brief.mediaId) &&
        !excluded.has(brief.mediaId),
    ),
    (brief) => brief.isAdult,
    (brief) => brief.tags,
  ).slice()
}

/** Пачка полок одним запросом; провал сбрасывает обещание — вторая попытка обязана уйти в сеть. */
function loadPack(): Promise<ShelfPack> {
  if (packRun !== null) return packRun

  packRun = fetchShelfPack().catch((e: unknown) => {
    Logger('WARN', 'Рекомендации: пачка полок не доехала', e)
    packRun = null
    return emptyPack()
  })

  return packRun
}

/** Пачка, в которой ни одна полка не встанет. */
function emptyPack(): ShelfPack {
  return {
    airing: { items: [], hasNext: false },
    trending: { items: [], hasNext: false },
    top: { items: [], hasNext: false },
  }
}

/** Запас полки каталога: первая страница едет общей пачкой, глубокая одна. */
function catalogStock(kind: PackKind): Stock {
  return {
    raw: [],
    page: 0,
    over: false,
    async more(page, needed) {
      if (page === 1) return (await loadPack())[kind]
      return await fetchShelf(kind, undefined, page, needed)
    },
  }
}

function tasteStock(taste: Taste): Stock {
  return {
    raw: [],
    page: 0,
    over: false,
    async more(page, needed) {
      if (!taste.genres.length) return { items: [], hasNext: false }
      const sources = [fetchShelf('genre', taste.genres, page, needed)]
      if (taste.tags.length)
        sources.push(fetchFeed({ ...emptyPick(), tags: taste.tags, sort: 'popular' }, page, needed))
      const pages = await Promise.allSettled(sources)
      const good = pages.flatMap((p) => (p.status === 'fulfilled' ? [p.value] : []))
      if (!good.length) throw new Error('Нет ответа каталога')
      return { items: good.flatMap((p) => p.items), hasNext: good.some((p) => p.hasNext) }
    },
  }
}

function motifStock(taste: Taste): Stock {
  const bonus = new Map<number, number>()
  return {
    raw: [],
    page: 0,
    over: false,
    bonus,
    async more(page, needed) {
      const seeds = taste.seeds.slice((page - 1) * SEED_COUNT, page * SEED_COUNT)
      const packs = await Promise.all(
        seeds.map(async (seed) => {
          try {
            return await fetchRecsFor(seed.id, needed)
          } catch (e) {
            if (!needed()) throw e
            Logger('WARN', 'Не удалось получить похожие аниме', e)
            return []
          }
        }),
      )
      const items: MediaBrief[] = []
      packs.forEach((pack, index) => {
        const weight = seeds[index]!.weight
        for (const { brief, rating } of pack) {
          if (rating <= 0) continue
          const prior = bonus.get(brief.mediaId) ?? 0
          // Голоса у популярных тайтлов исчисляются сотнями. Важнее несколько независимых совпадений.
          const evidence = Math.min(4, Math.log1p(rating)) * Math.min(1.5, 0.6 + weight / 3)
          bonus.set(brief.mediaId, Math.min(9, prior + evidence))
          items.push(brief)
        }
      })
      return { items, hasNext: page < SEED_ROUNDS && page * SEED_COUNT < taste.seeds.length }
    },
  }
}

function stockOf(name: ShelfName, taste?: Taste): Stock {
  const known = stocks.get(name)
  if (known !== undefined) return known

  const stock =
    name === 'motif'
      ? motifStock(taste!)
      : name === 'taste'
        ? tasteStock(taste!)
        : catalogStock(name)

  stocks.set(name, stock)
  return stock
}

/** Берёт в запас следующую страницу. false — добрать не удалось. */
const growing = new WeakMap<Stock, { active: Set<() => boolean>; task: Promise<boolean> }>()
function grow(stock: Stock, needed: () => boolean) {
  const running = growing.get(stock)
  if (running) {
    running.active.add(needed)
    return running.task
  }
  const active = new Set([needed])
  const task = growPage(stock, () => Array.from(active).some((test) => test())).finally(() =>
    growing.delete(stock),
  )
  growing.set(stock, { active, task })
  return task
}
async function growPage(stock: Stock, needed: () => boolean): Promise<boolean> {
  if (stock.over) return false

  const page = stock.page + 1

  try {
    const got = await stock.more(page, needed)
    stock.page = page
    if (!got.hasNext) stock.over = true

    const known = new Set(stock.raw.map((brief) => brief.mediaId))
    for (const brief of got.items) {
      if (known.has(brief.mediaId)) continue
      known.add(brief.mediaId)
      stock.raw.push(brief)
    }

    return got.items.length > 0 || got.hasNext
  } catch (e) {
    // Страница не засчитана: следующий добор возьмёт её же.
    Logger('WARN', 'Рекомендации: полку добрать не вышло', e)
    return false
  }
}

/**
 * Полка витрины: ровно `want` плиток, сколько бы хозяин ни отметил «не интересно» (добор — следующей страницей).
 */
export async function shelfFill(
  name: ShelfName,
  want: number,
  excluded: ReadonlySet<number> = new Set(),
  active: () => boolean = () => true,
  minimum = want,
): Promise<MediaBrief[]> {
  const pending = name === 'taste' || name === 'motif' ? preferences() : undefined
  const taste = pending ? await pending : undefined
  if (pending && profile && pending !== profile.pending) return []
  const stock = stockOf(name, taste)
  async function candidates() {
    const items = await visible(stock.raw, excluded)
    return taste ? ranked(items, taste, stock.bonus) : items
  }
  let out = await candidates()
  for (let attempt = 0; out.length < minimum && attempt < SHELF_TRIES && active(); attempt++) {
    if (!(await grow(stock, active))) break
    out = await candidates()
  }

  return out.slice(0, want)
}

// Снимок хранит только кандидатов. Статусы, возраст и скрытые тайтлы проверяем заново.
export async function homeShelf(
  name: ShelfName,
  size: number,
  reserve: number,
  active: () => boolean,
  show: (rows: MediaBrief[]) => void,
) {
  const key = 'HOME1_' + name
  const personal = name === 'taste' || name === 'motif'
  const owner = personal ? currentUserId() : null
  const signature = personal
    ? JSON.stringify(
        sampleTaste(selectEntries({ hideAdult: true })).map((e) => [
          e.mediaId,
          e.status,
          e.score10,
        ]),
      )
    : ''
  type Saved = { owner: number | null; signature: string; rows: MediaBrief[] }
  const current = () => active() && (!personal || owner === currentUserId())
  let published = false
  const started = performance.now()
  function publish(rows: MediaBrief[], source: string) {
    if (!current() || !rows.length) return
    if (!published)
      Logger('DB', 'Главная: первая выдача', {
        name,
        source,
        ms: Math.round(performance.now() - started),
      })
    published = true
    show(rows)
  }
  const restore = dbGet<MediaCacheRecord<Saved>>('mediaCache', key)
    .then(async (record) => {
      if (!record || published || !current() || !(Date.now() - record.ts < 86400000)) return
      const saved = record.data
      if (saved?.owner !== owner || saved.signature !== signature || !Array.isArray(saved.rows))
        return
      const rows = await visible(
        saved.rows.filter((row) => row && row.mediaId > 0 && typeof row.isAdult === 'boolean'),
      )
      if (!published) publish(rows, 'cache')
    })
    .catch(() => undefined)
  if (!personal && !stocks.get(name)?.raw.length) {
    void restore
      .then(async () => {
        if (published || !current()) return
        const cached = await readHomeShelf(name)
        if (!cached || published || !current()) return
        const rows = await visible(cached.items)
        if (!published) publish(rows.slice(0, reserve), 'catalog')
      })
      .catch(() => undefined)
  }
  const first = await shelfFill(name, reserve, new Set(), current, size)
  if (first.length) publish(first, 'first')
  else await restore
  if (!current() || !first.length) return
  // Резерв собирается независимо от готовности остальных полок и ленты.
  const full =
    first.length >= reserve || first.length < size
      ? Promise.resolve(first)
      : shelfFill(name, reserve, new Set(), current)
  void full
    .then(async (rows) => {
      if (!current() || !rows.length) return
      if (
        rows.length !== first.length ||
        rows.some((row, i) => row.mediaId !== first[i]?.mediaId)
      ) {
        const ids = new Set(first.map((row) => row.mediaId))
        const available = new Set(rows.map((row) => row.mediaId))
        publish(
          [
            ...first.filter((row) => available.has(row.mediaId)),
            ...rows.filter((row) => !ids.has(row.mediaId)),
          ],
          'reserve',
        )
      }
      await dbSet('mediaCache', { key, ts: Date.now(), data: { owner, signature, rows } })
    })
    .catch((e) => Logger('WARN', 'Главная: резерв не сохранён', e))
}

/** Дедупликация уже набранных полок: порядок `names` задаёт, где тайтл подходит лучше.
 *  Внутри одной полки второй тайтл той же AniList-франшизы не вытесняет первый.
 *  Набор связей расширяется и у пропущенных частей, поэтому цепочка A→B→C
 *  не позволяет C обойти ограничение, если в полке уже остался A. */
export function distributeShelves(
  names: readonly ShelfName[],
  staged: ReadonlyMap<ShelfName, readonly MediaBrief[]>,
  want: number,
): Map<ShelfName, MediaBrief[]> {
  const out = new Map<ShelfName, MediaBrief[]>()
  const claimed = new Set<number>()

  for (const name of names) {
    const rows: MediaBrief[] = []
    const franchises = new Set<number>()
    for (const brief of staged.get(name) ?? []) {
      if (rows.length >= want || claimed.has(brief.mediaId)) continue
      const relationIds = Array.from(
        new Set([
          ...(brief.franchiseIds ?? []),
          ...(brief.franchiseKey !== null && brief.franchiseKey !== undefined
            ? [brief.franchiseKey]
            : []),
        ]),
      )
      if (relationIds.some((id) => franchises.has(id))) {
        for (const id of relationIds) franchises.add(id)
        continue
      }
      for (const id of relationIds) franchises.add(id)
      rows.push(brief)
      claimed.add(brief.mediaId)
    }
    out.set(name, rows)
  }

  return out
}

/** Справочник тэгов для меню отбора; провал сбрасывает обещание — второе открытие пробует снова. */
export function tagChoices(): Promise<CatalogTag[]> {
  if (tagsRun !== null) return tagsRun

  tagsRun = fetchTags().catch((e: unknown) => {
    Logger('WARN', 'Рекомендации: справочник тэгов не доехал', e)
    tagsRun = null
    return []
  })

  return tagsRun
}

/**
 * Состояние ленты подбора: живёт у вызывающего — лент бывает несколько.
 */
export interface FeedRun {
  profileKey?: string
  /** В подборе с фильтром закладок исключаются только выбранные статусы. */
  includeListed?: boolean
  pick: CatalogPick
  page: number
  /** Каталог кончился и остаток роздан: кнопка «Показать ещё» больше не нужна. */
  done: boolean
  /** Страницы сервера исчерпаны. Отдельно от `done`: остаток ещё может лежать. */
  over: boolean
  seen: Set<number>
  /** Набранное сверх порции: следующее нажатие начинает с него, а не с сети. */
  rest: MediaBrief[]
}

/** Новая лента под отбор. Страницы ещё не брали. */
export function newFeed(pick: CatalogPick, { includeListed = false } = {}): FeedRun {
  return {
    pick,
    includeListed,
    profileKey: includeListed ? undefined : recommendationKey(),
    page: 0,
    done: false,
    over: false,
    seen: new Set(),
    rest: [],
  }
}

/**
 * Следующая порция ленты: ровно `want` плиток, лишнее ждёт в остатке; пустой ответ — не конец ленты.
 */
export async function feedMore(
  run: FeedRun,
  want: number,
  excluded: ReadonlySet<number> = new Set(),
  active: () => boolean = () => true,
): Promise<MediaBrief[]> {
  // Остаток прежнего захода идёт вперед сети: он уже отобран и проверен.
  const profile =
    run.includeListed || run.pick.sort !== 'score' || pickIsSet(run.pick)
      ? undefined
      : await preferences()
  const taste = profile?.seeds.length ? profile : undefined
  const remaining = await visible(run.rest, excluded, run.includeListed)
  const out = remaining.splice(0, want)
  run.rest = remaining

  async function append(items: MediaBrief[]) {
    const visibleItems = await visible(items, excluded, run.includeListed)
    const ordered = taste ? ranked(visibleItems, taste) : visibleItems
    for (const t of ordered) {
      if (run.seen.has(t.mediaId)) continue
      if (taste) {
        if (t.prerequisiteIds?.some((id) => !completed(id))) continue
        if (t.franchiseIds?.some((id) => run.seen.has(id) || excluded.has(id))) continue
        for (const id of t.franchiseIds ?? []) run.seen.add(id)
      }
      run.seen.add(t.mediaId)
      if (out.length < want) out.push(t)
      else run.rest.push(t)
    }
  }

  // У персональных полок остаются проверенные кандидаты за пределами видимого ряда.
  if (taste && run.page === 0 && !run.seen.size) {
    const spare = [...(stocks.get('taste')?.raw ?? []), ...(stocks.get('motif')?.raw ?? [])]
    await append(spare.filter((t) => (t.averageScore ?? 0) >= 72))
  }
  for (
    let attempt = 0;
    attempt < FEED_TRIES && active() && !run.over && out.length < want;
    attempt++
  ) {
    const page = run.page + 1
    try {
      const reply = await fetchFeed(
        taste ? { ...run.pick, sort: 'popular' } : run.pick,
        page,
        active,
      )
      await append(reply.items)
      run.page = page
      run.over = !reply.hasNext
    } catch (e) {
      Logger('WARN', `Лента подбора: страница ${page} не доехала`, e)
      break
    }
  }

  // Лента закрывается только когда кончился и каталог, и остаток.
  run.done = run.over && run.rest.length === 0
  return out
}
