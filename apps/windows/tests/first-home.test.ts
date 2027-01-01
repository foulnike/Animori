import { describe, it, vi, expect } from 'vitest'
import { firstCalendar } from '../../../packages/startup/first-calendar'
import { prepareFirstHome, startCatalogData } from '../../../packages/startup/first-home'
import { warmHome } from '../../../packages/startup/warm-home'
import { fetchShelfPack } from '@/api/anilist-catalog'
import { fetchFeaturedStudios } from '@/api/anilist-media'
import { startKodikIndex } from '@/core/kodik-index'
import { updateDatasetNamesInBackground } from '@/core/dataset-names'

vi.mock('@/api/anilist-catalog', () => ({
  fetchShelfPack: vi.fn().mockRejectedValue(new Error('offline')),
}))
vi.mock('@/api/anilist-media', () => ({ fetchFeaturedStudios: vi.fn().mockResolvedValue([]) }))
vi.mock('@/core/adult', () => ({ adultAllowed: vi.fn() }))
vi.mock('@/core/studio-logos', () => ({ studioLogos: vi.fn() }))
vi.mock('@/core/playable', () => ({ primePlayable: vi.fn() }))
vi.mock('@/core/kodik-index', () => ({ startKodikIndex: vi.fn() }))
vi.mock('@/core/dataset-names', () => ({
  initDatasetNames: vi.fn().mockResolvedValue(false),
  updateDatasetNamesInBackground: vi.fn().mockResolvedValue('updated'),
}))

describe('first launch', () => {
  it('waits for consent, shares updates and isolates offline shelves', async () => {
    const calendar = vi.fn().mockResolvedValue(undefined)
    const preview = prepareFirstHome(calendar)
    await vi.dynamicImportSettled()
    expect(startKodikIndex).not.toHaveBeenCalled()
    expect(updateDatasetNamesInBackground).not.toHaveBeenCalled()
    expect(fetchShelfPack).not.toHaveBeenCalled()
    expect(calendar).not.toHaveBeenCalled()
    preview.accept()
    await vi.waitFor(() => expect(calendar).toHaveBeenCalledOnce())
    preview.finish()
    startCatalogData()
    expect(updateDatasetNamesInBackground).toHaveBeenCalledOnce()
    expect(startKodikIndex).toHaveBeenCalledOnce()
    expect(fetchShelfPack).toHaveBeenCalledOnce()
    expect(fetchFeaturedStudios).toHaveBeenCalledOnce()
  })
  it('shares a pending schedule only for the first visit', async () => {
    const load = vi.fn().mockResolvedValue(undefined)
    const schedule = firstCalendar(load, () => true)
    const pending = schedule.warm()
    expect(schedule.load([1])).toBe(pending)
    await schedule.load([2])
    expect(load.mock.calls).toEqual([[[]], [[2]]])
  })
  it('drops failed or obsolete schedules', async () => {
    for (const stale of [false, true]) {
      const load = vi.fn().mockResolvedValue(undefined)
      if (!stale) load.mockRejectedValueOnce(new Error('offline'))
      const schedule = firstCalendar(load, () => !stale)
      await schedule.warm()
      await schedule.load([])
      expect(load).toHaveBeenCalledTimes(2)
    }
  })
  it('skips queued TV work if the user has finished', async () => {
    vi.mocked(fetchFeaturedStudios).mockClear()
    let active = true
    await warmHome(
      async () => {
        active = false
      },
      true,
      () => active,
    )
    expect(fetchFeaturedStudios).not.toHaveBeenCalled()
  })
})
