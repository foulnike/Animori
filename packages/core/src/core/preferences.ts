import type { TasteInfo } from '../api/anilist-catalog'
import type { MediaBrief } from '../api/anilist-media'
import type { SnapshotEntry } from './snapshot'

type Signal = Pick<
  SnapshotEntry,
  'mediaId' | 'status' | 'score10' | 'repeat' | 'updatedAt' | 'progress'
>
function importance(e: Signal) {
  if (e.status === 'DROPPED') return -1
  if (e.score10 > 0 && e.score10 <= 5) return -0.8
  if (e.score10 > 0 && e.score10 < 7) return 0
  const bonus = Math.min(e.repeat || 0, 2) * 0.45
  if (e.score10 >= 7) return 0.6 + (e.score10 - 7) * 0.55 + bonus
  if (e.status === 'REPEATING' || bonus) return 1 + bonus
  if (e.status === 'COMPLETED') return 0.5
  if (e.status === 'CURRENT' && e.progress > 0) return 0.35
  return 0
}

// Один запрос AniList. Оставляем место и недавним просмотрам, и отрицательным сигналам.
export function sampleTaste(entries: Signal[]) {
  const recent = entries
    .filter((e) => importance(e) !== 0)
    .sort((a, b) => b.updatedAt - a.updatedAt || a.mediaId - b.mediaId)
  const good = recent.filter((e) => importance(e) > 0)
  const negatives = recent.filter((e) => importance(e) < 0).slice(0, 8)
  const top = good.slice().sort((a, b) => importance(b) - importance(a))
  return [...new Set([...top.slice(0, 30), ...negatives, ...good.slice(0, 12), ...top])].slice(
    0,
    50,
  )
}

const generic =
  /^(Male Protagonist|Female Protagonist|Primarily .* Cast|Shounen|Shoujo|Seinen|Josei|Ensemble Cast)$/
function strongTags(t: TasteInfo) {
  return (t.tags ?? [])
    .filter((x) => x.rank >= 60 && !generic.test(x.name))
    .sort((a, b) => b.rank - a.rank)
    .slice(0, 12)
}
function best(weights: Map<string, number>) {
  return [...weights].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1])
}

// Общий узел вне текущей страницы тоже связывает две части франшизы.
export function families(
  items: Iterable<Pick<MediaBrief, 'mediaId' | 'franchiseIds' | 'franchiseKey'>>,
) {
  const links = new Map<number, number>()
  function root(id: number): number {
    const next = links.get(id)
    if (next === undefined || next === id) return id
    const key = root(next)
    links.set(id, key)
    return key
  }
  for (const item of items) {
    for (const id of [...(item.franchiseIds ?? []), item.franchiseKey]) {
      if (!id) continue
      const a = root(item.mediaId),
        b = root(id)
      if (a !== b) links.set(Math.max(a, b), Math.min(a, b))
    }
  }
  return root
}

export function buildTaste(sample: Signal[], info: Map<number, TasteInfo>) {
  const genres = new Map<string, number>(),
    tags = new Map<string, number>()
  const family = families(
    sample.map((e) => ({ mediaId: e.mediaId, franchiseIds: info.get(e.mediaId)?.franchiseIds })),
  )
  const used = new Set<number>()
  const seeds: { id: number; weight: number }[] = []
  const ordered = sample.slice().sort((a, b) => importance(b) - importance(a))
  for (const e of ordered) {
    const t = info.get(e.mediaId)
    const key = family(e.mediaId)
    if (used.has(key)) continue
    used.add(key)
    const w = importance(e)
    if (w > 0) seeds.push({ id: e.mediaId, weight: w })
    if (!t) continue
    for (const g of t.genres ?? []) genres.set(g, (genres.get(g) ?? 0) + w)
    for (const tag of strongTags(t))
      tags.set(tag.name, (tags.get(tag.name) ?? 0) + w * (tag.rank / 100) ** 2)
  }
  const favorite = best(genres),
    motifs = best(tags)
  const genreScale = Math.max(1, favorite[0]?.[1] ?? 0),
    tagScale = Math.max(1, motifs[0]?.[1] ?? 0)
  function affinity(t: TasteInfo) {
    const g = (t.genres ?? []).map((name) => (genres.get(name) ?? 0) / genreScale)
    const m = strongTags(t).map((tag) => (((tags.get(tag.name) ?? 0) / tagScale) * tag.rank) / 100)
    // Большое число меток у популярного аниме не должно само по себе давать преимущество.
    function sum(values: number[], limit: number) {
      return values
        .sort((a, b) => Math.abs(b) - Math.abs(a))
        .slice(0, limit)
        .reduce((a, b) => a + b, 0)
    }
    return 2 * sum(g, 2) + 3 * sum(m, 3)
  }
  function score(
    t: TasteInfo & Partial<Pick<MediaBrief, 'format' | 'duration'>>,
    completed: (id: number) => boolean,
  ) {
    const rating =
      t.averageScore == null ? -1 : Math.max(-5, Math.min(3, (t.averageScore - 75) / 5))
    const short = t.format === 'MOVIE' && t.duration && t.duration < 40 ? 4 : 0
    const continuation = t.prerequisiteIds?.some((id) => !completed(id)) ? 14 : 0
    return affinity(t) + rating - short - continuation
  }
  return {
    genres: favorite.slice(0, 3).map(([name]) => name),
    tags: motifs.slice(0, 3).map(([name]) => name),
    seeds,
    affinity,
    score,
  }
}
export type Taste = ReturnType<typeof buildTaste>
