import { fetchMalIds } from '@/api/anilist-media'
import type { PersonRef } from '@/api/anilist-people'
import {
  getRussianPerson,
  peekRussianPerson,
  prefetchRussianPeople,
  type PersonKind,
  type RussianPerson,
} from '@/core/person-title'
import { Logger } from '@/utils/logger'

export interface PersonNameEntry {
  kind: PersonKind
  person: PersonRef
}

/** Имена из состава Шикимори, затем точечный поиск с проверкой тайтла. */
export async function translatePersonNames(
  mediaId: number,
  entries: PersonNameEntry[],
  current: () => boolean,
  apply: (entry: PersonNameEntry, name: RussianPerson) => void,
): Promise<void> {
  const unknown = entries.filter((entry) => {
    const known = peekRussianPerson(entry.kind, entry.person.personId)
    if (known && current()) apply(entry, known)
    return known === null
  })
  if (!unknown.length || !current()) return

  let malId: number | undefined
  try {
    malId = (await fetchMalIds([mediaId])).get(mediaId)
  } catch (error) {
    Logger('WARN', 'Русские имена: не удалось получить номер MAL', error)
  }
  if (!current()) return

  let remaining = unknown
  if (malId) {
    try {
      remaining = await prefetchRussianPeople(malId, unknown)
    } catch (error) {
      Logger('WARN', 'Русские имена: не удалось получить состав аниме', error)
    }
    if (!current()) return
    for (const entry of unknown) {
      const known = peekRussianPerson(entry.kind, entry.person.personId)
      if (known) apply(entry, known)
    }
  }

  for (const entry of remaining) {
    if (!current()) return
    const name = await getRussianPerson(entry.kind, entry.person, malId ? [malId] : undefined)
    if (name && current()) apply(entry, name)
  }
}
