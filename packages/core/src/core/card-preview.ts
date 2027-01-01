import type { MediaCard } from '../api/anilist-media'
import { adultAllowed } from './adult'
import { datasetMalId } from './dataset-names'
import { peekLook } from './media-looks'

// Только для первого кадра. Не сохраняется как полная карточка.
export function cardPreview(mediaId: number): MediaCard | null {
  const look = peekLook(mediaId)
  const malId = datasetMalId(mediaId)
  if (
    !look?.cover ||
    !malId ||
    typeof look.isAdult !== 'boolean' ||
    !adultAllowed(look.isAdult, look.tags ?? look.regulated)
  )
    return null
  return {
    ...look,
    mediaId,
    malId,
    type: 'ANIME',
    isAdult: look.isAdult,
    tags: look.tags ?? null,
    chapters: null,
    volumes: null,
    genres: [],
    siteUrl: null,
    description: null,
    native: null,
    banner: null,
    trailer: null,
    studios: [],
    ownEntry: null,
  }
}
