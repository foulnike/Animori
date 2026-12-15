import { inkUrl, logoUrl, type loadStatsCardArt } from './stats-card-art'

export interface ReportHeading {
  title: string
  date: string
  nickname?: string
}

export type ReportArtwork = Awaited<ReturnType<typeof loadStatsCardArt>>

const dateFormatter = new Intl.DateTimeFormat('ru', { dateStyle: 'medium' })
const baseWidth = 690
const baseHeight = 140
const titleLeading = 47
const titleFont = '700 43px Georgia, serif'
const labelFont = '"Segoe UI", system-ui, sans-serif'
const textInset = 24

export function formatReportDate(): string {
  return dateFormatter.format(new Date())
}

export const reportInkMarkup = `<img class="report-ink" src="${inkUrl}" alt="">`
export const reportBrandMarkup = `<p class="report-brand"><img src="${logoUrl}" alt="">AniMori</p>`

export function escapeReportText(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!,
  )
}

export function reportHeadingMarkup({ title, date, nickname }: ReportHeading): string {
  return `<header class="report-head">
    ${reportInkMarkup}
    <div class="report-head-meta">${reportBrandMarkup}<p>${escapeReportText(date)}</p></div>
    <h1>${escapeReportText(title)}</h1>
    ${nickname ? `<p class="report-nickname">${escapeReportText(nickname)}</p>` : ''}
  </header>`
}

export function writeReportLine(
  ctx: CanvasRenderingContext2D,
  value: string,
  x: number,
  y: number,
  maxWidth: number,
): void {
  const characters = Array.from(value)
  if (ctx.measureText(value).width > maxWidth) {
    do characters.pop()
    while (characters.length && ctx.measureText(characters.join('') + '…').width > maxWidth)
    value = characters.join('') + '…'
  }
  ctx.fillText(value, x, y, maxWidth)
}

export function wrapReportText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const chars = Array.from(text.replace(/\s+/g, ' ').trim())
  const lines: string[] = []
  while (chars.length > 0 && lines.length < maxLines) {
    let length = 1
    while (
      length < chars.length &&
      ctx.measureText(chars.slice(0, length + 1).join('')).width <= maxWidth
    )
      length++
    if (length < chars.length && lines.length + 1 === maxLines) {
      while (length > 1 && ctx.measureText(chars.slice(0, length).join('') + '…').width > maxWidth)
        length--
      lines.push(chars.slice(0, length).join('') + '…')
      break
    }
    if (length < chars.length && chars[length] !== ' ') {
      const wordEnd = chars.slice(0, length).lastIndexOf(' ')
      if (wordEnd > 0) length = wordEnd
    }
    lines.push(chars.splice(0, length).join(''))
    if (chars[0] === ' ') chars.shift()
  }
  return lines
}

export function reportHeadingHeight(width: number, lines = 1): number {
  return Math.ceil(((baseHeight + (lines - 1) * titleLeading) * width) / baseWidth)
}

export function layoutReportHeading(
  ctx: CanvasRenderingContext2D,
  title: string,
  width: number,
  maxLines = 1,
) {
  ctx.save()
  ctx.font = titleFont
  const lines =
    maxLines > 1 ? wrapReportText(ctx, title, baseWidth - 2 * textInset, maxLines) : [title]
  ctx.restore()
  return {
    lines,
    height: reportHeadingHeight(width, Math.max(1, lines.length)),
    scale: width / baseWidth,
  }
}

export function drawReportHeading(
  ctx: CanvasRenderingContext2D,
  heading: ReportHeading,
  [ink, logo]: ReportArtwork,
  x: number,
  y: number,
  layout: ReturnType<typeof layoutReportHeading>,
): void {
  const { lines, height, scale } = layout
  const localHeight = height / scale
  const crop = (ink.width * localHeight) / baseWidth
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(scale, scale)
  ctx.drawImage(ink, 0, (ink.height - crop) / 2, ink.width, crop, 0, 0, baseWidth, localHeight)
  const shade = ctx.createLinearGradient(0, 0, baseWidth, 0)
  shade.addColorStop(0, '#090c168c')
  shade.addColorStop(0.8, '#090c1600')
  ctx.fillStyle = shade
  ctx.fillRect(0, 0, baseWidth, localHeight)
  ctx.strokeStyle = '#b7b2f539'
  ctx.strokeRect(9.5, 9.5, baseWidth - 19, localHeight - 19)

  const right = baseWidth - textInset
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.drawImage(logo, textInset, 17, 30, 30)
  ctx.fillStyle = '#e2dcff'
  ctx.font = `650 18px ${labelFont}`
  ctx.fillText('AniMori', textInset + 37, 39)
  ctx.textAlign = 'right'
  ctx.fillStyle = '#c9c4e0'
  ctx.font = `14px ${labelFont}`
  ctx.fillText(heading.date, right, 38)

  ctx.textAlign = 'left'
  ctx.fillStyle = '#edf2ff'
  ctx.font = titleFont
  lines.forEach((value, index) => {
    writeReportLine(ctx, value, textInset, 91 + index * titleLeading, right - textInset)
  })
  if (heading.nickname) {
    ctx.fillStyle = '#c9c4e0'
    ctx.font = `17px ${labelFont}`
    writeReportLine(ctx, heading.nickname, textInset, localHeight - 23, right - textInset)
  }
  ctx.restore()
}
