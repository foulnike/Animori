import { effectScope } from 'vue'
import { expect, it, vi } from 'vitest'

import type { WatchRow } from '@/app/screens/player-keep'
import { useWatchArtwork } from '../../../packages/discovery/shelves/watch-artwork'
import { watchSourceArtwork } from '../../../packages/discovery/shelves/watch-history'

vi.mock('@/api/episode-previews', () => ({
  exactEpisodePreview: () => null,
  fetchEpisodePreviews: async () => new Map(),
}))
vi.mock('@/api/video-sources', () => ({ setupVideoSources: () => {} }))
vi.mock('@/core/dataset-names', () => ({ datasetMalId: () => 231 }))
vi.mock('../../../packages/discovery/shelves/watch-history', () => ({
  watchSourceArtwork: vi.fn(),
}))

it('даёт недавней серии только кадр, даже если у её тайтла есть постер', async () => {
  const row: WatchRow = {
    mediaId: 21,
    voiceKey: 'kodik:42',
    voiceLabel: '',
    episode: 5,
    at: 120,
    full: 1440,
    title: 'Тестовый тайтл',
    cover: 'https://example.test/cover.jpg',
    first: 1,
    when: 2,
  }
  const frame = 'https://example.test/episode-5.jpg'
  vi.mocked(watchSourceArtwork).mockResolvedValue({ preview: frame, voiceLabel: 'Озвучка' })
  const scope = effectScope()
  const artwork = scope.run(useWatchArtwork)!
  try {
    expect(artwork.previewFor(row)).toBe(null)
    artwork.requestArtwork(row)
    await vi.waitFor(() => expect(artwork.previewFor(row)).toBe(frame))
    artwork.markBroken(frame)
    expect(artwork.previewFor(row)).toBe(null)
  } finally {
    scope.stop()
  }
})
