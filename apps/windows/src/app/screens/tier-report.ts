import { isTauri } from '@tauri-apps/api/core'

import { Bridge } from '@/bridge'

import {
  drawReportHeading,
  escapeReportText as escape,
  formatReportDate,
  layoutReportHeading,
  reportHeadingHeight,
  reportHeadingMarkup,
  wrapReportText,
  type ReportArtwork,
  type ReportHeading,
} from './report-heading'
import headingStyles from './report-heading.css?raw'
import { loadStatsCardArt } from './stats-card-art'
import { encodeImage, jpegPagesToPdf } from './stats-report-image'
import type { TierListKind } from './tier-lists'
import styles from './tier-report.css?raw'

export type TierReportFormat = 'png' | 'pdf' | 'html'

export interface TierReportPoster {
  title: string
  cover: string | null
  fallbackCover?: string | null
}

export interface TierReportRow {
  label: string
  name: string
  color: string
  paint?: { background: string; label: string; caption: string }
  posters: TierReportPoster[]
}

export interface TierReport {
  title: string
  kind?: TierListKind
  nickname?: string
  date?: string
  rows: TierReportRow[]
}

const WIDTH = 1280
const PDF_HEIGHT = 1810
const MAX_PNG_HEIGHT = 16000
const MARGIN = 36
const HEADER_TOP = 22
const HEADER_GAP = 20
const INNER_WIDTH = WIDTH - 2 * MARGIN
const FOOTER = 56
const LABEL_WIDTH = 146
const COLUMNS = 8
const ROW_GAP = 8
const PAD = 12
const POSTER_WIDTH = 120
const POSTER_HEIGHT = 180
const CAPTION_LINE_HEIGHT = 17
const POSTER_GAP = 10
const TRACK_HEIGHT = POSTER_HEIGHT + 48
const FONT = '"Segoe UI", "Yu Gothic UI", sans-serif'
const SURFACE = '#151b2a'
const BACKGROUND = '#080c16'
const TEXT = '#eef1fd'
const MUTED = '#b0b9d1'
const STROKE = '#343b4f'

function safeColor(value: string | undefined, fallback: string): string {
  return value && /^#[a-f0-9]{6}$/i.test(value) ? value : fallback
}

export function tierReportRankColors(row: TierReportRow) {
  const accent = safeColor(row.color, '#8794b1')
  return {
    accent,
    shade: safeColor(row.paint?.background, SURFACE),
    label: safeColor(row.paint?.label, accent),
    caption: safeColor(row.paint?.caption, TEXT),
  }
}

export function tierReportRankStyles(rows: readonly TierReportRow[]): string {
  return rows
    .map((row, index) => {
      const { accent, shade, label, caption } = tierReportRankColors(row)
      return `.tier-report__rank[data-tier-rank="${index}"]{background-color:${shade};border-inline-start-color:${accent};color:${label};--tier-report-rank-caption:${caption}}`
    })
    .join('')
}

function previewCover(value: string | null): string {
  return value && /^(https:|blob:)/i.test(value) ? value : ''
}

type Posters = ReadonlyMap<TierReportPoster, string>

function headingOf(report: TierReport): ReportHeading {
  return {
    title: report.title,
    nickname: report.nickname?.trim() ?? '',
    date: report.date ?? formatReportDate(),
  }
}

function posterCaption(title: string, kind: TierReport['kind']) {
  const text = title.trim().replace(/\s+/gu, ' ')
  const ending =
    kind === 'anime'
      ? /^(.+?) (?:(?:сезон|season) )?([1-9]\d?)(?:-й сезон| сезон|(?:st|nd|rd|th) season)?$/iu.exec(
          text,
        )
      : null
  const [, name, number] = ending ?? []
  if (name && number && !/[№#]$/u.test(name)) {
    return { words: name.replace(/ ?[:–—]$/u, '').split(' '), number }
  }
  return { words: text.split(' '), number: '' }
}

export function tierReportMarkup(report: TierReport, embedded?: Posters): string {
  const rows = report.rows.map(({ label, name, posters }, index) => {
    const pictures = posters
      .map((poster) => {
        const src = embedded ? embedded.get(poster) : previewCover(poster.cover)
        const title = escape(poster.title)
        const { words, number } = posterCaption(poster.title, report.kind)
        const caption = words
          .map((word) => `<span class="tier-report__word">${escape(word)}</span>`)
          .join(' ')
        return `<li title="${title}"><div class="tier-report__art" aria-hidden="true"><span>${escape(initial(poster))}</span>${src ? `<img src="${escape(src)}" alt="" loading="lazy">` : ''}</div><span class="tier-report__caption"><span class="tier-report__caption-text">${caption}</span>${number ? `<span class="tier-report__caption-number">${number}</span>` : ''}</span></li>`
      })
      .join('')
    return `<section class="tier-report__row"><h2 class="tier-report__rank" data-tier-rank="${index}"><strong>${escape(label)}</strong>${name ? `<span>${escape(name)}</span>` : ''}</h2>${pictures ? `<ul>${pictures}</ul>` : '<p class="tier-report__empty">Пусто</p>'}</section>`
  })
  return `<article class="tier-report">${reportHeadingMarkup(headingOf(report))}<div class="tier-report__rows">${rows.join('')}</div></article>`
}

function htmlReport(report: TierReport, posters: Posters): Blob {
  const html = `<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; style-src-attr 'none'"><title>${escape(report.title)} · AniMori</title><style>body{margin:0;background:${BACKGROUND}}${headingStyles}${styles}${tierReportRankStyles(report.rows)}</style></head>
<body>${tierReportMarkup(report, posters)}</body></html>`
  return new Blob([html], { type: 'text/html;charset=utf-8' })
}

export function tierReportFilename(title: string, format: TierReportFormat): string {
  const clean = Array.from(title.trim().replace(/[^\p{L}\p{M}\p{N} _.-]+/gu, '-'))
    .slice(0, 40)
    .join('')
    .replace(/[ .-]+$/g, '')
  return `animori-${clean || 'tier-list'}.${format}`
}

function surface(width: number, height: number): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { alpha: false })
  if (!ctx) throw new Error('Не удалось создать изображение')
  return ctx
}

function initial(poster: TierReportPoster): string {
  return Array.from(poster.title.trim())[0]?.toLocaleUpperCase() ?? '·'
}

function crop(
  ctx: CanvasRenderingContext2D,
  image: CanvasImageSource,
  width: number,
  height: number,
  sourceWidth: number,
  sourceHeight: number,
  x = 0,
  y = 0,
) {
  const scale = Math.max(width / sourceWidth, height / sourceHeight)
  const sw = width / scale
  const sh = height / scale
  ctx.drawImage(image, (sourceWidth - sw) / 2, (sourceHeight - sh) / 2, sw, sh, x, y, width, height)
}

async function loadCover(url: string): Promise<Blob> {
  if (isTauri() && /^https:/i.test(url)) {
    const reply = await Bridge.http.requestBytes({ url, timeoutMs: 12000 })
    if (reply.status < 200 || reply.status >= 300) throw new Error('Постер недоступен')
    const body = reply.bytesBase64.replace(/^data:[^,]*,/, '')
    if (body.length > 16 * 1024 * 1024) throw new Error('Постер слишком большой')
    return new Blob([Uint8Array.from(atob(body), (char) => char.charCodeAt(0))])
  }
  const response = await fetch(url, { signal: AbortSignal.timeout(12000) })
  if (!response.ok) throw new Error('Постер недоступен')
  return response.blob()
}

async function prepareCover(url: string): Promise<string> {
  const image = await createImageBitmap(await loadCover(url))
  try {
    const width = POSTER_WIDTH * 2
    const height = POSTER_HEIGHT * 2
    const ctx = surface(width, height)
    ctx.fillStyle = SURFACE
    ctx.fillRect(0, 0, width, height)
    crop(ctx, image, width, height, image.width, image.height)
    return ctx.canvas.toDataURL('image/jpeg', 0.85)
  } finally {
    image.close()
  }
}

async function embedPosters(report: TierReport): Promise<{ posters: Posters; missing: number }> {
  const queue = report.rows.flatMap(({ posters }) => posters)
  const byUrl = new Map<string, Promise<string>>()
  const posters = new Map<TierReportPoster, string>()
  let missing = 0
  let next = 0
  await Promise.all(
    Array.from({ length: Math.min(4, queue.length) }, async () => {
      for (let poster = queue[next++]; poster; poster = queue[next++]) {
        const urls = new Set([
          previewCover(poster.cover),
          previewCover(poster.fallbackCover ?? null),
        ])
        urls.delete('')
        for (const url of urls) {
          const pending = byUrl.get(url) ?? prepareCover(url).catch(() => '')
          byUrl.set(url, pending)
          const image = await pending
          if (!image) continue
          posters.set(poster, image)
          break
        }
        if (urls.size && !posters.has(poster)) missing++
      }
    }),
  )
  return { posters, missing }
}

function rowHeight(posterCount: number): number {
  return posterCount ? Math.ceil(posterCount / COLUMNS) * TRACK_HEIGHT + 2 * PAD : 114
}

function boardHeight(rows: readonly TierReportRow[]): number {
  return rows.reduce((height, row) => height + rowHeight(row.posters.length) + ROW_GAP, 0)
}

export function tierReportPages(
  rows: readonly TierReportRow[],
  headerHeight = reportHeadingHeight(INNER_WIDTH),
): TierReportRow[][] {
  const available = PDF_HEIGHT - (HEADER_TOP + headerHeight + HEADER_GAP) - FOOTER
  const pages: TierReportRow[][] = [[]]
  let remaining = available
  function newPage() {
    pages.push([])
    remaining = available
  }
  for (const row of rows) {
    const height = rowHeight(row.posters.length) + ROW_GAP
    if (height <= available) {
      if (height > remaining) newPage()
      pages.at(-1)!.push(row)
      remaining -= height
      continue
    }
    for (let from = 0; from < row.posters.length;) {
      if (remaining < rowHeight(1) + ROW_GAP) newPage()
      const limit = Math.floor((remaining - 2 * PAD - ROW_GAP) / TRACK_HEIGHT) * COLUMNS
      const posters = row.posters.slice(from, from + limit)
      pages.at(-1)!.push({ ...row, posters })
      remaining -= rowHeight(posters.length) + ROW_GAP
      from += posters.length
    }
  }
  return pages
}

function box(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
): void {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, radius)
}

function captionLines(ctx: CanvasRenderingContext2D, words: readonly string[], width: number) {
  const fits = (value: string) => ctx.measureText(value).width <= width
  const lines: string[] = []
  let start = 0
  for (let index = 0; index < 2 && start < words.length; index++) {
    let end = start + 1
    while (end < words.length && fits(words.slice(start, end + 1).join(' '))) end++
    const truncated = index === 1 && end < words.length
    if (truncated) {
      while (end > start + 1 && !fits(words.slice(start, end).join(' ') + '…')) end--
    }
    const line = words.slice(start, end).join(' ')
    if (truncated || !fits(line)) {
      const characters = Array.from(line)
      while (!fits(characters.join('') + '…') && characters.length) characters.pop()
      lines.push(characters.join('') + '…')
    } else {
      lines.push(line)
    }
    start = end
  }
  return lines
}

type RasterHeading = {
  content: ReportHeading
  artwork: ReportArtwork
  layout: ReturnType<typeof layoutReportHeading>
}

async function drawBoard(
  report: TierReport,
  posters: Posters,
  heading: RasterHeading,
  height: number,
  page?: string,
): Promise<HTMLCanvasElement> {
  const ctx = surface(WIDTH, height)
  ctx.fillStyle = BACKGROUND
  ctx.fillRect(0, 0, WIDTH, height)
  drawReportHeading(ctx, heading.content, heading.artwork, MARGIN, HEADER_TOP, heading.layout)

  let y = HEADER_TOP + heading.layout.height + HEADER_GAP
  for (const row of report.rows) {
    const height = rowHeight(row.posters.length)
    ctx.fillStyle = SURFACE
    box(ctx, MARGIN, y, INNER_WIDTH, height, 8)
    ctx.fill()
    ctx.strokeStyle = STROKE
    ctx.stroke()
    ctx.save()
    ctx.clip()
    const { shade, accent, label, caption } = tierReportRankColors(row)
    ctx.fillStyle = shade
    ctx.fillRect(MARGIN, y, LABEL_WIDTH, height)
    ctx.fillStyle = accent
    ctx.fillRect(MARGIN, y, 4, height)
    ctx.restore()

    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const center = MARGIN + LABEL_WIDTH / 2
    ctx.font = `600 15px ${FONT}`
    const nameLines = wrapReportText(ctx, row.name, LABEL_WIDTH - 20, 3)
    const labelHeight = row.label ? 40 : 0
    const gap = row.label && nameLines.length ? 6 : 0
    const textTop = y + (height - labelHeight - gap - nameLines.length * 17) / 2
    if (row.label) {
      ctx.font = `700 37px ${FONT}`
      ctx.fillStyle = label
      ctx.fillText(row.label, center, textTop + labelHeight / 2, LABEL_WIDTH - 18)
    }
    ctx.fillStyle = caption
    ctx.font = `600 15px ${FONT}`
    nameLines.forEach((line, index) => {
      ctx.fillText(line, center, textTop + labelHeight + gap + (index + 0.5) * 17)
    })
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'

    if (!row.posters.length) {
      ctx.fillStyle = MUTED
      ctx.font = `16px ${FONT}`
      ctx.fillText('Пусто', MARGIN + LABEL_WIDTH + 22, y + height / 2 + 5)
    }
    for (const [index, poster] of row.posters.entries()) {
      const x = MARGIN + LABEL_WIDTH + PAD + (index % COLUMNS) * (POSTER_WIDTH + POSTER_GAP)
      const top = y + PAD + Math.floor(index / COLUMNS) * TRACK_HEIGHT
      const src = posters.get(poster)
      ctx.save()
      box(ctx, x, top, POSTER_WIDTH, POSTER_HEIGHT, 5)
      ctx.clip()
      ctx.fillStyle = '#252d45'
      ctx.fillRect(x, top, POSTER_WIDTH, POSTER_HEIGHT)
      if (src) {
        const image = new Image()
        image.src = src
        await image.decode()
        ctx.drawImage(image, x, top, POSTER_WIDTH, POSTER_HEIGHT)
      } else {
        ctx.textAlign = 'center'
        ctx.fillStyle = '#a8b2d8'
        ctx.font = `700 39px ${FONT}`
        ctx.fillText(initial(poster), x + POSTER_WIDTH / 2, top + 104)
      }
      ctx.restore()
      ctx.fillStyle = TEXT
      ctx.font = `600 15px ${FONT}`
      const { words, number } = posterCaption(poster.title, report.kind)
      const captionWidth = number ? POSTER_WIDTH - ctx.measureText(number).width - 6 : POSTER_WIDTH
      const captionTop = top + POSTER_HEIGHT + 18
      captionLines(ctx, words, captionWidth).forEach((line, i) => {
        ctx.fillText(line, x, captionTop + i * CAPTION_LINE_HEIGHT)
      })
      if (number) {
        ctx.fillStyle = MUTED
        ctx.textAlign = 'right'
        ctx.fillText(number, x + POSTER_WIDTH, captionTop + CAPTION_LINE_HEIGHT)
        ctx.textAlign = 'left'
      }
    }
    y += height + ROW_GAP
  }
  if (page) {
    ctx.textAlign = 'right'
    ctx.fillStyle = MUTED
    ctx.font = `15px ${FONT}`
    ctx.fillText(page, WIDTH - MARGIN, height - 23)
  }
  return ctx.canvas
}

export async function makeTierReport(
  report: TierReport,
  format: TierReportFormat,
): Promise<{ file: Blob; missing: number }> {
  if (format === 'html') {
    const { posters, missing } = await embedPosters(report)
    return { file: htmlReport(report, posters), missing }
  }
  const content = headingOf(report)
  const layout = layoutReportHeading(surface(1, 1), content.title, INNER_WIDTH, 2)
  const height = HEADER_TOP + layout.height + HEADER_GAP + boardHeight(report.rows) + MARGIN
  if (format === 'png' && height > MAX_PNG_HEIGHT) {
    throw new Error('Тир-лист слишком высокий для PNG. Доступен экспорт в PDF и HTML.')
  }
  const { posters, missing } = await embedPosters(report)
  const heading = { content, layout, artwork: await loadStatsCardArt() }
  if (format === 'png') {
    return {
      file: await encodeImage(await drawBoard(report, posters, heading, height), 'image/png'),
      missing,
    }
  }
  const pages = tierReportPages(report.rows, layout.height)
  const files: Blob[] = []
  for (const [index, rows] of pages.entries()) {
    const image = await drawBoard(
      { ...report, rows },
      posters,
      heading,
      PDF_HEIGHT,
      `${index + 1} / ${pages.length}`,
    )
    files.push(await encodeImage(image, 'image/jpeg'))
    image.width = 1
  }
  return { file: jpegPagesToPdf(files, { width: WIDTH, height: PDF_HEIGHT }), missing }
}
