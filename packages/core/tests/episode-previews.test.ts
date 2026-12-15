import { describe, expect, it } from 'vitest'

import { exactEpisodePreview } from '@/api/episode-previews'

const preview = (title: string, image: string) => ({
  title,
  thumbnail: `https://example.test/${image}.jpg`,
})

const media = { id: 1, idMal: 2, episodes: 12 }

describe('превью серии', () => {
  it('сопоставляет номер по подписи и пропускает повторы без картинки', () => {
    const streamingEpisodes = [
      preview('Episode 3 – Third', 'three'),
      { title: 'Episode 1 (English Dub)', thumbnail: null },
      preview('Episode 1 - First', 'one'),
      preview('Episode 2 - Second', 'two'),
    ]

    expect(exactEpisodePreview({ ...media, streamingEpisodes }, 1)).toBe(
      'https://example.test/one.jpg',
    )
    expect(exactEpisodePreview({ ...media, streamingEpisodes }, 4)).toBeNull()
  })

  it('не выдаёт спецвыпуск 1.5 за первую серию', () => {
    const streamingEpisodes = [preview('Episode 1.5: Special', 'special')]
    expect(exactEpisodePreview({ ...media, streamingEpisodes }, 1)).toBeNull()
  })

  it('использует ненумерованное превью только для единственной серии', () => {
    const streamingEpisodes = [preview('Gintama: The Very Final', 'film')]

    expect(exactEpisodePreview({ ...media, episodes: 1, streamingEpisodes }, 1)).toBe(
      'https://example.test/film.jpg',
    )
    expect(exactEpisodePreview({ ...media, episodes: 1, streamingEpisodes }, 2)).toBeNull()
    expect(exactEpisodePreview({ ...media, streamingEpisodes }, 1)).toBeNull()
  })
})
