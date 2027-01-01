import { createApp, nextTick } from 'vue'
import FeatureScene from '../../../packages/onboarding/src/FeatureScene.vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { installMockBridge, type MockBridgeHandle } from '@core-tests/bridge-module'
import { assets } from '@/app/onboarding'
import { DOCUMENTS } from '../../../packages/onboarding/src/legal'
import { needsOnboarding } from '../../../packages/onboarding/src/first-launch'
import { showOnboarding } from '../../../packages/onboarding/src/launch'

let mock: MockBridgeHandle

beforeEach(() => {
  mock = installMockBridge()
})

describe('первый запуск AniMori', () => {
  it('переключает обе серии вместе с датой и повторяет неделю', async () => {
    vi.useFakeTimers()
    const root = document.createElement('div')
    const app = createApp(FeatureScene, { scene: 'calendar' })
    try {
      app.mount(root)
      const titles = new Set<string>()
      for (let i = 0; i < 7; i++) {
        expect(root.querySelector('.week .active b')?.textContent).toBe(String(12 + i))
        const cards = root.querySelectorAll('.airing:not(.program-leave-active)')
        expect(cards).toHaveLength(2)
        for (const card of cards) titles.add(card.querySelector('span')!.textContent!)
        await vi.advanceTimersByTimeAsync(2400)
      }
      expect(titles.size).toBe(14)
      expect(root.querySelector('.week .active b')?.textContent).toBe('12')
    } finally {
      app.unmount()
      vi.useRealTimers()
    }
  })

  it('пропускает знакомство у прежней установки', async () => {
    await mock.bridge.storage.set('am_splash_round', { rest: [2, 1], last: 0 })
    expect(await needsOnboarding()).toBe(false)
  })

  it('показывает анимированные сцены, требует согласие и закрывается после сохранения', async () => {
    const root = document.createElement('div')
    const shown = vi.fn()
    const write = vi.spyOn(mock.bridge.storage, 'set').mockRejectedValueOnce(new Error('disk'))
    expect(await needsOnboarding()).toBe(true)

    const accepted = vi.fn()
    const completed = showOnboarding(root, assets, shown, accepted)
    const next = root.querySelector<HTMLButtonElement>('.am-intro__next')!
    const heading = () => root.querySelector('h1')?.textContent
    expect(shown).toHaveBeenCalledOnce()
    expect(heading()).toBe('AniMori')
    const flower = root.querySelector('.gem')
    expect(flower).not.toBeNull()
    expect(root.querySelector('.stage')?.getAttribute('aria-hidden')).toBe('true')
    next.click()
    await nextTick()
    expect(heading()).toBe('Политика и условия')
    expect(next.disabled).toBe(true)
    expect(await needsOnboarding()).toBe(true)

    const documents = [...root.querySelectorAll<HTMLAnchorElement>('.am-intro__documents a')]
    expect(documents.map((link) => link.getAttribute('href'))).toEqual(
      DOCUMENTS.map((doc) => doc.url),
    )
    expect(root.textContent).not.toContain('Источники и права')
    for (const [index, link] of documents.entries()) {
      link.click()
      expect(mock.bridge.shell.openExternal).toHaveBeenLastCalledWith(DOCUMENTS[index]?.url)
    }
    expect(next.disabled).toBe(true)
    const consent = root.querySelector<HTMLInputElement>('input[type="checkbox"]')!
    consent.checked = true
    consent.dispatchEvent(new Event('change', { bubbles: true }))
    await nextTick()
    expect(next.disabled).toBe(false)
    expect(accepted).not.toHaveBeenCalled()
    next.click()
    await nextTick()
    expect(accepted).toHaveBeenCalledOnce()
    expect(heading()).toBe('Что посмотреть сегодня?')
    expect(root.querySelector('[role=progressbar]')?.getAttribute('aria-valuemax')).toBe('11')
    root.querySelector<HTMLButtonElement>('.am-intro__actions button')!.click()
    await nextTick()
    expect(root.querySelector('input[type="checkbox"]')).not.toBeNull()
    next.click()
    await nextTick()
    expect(accepted).toHaveBeenCalledOnce()
    const scene = () => Array.from(root.querySelectorAll<HTMLElement>('.layer')).at(-1)!
    const art = new Set<string>()
    function checkArt() {
      const images = new Set(Array.from(scene().querySelectorAll('img'), (img) => img.src))
      for (const src of images) {
        expect(art.has(src), src).toBe(false)
        art.add(src)
      }
    }
    checkArt()
    expect(scene().dataset.scene).toBe('pick')
    expect(root.querySelector('.stage button')).toBeNull()

    for (const name of ['lists', 'transfer', 'calendar', 'franchise', 'player', 'stats', 'cloud']) {
      next.click()
      await nextTick()
      expect(scene().dataset.scene).toBe(name)
      checkArt()
      expect(root.querySelector('.gem')).toBe(flower)
      if (name === 'franchise') expect(scene().querySelectorAll('.chapter')).toHaveLength(4)
      if (name === 'stats') expect(scene().querySelector('.histogram')).not.toBeNull()
      if (name === 'lists') {
        expect(scene().querySelectorAll('.cover img')).toHaveLength(20)
        expect(scene().querySelectorAll('.badge svg')).toHaveLength(20)
      }
      if (name === 'transfer') {
        expect(heading()).toBe('Ведите списки')
        expect(scene().querySelectorAll('.am-brand')).toHaveLength(3)
        expect(
          Array.from(scene().querySelectorAll('.logoWall'), (el) =>
            el.lastChild?.textContent?.trim(),
          ),
        ).toEqual(['AniList', 'MAL', 'Shikimori'])
        expect(root.querySelector('.am-intro__copy')?.textContent).toContain('XML-файл')
      }
    }
    expect(scene().querySelectorAll('.cover')).toHaveLength(4)
    next.click()
    await nextTick()
    expect(heading()).toBe('Приятного просмотра')
    checkArt()
    expect(root.querySelector('.am-intro__repository')).not.toBeNull()

    next.click()
    await vi.waitFor(() => expect(root.querySelector('[role="alert"]')).not.toBeNull())
    expect(heading()).toBe('Приятного просмотра')
    expect(await needsOnboarding()).toBe(true)

    next.click()
    await completed
    expect(write).toHaveBeenLastCalledWith('am_onboarding_completed', true)
    expect(await needsOnboarding()).toBe(false)
    expect(root.childElementCount).toBe(0)
  })
})
