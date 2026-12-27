import type { EntryLook } from '@/core/collection'
import { peekLook } from '@/core/media-looks'

export interface HomeEntry {
  mediaId: number
  title: string
  adult?: boolean
  look?: EntryLook
}

/** Студии и рейтинг загружают собственные страницы вне основной ленты. */
export function homeEntryLook(row: HomeEntry, brief?: EntryLook): EntryLook {
  const look = peekLook(row.mediaId)
  const source = row.look ?? brief
  return {
    romaji: source?.romaji ?? look?.romaji ?? row.title,
    english: source?.english ?? look?.english ?? null,
    isAdult: source?.isAdult ?? look?.isAdult ?? row.adult ?? false,
    format: look?.format ?? source?.format ?? null,
    seasonYear: look?.seasonYear ?? source?.seasonYear ?? null,
    episodes: look?.episodes ?? source?.episodes ?? null,
    airingEpisode: look?.airingEpisode ?? source?.airingEpisode ?? null,
    duration: look?.duration ?? source?.duration ?? null,
  }
}
