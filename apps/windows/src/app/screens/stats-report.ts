import type { SnapshotEntry } from '@/core/snapshot'

import { genreWord } from '../labels'
import type { ActivityMonth } from './stats-activity'
import { formatNumber, type StatsSummary } from './stats-count'
import type { StatsMetadata } from './stats-data'
import {
  completedGroups,
  entryTitle,
  genreScoreComparisons,
  mean,
  ranksFromMetadata,
  scoreDeltaBands,
  scoreMoments,
  type ScoreComparison,
} from './stats-insights'

export const reportSections = {
  overview: 'Сводка',
  ratings: 'Оценки',
  chronology: 'Хронология',
  taste: 'Жанры и студии',
} as const

export type SectionKey = keyof typeof reportSections
export type ReportFormat = 'png' | 'pdf' | 'html'
export type Metric = [label: string, value: string, detail?: string]
export type Bar = [label: string, value: number]

export type ReportContent =
  | { kind: 'metrics'; items: Metric[] }
  | { kind: 'table'; columns: string[]; rows: string[][] }
  | { kind: 'bars'; items: Bar[] }
  | { kind: 'scatter'; xLabel: string; points: readonly ScoreComparison[] }
  | { kind: 'group'; items: ReportPanel[] }

export interface ReportPanel {
  title: string
  content: ReportContent
  note?: string
}

export interface Report {
  title: string
  nickname: string
  date: string
  card: { metrics: Metric[]; genres: string[]; ratings: number[] } | null
  sections: ReportPanel[]
}

interface ReportOptions {
  summary: StatsSummary
  entries: readonly SnapshotEntry[]
  names: ReadonlyMap<number, string>
  metadata: ReadonlyMap<number, StatsMetadata>
  pairs: readonly ScoreComparison[]
  source: string
  activity: readonly ActivityMonth[]
  formatScope: 'watched' | 'all'
  card: boolean
  nickname: string
  sections: readonly SectionKey[]
  date: string
}

const decimals = new Intl.NumberFormat('ru', { maximumFractionDigits: 2 })
const scores = new Intl.NumberFormat('ru', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const deltas = new Intl.NumberFormat('ru', { maximumFractionDigits: 2, signDisplay: 'exceptZero' })
export const reportNumber = (value: number) => decimals.format(value)
const score = (value: number | null) => (value === null ? '—' : scores.format(value))
const fraction = (count: number, total: number) =>
  total ? `${Math.round((count / total) * 100)}%` : '—'
const genre = (key: string) => genreWord(key) ?? key
const monthFormat = new Intl.DateTimeFormat('ru', { month: 'long' })
const month = (index: number) => monthFormat.format(new Date(2000, index - 1, 1))

const metrics = (title: string, items: Metric[]): ReportPanel => ({
  title,
  content: { kind: 'metrics', items },
})
const table = (title: string, columns: string[], rows: string[][], note?: string): ReportPanel => ({
  title,
  note,
  content: { kind: 'table', columns, rows },
})
const bars = (title: string, items: Bar[]): ReportPanel => ({
  title,
  content: { kind: 'bars', items },
})
const group = (title: string, items: ReportPanel[], note?: string): ReportPanel => ({
  title,
  note,
  content: { kind: 'group', items },
})

export function buildStatsReport(options: ReportOptions): Report {
  const { summary, entries, names, metadata, source, pairs } = options
  const report: Report = {
    title: options.card ? 'Моя аниме-статистика' : 'Статистика просмотров',
    nickname: options.nickname.trim(),
    date: options.date,
    card: null,
    sections: [],
  }
  const average = score(summary.rated ? summary.meanScore : null)
  const viewed = ['Просмотрено аниме', formatNumber(summary.titlesWatched)] as const
  const watched: Metric[] = [
    [...viewed],
    ['Просмотрено серий', formatNumber(summary.episodes)],
    ['Часов просмотра', reportNumber(summary.hours)],
    ['Средняя оценка', average],
  ]
  const completed = completedGroups(entries)
  const ranks = ranksFromMetadata(
    metadata,
    completed.flatMap(({ entries }) => entries.map(({ mediaId }) => mediaId)),
  )
  if (options.card) {
    report.card = {
      metrics: [[...viewed, `Завершено ${formatNumber(summary.completed)}`], ...watched.slice(1)],
      genres: ranks.genres.slice(0, 3).map(([key]) => genre(key)),
      ratings: Array.from(
        { length: 10 },
        (_, index) => summary.scores.find(({ score }) => score === index + 1)?.count ?? 0,
      ),
    }
    return report
  }

  if (options.sections.includes('overview')) {
    const breakdown = (title: string, slices: StatsSummary['statuses']) =>
      table(
        title,
        ['Категория', 'Аниме', 'Доля'],
        slices.map(({ title, count, share }) => [title, formatNumber(count), fraction(share, 1)]),
      )
    const formats = [
      breakdown('Просмотренное', summary.formatsWatched),
      breakdown('Весь список', summary.formats),
    ]
    if (options.formatScope === 'all') formats.reverse()
    report.sections.push(
      group(
        reportSections.overview,
        [
          metrics('', [
            ...watched,
            ['Аниме в списке', formatNumber(summary.titles)],
            ['Завершено', formatNumber(summary.completed)],
            ['Дней за просмотром', reportNumber(summary.days)],
          ]),
          breakdown('Статусы', summary.statuses),
          group('Форматы', formats),
        ],
        summary.episodesNoLength > 0
          ? `Без данных о длительности: ${formatNumber(summary.episodesNoLength)} серий.`
          : undefined,
      ),
    )
  }

  if (options.sections.includes('ratings')) {
    const moments = scoreMoments(entries)
    const best = (sign: number) =>
      pairs
        .filter(({ delta }) => Math.round(sign * delta * 100) > 0)
        .sort((a, b) => sign * (b.delta - a.delta) || a.title.localeCompare(b.title, 'ru'))
        .slice(0, 5)
    const compareTable = (title: string, rows: readonly ScoreComparison[]) =>
      table(
        title,
        ['Аниме', 'Моя оценка', source, 'Δ'],
        rows.map(({ title, own, community, delta }) => [
          title,
          score(own),
          score(community),
          deltas.format(delta),
        ]),
      )
    const gems = pairs
      .filter(({ own, community }) => own >= 9 && community < 7.3)
      .sort((a, b) => b.own - a.own || b.delta - a.delta)
      .slice(0, 5)
    const bands = ['≤ −1,5', '−1,49…−0,5', '−0,49…+0,49', '+0,5…+1,49', '≥ +1,5']
    report.sections.push(
      group(reportSections.ratings, [
        metrics('', [
          ['Средняя оценка', average],
          ['Медиана', score(moments.median)],
          [
            'Стандартное отклонение',
            moments.deviation === null ? '—' : `±${score(moments.deviation)}`,
          ],
          ['Нижний квартиль', score(moments.lowerQuartile)],
          ['Верхний квартиль', score(moments.upperQuartile)],
          ['Оценено', fraction(summary.rated, summary.titles)],
          ['Оценено из завершённых', fraction(moments.ratedCompletions, moments.completions)],
          ['Пересмотрено', fraction(moments.repeats, summary.titles)],
        ]),
        bars(
          'Шкала оценок',
          summary.scores.map(({ score, count }) => [String(score), count]),
        ),
        {
          title: 'Мои оценки и оценки зрителей',
          note: `${source} · ${pairs.length} из ${summary.rated} оценок · средняя разница ${score(mean(pairs.map(({ delta }) => delta)))}`,
          content: { kind: 'scatter', xLabel: source, points: pairs },
        },
        bars(
          'Распределение расхождений',
          scoreDeltaBands(pairs).map((count, index) => [bands[index]!, count]),
        ),
        group('Расхождения', [
          compareTable('Выше рейтинга', best(1)),
          compareTable('Ниже рейтинга', best(-1)),
        ]),
        compareTable('Скрытые жемчужины', gems),
      ]),
    )
  }

  if (options.sections.includes('chronology')) {
    const columns = ['Период', 'Аниме', 'Серии', 'Часы', 'Оценка']
    const row = (
      label: string,
      item: { titles: number; episodes: number; hours: number; meanScore: number },
    ) => [
      label,
      formatNumber(item.titles),
      formatNumber(item.episodes),
      reportNumber(item.hours),
      score(item.meanScore || null),
    ]
    const yearTitle = (year: number) => (year ? String(year) : 'Без даты')
    const timeline = completed.map(({ year, entries }) =>
      table(
        yearTitle(year),
        ['Аниме', 'Оценка', 'Завершено'],
        entries.map((entry) => [
          entryTitle(entry, names),
          score(entry.score10 || null),
          entry.completedAt ?? '—',
        ]),
      ),
    )
    const bestByYear = completed
      .filter(({ year }) => year > 0)
      .flatMap(({ year, entries }) => {
        const ranked = entries
          .filter(({ score10 }) => score10 > 0)
          .sort((a, b) => b.score10 - a.score10)
          .slice(0, 5)
        return ranked.length
          ? [
              table(
                String(year),
                ['Аниме', 'Оценка'],
                ranked.map((entry) => [entryTitle(entry, names), score(entry.score10)]),
              ),
            ]
          : []
      })
    const yearlyActivity = new Map<number, string[][]>()
    for (const item of options.activity) {
      const list = yearlyActivity.get(item.year) ?? []
      list.push([
        month(item.month),
        formatNumber(item.started),
        formatNumber(item.completed),
        formatNumber(item.episodes),
      ])
      yearlyActivity.set(item.year, list)
    }
    report.sections.push(
      group(reportSections.chronology, [
        bars(
          'Завершено по годам',
          summary.years.map(({ year, titles }) => [String(year), titles]),
        ),
        table(
          'Итоги по годам',
          columns,
          summary.years.map((item) => row(String(item.year), item)),
        ),
        group(
          'Итоги по месяцам',
          summary.years.map(({ year, months }) =>
            table(
              String(year),
              columns,
              months.map((item) => row(month(item.month), item)),
            ),
          ),
        ),
        group('Топы года', bestByYear),
        group('Хронология завершений', timeline),
        group('Эпохи', [
          table(
            'Годы',
            columns,
            summary.releases.map((item) => row(String(item.year), item)),
          ),
          table(
            'Десятилетия',
            columns,
            summary.decades.map((item) => row(`${item.year}-е`, item)),
          ),
        ]),
        group(
          'Активность по месяцам',
          [...yearlyActivity]
            .reverse()
            .map(([year, rows]) =>
              table(String(year), ['Месяц', 'Начато', 'Завершено', 'Серии'], rows),
            ),
        ),
      ]),
    )
  }

  if (options.sections.includes('taste')) {
    const ids = new Set(completed.flatMap(({ entries }) => entries.map(({ mediaId }) => mediaId)))
    const comparison = genreScoreComparisons(pairs, metadata, ids)
    const years = completed
      .filter(({ year }) => year > 0)
      .slice()
      .reverse()
      .map(({ year, entries }) => ({
        year,
        known: entries.filter(({ mediaId }) => metadata.has(mediaId)),
      }))
    const trends = ranks.genres.map(([key]) =>
      table(
        genre(key),
        ['Год', 'Аниме', 'Доля', 'Оценка'],
        years
          .filter(({ known }) => known.length > 0)
          .map(({ year, known }) => {
            const selected = known.filter(({ mediaId }) =>
              metadata.get(mediaId)?.genres.includes(key),
            )
            return [
              String(year),
              formatNumber(selected.length),
              fraction(selected.length, known.length),
              score(mean(selected.map(({ score10 }) => score10).filter((value) => value > 0))),
            ]
          }),
      ),
    )
    report.sections.push(
      group(
        reportSections.taste,
        [
          bars(
            'Жанры завершённых аниме',
            ranks.genres.map(([key, count]) => [genre(key), count]),
          ),
          bars(
            'Основные студии',
            ranks.studios.slice(0, 8).map(({ name, count }) => [name, count]),
          ),
          table(
            'Сравнение оценок по жанрам',
            ['Жанр', 'Аниме', 'Моя оценка', source, 'Δ'],
            comparison.map(({ genre: key, count, own, community, delta }) => [
              genre(key),
              formatNumber(count),
              score(own),
              score(community),
              deltas.format(delta),
            ]),
          ),
          group('Как менялся вкус', trends),
        ],
        `Метаданные найдены для ${[...ids].filter((id) => metadata.has(id)).length} из ${ids.size} завершённых аниме.`,
      ),
    )
  }
  return report
}
