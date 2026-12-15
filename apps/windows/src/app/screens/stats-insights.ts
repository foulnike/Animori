import { peekRussianName } from '@/core/media-title'
import type { SnapshotEntry } from '@/core/snapshot'

import { dateParts } from './stats-count'
import type { StatsMetadata } from './stats-data'

export function entryTitle(entry: SnapshotEntry, names?: ReadonlyMap<number, string>): string {
  return (
    names?.get(entry.mediaId) ??
    peekRussianName(entry.mediaId) ??
    entry.romaji ??
    entry.english ??
    `#${entry.mediaId}`
  )
}

export function mean(values: readonly number[]): number | null {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null
}

export function scoreMoments(entries: readonly SnapshotEntry[]) {
  const scores = entries
    .map((entry) => entry.score10)
    .filter((value) => value > 0)
    .sort((a, b) => a - b)
  const average = mean(scores)
  const midpoint = (scores.length - 1) / 2
  const median =
    average === null
      ? null
      : ((scores[Math.floor(midpoint)] ?? 0) + (scores[Math.ceil(midpoint)] ?? 0)) / 2
  const deviation =
    average === null ? null : Math.sqrt(mean(scores.map((score) => (score - average) ** 2)) ?? 0)
  const percentile = (fraction: number) => {
    if (scores.length === 0) return null
    const index = (scores.length - 1) * fraction
    const lower = scores[Math.floor(index)]!
    const upper = scores[Math.ceil(index)]!
    return lower + (upper - lower) * (index % 1)
  }
  const completed = completedGroups(entries).flatMap((group) => group.entries)
  return {
    median,
    deviation,
    lowerQuartile: percentile(0.25),
    upperQuartile: percentile(0.75),
    ratedCompletions: completed.filter((entry) => entry.score10 > 0).length,
    completions: completed.length,
    repeats: entries.filter((entry) => entry.repeat > 0).length,
  }
}

export function completedGroups(entries: readonly SnapshotEntry[]) {
  const groups = new Map<number, SnapshotEntry[]>()
  for (const entry of entries) {
    const date = dateParts(entry.completedAt)
    if (date === null && entry.status !== 'COMPLETED' && entry.repeat <= 0) continue
    const year = date?.year ?? 0
    const group = groups.get(year) ?? []
    group.push(entry)
    groups.set(year, group)
  }
  return [...groups]
    .sort(([a], [b]) => b - a)
    .map(([year, entries]) => ({
      year,
      entries: entries.sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? '')),
    }))
}

export interface ScoreComparison {
  id: number
  title: string
  own: number
  community: number
  delta: number
}

export function compareScores(
  entries: readonly SnapshotEntry[],
  scores: ReadonlyMap<number, number>,
  names?: ReadonlyMap<number, string>,
): ScoreComparison[] {
  const pairs: ScoreComparison[] = []
  for (const entry of entries) {
    const community = scores.get(entry.mediaId)
    if (
      community === undefined ||
      !Number.isFinite(community) ||
      community <= 0 ||
      community > 10 ||
      entry.score10 <= 0
    )
      continue
    pairs.push({
      id: entry.mediaId,
      title: entryTitle(entry, names),
      own: entry.score10,
      community,
      delta: entry.score10 - community,
    })
  }
  return pairs
}

export function genreScoreComparisons(
  pairs: readonly ScoreComparison[],
  metadata: ReadonlyMap<number, StatsMetadata>,
  completedIds: ReadonlySet<number>,
) {
  const genres = new Map<string, { count: number; own: number; community: number }>()
  for (const pair of pairs) {
    if (!completedIds.has(pair.id)) continue
    for (const genre of new Set(metadata.get(pair.id)?.genres)) {
      const sum = genres.get(genre) ?? { count: 0, own: 0, community: 0 }
      sum.count += 1
      sum.own += pair.own
      sum.community += pair.community
      genres.set(genre, sum)
    }
  }
  return [...genres]
    .map(([genre, { count, own, community }]) => ({
      genre,
      count,
      own: own / count,
      community: community / count,
      delta: (own - community) / count,
    }))
    .sort((a, b) => b.count - a.count || a.genre.localeCompare(b.genre))
}

export function scoreDeltaBands(pairs: readonly ScoreComparison[]): number[] {
  const counts: [number, number, number, number, number] = [0, 0, 0, 0, 0]
  for (const { delta } of pairs) {
    const magnitude = Math.round(Math.abs(delta) * 100)
    if (magnitude < 50) counts[2] += 1
    else if (delta < 0) counts[magnitude >= 150 ? 0 : 1] += 1
    else counts[magnitude >= 150 ? 4 : 3] += 1
  }
  return counts
}

export function ranksFromMetadata(
  metadata: ReadonlyMap<number, StatsMetadata>,
  ids: readonly number[],
) {
  const genres = new Map<string, number>()
  const studios = new Map<number, { id: number; name: string; count: number }>()
  for (const id of ids) {
    const details = metadata.get(id)
    if (!details) continue
    for (const genre of new Set(details.genres)) genres.set(genre, (genres.get(genre) ?? 0) + 1)
    for (const [studioId, studio] of new Map(details.studios.map((item) => [item.id, item]))) {
      studios.set(studioId, { ...studio, count: (studios.get(studioId)?.count ?? 0) + 1 })
    }
  }
  return {
    genres: [...genres].sort(([first, a], [second, b]) => b - a || first.localeCompare(second)),
    studios: [...studios.values()].sort(
      (a, b) => b.count - a.count || a.name.localeCompare(b.name),
    ),
  }
}
