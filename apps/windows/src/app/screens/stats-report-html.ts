import {
  escapeReportText as escape,
  reportBrandMarkup as brand,
  reportHeadingMarkup,
  reportInkMarkup as inkImage,
} from './report-heading'
import headingStyles from './report-heading.css?raw'
import { cardMetricGlyphs, ratingBarHeights } from './stats-card-art'
import styles from './stats-report.css?raw'
import { reportNumber, type Report, type ReportPanel } from './stats-report'

function panelMarkup(panel: ReportPanel, depth: number): string {
  const { content, title, note } = panel
  const heading = depth === 0 ? 'h2' : 'h3'
  const header = title ? `<${heading}>${escape(title)}</${heading}>` : ''
  const caption = note ? `<p class="report-note">${escape(note)}</p>` : ''
  const empty = '<p class="report-note">Нет данных</p>'

  switch (content.kind) {
    case 'metrics':
      return `<section>${header}<dl class="report-metrics">${content.items
        .map(
          ([label, value, detail]) =>
            `<div><dt>${escape(label)}</dt><dd>${escape(value)}${detail ? `<small>${escape(detail)}</small>` : ''}</dd></div>`,
        )
        .join('')}</dl></section>`
    case 'group':
      return depth === 0
        ? `<details class="report-group" open><summary>${escape(title)}</summary>${caption}${content.items.map((item) => panelMarkup(item, depth + 1)).join('') || empty}</details>`
        : `<details class="report-group"><summary>${escape(title)}</summary>${caption}${
            content.items
              .map((item) =>
                item.title
                  ? `<details class="report-option"><summary>${escape(item.title)}</summary>${panelMarkup({ ...item, title: '' }, depth + 1)}</details>`
                  : panelMarkup(item, depth + 1),
              )
              .join('') || empty
          }</details>`
    case 'table':
      return `<section>${header}${caption}${
        content.rows.length
          ? `<table><thead><tr>${content.columns.map((label) => `<th scope="col">${escape(label)}</th>`).join('')}</tr></thead><tbody>${content.rows
              .map((row) => `<tr>${row.map((cell) => `<td>${escape(cell)}</td>`).join('')}</tr>`)
              .join('')}</tbody></table>`
          : empty
      }</section>`
    case 'bars': {
      const max = Math.max(1, ...content.items.map(([, value]) => value))
      return `<section>${header}${caption}${
        content.items.length
          ? `<ul class="report-bars">${content.items
              .map(
                ([label, value]) =>
                  `<li><span>${escape(label)}</span><meter min="0" max="${max}" value="${value}" aria-label="${escape(label)}"></meter><strong>${reportNumber(value)}</strong></li>`,
              )
              .join('')}</ul>`
          : empty
      }</section>`
    }
    case 'scatter': {
      const points = content.points
        .map(
          ({ own, community, title }) =>
            `<circle cx="${48 + community * 68}" cy="${242 - own * 21}" r="4"><title>${escape(title)} · ${reportNumber(own)} / ${reportNumber(community)}</title></circle>`,
        )
        .join('')
      return `<section>${header}${caption}${
        points
          ? `<svg class="report-scatter" viewBox="0 0 760 278" role="img" aria-label="Сравнение оценок">
        <path class="report-axis" d="M48 32 V242 H728 M48 200 H728 M48 158 H728 M48 116 H728 M48 74 H728 M48 32 H728" />
        <path class="report-reference" d="M48 242 L728 32" />
        <text x="48" y="20">Моя оценка</text><text x="26" y="36">10</text><text x="30" y="141">5</text><text x="30" y="246">0</text>
        <text x="45" y="260">0</text><text x="385" y="260">5</text><text x="719" y="260">10</text>
        <text x="388" y="274" text-anchor="middle">${escape(content.xLabel)}</text>${points}
        </svg>`
          : empty
      }</section>`
    }
  }
}

export function reportMarkup(report: Report): string {
  if (report.card) {
    const { metrics, genres, ratings } = report.card
    const bars = ratingBarHeights(ratings)
    const info = [report.nickname, report.date].filter(Boolean).map(escape).join(' · ')
    return `<article class="am-stat-report am-stat-report-card">
      ${inkImage}
      <div class="report-card-body">
        <header class="report-card-header">
          <div class="report-card-identity">
            ${brand}
            <h1>${escape(report.title)}</h1>
            <p class="report-card-info">${info}</p>
          </div>
          ${
            bars.length
              ? `<figure class="report-card-ratings">
            <figcaption>Мои оценки</figcaption>
            <div class="report-card-bars" role="img" aria-label="Распределение оценок">
              ${bars.map((bar, index) => `<span title="Оценка ${index + 1} · ${reportNumber(ratings[index] ?? 0)}" style="--bar-height:${bar * 100}%"></span>`).join('')}
            </div>
            <div class="report-card-axis" aria-hidden="true"><span>1</span><span>10</span></div>
          </figure>`
              : ''
          }
        </header>
        <dl class="report-card-metrics">${metrics
          .map(
            ([label, value, detail], index) =>
              `<div class="report-card-metric">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="${cardMetricGlyphs[index] ?? ''}" /></svg>
            <dt>${escape(label)}</dt><dd>${escape(value)}</dd>${detail ? `<dd class="report-card-detail">${escape(detail)}</dd>` : ''}
          </div>`,
          )
          .join('')}</dl>
        ${
          genres.length
            ? `<footer class="report-card-genres">
          <h2>Чаще всего смотрю</h2>
          <ul>${genres.map((genre) => `<li>${escape(genre)}</li>`).join('')}</ul>
        </footer>`
            : ''
        }
      </div>
    </article>`
  }
  return `<article class="am-stat-report">
    ${reportHeadingMarkup(report)}
    ${report.sections.map((panel) => panelMarkup(panel, 0)).join('')}
  </article>`
}

export function reportHtml(report: Report): Blob {
  return new Blob(
    [
      `<!doctype html>
<html lang="ru"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>${escape(report.title)} · AniMori</title>
<style>html{background:#0b0e16}body{margin:0}${headingStyles}${styles}</style></head>
<body>${reportMarkup(report)}</body></html>`,
    ],
    { type: 'text/html;charset=utf-8' },
  )
}
