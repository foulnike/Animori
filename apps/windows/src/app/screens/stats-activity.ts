import type { ActivityEvent } from '@/core/activity'
import type { SnapshotEntry } from '@/core/snapshot'

import { dateParts } from './stats-count'

export type ActivityMetric = 'completed' | 'started' | 'episodes'

export interface ActivityMonth {
  year: number
  month: number
  completed: number
  started: number
  episodes: number
}

export function monthlyActivity(
  entries: readonly SnapshotEntry[],
  events: readonly ActivityEvent[],
): ActivityMonth[] {
  const months = new Map<number, ActivityMonth>()
  const included = new Set(entries.map((entry) => entry.mediaId))

  function bucket(year: number, month: number) {
    const key = year * 12 + month - 1
    const value = months.get(key) ?? { year, month, completed: 0, started: 0, episodes: 0 }
    months.set(key, value)
    return value
  }

  for (const entry of entries) {
    const started = dateParts(entry.startedAt)
    const completed = dateParts(entry.completedAt)
    if (started) bucket(started.year, started.month).started += 1
    if (completed) bucket(completed.year, completed.month).completed += 1
  }

  for (const event of events) {
    if (event.kind !== 'progress' || event.from === undefined || !included.has(event.mediaId))
      continue
    const increase = event.episode - event.from
    if (increase <= 0) continue
    const date = new Date(event.day)
    if (Number.isFinite(date.getTime())) {
      bucket(date.getFullYear(), date.getMonth() + 1).episodes += increase
    }
  }

  return [...months.values()].sort((a, b) => a.year - b.year || a.month - b.month)
}
