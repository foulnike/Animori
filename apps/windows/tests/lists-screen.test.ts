import { createApp, nextTick } from 'vue'
import { expect, it, vi } from 'vitest'

import ListsScreen from '@/app/screens/ListsScreen.vue'
import { ALL_STATUS, keptStatus, keptView, keptWord } from '@/app/screens/lists-keep'
import { initCollection, putEntry } from '@/core/collection'
import { searchOwnList } from '@/core/media-search'
import { installMockBridge, resetMockBridge } from '@core-tests/bridge-module'

vi.mock('@/core/media-search', () => ({ searchOwnList: vi.fn() }))
vi.mock('@/app/screens/lists-row', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/app/screens/lists-row')>()),
  useRowWarm: () => ({
    fillLooks: vi.fn(),
    fillTitles: vi.fn(),
    loadMarks: vi.fn(),
    onRowSeen: vi.fn(),
  }),
}))

it('позволяет сменить закладку и вид списка, пока идёт поиск', async () => {
  installMockBridge()
  await initCollection()
  const watching = {
    mediaId: 1,
    malId: 1,
    romaji: 'Первый тайтл',
    english: null,
    status: 'CURRENT',
    score10: 7,
    progress: 5,
    repeat: 0,
    startedAt: null,
    completedAt: null,
    notes: null,
    updatedAt: 0,
    isAdult: false,
  }
  putEntry(watching)
  putEntry({ ...watching, mediaId: 2, romaji: 'Второй тайтл', status: 'PLANNING' })
  putEntry({ ...watching, mediaId: 3, romaji: 'Третий тайтл', status: null })

  const response = Promise.withResolvers<Awaited<ReturnType<typeof searchOwnList>>>()
  vi.mocked(searchOwnList).mockReturnValue(response.promise)

  const host = document.createElement('main')
  document.body.append(host)
  const app = createApp(ListsScreen)
  app.directive('tip', () => undefined)
  app.directive('seen', () => undefined)
  app.mount(host)

  try {
    const all = host.querySelector<HTMLButtonElement>('.am-lists__tab[data-status="ALL"]')!
    await vi.waitFor(() => expect(host.querySelectorAll('.am-tile__name')).toHaveLength(3))
    expect(all.getAttribute('aria-pressed')).toBe('true')
    host.querySelector<HTMLButtonElement>('.am-lists__tab[data-status="CURRENT"]')!.click()
    await vi.waitFor(() =>
      expect(host.querySelector('.am-tile__name')?.textContent).toBe('Первый тайтл'),
    )
    const field = host.querySelector<HTMLInputElement>('input[type="search"]')!
    field.value = 'Первый'
    field.dispatchEvent(new Event('input'))
    await vi.waitFor(() => expect(searchOwnList).toHaveBeenCalledWith('Первый', 60))
    const planning = [...host.querySelectorAll<HTMLButtonElement>('.am-lists__tab')].find((tab) =>
      tab.textContent?.includes('В планах'),
    )!
    planning.click()
    host.querySelector<HTMLButtonElement>('[aria-label="Компактный список"]')!.click()
    response.resolve({ entries: [watching], hidden: 0 })

    await vi.waitFor(() =>
      expect(host.querySelector('.am-row__name')?.textContent).toBe('Второй тайтл'),
    )
    await nextTick()
    expect(field.value).toBe('')
    expect(planning.getAttribute('aria-pressed')).toBe('true')
    expect(host.querySelector('[aria-label="Изменить запись: Второй тайтл"]')).not.toBeNull()
    const mark = host.querySelector('.am-row__mark')
    expect(mark?.textContent?.trim()).toBe('7.0')
    expect(mark?.querySelectorAll('svg')).toHaveLength(1)

    all.click()
    await nextTick()
    expect(all.getAttribute('aria-pressed')).toBe('true')
    expect(all.querySelector('.am-lists__count')?.textContent).toBe('3')
    const titles = [...host.querySelectorAll('.am-row__name')].map((row) => row.textContent)
    expect(titles).toHaveLength(3)
    expect(titles).toEqual(expect.arrayContaining(['Первый тайтл', 'Второй тайтл', 'Третий тайтл']))
    const statuses = [...host.querySelectorAll('.am-row__meta')].map((meta) =>
      meta.textContent?.trim(),
    )
    expect(statuses).toEqual(expect.arrayContaining(['Смотрю', 'В планах']))
  } finally {
    app.unmount()
    host.remove()
    keptStatus.value = ALL_STATUS
    keptView.value = 'tiles'
    keptWord.value = ''
    resetMockBridge()
  }
})
