import { createApp, h } from 'vue'
import { expect, it, vi } from 'vitest'
import HomePlans from '../../../packages/discovery/shelves/HomePlans.vue'
import type { toTileRow } from '@/app/tile-row'

const source = vi.hoisted(() => ({
  changed: () => {},
  unavailable: new Set<number>(),
  check: vi.fn(),
}))

vi.mock('@/core/collection-view', () => ({
  selectEntries: () => Array.from({ length: 60 }, (_, i) => ({ mediaId: i + 1 })),
}))
vi.mock('@/core/collection', () => ({ watchCollection: () => () => {} }))
vi.mock('@/core/media-looks', () => ({
  hydrateLooks: async () => 0,
  peekLook: () => ({ format: 'TV' }),
  notOutYet: () => false,
}))
vi.mock('@/core/adult', () => ({ adultMode: () => 'none', adultAllowed: () => true }))
vi.mock('@/api/video-sources', () => ({ setupVideoSources: () => {} }))
vi.mock('@/core/media-title', () => ({ prefetchRussianNames: async () => 0 }))
vi.mock('@/core/playable', () => ({
  onPlayableChange: (listener: () => void) => {
    source.changed = listener
    return () => {}
  },
  peekPlayable: (id: number) => (source.unavailable.has(id) ? 'no' : null),
  primePlayable: async () => 0,
  requestPlayable: source.check,
}))

it('показывает планы до ответа источников и автоматически добирает замену', async () => {
  const host = document.createElement('div')
  const app = createApp({
    render: () =>
      h(
        HomePlans,
        {
          toRow: ({ mediaId }) =>
            ({ mediaId, title: String(mediaId) }) as ReturnType<typeof toTileRow>,
          toAsk: ({ mediaId }) => ({ mediaId, titles: [], malId: null }),
        },
        {
          default: ({ row }: { row: { title: string } }) => h('li', row.title),
        },
      ),
  })
  app.mount(host)
  try {
    await vi.waitFor(() => expect(host.querySelectorAll('li')).toHaveLength(20))
    expect(source.check).toHaveBeenCalled()
    expect(host.textContent).not.toContain('Проверить ещё')
    for (let id = 1; id <= 31; id++) source.unavailable.add(id)
    source.changed()
    await vi.waitFor(() => expect(host.querySelector('li')?.textContent).toBe('32'))
    expect(host.querySelectorAll('li')).toHaveLength(20)
    expect(host.querySelector('li:last-child')?.textContent).toBe('51')
  } finally {
    app.unmount()
  }
})
