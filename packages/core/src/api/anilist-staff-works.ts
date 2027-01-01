// Главные работы автора: постеры для полки в его карточке.

import { Logger } from '../utils/logger'
import { readTags, type TagRankReply } from './anilist-media'
import { regulatedByTags } from '../core/adult'
import { anilistQuery } from './anilist'

/** Сколько работ просить: полка листается, но бесконечной ей быть незачем. */
const WORKS_LIMIT = 14

// characterMedia не принимает type, поэтому проверяем тип тайтла и при разборе.
const STAFF_WORKS_QUERY = `query ($id: Int!, $perPage: Int!) {
  Staff(id: $id) {
    staffMedia(sort: [POPULARITY_DESC], type: ANIME, page: 1, perPage: $perPage) {
      edges {
        staffRole
        node { ...Work }
      }
    }
    characterMedia(sort: [POPULARITY_DESC], page: 1, perPage: $perPage) {
      edges {
        characters { id name { full } }
        node { ...Work }
      }
    }
  }
}
fragment Work on Media {
  id
  type
  popularity
  isAdult
  tags { name rank }
  seasonYear
  title { romaji english }
  coverImage { large medium color }
}`

/** Работа автора для полки постеров. */
export interface StaffWork {
  mediaId: number
  name: string
  roles: string[]
  voices: { id: number; name: string }[]
  year: number | null
  cover: string | null
  color: string | null
  isAdult: boolean
  /** Регулируемое по тегам: синее 18+. */
  regulated: boolean
  tags?: ReturnType<typeof readTags>
}

interface NodeReply {
  type?: string
  popularity?: number | null
  id?: number
  isAdult?: boolean | null
  tags?: Array<TagRankReply | null> | null
  seasonYear?: number | null
  title?: { romaji?: string | null; english?: string | null } | null
  coverImage?: { large?: string | null; medium?: string | null; color?: string | null } | null
}

interface WorkEdge {
  node?: NodeReply | null
  staffRole?: string | null
  characters?: Array<{ id: number; name?: { full?: string | null } | null } | null> | null
}

interface WorksReply {
  Staff?: {
    staffMedia?: { edges?: (WorkEdge | null)[] | null } | null
    characterMedia?: { edges?: (WorkEdge | null)[] | null } | null
  } | null
}

/** Строка или `null`. Пустая строка равносильна отсутствию значения. */
function textOrNull(value: string | null | undefined): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value : null
}

/** Целое положительное или `null`: чужие пустоты в нули превращать нельзя. */
function countOrNull(value: number | null | undefined): number | null {
  return typeof value === 'number' && value > 0 ? value : null
}

/** Главные работы автора по его номеру; пустой список — штатный исход. Один тайтл — одна строка: грани склеиваются. */
export async function fetchStaffWorks(personId: number): Promise<StaffWork[]> {
  if (!Number.isFinite(personId) || personId <= 0) return []

  const reply = await anilistQuery<WorksReply>(
    STAFF_WORKS_QUERY,
    { id: personId, perPage: WORKS_LIMIT },
    false,
  )

  const staff = reply.data?.Staff
  if (!staff) {
    Logger('WARN', `Работы автора ${personId}: пустой ответ`, reply.errors)
    return []
  }

  const edges = [...(staff.staffMedia?.edges ?? []), ...(staff.characterMedia?.edges ?? [])]
  edges.sort((a, b) => (b?.node?.popularity ?? 0) - (a?.node?.popularity ?? 0))
  const byMedia = new Map<number, StaffWork>()
  for (const edge of edges) {
    const node = edge?.node
    if (!node || typeof node.id !== 'number' || node.type !== 'ANIME') continue

    let work = byMedia.get(node.id)
    if (!work) {
      const tags = readTags(node.tags)
      work = {
        mediaId: node.id,
        name: textOrNull(node.title?.romaji) ?? textOrNull(node.title?.english) ?? `#${node.id}`,
        roles: [],
        voices: [],
        year: countOrNull(node.seasonYear),
        cover: textOrNull(node.coverImage?.large) ?? textOrNull(node.coverImage?.medium),
        color: textOrNull(node.coverImage?.color),
        isAdult: node.isAdult === true,
        regulated: node.isAdult !== true && regulatedByTags(tags),
        ...(tags ? { tags } : {}),
      }
      byMedia.set(node.id, work)
    }
    const role = edge.staffRole?.trim().replace(/\s+/g, ' ')
    if (role && !work.roles.includes(role)) work.roles.push(role)
    for (const character of edge.characters ?? []) {
      const name = character?.name?.full?.trim()
      if (character && name && !work.voices.some((v) => v.id === character.id)) {
        work.voices.push({ id: character.id, name })
      }
    }
  }
  return [...byMedia.values()]
}
