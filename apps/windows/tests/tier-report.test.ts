import { describe, expect, it } from 'vitest'

import {
  tierReportFilename,
  tierReportMarkup,
  tierReportPages,
  tierReportRankColors,
  tierReportRankStyles,
  type TierReportRow,
} from '@/app/screens/tier-report'

function row(label: string, count: number): TierReportRow {
  return {
    label,
    name: '',
    color: '#b49bff',
    posters: Array.from({ length: count }, (_, index) => ({
      title: `${label} ${index}`,
      cover: null,
    })),
  }
}

describe('экспорт тир-листов', () => {
  it('пагинирует длинный уровень без потерь, сохраняя последовательность и пустые уровни', () => {
    const rows = [row('S', 3), row('A', 117), row('B', 0), row('C', 9)]
    const pages = tierReportPages(rows)
    expect(pages.length).toBeGreaterThan(2)
    expect(pages.every((page) => page.length)).toBe(true)
    expect(pages.flat(1).flatMap(({ posters }) => posters)).toEqual(
      rows.flatMap(({ posters }) => posters),
    )
    expect(pages.flat(1).filter(({ label }) => label === 'A').length).toBeGreaterThan(1)
    expect(pages.flat(1).filter(({ label }) => label === 'B')).toEqual([rows[2]])
  })

  it('экранирует текст, отбрасывает неподходящие источники и подставляет встроенные постеры', () => {
    const poster = { title: '<script>Вредный текст</script>', cover: 'javascript:alert(1)' }
    const report = {
      title: 'Выбор "S"',
      nickname: '  Я <&>  ',
      date: '13 дек. 2026 г.',
      rows: [{ ...row('<S>', 0), color: '#111111; invalid', posters: [poster] }],
    }
    const preview = tierReportMarkup(report)
    expect(preview).toContain('&lt;script&gt;')
    expect(preview).toContain('&lt;S&gt;')
    expect(preview).toContain('<header class="report-head">')
    expect(preview).toContain('<p>13 дек. 2026 г.</p>')
    expect(preview).toContain('<p class="report-nickname">Я &lt;&amp;&gt;</p>')
    expect(tierReportMarkup({ ...report, nickname: '  ' })).not.toContain('report-nickname')
    expect(preview).toContain('data-tier-rank="0"')
    expect(preview).not.toContain('style=')
    expect(tierReportRankStyles(report.rows)).toContain('border-inline-start-color:#8794b1')
    expect(tierReportRankStyles([row('A', 1)])).toContain('border-inline-start-color:#b49bff')
    expect(preview).not.toContain('javascript:')
    const embedded = tierReportMarkup(report, new Map([[poster, 'data:image/jpeg;base64,abcd']]))
    expect(embedded).toContain('src="data:image/jpeg;base64,abcd"')
    expect(tierReportFilename('Мой/список...', 'pdf')).toBe('animori-Мой-список.pdf')
  })

  it('использует цвета фона и текста из редактора в файле и предпросмотре', () => {
    const colored = {
      ...row('S', 1),
      paint: { background: '#e8eefa', label: '#2154a0', caption: '#101828' },
    }
    expect(tierReportRankColors(colored)).toEqual({
      accent: '#b49bff',
      shade: '#e8eefa',
      label: '#2154a0',
      caption: '#101828',
    })
    expect(tierReportRankStyles([colored])).toContain(
      'background-color:#e8eefa;border-inline-start-color:#b49bff;color:#2154a0;--tier-report-rank-caption:#101828',
    )
  })

  it('сохраняет номер продолжения отдельно и полное название в подсказке', () => {
    const report = {
      title: 'Выбор',
      rows: [
        {
          ...row('S', 0),
          posters: [
            { title: 'Этот замечательный мир! 2', cover: null },
            { title: 'Голубая шкатулка: Сезон 3', cover: null },
            { title: 'Кайдзю № 8', cover: null },
          ],
        },
      ],
    }
    const anime = tierReportMarkup({ ...report, kind: 'anime' })
    expect(anime).toContain('title="Этот замечательный мир! 2"')
    expect(anime).toContain('class="tier-report__caption-number">2</span>')
    expect(anime).toContain('class="tier-report__caption-number">3</span>')
    expect(anime).not.toContain('class="tier-report__caption-number">8</span>')
    expect(tierReportMarkup({ ...report, kind: 'character' })).not.toContain(
      'tier-report__caption-number',
    )
  })
})
