import { drawReportHeading, layoutReportHeading, writeReportLine as write } from './report-heading'
import { cardMetricGlyphs, loadStatsCardArt, ratingBarHeights } from './stats-card-art'
import { reportNumber, type Report, type ReportPanel } from './stats-report'

const font = '"Segoe UI", system-ui, sans-serif'
const text = '#152039'
const muted = '#4d5e79'
const line = '#d7dfec'
const blue = '#385deb'

function surface(width: number, height: number, scale = 1): CanvasRenderingContext2D {
  const image = document.createElement('canvas')
  image.width = width * scale
  image.height = height * scale
  const context = image.getContext('2d', { alpha: false })
  if (!context) throw new Error('Не удалось создать изображение')
  context.scale(scale, scale)
  return context
}

export async function reportCard(report: Report): Promise<HTMLCanvasElement> {
  const { card } = report
  if (!card) throw new Error('В отчёте нет карточки')
  const [ink, logo] = await loadStatsCardArt()
  const width = 1120
  const height = 620
  const ctx = surface(width, height)
  ctx.drawImage(ink, 0, 0, width, height)
  ctx.strokeStyle = '#b7b2f539'
  ctx.strokeRect(22.5, 22.5, width - 45, height - 45)

  ctx.drawImage(logo, 60, 42, 44, 44)
  ctx.fillStyle = '#e2dcff'
  ctx.font = `650 25px ${font}`
  ctx.fillText('AniMori', 115, 72)
  ctx.fillStyle = '#edf2ff'
  const bars = ratingBarHeights(card.ratings)
  const titleWidth = bars.length ? 720 : 992
  ctx.font = '700 58px Georgia, serif'
  write(ctx, report.title, 64, 150, titleWidth)
  ctx.fillStyle = '#c9c4e0'
  ctx.font = `23px ${font}`
  const date = report.nickname ? `  ·  ${report.date}` : report.date
  const info = report.nickname + date
  if (ctx.measureText(info).width <= titleWidth) {
    ctx.fillText(info, 66, 190)
  } else {
    const nicknameWidth = titleWidth - ctx.measureText(date).width
    write(ctx, report.nickname, 66, 190, nicknameWidth)
    ctx.fillText(date, 66 + nicknameWidth, 190)
  }

  if (bars.length) {
    ctx.fillStyle = '#ddd2f3'
    ctx.font = `600 16px ${font}`
    ctx.fillText('Мои оценки', 831, 73)
    const fill = ctx.createLinearGradient(0, 92, 0, 165)
    fill.addColorStop(0, '#c2aaff')
    fill.addColorStop(1, '#727de0')
    ctx.fillStyle = fill
    for (const [index, fraction] of bars.entries()) {
      if (fraction) ctx.fillRect(832 + index * 23, 164 - 70 * fraction, 13, 70 * fraction)
    }
    ctx.fillStyle = '#c1afd16b'
    ctx.fillRect(831, 164, 222, 1)
    ctx.fillStyle = '#c9c4e0'
    ctx.font = `15px ${font}`
    ctx.fillText('1', 832, 185)
    ctx.fillText('10', 1037, 185)
  }

  const metricsTop = card.genres.length ? 228 : 260
  for (const [index, [label, value, detail]] of card.metrics.entries()) {
    const x = 64 + (index % 2) * 504
    const y = metricsTop + Math.floor(index / 2) * 126
    const accent = index % 2 ? '#c1a8ff' : '#9eb6ff'
    ctx.fillStyle = '#0b1021b8'
    ctx.fillRect(x, y, 488, 110)
    ctx.strokeStyle = '#a9b5ed3b'
    ctx.strokeRect(x + 0.5, y + 0.5, 487, 109)
    ctx.fillStyle = accent
    ctx.fillRect(x + 1, y + 1, 39, 2)

    ctx.fillStyle = '#c6cce3'
    ctx.font = `21px ${font}`
    ctx.fillText(label, x + 23, y + 32)
    ctx.fillStyle = '#edf2ff'
    ctx.font = `700 43px ${font}`
    write(ctx, value, x + 23, y + 76, 360)
    if (detail) {
      ctx.fillStyle = '#bdc6e1'
      ctx.font = `16px ${font}`
      ctx.fillText(detail, x + 24, y + 98)
    }

    const glyph = cardMetricGlyphs[index]
    if (glyph) {
      ctx.save()
      ctx.translate(x + 407, y + 39)
      ctx.scale(1.45, 1.45)
      ctx.strokeStyle = accent
      ctx.lineWidth = 1.45
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.stroke(new Path2D(glyph))
      ctx.restore()
    }
  }
  if (card.genres.length) {
    ctx.fillStyle = '#ddd2f3'
    ctx.font = `600 17px ${font}`
    ctx.fillText('Чаще всего смотрю', 64, 523)
    ctx.font = `600 19px ${font}`
    let x = 64
    for (const genre of card.genres) {
      const chipWidth = Math.min(300, Math.ceil(ctx.measureText(genre).width) + 32)
      ctx.fillStyle = '#121326db'
      ctx.fillRect(x, 537, chipWidth, 32)
      ctx.strokeStyle = '#ae9bdf67'
      ctx.strokeRect(x + 0.5, 537.5, chipWidth - 1, 31)
      ctx.fillStyle = '#e7dcff'
      write(ctx, genre, x + 16, 559, chipWidth - 32)
      x += chipWidth + 8
    }
  }
  return ctx.canvas
}

export function encodeImage(
  canvas: HTMLCanvasElement,
  type: 'image/png' | 'image/jpeg',
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob?.type === type) resolve(blob)
        else reject(new Error('Не удалось подготовить изображение'))
      },
      type,
      0.94,
    )
  })
}

const pageWidth = 794
const pageHeight = 1123
const margin = 52
const bottom = pageHeight - 66
const width = pageWidth - 2 * margin

async function reportPages(report: Report): Promise<Blob[]> {
  const artwork = await loadStatsCardArt()
  const [, logo] = artwork
  const pages: Blob[] = []
  let ctx = surface(pageWidth, pageHeight, 2)
  let y = 0

  function startPage(first: boolean) {
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, pageWidth, pageHeight)
    if (first) {
      const top = 36
      const layout = layoutReportHeading(ctx, report.title, width)
      drawReportHeading(ctx, report, artwork, margin, top, layout)
      y = top + layout.height + 16
      return
    }

    ctx.drawImage(logo, margin, 35, 25, 25)
    ctx.fillStyle = blue
    ctx.font = `650 17px ${font}`
    ctx.fillText('AniMori', margin + 32, 54)
    ctx.fillStyle = muted
    ctx.font = `14px ${font}`
    ctx.textAlign = 'right'
    ctx.fillText(report.date, pageWidth - margin, 54)
    ctx.textAlign = 'left'
    ctx.fillStyle = line
    ctx.fillRect(margin, 67, width, 1)
    y = 96
  }

  async function endPage() {
    ctx.fillStyle = line
    ctx.fillRect(margin, bottom + 12, width, 1)
    ctx.fillStyle = muted
    ctx.font = `13px ${font}`
    ctx.textAlign = 'right'
    ctx.fillText(String(pages.length + 1), pageWidth - margin, bottom + 33)
    pages.push(await encodeImage(ctx.canvas, 'image/jpeg'))
  }

  async function reserve(height: number): Promise<boolean> {
    if (y + height <= bottom) return false
    await endPage()
    ctx = surface(pageWidth, pageHeight, 2)
    startPage(false)
    return true
  }

  function heading(title: string, depth: number) {
    const size = depth === 0 ? 27 : 18
    ctx.fillStyle = depth === 0 ? blue : text
    ctx.font = `700 ${size}px ${font}`
    write(ctx, title, margin, y + size, width)
    y += size + 13
  }

  function caption(value: string) {
    ctx.fillStyle = muted
    ctx.font = `14px ${font}`
    write(ctx, value, margin, y + 15, width)
    y += 24
  }

  async function panel({ title, note, content }: ReportPanel, depth: number): Promise<void> {
    await reserve(panelStart({ title, note, content }, depth))
    if (title) heading(title, depth)
    if (note) caption(note)

    switch (content.kind) {
      case 'group':
        if (content.items.length === 0) caption('Нет данных')
        for (const item of content.items) await panel(item, depth + 1)
        break
      case 'metrics':
        for (let index = 0; index < content.items.length; index += 2) {
          await reserve(80)
          for (const [column, [label, value]] of content.items.slice(index, index + 2).entries()) {
            const x = margin + (column * (width + 10)) / 2
            const cell = (width - 10) / 2
            ctx.fillStyle = '#f1f5fc'
            ctx.fillRect(x, y, cell, 65)
            ctx.fillStyle = muted
            ctx.font = `14px ${font}`
            write(ctx, label, x + 12, y + 21, cell - 24)
            ctx.fillStyle = text
            ctx.font = `700 23px ${font}`
            write(ctx, value, x + 12, y + 48, cell - 24)
          }
          y += 74
        }
        break
      case 'table': {
        if (!content.rows.length) {
          caption('Нет данных')
          break
        }
        const numericShare = content.columns.length <= 3 ? 0.34 : 0.52
        const numeric = (width * numericShare) / Math.max(1, content.columns.length - 1)
        const columnWidth = width - numeric * (content.columns.length - 1)
        function row(cells: string[], lines: string[], header = false) {
          const height = 13 + 16 * lines.length
          ctx.fillStyle = header ? '#eaf0fa' : line
          ctx.fillRect(margin, header ? y : y + height - 1, width, header ? height : 1)
          ctx.fillStyle = header ? muted : text
          ctx.font = `${header ? '650 ' : ''}14px ${font}`
          ctx.textAlign = 'left'
          lines.forEach((value, index) =>
            write(ctx, value, margin + 7, y + 20 + 16 * index, columnWidth - 14),
          )
          ctx.textAlign = 'right'
          for (let index = 1; index < cells.length; index += 1) {
            write(
              ctx,
              cells[index]!,
              margin + columnWidth + index * numeric - 7,
              y + 20,
              numeric - 14,
            )
          }
          ctx.textAlign = 'left'
          y += height
        }
        const headers = [content.columns[0] ?? '']
        row(content.columns, headers, true)
        for (const cells of content.rows) {
          ctx.font = `14px ${font}`
          const lines = wrapTitle(ctx, cells[0] ?? '', columnWidth - 14)
          if (await reserve(13 + 16 * lines.length)) {
            heading(`${title} (продолжение)`, depth)
            row(content.columns, headers, true)
          }
          row(cells, lines)
        }
        break
      }
      case 'bars': {
        if (!content.items.length) caption('Нет данных')
        const max = Math.max(1, ...content.items.map(([, value]) => value))
        for (const [label, value] of content.items) {
          if (await reserve(28)) heading(`${title} (продолжение)`, depth)
          ctx.font = `14px ${font}`
          ctx.fillStyle = text
          write(ctx, label, margin, y + 17, 146)
          ctx.fillStyle = '#eaf0fa'
          ctx.fillRect(margin + 158, y + 7, width - 220, 12)
          ctx.fillStyle = blue
          ctx.fillRect(margin + 158, y + 7, ((width - 220) * value) / max, 12)
          ctx.textAlign = 'right'
          ctx.fillText(reportNumber(value), pageWidth - margin, y + 17)
          ctx.textAlign = 'left'
          y += 24
        }
        break
      }
      case 'scatter': {
        if (!content.points.length) {
          caption('Нет данных')
          break
        }
        const left = margin + 27
        const base = y + 187
        const chartWidth = width - 39
        ctx.fillStyle = muted
        ctx.font = `13px ${font}`
        ctx.fillText('Моя оценка', left, y + 10)
        for (const tick of [0, 2, 4, 6, 8, 10]) {
          const at = base - tick * 16
          ctx.fillStyle = line
          ctx.fillRect(left, at, chartWidth, 1)
          ctx.fillStyle = muted
          ctx.fillText(String(tick), left - 21, at + 4)
          ctx.fillText(String(tick), left + (tick * chartWidth) / 10 - 3, base + 19)
        }
        ctx.strokeStyle = muted
        ctx.setLineDash([4, 5])
        ctx.beginPath()
        ctx.moveTo(left, base)
        ctx.lineTo(left + chartWidth, base - 160)
        ctx.stroke()
        ctx.setLineDash([])
        ctx.fillStyle = '#385deb9e'
        for (const { community, own } of content.points) {
          ctx.beginPath()
          ctx.arc(left + (community * chartWidth) / 10, base - own * 16, 3, 0, Math.PI * 2)
          ctx.fill()
        }
        ctx.fillStyle = muted
        ctx.textAlign = 'center'
        ctx.fillText(content.xLabel, left + chartWidth / 2, base + 38)
        ctx.textAlign = 'left'
        y = base + 43
        break
      }
    }
    y += 12
  }

  startPage(true)
  for (const section of report.sections) await panel(section, 0)
  await endPage()
  return pages
}

function wrapTitle(ctx: CanvasRenderingContext2D, value: string, width: number): string[] {
  const lines: string[] = []
  let current = ''
  for (const word of value.split(/\s+/)) {
    const next = current ? `${current} ${word}` : word
    if (current && ctx.measureText(next).width > width) {
      lines.push(current)
      current = word
    } else {
      current = next
    }
    if (lines.length === 4) {
      current += '…'
      break
    }
  }
  lines.push(current)
  return lines
}

function panelStart({ title, note, content }: ReportPanel, depth: number): number {
  const header = (title ? (depth === 0 ? 40 : 31) : 0) + (note ? 24 : 0)
  switch (content.kind) {
    case 'metrics':
      return header + 80
    case 'bars':
      return header + 28
    case 'scatter':
      return header + (content.points.length ? 242 : 24)
    case 'table':
      return header + (content.rows.length ? 122 : 24)
    case 'group': {
      const first = content.items[0]
      return header + (first ? panelStart(first, depth + 1) : 24)
    }
  }
}

/** Write one JPEG XObject per page. PDF stream lengths include image bytes and exclude delimiters. */
export function jpegPagesToPdf(
  pages: readonly Blob[],
  size: { width: number; height: number },
): Blob {
  const parts: BlobPart[] = []
  const offsets = [0]
  let length = 0
  const encoder = new TextEncoder()
  function append(piece: string | Blob) {
    const bytes = typeof piece === 'string' ? encoder.encode(piece) : piece
    parts.push(bytes)
    length += bytes instanceof Blob ? bytes.size : bytes.byteLength
  }
  function object(id: number, body: string, stream?: Blob) {
    offsets[id] = length
    append(`${id} 0 obj\n${body}\n`)
    if (stream) {
      append('stream\n')
      append(stream)
      append('\nendstream\n')
    }
    append('endobj\n')
  }
  const pdfWidth = 595.28
  const pdfHeight = Math.round(((pdfWidth * size.height) / size.width) * 100) / 100
  append('%PDF-1.4\n%âãÏÓ\n')
  object(1, '<< /Type /Catalog /Pages 2 0 R >>')
  object(
    2,
    `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, index) => `${3 + index * 3} 0 R`).join(' ')}] >>`,
  )
  for (const [index, image] of pages.entries()) {
    const id = 3 + index * 3
    object(
      id,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pdfWidth} ${pdfHeight}] /Resources << /XObject << /Im0 ${id + 1} 0 R >> >> /Contents ${id + 2} 0 R >>`,
    )
    object(
      id + 1,
      `<< /Type /XObject /Subtype /Image /Width ${size.width} /Height ${size.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${image.size} >>`,
      image,
    )
    const content = new Blob([`q\n${pdfWidth} 0 0 ${pdfHeight} 0 0 cm\n/Im0 Do\nQ\n`])
    object(id + 2, `<< /Length ${content.size} >>`, content)
  }
  const xref = length
  append(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`)
  offsets.slice(1).forEach((offset) => append(`${String(offset).padStart(10, '0')} 00000 n \n`))
  append(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`)
  return new Blob(parts, { type: 'application/pdf' })
}

export async function reportPdf(report: Report): Promise<Blob> {
  if (report.card) {
    const card = await reportCard(report)
    return jpegPagesToPdf([await encodeImage(card, 'image/jpeg')], card)
  }
  return jpegPagesToPdf(await reportPages(report), { width: pageWidth * 2, height: pageHeight * 2 })
}
