import { beforeEach, expect, it, vi } from 'vitest'

import { forgetKodikVoices, kodikSource } from '@/api/kodik'
import { dbGet, dbSet } from '@/core/db'
import type { HttpResponse } from '@/bridge'

import { installMockBridge } from './mocks/bridge-module'

vi.mock('@/core/db', () => ({
  dbGet: vi.fn(),
  dbSet: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@/api/rate-limit', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/rate-limit')>()
  return {
    ...actual,
    kodikLimiter: { ...actual.kodikLimiter, acquireSlot: () => Promise.resolve() },
  }
})

const release = { anilistId: 30, malId: 30, shikimoriId: 30, titles: [] }
const link = '//kodikplayer.com/episode/test'
const preview = 'https://i.kodikres.com/screenshots/video/123/1.jpg'
const legacyRecord = {
  key: 'KODIK1_30',
  ts: Date.now(),
  data: {
    airing: false,
    voices: [{ id: '1', label: 'MC Entertainment', episodes: [{ number: 1, link }] }],
  },
}

function respond(text: unknown, status = 200) {
  const mock = installMockBridge()
  return vi.spyOn(mock.bridge.http, 'request').mockImplementation(
    async ({ url }): Promise<HttpResponse> => ({
      url,
      status,
      statusText: '',
      ok: status === 200,
      text: JSON.stringify(text),
      headers: {},
    }),
  )
}

beforeEach(() => {
  forgetKodikVoices()
  vi.clearAllMocks()
  vi.mocked(dbGet).mockResolvedValue(null)
})

it('обновляет старый кэш и возвращает превью конкретной серии Kodik', async () => {
  vi.mocked(dbGet).mockResolvedValue(legacyRecord)
  const request = respond({
    results: [
      {
        translation: { id: 1, title: 'MC Entertainment' },
        seasons: {
          1: {
            episodes: {
              1: {
                link,
                title: 'Первая',
                screenshots: ['https://example.test/screenshots/wrong.jpg', preview],
              },
              2: link,
              3: { link, screenshots: null },
            },
          },
        },
      },
    ],
  })

  await expect(kodikSource.listEpisodes(release, '1')).resolves.toEqual([
    { number: 1, title: 'Первая', preview },
    { number: 2 },
    { number: 3 },
  ])
  expect(new URL(request.mock.calls[0]![0].url).searchParams.get('with_episodes_data')).toBe('true')

  const stored = vi.mocked(dbSet).mock.calls[0]![1]
  vi.mocked(dbGet).mockResolvedValue(stored)
  forgetKodikVoices()
  await expect(kodikSource.listEpisodes(release, '1')).resolves.toContainEqual({
    number: 1,
    title: 'Первая',
    preview,
  })
  expect(request).toHaveBeenCalledTimes(1)
})

it('оставляет старые адреса серий доступными, если обновить кэш не удалось', async () => {
  vi.mocked(dbGet).mockResolvedValue(legacyRecord)
  const request = respond({}, 503)

  await expect(kodikSource.listEpisodes(release, '1')).resolves.toEqual([{ number: 1 }])
  expect(request).toHaveBeenCalledTimes(1)
  expect(dbSet).not.toHaveBeenCalled()
})
