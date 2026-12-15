import { expect, it } from 'vitest'

import { anilibertySource } from '@/api/aniliberty'

import { installMockBridge } from './mocks/bridge-module'

it('использует миниатюру конкретной серии AniLiberty и сохраняет серию без картинки', async () => {
  const mock = installMockBridge()
  const first = '/storage/releases/episodes/previews/9412/1/optimized.webp'
  const second = '/storage/releases/episodes/previews/9412/2/regular.jpg'
  const hls = 'https://cache.libria.fun/videos/720/index.m3u8'
  mock.setHttpResponse('https://anilibria.top/api/v1/anime/releases/9412', {
    id: 9412,
    episodes: [
      { ordinal: 1, hls_720: hls, preview: { optimized: { thumbnail: first } } },
      {
        ordinal: 2,
        hls_720: hls,
        preview: { optimized: { thumbnail: 'https://example.test/other.webp' }, src: second },
      },
      { ordinal: 3, hls_720: hls, preview: null },
    ],
  })

  const episodes = await anilibertySource.listEpisodes(
    { anilistId: 150075, malId: null, shikimoriId: null, titles: [] },
    '9412',
  )

  expect(episodes.map(({ number, preview }) => [number, preview])).toEqual([
    [1, `https://anilibria.top${first}`],
    [2, `https://anilibria.top${second}`],
    [3, undefined],
  ])
})
