import { createApp, h } from 'vue'
import { expect, it, vi } from 'vitest'
import HomeDiscoveryTile from '@/app/screens/HomeDiscoveryTile.vue'

it('правка из рейтинга передаёт данные тайтла и не открывает карточку', () => {
  const row = {
    mediaId: 42,
    title: 'Тест',
    facts: '',
    cover: null,
    color: null,
    score: null,
    listStatus: null,
    own: null,
    repeat: 0,
    note: null,
    done: 0,
    ongoing: false,
    soon: false,
    play: null,
    adult: false,
    regulated: false,
  }
  const look = { romaji: 'Test', english: null, isAdult: false, episodes: 12 }
  const edit = vi.fn()
  const open = vi.fn()
  const host = document.createElement('ul')
  const app = createApp({
    render: () =>
      h(HomeDiscoveryTile, { row, look, rank: 1, editable: true, onEdit: edit, onOpen: open }),
  })
  app.directive('tip', {})
  app.mount(host)
  try {
    host.querySelector<HTMLButtonElement>('.am-tile__edit')!.click()
    expect(edit).toHaveBeenCalledWith(expect.objectContaining({ mediaId: 42, title: 'Тест', look }))
    expect(open).not.toHaveBeenCalled()
  } finally {
    app.unmount()
  }
})
