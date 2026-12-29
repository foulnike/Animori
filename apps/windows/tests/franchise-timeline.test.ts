import { createApp, nextTick } from 'vue'
import { expect, it, vi } from 'vitest'
import { statusList } from '../src/app/labels'
import FranchiseTimeline from '../../../packages/discovery/shelves/FranchiseTimeline.vue'
import type { FranchiseWork } from '@/core/franchise'
vi.mock('@/core/collection', () => ({
  getEntry: (id: number) => (id === 1 ? { status: 'CURRENT', progress: 3 } : undefined),
}))

it.each(['windows', 'android', 'android-tv'] as const)(
  'Франшиза на %s сохраняет прокрутку вкладок и открывает выбранную часть',
  async (platform) => {
    const rows: FranchiseWork[] = Array.from({ length: 103 }, (_, i) => ({
      mediaId: i + 1,
      malId: i + 1,
      name: 'Часть ' + (i + 1),
      stage: null,
      kind: 'TV',
      year: 2000,
      date: null,
      title: null,
      type: 'ANIME',
      cover: null,
      isAdult: false,
      regulated: i === 0,
      episodes: 12,
      links: i === 0 ? [{ target: 2, relation: 'sequel' }] : [],
    }))
    const open = vi.fn()
    const host = document.createElement('div')
    document.body.append(host)
    const app = createApp(FranchiseTimeline, {
      platform,
      rows,
      current: 1,
      open,
      seen: vi.fn(),
      play: (work: FranchiseWork) =>
        work.mediaId === 1 ? 'yes' : work.mediaId === 2 ? 'no' : 'checking',
      hint: (w: FranchiseWork) => w.name,
      nameOf: (w: FranchiseWork) => w.name,
      statuses: statusList(),
      statusOf: () => null,
    })
    app.directive('tip', {}).directive('seen', {}).mount(host)
    try {
      await nextTick()
      const viewport = host.querySelector<HTMLElement>('.viewport')!
      const panel = host.querySelector<HTMLElement>('.story')!
      const animate = vi.fn(() => ({ cancel: vi.fn() }))
      if (platform === 'android') {
        panel.getBoundingClientRect = () =>
          new DOMRect(0, 0, 320, viewport.querySelectorAll('.work').length <= 2 ? 300 : 402)
        Object.defineProperty(panel, 'animate', { value: animate })
      }
      const tabs = host.querySelectorAll<HTMLButtonElement>('.tabs button:not(.date)')
      expect(host.querySelectorAll('.head button:not(.date):not(.jump)')).toHaveLength(0)
      if (platform === 'android-tv') {
        expect(host.querySelector('.am-bar .am-board-count')?.textContent).toBe('103')
        expect(host.querySelector('.tabs button:first-child')?.classList.contains('date')).toBe(
          true,
        )
      }
      expect(viewport.classList.contains('linear')).toBe(platform !== 'android')
      expect(viewport.querySelectorAll('.work')).toHaveLength(2)
      expect(viewport.querySelector('[aria-current=true]')?.textContent).toContain('Часть 1')
      const art = viewport.querySelector('[aria-current=true] .cover')!
      expect(art.querySelector('.am-adult-chip--blue svg path')).not.toBeNull()
      expect(
        art.querySelector('.am-tile__list-status[data-list-status="CURRENT"] svg path'),
      ).not.toBeNull()
      expect(art.querySelector('.am-tile__play')?.getAttribute('aria-label')).toBe(
        'Можно посмотреть',
      )
      expect(art.querySelector<HTMLElement>('.am-tile__fill')?.style.width).toBe('25%')
      expect(viewport.querySelector('button .am-tile__play--none')).not.toBeNull()
      tabs[1]!.click()
      await nextTick()
      expect(viewport.querySelectorAll('.work')).toHaveLength(101)
      if (platform === 'android')
        expect(animate).toHaveBeenCalledWith(
          [{ height: '300px' }, { height: '402px' }],
          expect.anything(),
        )
      expect(
        viewport.querySelector(platform === 'android-tv' ? '.am-checking' : '.am-play-checking'),
      ).not.toBeNull()
      if (platform === 'android-tv') {
        expect(viewport.querySelectorAll('.track')).toHaveLength(1)
        const track = viewport.querySelector<HTMLElement>('.track')!
        track.scrollLeft = 432
        track.querySelectorAll<HTMLButtonElement>('button')[4]!.focus()
      } else viewport.scrollTop = 432
      tabs[0]!.click()
      await nextTick()
      if (platform === 'android')
        expect(animate).toHaveBeenLastCalledWith(
          [{ height: '402px' }, { height: '300px' }],
          expect.anything(),
        )
      tabs[1]!.click()
      await nextTick()
      if (platform === 'android-tv') {
        expect(viewport.scrollTop).toBe(0)
        expect(viewport.querySelector('.track')?.scrollLeft).toBe(432)
        expect(viewport.querySelector('[data-am-resume]')?.textContent).toContain('Часть 7')
      } else expect(viewport.scrollTop).toBe(432)
      expect(open).not.toHaveBeenCalled()
      viewport.querySelector<HTMLButtonElement>('button.work')!.click()
      expect(open).toHaveBeenCalledWith(rows[2])
      host.querySelector<HTMLButtonElement>('button.date')!.click()
      await nextTick()
      expect(viewport.querySelectorAll('.work')).toHaveLength(103)
      if (platform === 'android-tv') {
        const current = viewport.querySelector<HTMLButtonElement>('[aria-current=true]')!
        current.focus()
        expect(document.activeElement).toBe(current)
        current.click()
        expect(open).toHaveBeenCalledTimes(1)
        expect(viewport.classList.contains('linear')).toBe(true)
      }
    } finally {
      app.unmount()
      host.remove()
    }
  },
)
