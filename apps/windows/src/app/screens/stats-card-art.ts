import logoUrl from '../../../src-tauri/icons/128x128.png?inline'
// Кадр симуляции из home-ink.ts для офлайн-карточек всех форматов.
import inkUrl from './stats-card-ink.png?inline'

export { inkUrl, logoUrl }

export const cardMetricGlyphs = [
  'M3 12c2.4-3.6 5.4-5.3 9-5.3s6.6 1.7 9 5.3c-2.4 3.6-5.4 5.3-9 5.3S5.4 15.6 3 12z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  'M4 7h3m-3 5h3m-3 5h3M11 5l9 7-9 7z',
  'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z M12 7v5l3 2',
  'm12 3 2.8 5.6 6.2.9-4.5 4.4 1.1 6.2-5.6-2.9-5.6 2.9 1.1-6.2-4.5-4.4 6.2-.9z',
] as const

export function ratingBarHeights(counts: readonly number[]) {
  const maximum = Math.max(0, ...counts)
  return maximum > 0 ? counts.map((count) => count / maximum) : []
}

function decodeImage(src: string): Promise<HTMLImageElement> {
  const image = new Image()
  image.src = src
  return image.decode().then(() => image)
}

let artwork: Promise<[HTMLImageElement, HTMLImageElement]> | undefined

export function loadStatsCardArt() {
  artwork ??= Promise.all([decodeImage(inkUrl), decodeImage(logoUrl)]).catch((error: unknown) => {
    artwork = undefined
    throw error
  })
  return artwork
}
