import { createApp, nextTick } from 'vue'
import { expect, it, vi } from 'vitest'

import type { MediaBrief, SearchPage } from '@/api/anilist-media'
import SearchScreen from '@/app/screens/SearchScreen.vue'
import { searchWord } from '@/app/search-keep'
import { searchCatalog } from '@/core/media-search'
import { installMockBridge, resetMockBridge } from '@core-tests/bridge-module'

vi.mock('@/core/media-search', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/core/media-search')>()),
  searchCatalog: vi.fn(),
}))
vi.mock('@/core/media-title', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/core/media-title')>()),
  prefetchRussianNames: vi.fn().mockResolvedValue(undefined),
}))

const brief: MediaBrief = {
  mediaId: 1,
  malId: 1,
  type: 'ANIME',
  format: 'TV',
  status: 'FINISHED',
  episodes: 12,
  chapters: null,
  duration: 24,
  seasonYear: 2021,
  averageScore: 80,
  isAdult: false,
  tags: null,
  romaji: '86',
  english: null,
  native: null,
  cover: null,
  color: null,
  airingEpisode: null,
  airingAt: null,
  ownEntry: null,
}

it('показывает короткий запрос по Enter, отбрасывает старый ответ и повторяет добор страницы', async () => {
  installMockBridge()
  const old = Promise.withResolvers<SearchPage>()
  vi.mocked(searchCatalog)
    .mockReturnValueOnce(old.promise)
    .mockResolvedValueOnce({ items: [brief], hasNext: true, total: null })
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce({
      items: [{ ...brief, mediaId: 2, romaji: '86 Part 2' }],
      hasNext: false,
      total: 2,
    })

  const host = document.createElement('main')
  document.body.append(host)
  const app = createApp(SearchScreen)
  app.directive('tip', () => undefined)
  app.directive('seen', () => undefined)
  app.mount(host)

  try {
    const field = host.querySelector<HTMLInputElement>('input[type="search"]')!
    field.value = 'Предыдущий'
    field.dispatchEvent(new Event('input'))
    await nextTick()
    host.querySelector<HTMLButtonElement>('.am-search__toolbar button.am-search__button')!.click()
    expect(searchCatalog).toHaveBeenNthCalledWith(1, 'Предыдущий', 1)

    field.value = '86'
    field.dispatchEvent(new Event('input'))
    field.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter' }))
    await vi.waitFor(() => expect(host.querySelector('.am-tile__name')?.textContent).toBe('86'))

    old.resolve({
      items: [{ ...brief, mediaId: 3, romaji: 'Предыдущий' }],
      hasNext: false,
      total: 1,
    })
    await old.promise
    await nextTick()
    expect(host.querySelector('.am-tile__name')?.textContent).toBe('86')
    expect(host.querySelector('.am-list-search__count')?.textContent).toBe('1+')

    const more = host.querySelector<HTMLButtonElement>('.am-search__more button')!
    more.click()
    await vi.waitFor(() => expect(more.textContent?.trim()).toBe('Повторить'))
    expect(host.querySelectorAll('.am-tile__name')).toHaveLength(1)
    more.click()
    await vi.waitFor(() => expect(host.querySelectorAll('.am-tile__name')).toHaveLength(2))
    expect(searchCatalog).toHaveBeenNthCalledWith(3, '86', 2)
    expect(searchCatalog).toHaveBeenNthCalledWith(4, '86', 2)

    host.querySelector<HTMLButtonElement>('[aria-label="Очистить поиск"]')!.click()
    await nextTick()
    expect(document.activeElement).toBe(field)
    expect(host.querySelectorAll('.am-tile__name')).toHaveLength(0)
    expect(host.textContent).toContain('Начните вводить название')
  } finally {
    app.unmount()
    host.remove()
    searchWord.value = ''
    resetMockBridge()
  }
})

it('мини-поиск оставляет запрос вкладки, закрывается по Escape и клику снаружи', async () => {
  installMockBridge()
  searchWord.value = 'Сохранённый запрос'
  vi.mocked(searchCatalog)
    .mockClear()
    .mockResolvedValueOnce({ items: [brief], hasNext: false, total: 1 })
  const host = document.createElement('main')
  document.body.append(host)
  const app = createApp(SearchScreen, { mini: true })
  for (const name of ['tip', 'seen', 'settle-layout']) app.directive(name, () => undefined)
  app.mount(host)
  try {
    const field = host.querySelector('input')!
    field.focus()
    expect(host.querySelector('#home-search-results')).toBeNull()
    field.value = '86'
    field.dispatchEvent(new Event('input'))
    await nextTick()
    expect(searchCatalog).not.toHaveBeenCalled()
    field.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter' }))
    await vi.waitFor(() => expect(host.querySelector('.am-tile__name')?.textContent).toBe('86'))
    expect(searchWord.value).toBe('Сохранённый запрос')
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await nextTick()
    expect(field.getAttribute('aria-expanded')).toBe('false')
    field.click()
    await nextTick()
    expect(field.getAttribute('aria-expanded')).toBe('true')
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    await nextTick()
    expect(field.getAttribute('aria-expanded')).toBe('false')
    expect(searchCatalog).toHaveBeenCalledTimes(1)
  } finally {
    app.unmount()
    host.remove()
    searchWord.value = ''
    resetMockBridge()
  }
})
