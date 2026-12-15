import { describe, expect, it } from 'vitest'

import { emptyStats } from '@/app/screens/stats-count'
import { buildStatsReport } from '@/app/screens/stats-report'
import { reportHtml, reportMarkup } from '@/app/screens/stats-report-html'
import type { SnapshotEntry } from '@/core/snapshot'

const entry: SnapshotEntry = {
  mediaId: 1,
  malId: 1,
  status: 'COMPLETED',
  score10: 8,
  progress: 13,
  repeat: 0,
  startedAt: null,
  completedAt: '2026-03-08',
  notes: 'Личная заметка',
  updatedAt: 0,
  isAdult: false,
  romaji: 'Original title',
  english: null,
}

const options: Parameters<typeof buildStatsReport>[0] = {
  summary: {
    ...emptyStats(),
    titles: 1,
    titlesWatched: 1,
    completed: 1,
    episodes: 13,
    rated: 1,
    meanScore: 8,
  },
  entries: [entry],
  names: new Map([[1, 'Название <>&"']]),
  metadata: new Map([[1, { genres: ['Comedy'], studios: [] }]]),
  pairs: [{ id: 1, title: '<script>example</script>', own: 8, community: 5, delta: 3 }],
  source: 'Шикимори',
  activity: [],
  formatScope: 'watched',
  card: false,
  nickname: '<img src="external">',
  sections: ['ratings', 'chronology'],
  date: '11 дек. 2026 г.',
}

describe('экспорт статистики', () => {
  it('выгружает выбранные разделы, локализованные названия и выбранный источник', async () => {
    const report = buildStatsReport(options)
    expect(report.sections.map(({ title }) => title)).toEqual(['Оценки', 'Хронология'])
    const html = await reportHtml(report).text()
    expect(html).toContain('Шикимори')
    expect(html).toContain('Название &lt;&gt;&amp;&quot;')
    expect(html).not.toContain('Original title')
    expect(html).not.toContain(entry.notes)
    expect(html).not.toContain('<script>')
    expect(html).not.toContain('<img src="external">')
    expect(html).toContain('&lt;img src=&quot;external&quot;&gt;')
    expect(html).toContain('<details')
    expect(html.match(/src="data:image\/png;base64,/g)).toHaveLength(2)
    expect(html).toContain('img-src data:')
  })

  it('в карточку включает сводные показатели и жанры без отдельных тайтлов', () => {
    const report = buildStatsReport({ ...options, card: true, nickname: '  ' })
    expect(report.nickname).toBe('')
    const html = reportMarkup(report)
    expect(html).toContain('Просмотрено серий')
    expect(html).toContain('Комедия')
    expect(html).not.toContain('Название')
    expect(html).not.toContain('Шикимори')
    expect(html).not.toContain('Распределение оценок')
  })

  it('встраивает графику карточки в HTML и строит диаграмму по частотам оценок', async () => {
    const report = buildStatsReport({
      ...options,
      card: true,
      summary: {
        ...options.summary,
        scores: [
          { score: 6, count: 2, share: 1 / 3 },
          { score: 8, count: 4, share: 2 / 3 },
        ],
      },
    })
    const html = await reportHtml(report).text()
    expect(html.match(/src="data:image\/png;base64,/g)).toHaveLength(2)
    expect(html).toContain('img-src data:')
    expect(html).toContain('title="Оценка 6 · 2" style="--bar-height:50%"')
    expect(html).toContain('title="Оценка 8 · 4" style="--bar-height:100%"')
  })
})
