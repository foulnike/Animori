import { fetchShelfPack } from '@/api/anilist-catalog'
import { fetchFeaturedStudios, fetchStudioWorks } from '@/api/anilist-media'
import { adultAllowed } from '@/core/adult'
import { primePlayable } from '@/core/playable'
import { studioLogos } from '@/core/studio-logos'
import { isDefaultArt } from '../discovery/shelves/catalog-art'

async function studios(active: () => boolean) {
  const [first] = await fetchFeaturedStudios()
  if (!first || !active()) return
  await Promise.allSettled([studioLogos(), fetchStudioWorks(first.studioId, 1, [], 'SCORE_DESC')])
}

async function covers(urls: string[], active: () => boolean) {
  while (active() && urls.length) {
    const url = urls.shift()
    if (!url) return
    await new Promise<void>((resolve) => {
      const image = new Image()
      image.fetchPriority = 'low'
      image.decoding = 'async'
      image.onload = image.onerror = () => resolve()
      image.src = url
    })
  }
}

async function catalog(tv: boolean, active: () => boolean) {
  const pack = await fetchShelfPack()
  if (!active()) return
  const items = [pack.airing, pack.trending, pack.top].flatMap((page) =>
    page.items.filter((row) => adultAllowed(row.isAdult, row.tags)).slice(0, tv ? 4 : 6),
  )
  const urls = [
    ...new Set(
      items.map((item) => item.cover).filter((url): url is string => !!url && !isDefaultArt(url)),
    ),
  ]
  void primePlayable(items.map((item) => item.mediaId)).catch(() => undefined)
  await Promise.all(Array.from({ length: tv ? 1 : 2 }, () => covers(urls, active)))
}

export async function warmHome(calendar: () => Promise<void>, tv: boolean, active: () => boolean) {
  if (!active()) return
  const schedule = async () => {
    if (active()) await calendar()
  }
  const secondary = async () => {
    if (tv) await schedule().catch(() => undefined)
    if (active()) await studios(active)
  }
  const tasks = [catalog(tv, active), secondary()]
  if (!tv) tasks.push(schedule())
  await Promise.allSettled(tasks)
}
