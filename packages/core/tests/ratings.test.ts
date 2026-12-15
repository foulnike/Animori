import { expect, it, vi } from 'vitest'

import { fetchShikiGraphql } from '@/api/shikimori'
import { fetchShikiAnime } from '@/api/shikimori-media'
import { dbSet } from '@/core/db'
import { fetchTitleRatingsBatch, getTitleRatings, readCachedTitleRatings } from '@/core/ratings'

vi.mock('@/api/shikimori', () => ({ fetchShikiGraphql: vi.fn() }))
vi.mock('@/api/shikimori-media', () => ({ fetchShikiAnime: vi.fn() }))
vi.mock('@/core/db', () => ({ dbGet: vi.fn(), dbGetMany: vi.fn(), dbSet: vi.fn() }))

it('сохраняет MAL и среднюю по голосам Шикимори отдельно и делится кэшем с карточкой', async () => {
  vi.mocked(fetchShikiGraphql).mockResolvedValue({
    domain: 'shikimori.io',
    data: { animes: [{ id: '508', score: 8.31, scoresStats: [{ score: 8, count: 3 }, { score: 10, count: 1 }] }] },
  })

  const resolved = await fetchTitleRatingsBatch(new Map([[501, 508], [502, 511]]))
  const ratings = { mal: 8.31, shikimori: 8.5 }
  expect([...resolved]).toEqual([[501, ratings]])
  expect(dbSet).toHaveBeenCalledWith('mediaCache', expect.objectContaining({ key: 'RATE1_501', data: ratings }))
  expect(await getTitleRatings(501, 508)).toEqual(ratings)
  expect(fetchShikiAnime).not.toHaveBeenCalled()
  expect([...(await readCachedTitleRatings([501, 502]))]).toEqual([[501, ratings]])
})
