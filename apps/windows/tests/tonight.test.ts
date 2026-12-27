import { createApp, h, nextTick } from 'vue'
import { it, expect, vi, beforeEach } from 'vitest'
import { reset, useTonightSession } from '../../../packages/discovery/tonight/session'
import TonightDialog from '../../../packages/discovery/tonight/TonightDialog.vue'
import { collect, fromVotes } from '../../../packages/discovery/tonight/catalog'
import { rank, makePairs } from '../../../packages/discovery/tonight/ranking'

const { query, warm } = vi.hoisted(() => ({ query: vi.fn(), warm: vi.fn() }))
vi.mock('@/api/anilist', () => ({ anilistQuery: query }))
vi.mock('@/api/video-sources', () => ({ setupVideoSources: vi.fn() }))
vi.mock('@/core/adult', () => ({ adultAllowed: (adult: boolean) => !adult }))
vi.mock('@/core/collection', () => ({ getEntry: () => undefined }))
vi.mock('@/core/collection-view', () => ({ selectEntries: () => [] }))
vi.mock('@/core/dataset-names', () => ({ initDatasetNames: vi.fn() }))
vi.mock('@/core/media-title', () => ({ peekRussianName: (id: number) => 'Аниме ' + id }))
vi.mock('@/core/kodik-index', () => ({ indexedKodik: (id: number) => id > 3 }))
vi.mock('@/core/playable', () => ({
  peekPlayable: () => null,
  primePlayable: vi.fn(),
  warmPlayable: warm,
}))

const media = Array.from({ length: 44 }, (_, i) => ({
  id: i + 1,
  idMal: i + 1,
  title: { romaji: 'Title' },
  coverImage: { extraLarge: 'high.jpg', large: 'mock.jpg' },
  status: 'FINISHED',
  format: 'TV',
  episodes: 12,
  seasonYear: 2020,
  averageScore: 80,
  isAdult: i === 3,
  tags: [],
  genres: [i === 4 ? 'Romance' : i % 2 ? 'Action' : 'Comedy'],
}))
query.mockResolvedValue({ data: { Page: { media } } })
beforeEach(() => {
  reset()
  useTonightSession(() => []).visual.value = true
})
it('ослабляет только длину и список, сохраняет ограничения и проверяет источники', async () => {
  const a = { 0: [1], 6: [0], 7: [2], 8: [0] }
  const pool = await collect(a, [], () => true)
  expect(query).toHaveBeenCalledWith(expect.any(String), {
    page: 1,
    genres: ['Comedy'],
    formats: ['MOVIE'],
  })
  expect(Object.keys(query.mock.calls[0]![1])).toHaveLength(3)
  expect(pool.length).toBe(39)
  expect(pool[0]?.cover).toBe('high.jpg')
  expect(pool.every((t) => t.id > 5)).toBe(true)
  expect(rank(pool, a)[0]?.missed).toBe(3)
  const pairs = makePairs(pool, a)
  expect(new Set(pairs.flat().map((t) => t.id)).size).toBe(8)
  expect(pairs[0]?.[0].traits).toContain('Comedy')
  expect(makePairs(pool, { 0: [4] })[0]?.[0].traits).toContain('Action')
  const examples = new Set(pairs.flat().map((t) => t.id))
  for (const vote of [0, 1, 2, 3, -1]) {
    const results = rank(pool, a, pairs, Array(4).fill(vote))
    expect(results).toHaveLength(pool.length - 8)
    expect(results.every((x) => !examples.has(x.t.id))).toBe(true)
  }
  expect(makePairs(pool.slice(0, 12), a)).toHaveLength(0)
  expect(makePairs(pool.slice(0, 15), a)).toHaveLength(1)
  const neutral = makePairs(pool, {})
  expect(rank(pool, {}, neutral, [0])[0]?.t.traits).toEqual(neutral[0]?.[0].traits)
  expect(rank(pool, {}, neutral, [1])[0]?.t.traits).toEqual(neutral[0]?.[1].traits)
})
it('учитывает рейтинг, сохраняя приоритет анкеты при близких оценках', async () => {
  const [base] = await collect({}, [], () => true)
  const action = { ...base!, traits: ['Action'], score: 60 }
  const drama = { ...base!, id: 100, traits: ['Drama'], score: 80 }
  const mood = { 0: [4] }
  expect(rank([action, drama], mood)[0]?.t).toBe(drama)
  expect(rank([{ ...action, score: 75 }, drama], mood)[0]?.t.id).toBe(action.id)
  const unrated = { ...action, score: null }
  expect(rank([unrated, { ...drama, score: 40 }], {})[0]?.t).toBe(unrated)
  expect(rank([unrated, drama], {})[0]?.t).toBe(drama)
})
it('не выдаёт неподтверждённые тайтлы при сбое источника', async () => {
  query
    .mockResolvedValueOnce({ data: { Page: { media: media.slice(0, 3) } } })
    .mockResolvedValueOnce({ data: { Page: { media: [] } } })
  expect(await collect({}, [], () => true)).toEqual([])
  expect(warm).toHaveBeenCalled()
})
function createPicker(events: { onClose?: () => void; onOpen?: (id: number) => void }) {
  return createApp({ render: () => h(TonightDialog, { local: () => [], ...events }) })
}

it.each([0, 1])('проходит анкету %i и заменяет только один постер', async (mode) => {
  const host = document.createElement('div')
  const open = vi.fn()
  function mount() {
    const app = createPicker({ onOpen: open })
    app.mount(host)
    return app
  }
  let app = mount()
  async function reopen() {
    app.unmount()
    app = mount()
    await nextTick()
  }
  async function click(selector: string, i = 0) {
    document.querySelectorAll<HTMLButtonElement>('.tonight ' + selector)[i]!.click()
    await nextTick()
  }
  try {
    if (!mode) await click('.switch')
    await click('.modes button', mode)
    await click('.options button', 1)
    await click('.nav button', 2)
    await reopen()
    await click('.nav button', 0)
    expect(document.querySelectorAll('.options button')[1]?.getAttribute('aria-pressed')).toBe(
      'true',
    )
    await click('.nav button', 2)
    for (let i = 1; i < (mode ? 9 : 3); i++) await click('.nav button', 1)
    await reopen()
    await vi.waitFor(() => expect(document.querySelector(mode ? '.duel' : '.cards')).toBeTruthy())
    const examples = new Set<string>()
    if (mode)
      for (let i = 0; i < 4; i++) {
        document
          .querySelectorAll('.duel strong')
          .forEach((el) => examples.add(el.textContent ?? ''))
        await click('.duel button')
        await reopen()
        expect(document.querySelector('.duel button')?.getAttribute('aria-pressed')).toBe('true')
        await click('.nav button', 2)
      }
    await vi.waitFor(() => expect(document.querySelector('.cards')).toBeTruthy())
    const titles = () => Array.from(document.querySelectorAll('.poster b'), (x) => x.textContent)
    const before = titles()
    expect(document.querySelector('.poster .rating')?.textContent?.trim()).toBe('80%')
    expect(before).toHaveLength(12)
    expect(before.every((t) => !examples.has(t ?? ''))).toBe(true)
    await click('.replace')
    expect(titles()[0]).not.toBe(before[0])
    expect(titles().slice(1)).toEqual(before.slice(1))
    expect(titles().every((t) => !examples.has(t ?? ''))).toBe(true)
    const saved = titles()
    const requests = query.mock.calls.length
    document.querySelector<HTMLElement>('.am-action-dialog__box')!.scrollTop = 320
    await click('.poster', 7)
    expect(open).toHaveBeenCalledOnce()
    await reopen()
    expect(titles()).toEqual(saved)
    expect(query.mock.calls.length).toBe(requests)
    expect(document.querySelector('.am-action-dialog__box')?.scrollTop).toBe(320)
    expect(document.activeElement).toBe(document.querySelectorAll('.poster')[7])
    await click('.row button', 1)
    await reopen()
    expect(document.querySelector('.modes')).toBeTruthy()
  } finally {
    app.unmount()
  }
})
it('объединяет сезоны и учитывает прогресс, исключая брошенное и просмотренное', async () => {
  const [base] = await collect({}, [], () => true)
  const first = { ...base!, id: 101, related: [102], score: 70 }
  const last = { ...base!, id: 103, related: [102], prerequisites: [102], score: 90 }
  expect(rank([last, first], {}).map((x) => x.t.id)).toEqual([101])
  expect(rank([{ ...last, prerequisites: [] }, first], {})[0]?.t.id).toBe(103)
  const watched = { ...first, statusInList: 'COMPLETED' }
  const dropped = { ...last, statusInList: 'DROPPED' }
  expect(rank([watched, dropped], {})).toEqual([])
  expect(rank([watched, dropped], { 8: [2] }).map((x) => x.t.id)).toEqual([101])
})

it('ищет по миру, сюжету и эпохе, учитывает вес тегов и длительность фильма', async () => {
  query.mockClear()
  for (let i = 0; i < 4; i++) {
    query.mockResolvedValueOnce({ data: { Page: { media: media.slice(0, 10) } } })
  }
  const a = { 0: [4], 1: [3], 2: [3], 5: [0], 6: [0] }
  const [base] = await collect(a, [], () => true)
  const channel = query.mock.calls.find(([q]) => q.includes('TonightChannels'))?.[0]
  expect(channel).toContain('tag:"Space"')
  expect(channel).toContain('genre:"Mystery"')
  expect(channel).toContain('startDate_lesser:20000101')
  expect(query.mock.calls.some(([, v]) => v.page === 3 && v.genres[0] === 'Action')).toBe(true)
  const film = { ...base!, movie: true, duration: 95, traits: ['Space'], weights: { Space: 0.91 } }
  const weak = { ...film, id: 200, weights: { Space: 0.2 } }
  const short = { ...film, id: 201, duration: 12 }
  expect(rank([weak, film], a)[0]?.t).toBe(film)
  expect(rank([short, film], a)[0]?.t).toBe(film)
})

it('запрашивает похожие аниме только по положительным голосам и проверяет ограничения', async () => {
  const pairs = makePairs(await collect({}, [], () => true), {})
  query.mockClear()
  expect(await fromVotes(pairs, [3, -1], {}, () => true)).toEqual([])
  expect(query).not.toHaveBeenCalled()
  const id = pairs[0]![1].id
  const nodes = [4, 5, 101].map((n) => ({
    rating: 10,
    mediaRecommendation: { ...(media[n - 1] ?? media[6]), id: n, type: 'ANIME' },
  }))
  query.mockResolvedValueOnce({ data: { Page: { media: [{ id, recommendations: { nodes } }] } } })
  const added = await fromVotes(pairs, [1, 3], { 7: [2] }, () => true)
  expect(query).toHaveBeenCalledWith(expect.stringContaining('TonightVotes'), { ids: [id] })
  expect(added.map((t) => t.id)).toEqual([101])
  expect(added[0]?.recommendedBy).toEqual([id])
})

it('закрывает подбор только по фону и сохраняет окно до конца перехода', async () => {
  const close = vi.fn()
  const app = createPicker({ onClose: close })
  app.mount(document.createElement('div'))
  try {
    await nextTick()
    const overlay = document.querySelector<HTMLElement>('.am-action-dialog')!
    expect(overlay.classList.contains('am-dialog-enter-active')).toBe(true)
    overlay.querySelector<HTMLElement>('.am-dialog-panel')!.click()
    await nextTick()
    expect(overlay.hasAttribute('inert')).toBe(false)
    overlay.click()
    await nextTick()
    expect(overlay.classList.contains('am-dialog-leave-active')).toBe(true)
    expect(overlay.hasAttribute('inert')).toBe(true)
    expect(close).not.toHaveBeenCalled()
    await vi.waitFor(() => expect(close).toHaveBeenCalledOnce())
    expect(overlay.isConnected).toBe(false)
  } finally {
    app.unmount()
  }
})
