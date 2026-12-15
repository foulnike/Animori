// Список пользователя с AniList: кто мы и что у нас в коллекции. Наружу отдаётся плоский массив записей без деления на списки сайта.

import { Logger } from '../utils/logger'
import { anilistQuery, canSignAniList } from './anilist'

/** Кто вошёл. Коллекция запрашивается по номеру пользователя, а не по пропуску. */
export interface ViewerInfo {
  id: number
  name: string
}

/** Запись списка в сыром виде. Картинок нет (их даёт склад), названия есть: без сети список читаем. */
export interface RawListEntry {
  mediaId: number
  /** Номер MAL или null: по нему тайтл ищется в датасете названий и у русских источников. */
  malId: number | null
  status: string | null
  /** Шкала 0..10 с десятыми долями: запрошена явно, независимо от настроек сайта. */
  score: number
  /** Просмотренных серий. */
  progress: number
  /** Сколько раз пересматривали или перечитывали. */
  repeat: number
  /** Дата начала в виде ГГГГ-ММ-ДД или null. Неполную дату не отдаём. */
  startedAt: string | null
  /** Дата завершения в виде ГГГГ-ММ-ДД или null. */
  completedAt: string | null
  /** Личный комментарий к записи. Пустая строка равносильна отсутствию. */
  notes: string | null
  updatedAt: number
  /** Взрослый тайтл по мнению AniList. Отбор — забота экранов, не этого слоя. */
  isAdult: boolean
  /** Название латиницей. Есть почти всегда и служит опорой показа. */
  romaji: string | null
  /** Английское название. У многих тайтлов отсутствует. */
  english: string | null
  /** Вид тайтла словом (TV, MOVIE…): его же показывает баннер карточки. */
  format: string | null
  /** Год выпуска. */
  seasonYear: number | null
  /** Всего серий; null — сервер не знает (анонс или неполный выпуск). */
  episodes: number | null
  /** Длина серии в минутах; у фильма — длина фильма. Статистика считает по ней часы. */
  duration: number | null
}

const VIEWER_QUERY = `query {
  Viewer {
    id
    name
  }
}`

/** Шкала оценки задана в запросе, иначе запись приходила бы то как 85, то как 8.5. Вид вписан
 * словом: без условия пришла бы и манга. Сведения для баннера карточки берутся здесь же — второй запрос не нужен. */
const LIST_QUERY = `query ($userId: Int, $userName: String) {
  MediaListCollection(userId: $userId, userName: $userName, type: ANIME) {
    lists {
      entries {
        mediaId
        status
        score(format: POINT_10_DECIMAL)
        progress
        repeat
        notes
        startedAt {
          year
          month
          day
        }
        completedAt {
          year
          month
          day
        }
        updatedAt
        media {
          idMal
          isAdult
          format
          seasonYear
          episodes
          duration
          title {
            romaji
            english
          }
        }
      }
    }
  }
}`

interface ViewerReply {
  Viewer?: { id?: number; name?: string } | null
}

interface ListReply {
  MediaListCollection?: {
    lists?: Array<{ entries?: unknown } | null> | null
  } | null
}

/** Число из ответа или подставка: отсутствующая оценка приходит нулём или null. */
function num(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

/** Признак взрослого: молчание сервера трактуется как «нет» — скрыть лишнее хуже, чем показать. */
function readAdult(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) return false
  return (value as Record<string, unknown>).isAdult === true
}

/** Номер MAL: сервер отвечает null, когда связи нет; такой тайтл ищется через карту соответствий. */
function readMalId(value: unknown): number | null {
  if (typeof value !== 'object' || value === null) return null

  const id = (value as Record<string, unknown>).idMal
  return typeof id === 'number' && Number.isFinite(id) && id > 0 ? id : null
}

/** Название из вложенного тайтла; пустая строка равносильна отсутствию. */
function readTitle(value: unknown, key: 'romaji' | 'english'): string | null {
  if (typeof value !== 'object' || value === null) return null

  const title = (value as Record<string, unknown>).title
  if (typeof title !== 'object' || title === null) return null

  const text = (title as Record<string, unknown>)[key]
  return typeof text === 'string' && text.length > 0 ? text : null
}

/** Две цифры с нулём впереди: месяц и день в дате пишутся ровно так. */
function pad(value: number): string {
  return value < 10 ? `0${value}` : String(value)
}

/** Нечёткая дата AniList в ГГГГ-ММ-ДД; неполная дата отбрасывается: поле правки её не примет. */
function readFuzzy(value: unknown): string | null {
  if (typeof value !== 'object' || value === null) return null

  const date = value as Record<string, unknown>
  const year = date.year
  const month = date.month
  const day = date.day

  if (typeof year !== 'number' || typeof month !== 'number' || typeof day !== 'number') return null
  if (year <= 0 || month <= 0 || day <= 0) return null

  return `${year}-${pad(month)}-${pad(day)}`
}

/** Строка или null. Пустой комментарий равносилен отсутствию комментария. */
function readText(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value : null
}

/** Положительное число или null: ноль и мусор сервера — «нет значения», а не год или длина. */
function readCount(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null
}

/** Поле вложенного media; нет media — нет поля. */
function mediaField(media: unknown, key: string): unknown {
  if (typeof media !== 'object' || media === null) return undefined
  return (media as Record<string, unknown>)[key]
}

/** Годна ли запись списка: без номера тайтла её ни показать, ни слить с правкой. */
function toEntry(value: unknown): RawListEntry | null {
  if (typeof value !== 'object' || value === null) return null

  const raw = value as Record<string, unknown>
  const mediaId = raw.mediaId
  if (typeof mediaId !== 'number' || !Number.isFinite(mediaId)) return null

  return {
    mediaId,
    malId: readMalId(raw.media),
    status: typeof raw.status === 'string' ? raw.status : null,
    score: num(raw.score, 0),
    progress: num(raw.progress, 0),
    repeat: num(raw.repeat, 0),
    startedAt: readFuzzy(raw.startedAt),
    completedAt: readFuzzy(raw.completedAt),
    notes: readText(raw.notes),
    updatedAt: num(raw.updatedAt, 0) * 1000,
    isAdult: readAdult(raw.media),
    romaji: readTitle(raw.media, 'romaji'),
    english: readTitle(raw.media, 'english'),
    format: readText(mediaField(raw.media, 'format')),
    seasonYear: readCount(mediaField(raw.media, 'seasonYear')),
    episodes: readCount(mediaField(raw.media, 'episodes')),
    duration: readCount(mediaField(raw.media, 'duration')),
  }
}

/**
 * Кто сейчас вошёл; без входа приложение работает, просто без своего списка. Без подписи сеть не тревожится вовсе; пропуск лежит в Rust, разметка его не видит.
 */
export async function fetchViewer(): Promise<ViewerInfo | null> {
  if (!canSignAniList()) {
    Logger('INFO', 'AniList: вход не выполнен, хозяина у сервера не спрашиваем')
    return null
  }

  const reply = await anilistQuery<ViewerReply>(VIEWER_QUERY, {}, true)
  const viewer = reply.data?.Viewer

  if (!viewer || typeof viewer.id !== 'number') {
    Logger('WARN', 'AniList: вход не выполнен или пропуск не принят')
    return null
  }

  return { id: viewer.id, name: typeof viewer.name === 'string' ? viewer.name : '' }
}

async function fetchList(
  user: { userId: number } | { userName: string },
  useAuth: boolean,
): Promise<RawListEntry[]> {
  const reply = await anilistQuery<ListReply>(LIST_QUERY, user, useAuth)
  const lists = reply.data?.MediaListCollection?.lists
  if (!Array.isArray(lists)) throw new Error('AniList не вернул список аниме.')

  const byMedia = new Map<number, RawListEntry>()
  let skipped = 0

  for (const list of lists) {
    const entries = list?.entries
    if (!Array.isArray(entries)) continue

    for (const item of entries) {
      const entry = toEntry(item)
      if (!entry) {
        skipped++
        continue
      }

      // При дубле остаётся более свежая запись, а не последняя встреченная.
      const known = byMedia.get(entry.mediaId)
      if (!known || known.updatedAt <= entry.updatedAt) byMedia.set(entry.mediaId, entry)
    }
  }

  if (skipped > 0) Logger('WARN', `Список AniList: пропущено битых записей ${skipped}`)
  Logger('API', `Список AniList (аниме): записей ${byMedia.size}`)

  return Array.from(byMedia.values())
}

/** Тайтл может лежать в нескольких подборках — для импорта берём одну запись на тайтл. */
export function fetchUserList(userId: number): Promise<RawListEntry[]> {
  return fetchList({ userId }, true)
}

export async function fetchPublicUserList(nick: string): Promise<RawListEntry[]> {
  const userName = nick.trim()
  if (!userName) throw new Error('Для импорта нужен ник AniList.')
  return fetchList({ userName }, false)
}
