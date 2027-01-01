// Проверки витрины рекомендаций (`core/recs`): полка обязана оставаться заполненной после отметок
// «не интересно», а очистка памяти обязана эти отметки снимать.

import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { CatalogPick, TasteInfo } from '@/api/anilist-catalog'
import type { MediaBrief } from '@/api/anilist-media'

import { type MockBridgeHandle } from './mocks/bridge-module'

/** Страницы каталога, которые отдаст подменённый слой api: вид → страницы. */
const pages: Record<string, MediaBrief[][]> = {}

/** Сколько страниц отдано: по нему видно, что полка полезла вглубь. */
const asked: string[] = []

function brief(mediaId: number): MediaBrief {
  return {
    mediaId,
    malId: null,
    type: 'ANIME',
    format: null,
    status: null,
    episodes: null,
    chapters: null,
    duration: null,
    seasonYear: null,
    averageScore: null,
    isAdult: false,
    romaji: null,
    english: null,
    native: null,
    cover: null,
    color: null,
    airingEpisode: null,
    airingAt: null,
    ownEntry: null,
  }
}

/** Страница плиток с номерами подряд. */
function row(from: number, count: number): MediaBrief[] {
  return Array.from({ length: count }, (_, at) => brief(from + at))
}

/** Отдаёт страницу вида по номеру. Нет такой — пусто. */
function pageOf(kind: string, page: number): { items: MediaBrief[]; hasNext: boolean } {
  const shelf = pages[kind] ?? []
  const items = shelf[page - 1] ?? []
  asked.push(`${kind}:${page}`)
  return { items, hasNext: page < shelf.length }
}

const features = new Map<number,TasteInfo>()
const recommendations = new Map<number,{brief:MediaBrief;rating:number}[]>()
vi.mock('@/api/anilist-catalog', () => ({
  fetchTasteMap: async () => features,
  pickIsSet:(p:CatalogPick)=>!!p.genres.length,
  emptyPick:()=>({genres:[],tags:[],formats:[],yearFrom:null,yearTo:null,sort:'score'}),
  fetchRecsFor: async (id:number) => recommendations.get(id) ?? [],
  readHomeShelf: async()=>null,
  fetchTags: async () => [],
  fetchFeed: async (_pick: unknown, page: number) => pageOf('feed', page),
  fetchShelf: async (kind: string, _genres?: string[], page = 1) => pageOf(kind, page),
  fetchShelfPack: async () => ({
    airing: pageOf('airing', 1),
    trending: pageOf('trending', 1),
    top: pageOf('top', 1),
  }),
}))

type Recs = typeof import('../src/core/recs')
type Mocks = typeof import('./mocks/bridge-module')

let recs: Recs
let bridge: MockBridgeHandle

beforeEach(async () => {
  vi.resetModules()

  // Мост поднимается первым: ядро берёт тот же экземпляр модуля, и ручка
  // достаётся из него же. Иначе проверка смотрела бы в другую копию.
  const mocks: Mocks = await import('./mocks/bridge-module')
  mocks.resetMockBridge()
  bridge = mocks.installMockBridge()

  for (const key of Object.keys(pages)) delete pages[key]
  asked.length = 0
  features.clear()
  recommendations.clear()

  recs = await import('../src/core/recs')
})

it('в подборе исключает только выбранные закладки, в рекомендациях — весь список', async () => {
  const collection = await import('../src/core/collection')
  const entry = vi.spyOn(collection, 'getEntry').mockImplementation((mediaId) =>
    mediaId <= 2 || mediaId === 4
      ? ({ mediaId } as NonNullable<ReturnType<typeof collection.getEntry>>)
      : undefined,
  )
  try {
    pages.feed = [row(1, 3), row(4, 3)]
    const catalog: CatalogPick = {
      genres: [], tags: [], formats: [], yearFrom: null, yearTo: null, sort: 'score',
    }
    const selected = recs.newFeed(catalog, { includeListed: true })
    const excluded = new Set([1, 4])
    const first = await recs.feedMore(selected, 1, excluded)
    expect(first.map((item) => item.mediaId)).toEqual([2])
    const more = await recs.feedMore(selected, 3, excluded)
    expect(more.map((item) => item.mediaId)).toEqual([3, 5, 6])

    const changed = recs.newFeed(catalog, { includeListed: true })
    const hits = await recs.feedMore(changed, 2, new Set([2, 4]))
    expect(hits.map((item) => item.mediaId)).toEqual([1, 3])
    const recommendations = await recs.feedMore(recs.newFeed(catalog), 2)
    expect(recommendations.map((item) => item.mediaId)).toEqual([3, 5])
  } finally {
    entry.mockRestore()
  }
})

describe('полка витрины', () => {
  it('распределяет повтор между полками и оставляет одну часть франшизы на полку', async () => {
    const a = { ...brief(1), franchiseKey: 10 }
    const b = { ...brief(2), franchiseKey: 10 }
    const c = { ...brief(3), franchiseKey: 11 }
    const distributed = recs.distributeShelves(
      ['taste', 'top'],
      new Map([
        ['taste', [a, b, c]],
        ['top', [a, b, { ...brief(4), franchiseKey: 12 }]],
      ]),
      3,
    )

    expect(distributed.get('taste')?.map((item) => item.mediaId)).toEqual([1, 3])
    expect(distributed.get('top')?.map((item) => item.mediaId)).toEqual([2, 4])
  })

  it('не пропускает последнюю часть связной цепочки франшизы', () => {
    const first = { ...brief(10), franchiseIds: [10, 11], franchiseKey: 10 }
    const middle = { ...brief(11), franchiseIds: [11, 10, 12], franchiseKey: 10 }
    const last = { ...brief(12), franchiseIds: [12, 11], franchiseKey: 11 }

    const distributed = recs.distributeShelves(['top'], new Map([['top', [first, middle, last]]]), 3)

    expect(distributed.get('top')?.map((item) => item.mediaId)).toEqual([10])
  })

  it('добирает плитки из запаса страницы, не ходят в сеть', async () => {
    pages.top = [row(1, 30)]

    const first = await recs.shelfFill('top', 14)
    expect(first.map((item) => item.mediaId)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14,
    ])

    // Отмечено четырнадцать из тридцати: запас закрывает добор сам.
    for (const item of first) await recs.hideRec(item.mediaId)

    const second = await recs.shelfFill('top', 14)
    expect(second.map((item) => item.mediaId)).toEqual([
      15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28,
    ])
    // Вторая страница не спросилась: тридцати хватило на две дюжины отметок.
    expect(asked.filter((key) => !key.endsWith(':1'))).toEqual([])
  })

  it('берёт следующую страницу, когда запас кончился', async () => {
    pages.trending = [row(1, 4), row(5, 4)]

    const first = await recs.shelfFill('trending', 3)
    expect(first.map((item) => item.mediaId)).toEqual([1, 2, 3])

    // Из четырёх отмечены все: без второй страницы полка опустела бы.
    for (const id of [1, 2, 3, 4]) await recs.hideRec(id)

    const second = await recs.shelfFill('trending', 3)
    expect(second.map((item) => item.mediaId)).toEqual([5, 6, 7])
    expect(asked).toContain('trending:2')
  })

  it('отдаёт что осталось, когда выборка исчерпана', async () => {
    pages.airing = [row(1, 2)]

    const got = await recs.shelfFill('airing', 3)
    expect(got.map((item) => item.mediaId)).toEqual([1, 2])
  })
})

describe('метка «не интересно»', () => {
  it('очистка памяти возвращает отмеченное на полку', async () => {
    pages.top = [row(1, 3)]

    const before = await recs.shelfFill('top', 3)
    expect(before.map((item) => item.mediaId)).toEqual([1, 2, 3])

    await recs.hideRec(1)
    await recs.hideRec(2)

    const hidden = await recs.shelfFill('top', 3)
    expect(hidden.map((item) => item.mediaId)).toEqual([3])

    await recs.clearHidden()

    const cleared = await recs.shelfFill('top', 3)
    expect(cleared.map((item) => item.mediaId)).toEqual([1, 2, 3])
  })

  it('очистка памяти пишет пустой список в хранилище', async () => {
    await recs.hideRec(11)
    await recs.clearHidden()

    // Пустой список, а не отсутствие записи: иначе после перезапуска
    // прежние отметки поднялись бы снова.
    const written = bridge.calls.storageSet.filter((call) => call.key === 'am_recs_hidden')
    expect(written[written.length - 1]?.value).toEqual([])

    await expect(bridge.bridge.storage.get<number[]>('am_recs_hidden', [])).resolves.toEqual([])
  })
})

it('уточняет рекомендации и планы по сильным тегам, обновляет профиль после смены оценок', async()=>{
 const collection=await import('../src/core/collection-view')
 const rated=(mediaId:number,score10:number)=>({mediaId,score10,status:'COMPLETED',repeat:0,progress:12,updatedAt:mediaId})
 const entries=[rated(1,10),rated(2,4)]
 const spy=vi.spyOn(collection,'selectEntries').mockReturnValue(entries as ReturnType<typeof collection.selectEntries>)
 try{
 const space={...brief(11),averageScore:80,genres:['Sci-Fi'],tags:[{name:'Space',rank:95}]}
 const sport={...brief(12),averageScore:80,genres:['Sports'],tags:[{name:'Football',rank:90}]}
 features.set(1,space); features.set(2,sport)
 features.set(11,space);features.set(12,sport)
 pages.genre=[[sport,space]]
 pages.feed=[[{...space,mediaId:13,prerequisiteIds:[99],averageScore:95}]]
 expect((await recs.shelfFill('taste',3)).map(t=>t.mediaId)).toEqual([11,12,13])
 expect(await recs.planOrder([12,11])).toEqual([11,12])
 const pick={genres:[],tags:[],formats:[],yearFrom:null,yearTo:null,sort:'score'} as CatalogPick
 expect((await recs.feedMore(recs.newFeed(pick),5,new Set([11]))).map(t=>t.mediaId)).toEqual([12])
 entries[0]!.score10=3
 entries[1]!.score10=10
 expect((await recs.shelfFill('taste',1))[0]?.mediaId).toBe(12)
 }finally{spy.mockRestore()}
})

it('суммирует советы разных любимых, исключает отрицательные голоса и повторные сезоны', async()=>{
 const collection=await import('../src/core/collection-view')
 const spy=vi.spyOn(collection,'selectEntries').mockReturnValue([1,2,3].map(mediaId=>({mediaId,score10:10,status:'COMPLETED'})) as ReturnType<typeof collection.selectEntries>)
 try{
 features.set(1,{...brief(1),franchiseIds:[1,2]})
 features.set(2,{...brief(2),franchiseIds:[2,1]})
 features.set(3,brief(3))
 recommendations.set(1,[{brief:brief(10),rating:30},{brief:brief(11),rating:500},{brief:brief(12),rating:-2}])
 recommendations.set(2,[{brief:brief(20),rating:100}])
 recommendations.set(3,[{brief:brief(10),rating:30}])
 expect((await recs.shelfFill('motif',5)).map(t=>t.mediaId)).toEqual([10,11])
 }finally{spy.mockRestore()}
})

it('сначала выдаёт видимые тайтлы, отменяет резерв после ухода',async()=>{
 pages.top=[[brief(1),brief(2)],[brief(3),brief(4)]]
 let active=true
 const shown:number[][]=[]
 await recs.homeShelf('top',2,4,()=>active,rows=>{
   shown.push(rows.map(row=>row.mediaId))
   active=false
 })
 expect(shown).toEqual([[1,2]])
 expect(asked).not.toContain('top:2')
})

it('снимок главной заново исключает скрытые, добавленные в список и 18+', async () => {
  const db = await import('../src/core/db')
  const collection = await import('../src/core/collection')
  const { settings } = await import('../src/core/settings')
  const old = { showAdult: settings.showAdult, adultMode: settings.adultMode }
  const read = vi.spyOn(db, 'dbGet').mockResolvedValue({
    ts: Date.now(),
    data: {
      owner: null, signature: '',
      rows: [brief(1), brief(2), { ...brief(3), isAdult: true }, brief(4)],
    },
  })
  const entry = vi.spyOn(collection, 'getEntry').mockImplementation((id) =>
    id === 2 ? ({ mediaId: id } as NonNullable<ReturnType<typeof collection.getEntry>>) : undefined,
  )
  try {
    settings.showAdult = false
    settings.adultMode = 'full'
    await recs.hideRec(1)
    const shown: number[][] = []
    await recs.homeShelf('top', 2, 4, () => true, (rows) => {
      shown.push(rows.map((row) => row.mediaId))
    })
    expect(shown).toEqual([[4]])
  } finally {
    Object.assign(settings, old)
    entry.mockRestore()
    read.mockRestore()
  }
})
