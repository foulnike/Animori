import { expect, it } from 'vitest'
import { settings } from '@/core/settings'
import { homeSlides, reserveSlides } from '../../../packages/discovery/home-slides'
import { selectHomeSlides } from '../../../packages/discovery/use-home-hero'

it('для каждой замены есть свои локальные изображения и русский текст', () => {
  const all = [...homeSlides, ...reserveSlides]
  expect(homeSlides).toHaveLength(10)
  expect(new Set(all.map((item) => item.mediaId)).size).toBe(all.length)
  for (const slide of all) {
    expect(slide.title).toMatch(/[а-яё]/i)
    expect(slide.description).toMatch(/[а-яё]/i)
    expect(slide.description.length).toBeLessThanOrEqual(100)
    expect(slide.detailedDescription.length).toBeGreaterThan(slide.description.length)
    expect(slide.detailedDescription.length).toBeLessThanOrEqual(200)
    expect(slide.image).toContain(slide.mediaId + '-art.webp')
    expect(slide.poster).toContain(slide.mediaId + '-cover.webp')
  }
})

it('сохраняет десять разных слайдов при обычной и максимальной фильтрации', () => {
  const original = { ...settings }
  try {
    settings.showAdult = false
    settings.adultMode = 'none'
    expect(selectHomeSlides()).toEqual(homeSlides)
    settings.adultMode = 'full'
    const ids = selectHomeSlides().map((s) => s.mediaId)
    expect(ids).toHaveLength(10)
    expect(new Set(ids).size).toBe(10)
    expect(ids.filter((id) => [21507, 457, 20722].includes(id))).toHaveLength(3)
    expect(ids.filter((id) => [120377, 21519, 30].includes(id))).toHaveLength(0)
    settings.adultTagRules = Object.fromEntries(
      Object.keys(settings.adultTagRules).map((key) => [
        key,
        { threshold: 0, hideInPartial: true },
      ]),
    )
    for (const mode of ['full', 'partial'] as const) {
      settings.adultMode = mode
      const strict = selectHomeSlides()
      expect(strict).toHaveLength(10)
      expect(new Set(strict.map((s) => s.mediaId)).size).toBe(10)
      expect(strict.every((s) => !s.tags.length)).toBe(true)
    }
  } finally {
    Object.assign(settings, original)
  }
})
