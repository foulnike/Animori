import { anilistQuery } from '@/api/anilist'
import type { MediaBrief } from '@/api/anilist-media'
import { setupVideoSources } from '@/api/video-sources'
import { adultAllowed } from '@/core/adult'
import { getEntry } from '@/core/collection'
import { selectEntries } from '@/core/collection-view'
import { initDatasetNames } from '@/core/dataset-names'
import { indexedKodik } from '@/core/kodik-index'
import { peekRussianName } from '@/core/media-title'
import { peekPlayable, primePlayable, warmPlayable } from '@/core/playable'
import { Logger } from '@/utils/logger'
import { moods, rank, eligible, type Pair, type Answers, type Candidate } from './ranking'

interface Media {
  id: number
  idMal: number | null
  title: { romaji: string | null; english: string | null; native: string | null }
  coverImage: { extraLarge?: string | null; large: string | null }
  format: string | null
  seasonYear: number | null
  episodes: number | null
  averageScore: number | null
  status: string
  isAdult: boolean
  tags: { name: string; rank: number }[]
  genres: string[]
  duration: number | null
  relations?: { edges: Array<{ relationType: string; node: { id: number; type: string } }> }
}

const fields =
  'id idMal title{romaji english native} coverImage{extraLarge large} format duration relations{edges{relationType node{id type}}} seasonYear episodes averageScore status isAdult tags{name rank} genres'
const query = `query Tonight($ids:[Int],$genres:[String],$formats:[MediaFormat],$page:Int!){
 Page(page:$page,perPage:50){
 media(type:ANIME,id_in:$ids,genre_in:$genres,format_in:$formats,status_in:[FINISHED,RELEASING],sort:POPULARITY_DESC){
 ${fields}
 }
 }
}`
async function page(
  ids: number[] | null,
  genres: string[] | null,
  formats: string[] | null,
  page: number,
) {
  try {
    const response = await anilistQuery<{ Page: { media: Media[] } }>(query, {
      // AniList отвечает 500 на явный null в фильтрах *_in.
      ...(ids && { ids }),
      ...(genres && { genres }),
      ...(formats && { formats }),
      page,
    })
    return response.data?.Page?.media ?? []
  } catch (error) {
    Logger('WARN', 'Подбор на вечер: каталог недоступен', error)
    return []
  }
}

// Каждый канал ищет независимо. Значения для GraphQL берутся только из этих таблиц.
const worlds = [
  'Urban',
  'Magic',
  'Sci-Fi',
  'Space',
  'Historical',
  'Post-Apocalyptic',
  'Alternate Universe',
]
const plots = [
  'Romance',
  'Coming of Age',
  'Adventure',
  'Mystery',
  'Action',
  'Slice of Life',
  'Philosophy',
  'Sports',
]
const genresSet = new Set([...moods, 'Sci-Fi', 'Adventure', 'Thriller', 'Music'])
const eras = [
  'startDate_lesser:20000101',
  'startDate_greater:19991231,startDate_lesser:20100101',
  'startDate_greater:20091231,startDate_lesser:20200101',
  'startDate_greater:20191231',
  'tag:"Experimental"',
]
function filter(name: string) {
  return (genresSet.has(name) ? 'genre:' : 'tag:') + JSON.stringify(name)
}
async function channels(a: Answers, next = false) {
  const filters = new Set<string>()
  for (const i of a[1] ?? []) if (worlds[i]) filters.add(filter(worlds[i]!))
  for (const i of a[2] ?? []) if (plots[i]) filters.add(filter(plots[i]!))
  for (const i of a[5] ?? []) if (eras[i]) filters.add(eras[i]!)
  if (a[0]?.includes(8)) filters.add(filter('Coming of Age'))
  if (a[0]?.includes(6) && a[7]?.includes(7)) filters.add(filter('Thriller'))
  if (next || filters.size === 0 || (a[0]?.length ?? 0) > 1)
    for (const i of a[0] ?? []) if (moods[i]) filters.add(filter(moods[i]!))
  if (!filters.size) return []
  const length = [
    'format:MOVIE',
    'episodes_lesser:14,format_not:MOVIE',
    'episodes_greater:13,episodes_lesser:27,format_not:MOVIE',
    'episodes_greater:26',
  ][a[6]?.[0] ?? -1]
  const parts = [...filters].slice(0, 6).map((f, i) => {
    const constraint = length && (!next || a[6]?.includes(0)) ? ',' + length : ''
    return (
      'p' +
      i +
      ':Page(page:' +
      (next ? 2 : 1) +
      ',perPage:40){media(type:ANIME,status_in:[FINISHED,RELEASING],sort:POPULARITY_DESC,' +
      f +
      constraint +
      '){' +
      fields +
      '}}'
    )
  })
  try {
    const reply = await anilistQuery<Record<string, { media: Media[] }>>(
      'query TonightChannels{' + parts.join(' ') + '}',
      {},
    )
    return Object.values(reply.data ?? {}).flatMap((x) => x?.media ?? [])
  } catch (e) {
    Logger('WARN', 'Дополнительные подборки AniList недоступны', e)
    return []
  }
}

function convert(m: Media): Candidate {
  const titles = [peekRussianName(m.id), m.title.romaji, m.title.english, m.title.native].filter(
    (x): x is string => !!x,
  )
  const edges = (m.relations?.edges ?? []).filter((e) => e?.node?.type === 'ANIME')
  const prerequisites = edges
    .filter(
      (e) =>
        ['PREQUEL', 'PARENT'].includes(e.relationType) &&
        getEntry(e.node.id)?.status !== 'COMPLETED',
    )
    .map((e) => e.node.id)
  const weights: Record<string, number> = {}
  for (const tag of m.tags) weights[tag.name] = tag.rank >= 50 ? tag.rank / 100 : 0
  for (const name of m.genres) weights[name] = 1
  return {
    id: m.id,
    weights,
    prerequisites,
    duration: m.duration,
    related: edges
      .filter((e) =>
        [
          'PREQUEL',
          'SEQUEL',
          'PARENT',
          'SIDE_STORY',
          'ALTERNATIVE',
          'SUMMARY',
          'COMPILATION',
        ].includes(e.relationType),
      )
      .map((e) => e.node.id),
    name: titles[0] ?? 'Без названия',
    cover: m.coverImage.extraLarge || m.coverImage.large || '',
    year: m.seasonYear,
    episodes: m.episodes,
    movie: m.format === 'MOVIE',
    status: m.status,
    score: m.averageScore,
    statusInList: getEntry(m.id)?.status ?? null,
    traits: [...new Set([...m.genres, ...m.tags.map((x) => x.name)])],
    malId: m.idMal,
    titles,
  }
}
function confirmed(t: Candidate) {
  return indexedKodik(t.malId) || peekPlayable(t.id) === 'yes'
}

function valid(m: Media) {
  return (
    (m?.coverImage?.extraLarge || m?.coverImage?.large) &&
    m.title &&
    Array.isArray(m.tags) &&
    Array.isArray(m.genres) &&
    adultAllowed(m.isAdult, m.tags)
  )
}
async function verify(
  items: Candidate[],
  a: Answers,
  active: () => boolean,
  checked = new Set<number>(),
) {
  const candidates = items.filter((t) => eligible(t, a))
  await primePlayable(candidates.map((t) => t.id))
  if (!active()) return []
  if (candidates.filter(confirmed).length < 20 && checked.size < 20) {
    const ask = rank(candidates, a)
      .map((x) => x.t)
      .filter((t) => !checked.has(t.id) && !confirmed(t) && peekPlayable(t.id) === null)
      .slice(0, Math.min(12, 20 - checked.size))
    if (ask.length) {
      setupVideoSources()
      await warmPlayable(
        ask.map((t) => {
          checked.add(t.id)
          return {
            mediaId: t.id,
            malId: t.malId,
            titles: t.titles,
            year: t.year ?? undefined,
            airing: t.status === 'RELEASING',
          }
        }),
      )
    }
  }
  return candidates.filter(confirmed)
}
export async function collect(a: Answers, local: MediaBrief[], active: () => boolean) {
  const status = ['PLANNING', null, 'COMPLETED'][a[8]?.[0] ?? -1]
  const ids = status
    ? selectEntries()
        .filter((e) => e.status === status)
        .map((e) => e.mediaId)
    : []
  const genres = (a[0] ?? [])
    .map((i) => (i === 6 && a[7]?.includes(7) ? 'Thriller' : moods[i]!))
    .filter(Boolean)
  const formats = a[6]?.[0] === 0 ? ['MOVIE'] : null
  const pool = new Map<number, Candidate>()
  const checked = new Set<number>()
  let available: Candidate[] = []
  async function add(items: Media[]) {
    if (!active()) return
    for (const m of items) if (valid(m) && !pool.has(m.id)) pool.set(m.id, convert(m))
    available = await verify([...pool.values()], a, active, checked)
  }
  await initDatasetNames()
  if (!active()) return []
  const focus = genres.length ? [genres[0]!] : null
  const exactCount = () => rank(available, a).filter((x) => !x.missed && !x.continuation).length
  for (
    let start = 0;
    active() && start < Math.min(ids.length, 200) && exactCount() < 20;
    start += 50
  ) {
    await add(await page(ids.slice(start, start + 50), null, null, 1))
  }
  if (active() && (!ids.length || exactCount() < 12)) {
    await add(await page(null, focus, formats, 1))
  }
  if (
    active() &&
    (a[1]?.length || a[2]?.length || a[5]?.length || genres.length > 1 || a[0]?.includes(8))
  ) {
    await add(await channels(a))
  }
  const strongCount = () =>
    rank(available, a).filter((x) => !x.continuation && !x.missed && (x.t.score ?? 0) >= 70).length
  if (active() && (available.length < 24 || strongCount() < 16)) {
    await add(await page(null, focus, formats, 2))
  }
  if (active() && strongCount() < 12) {
    await add(await channels(a, true))
  }
  // При строгих исключениях ищем глубже по исходной теме до общего каталога.
  for (
    let n = 3;
    active() &&
    focus &&
    n <= 5 &&
    exactCount() < 12 &&
    rank(available, a).filter((x) => !x.continuation).length < 20;
    n++
  ) {
    await add(await page(null, focus, formats, n))
  }
  if (
    active() &&
    rank(available, a).filter((x) => !x.continuation).length < 12 &&
    (focus || formats)
  ) {
    await add(await page(null, null, null, 1))
  }
  // У локальных плиток нет жанров. Не ослабляем исключения при сбое сети.
  if (active() && available.length < 12 && !a[7]?.length) {
    await add(
      local
        .filter((t) => !pool.has(t.mediaId) && t.tags && t.cover)
        .map((t) => ({
          id: t.mediaId,
          idMal: t.malId,
          title: { romaji: t.romaji, english: t.english, native: t.native },
          coverImage: { large: t.cover },
          format: t.format,
          seasonYear: t.seasonYear,
          episodes: t.episodes,
          averageScore: t.averageScore,
          duration: t.duration,
          status: t.status ?? '',
          isAdult: t.isAdult,
          tags: t.tags ?? [],
          genres: [],
        })),
    )
  }
  return available
}
type RecSource = {
  id: number
  recommendations: { nodes: { rating: number; mediaRecommendation: Media & { type: string } }[] }
}
export async function fromVotes(pairs: Pair[], votes: number[], a: Answers, active: () => boolean) {
  const ids = pairs.flatMap((pair, j) =>
    pair.filter((_, i) => votes[j] === i || votes[j] === 2).map((t) => t.id),
  )
  if (!ids.length) return []
  const recommendations = `query TonightVotes($ids:[Int]!){
 Page(perPage:8){media(id_in:$ids,type:ANIME){
 id recommendations(perPage:12,sort:RATING_DESC){nodes{rating mediaRecommendation{type ${fields}}}}
 }}
 }`
  try {
    const reply = await anilistQuery<{ Page: { media: RecSource[] } }>(recommendations, { ids })
    const items = new Map<number, Candidate>()
    for (const source of reply.data?.Page?.media ?? []) {
      for (const rec of source?.recommendations?.nodes ?? []) {
        const m = rec?.mediaRecommendation
        if (!m || m.type !== 'ANIME' || rec.rating <= 0 || !valid(m)) continue
        const t = items.get(m.id) ?? convert(m)
        t.recommendedBy = [...new Set([...(t.recommendedBy ?? []), source.id])]
        items.set(t.id, t)
      }
    }
    return active() ? await verify([...items.values()], a, active) : []
  } catch (e) {
    Logger('WARN', 'Не удалось дополнить подбор по постерам', e)
    return []
  }
}
