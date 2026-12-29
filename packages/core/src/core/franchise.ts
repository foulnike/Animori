// Дерево франшизы: хронология с Шикимори одним запросом + маппинг MAL→AniList постранично, склад бессрочный.
// Манга из дерева отбрасывается по адресу; на один узел MAL — столько строк, сколько записей AniList.

import { readTags, type TagRankReply } from '../api/anilist-media'
import { regulatedByTags } from './adult'
import { anilistQuery } from '../api/anilist'
import { fetchShiki } from '../api/shikimori'
import { dbGet, dbSet } from './db'
import { Logger } from '../utils/logger'
import { startStamp } from './media-parts'
import type { FranchiseCacheRecord } from './types'

/** Узел дерева франшизы с Шикимори: номер тут — номер MAL. */
interface FranchiseNode {
  id: number
  name: string
  url: string
  year: number | null
  /** Полная дата узла, unix-секунды: хронология сортируется по ней. */
  date?: number | null
  kind: string | null
}

/** Часть франшизы для полки: сопоставленная с каталогом AniList. */
export interface FranchiseWork {
  links?: { target: number; relation: string }[]
  episodes?: number | null
  mediaId: number | null
  malId: number | null
  /** Вид со стороны AniList: всегда аниме, но строка оставлена ради старых записей склада с мангой. */
  type: string | null
  /** Имя части с Шикимори: русское и общее для всех записей этого узла. */
  name: string
  /** Название записи AniList. У раздробленной части только оно и различает строки. */
  title: string | null
  /** Чем различаются записи одной части: хвост названия после общего начала; `null` — одна запись. */
  stage: string | null
  year: number | null
  /** Полная дата части, unix-секунды. */
  date: number | null
  kind: string | null
  cover: string | null
  coverLarge?: string | null
  isAdult: boolean
  /** Регулируемое по тегам: синее 18+. */
  regulated: boolean
  tags?: ReturnType<typeof readTags>
}

interface FranchiseMapEntry {
  id: number
  idMal: number | null
  type: string | null
  isAdult: boolean
  tags?: Array<TagRankReply | null> | null
  coverImage: { large: string | null; medium: string | null } | null
  /** Состояние выпуска: по нему выбирается запись, когда их несколько. */
  episodes?: number | null
  status: string | null
  startDate: { year: number | null; month: number | null; day: number | null } | null
  /** Название записи: единственное, чем различаются этапы одной части. */
  title: { romaji: string | null } | null
}

const FRANCHISE_MAP_QUERY = `
query ($ids: [Int], $type: MediaType, $page: Int!) {
  Page(page: $page, perPage: 50) {
    pageInfo { hasNextPage }
    media(idMal_in: $ids, type: $type) {
      id
      idMal
      type
      isAdult
      tags {
        name
        rank
      }
      status
      episodes
      startDate { year month day }
      title { romaji }
      coverImage { large medium }
    }
  }
}`

/** Знание этого запуска: дерево спрашивают карточка и полка одновременно. */
const memory = new Map<number, FranchiseWork[] | null>()

/** Хвост названия после общего начала: срезается, только если остаток начинается с разделителя. */
function stageTail(title: string, others: readonly string[]): string | null {
  let common = title
  for (const other of others) {
    let i = 0
    while (i < common.length && i < other.length && common[i] === other[i]) i += 1
    common = common.slice(0, i)
  }

  const cut = common.replace(/[\s\-–—:·,.]+$/, '')
  if (cut.length === 0) return null

  const rest = title.slice(cut.length)
  if (!/^[\s\-–—:·,.]/.test(rest)) return null

  const tail = rest.replace(/^[\s\-–—:·,.]+/, '').trim()
  return tail === '' ? null : tail
}

/** Незавершённые добычи по номеру тайтла. */
const pending = new Map<number, Promise<FranchiseWork[] | null>>()

/** Адреса узлов, которых у нас больше нет: читать мангу приложение не умеет. */
const FOREIGN_PATHS = ['/mangas', '/ranobe']

/** Узел чужого вида: первоисточник в дереве аниме встречается часто. */
function isForeignNode(url: string): boolean {
  return FOREIGN_PATHS.some((path) => url.startsWith(path))
}

/** Форма складской записи: склад бессрочный, без метки старые записи пережили бы правку. */
const FRANCHISE_SHAPE = 5

/** Читает дерево со склада. Записи старой формы (без метки, с мангой внутри и т.п.) — промах;
 *  проверяется каждая часть, а не первая: склад бессрочный. */
async function readCache(mediaId: number): Promise<FranchiseWork[] | null> {
  const record = await dbGet<FranchiseCacheRecord>('franchiseCache', mediaId)
  if (record?.shape !== FRANCHISE_SHAPE) return null

  const data = record.data
  if (!Array.isArray(data) || data.length === 0) return null

  for (const work of data as Array<Partial<FranchiseWork> | undefined>) {
    if (!work || typeof work.name !== 'string') return null
    if (!('cover' in work) || !('date' in work)) return null
    if (!('title' in work) || !('stage' in work)) return null
    // Записи до отбора по тегам переспрашиваются: без признака часть не спрятать.
    if (typeof work.regulated !== 'boolean') return null
    if (work.mediaId === undefined || work.mediaId === null) return null
    if (work.type === 'MANGA') return null
  }

  return data as FranchiseWork[]
}

/** Кладёт дерево на склад. Отсутствие дерева на склад не пишется. */
async function writeCache(mediaId: number, works: FranchiseWork[]): Promise<void> {
  await dbSet('franchiseCache', {
    id: mediaId,
    data: works,
    ts: Date.now(),
    shape: FRANCHISE_SHAPE,
  })
}

/** Добывает и собирает дерево: Шикимори по номеру MAL, затем один запрос маппинга (манга не ищется). */
async function load(mediaId: number, malId: number): Promise<FranchiseWork[] | null> {
  const reply = await fetchShiki<{
    nodes?: FranchiseNode[]
    links?: { source_id: number; target_id: number; relation: string }[]
  }>(`/api/animes/${malId}/franchise`)

  const nodes = Array.isArray(reply.data?.nodes) ? reply.data.nodes : []
  if (nodes.length === 0) {
    memory.set(mediaId, null)
    return null
  }

  // Манга и ранобэ из дерева убираются сразу: их незачем искать в каталоге.
  const own = nodes.filter((node) => !isForeignNode(node.url ?? ''))

  const links = new Map<number, NonNullable<FranchiseWork['links']>>()
  // source и target — позиции в массиве, а не идентификаторы MAL.
  for (const edge of Array.isArray(reply.data?.links) ? reply.data.links : []) {
    if (!edge || typeof edge.relation !== 'string') continue
    const list = links.get(edge.source_id) ?? []
    list.push({ target: edge.target_id, relation: edge.relation })
    links.set(edge.source_id, list)
  }

  const malIds = [
    ...new Set(own.flatMap((n) => (typeof n.id === 'number' && n.id > 0 ? [n.id] : []))),
  ]

  // Одному номеру MAL служба отвечает несколькими записями (раздробленная часть): отсюда список, а не Map «номер → запись».
  const mapped = new Map<number, FranchiseMapEntry[]>()
  let complete = true
  for (let page = 1; malIds.length > 0; page++) {
    const answer = await anilistQuery<{
      Page?: { pageInfo?: { hasNextPage: boolean }; media?: FranchiseMapEntry[] }
    }>(FRANCHISE_MAP_QUERY, { ids: malIds, type: 'ANIME', page })

    const entries = answer?.data?.Page?.media
    if (!entries?.length) {
      complete = false
      break
    }
    let added = false
    for (const entry of entries) {
      if (typeof entry.idMal !== 'number') continue

      const list = mapped.get(entry.idMal)
      if (list?.some((item) => item.id === entry.id)) continue
      added = true
      if (list) list.push(entry)
      else mapped.set(entry.idMal, [entry])
    }
    if (!answer?.data?.Page?.pageInfo?.hasNextPage) break
    if (!added) {
      complete = false
      break
    }
  }

  const rows: Array<{ work: FranchiseWork; stamp: number }> = []

  for (const node of own) {
    if (typeof node.id !== 'number' || node.id <= 0) continue

    const list = mapped.get(node.id)
    // Части только на Шикимори выкидываются: это клипы и реклама, которых в каталоге AniList нет.
    if (list === undefined) continue

    // Порядок записей одной части — по началу выпуска, а не по порядку ответа службы.
    const sorted = [...list].sort(
      (a, b) => startStamp(a.startDate) - startStamp(b.startDate) || a.id - b.id,
    )

    // Хвост нужен только раздробленной части: у одиночной записи различать нечего.
    const split = sorted.length > 1
    const titles = sorted.map((entry) => entry.title?.romaji ?? '').filter((title) => title !== '')

    for (const entry of sorted) {
      const title = entry.title?.romaji ?? null
      const nodeYear = typeof node.year === 'number' ? node.year : null
      const entryYear = entry.startDate?.year

      const tags = readTags(entry.tags)
      rows.push({
        work: {
          mediaId: entry.id,
          links: links.get(node.id) ?? [],
          episodes: entry.episodes ?? null,
          malId: node.id,
          type: entry.type,
          name: node.name,
          title,
          stage: split && title !== null ? stageTail(title, titles) : null,
          // Год записи точнее года узла: у раздробленной части этапы расходятся по годам.
          year: typeof entryYear === 'number' && entryYear > 0 ? entryYear : nodeYear,
          date: typeof node.date === 'number' && node.date > 0 ? node.date : null,
          kind: node.kind ?? null,
          cover: entry.coverImage?.medium ?? entry.coverImage?.large ?? null,
          coverLarge: entry.coverImage?.large ?? null,
          isAdult: entry.isAdult === true,
          regulated: entry.isAdult !== true && regulatedByTags(tags),
          ...(tags ? { tags } : {}),
        },
        stamp: startStamp(entry.startDate),
      })
    }
  }

  if (rows.length <= 1) {
    if (!complete) return null
    // Одна часть — это не франшиза, а сам тайтл: полке делать нечего.
    memory.set(mediaId, null)
    return null
  }

  // Хронология по полной дате узла, внутри узла — по началу выпуска записи.
  rows.sort(
    (a, b) =>
      (a.work.date ?? Number.MAX_SAFE_INTEGER) - (b.work.date ?? Number.MAX_SAFE_INTEGER) ||
      a.stamp - b.stamp,
  )

  const works = rows.map((row) => row.work)

  if (!complete) return works
  memory.set(mediaId, works)
  await writeCache(mediaId, works)
  return works
}

/** Хронология франшизы или `null`. Ошибки глушатся: отсутствие полки — не поломка карточки. */
export async function fetchFranchise(
  mediaId: number,
  malId: number | null,
): Promise<FranchiseWork[] | null> {
  if (malId === null) return null
  if (memory.has(mediaId)) return memory.get(mediaId) ?? null

  const inFlight = pending.get(mediaId)
  if (inFlight) return await inFlight

  const task = (async () => {
    const cached = await readCache(mediaId)
    if (cached !== null) {
      memory.set(mediaId, cached)
      return cached
    }

    return await load(mediaId, malId)
  })().catch((e) => {
    Logger('WARN', `Франшиза: дерево тайтла ${mediaId} не добылось`, e)
    return null
  })

  pending.set(mediaId, task)

  try {
    return await task
  } finally {
    pending.delete(mediaId)
  }
}
