// Плитка выдачи каталога: сборка строки для MediaTile в одном месте.
// Появилась со страницей студии (3.10): поиск и она собирали одно и то же дважды.

import type { MediaBrief, ServerEntry } from '@/api/anilist-media'
import { regulatedByTags } from '@/core/adult'
import { getEntry } from '@/core/collection'
import { SOON_STATUS } from '@/core/media-looks'
import { peekRussianName } from '@/core/media-title'
import { peekPlayableMark, type PlayAsk, type PlayMark } from '@/core/playable'

import { formatWord, partsShort } from '@/app/labels'

/** Плитка выдачи. Всё готовится заранее: разметка ничего не считает. */
export interface TileRow {
  mediaId: number
  title: string
  facts: string
  cover: string | null
  color: string | null
  score: string | null
  listStatus: string | null
  own: string | null
  repeat: number
  note: string | null
  done: number
  ongoing: boolean
  soon: boolean
  /** Состояние проверки доступности для значка на постере. */
  play: PlayMark | null
  adult: boolean
  /** Регулируемое по тегам: синяя плашка; у взрослого её нет, там уже красная. */
  regulated: boolean
}

/** Оценка сервера для угла постера: у AniList она в сотнях. */
export function tileScore(averageScore: number | null): string | null {
  return averageScore === null ? null : `${averageScore}%`
}

/** Короткая подпись под названием: вид и год. Счёт частей ушёл на постер. */
function briefFacts(brief: MediaBrief): string {
  const parts: string[] = []

  const kindWord = formatWord(brief.format)
  if (kindWord !== null) parts.push(kindWord)
  if (brief.seasonYear !== null) parts.push(String(brief.seasonYear))

  return parts.join(' · ')
}

/** Тайтл ещё не вышел. Знак из ответа каталога, а не года: у анонсов год известен задолго до выхода. */
function notOut(brief: MediaBrief): boolean {
  return brief.status === SOON_STATUS
}

/** Счёт на постере: свой прогресс, иначе размер тайтла; у анонса молчит — «0 эп.» не то же, что «12 эп.». */
function ownText(parts: number | null, seen: number, soon: boolean): string | null {
  const short = partsShort()

  if (seen > 0) return parts === null ? `${seen} ${short}` : `${seen} / ${parts} ${short}`
  if (soon) return null
  return parts === null ? null : `${parts} ${short}`
}

/** Доля пройденного для полосы под постером. */
function donePart(parts: number | null, seen: number, status: string | null): number {
  if (status === 'COMPLETED') return 1
  if (parts === null || parts <= 0 || seen <= 0) return 0

  return Math.min(1, seen / parts)
}

export function tileProgress(
  entry: Pick<ServerEntry, 'status' | 'progress'> | null | undefined,
  parts: number | null,
  soon: boolean,
): Pick<TileRow, 'listStatus' | 'own' | 'done'> {
  const status = entry?.status ?? null
  const seen = entry?.progress ?? 0
  return {
    listStatus: status,
    own: ownText(parts, seen, soon),
    done: donePart(parts, seen, status),
  }
}

/** Название для плитки: русское, латиница, английское, номер. */
function pickTitle(brief: MediaBrief): string {
  return (
    peekRussianName(brief.mediaId) ?? brief.romaji ?? brief.english ?? `Тайтл #${brief.mediaId}`
  )
}

/** Что источникам нужно для ответа о доступности: номера и названия по убыванию пригодности. Как в плеере. */
export function toPlayAsk(brief: MediaBrief): PlayAsk {
  const titles = [brief.romaji, brief.english, brief.native, peekRussianName(brief.mediaId)]

  return {
    mediaId: brief.mediaId,
    malId: brief.malId,
    titles: titles.filter((t): t is string => typeof t === 'string' && t.trim() !== ''),
    year: brief.seasonYear ?? undefined,
  }
}

/** Выписка сервера в плитку показа. */
export function toTileRow(brief: MediaBrief): TileRow {
  const mine = getEntry(brief.mediaId)
  const soon = notOut(brief)

  return {
    mediaId: brief.mediaId,
    title: pickTitle(brief),
    facts: briefFacts(brief),
    cover: brief.cover,
    color: brief.color,
    score: tileScore(brief.averageScore),
    ...tileProgress(mine ?? brief.ownEntry, brief.episodes, soon),
    repeat: mine?.repeat ?? 0,
    note: mine?.notes ?? null,
    ongoing: brief.status === 'RELEASING',
    soon,
    // Спрашивается только память: сеть здесь задержала бы отрисовку полки целиком.
    play: peekPlayableMark(brief.mediaId),
    adult: brief.isAdult,
    regulated: !brief.isAdult && regulatedByTags(brief.tags),
  }
}
