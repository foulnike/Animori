import { createApp, h } from 'vue'
import { expect, it } from 'vitest'

import MediaTile from '@/app/components/MediaTile.vue'
import { tip } from '@/app/tip'

function mountTile(props: InstanceType<typeof MediaTile>['$props']) {
  const host = document.createElement('ul')
  const app = createApp({ render: () => h(MediaTile, props) })
  app.directive('tip', tip)
  app.mount(host)

  return { host, unmount: () => app.unmount() }
}

it.each([false, true])('показывает проверку доступности только у вышедшего тайтла (%s)', (soon) => {
  const { host, unmount } = mountTile({ title: 'Тестовый тайтл', play: 'checking', soon })

  try {
    const mark = host.querySelector('.am-tile__play.am-play-checking')
    if (soon) expect(mark).toBeNull()
    else expect(mark?.getAttribute('aria-label')).toBe('Проверяем доступность')
  } finally {
    unmount()
  }
})

it.each([
  ['CURRENT', 'Смотрю'],
  ['REPEATING', 'Пересматриваю'],
  ['PLANNING', 'В планах'],
  ['COMPLETED', 'Просмотрено'],
  ['PAUSED', 'Отложено'],
  ['DROPPED', 'Брошено'],
])('показывает глиф %s с подписью и сохраняет остальные метки', (listStatus, label) => {
  const own = '999 / 1000 эп.'
  const { host, unmount } = mountTile({
    title: 'Тестовый тайтл',
    facts: 'ТВ · 2026',
    adult: true,
    regulated: true,
    score: '86%',
    listStatus,
    ownScore: '★ 8.5',
    ongoing: true,
    own,
    done: 7 / 12,
    play: 'yes',
    note: 'Личная заметка',
    repeat: 2,
    editable: true,
    hidable: true,
  })

  try {
    const art = host.querySelector('.am-tile__art')!
    const hit = host.querySelector('.am-tile__hit')!
    const edge = art.querySelector('.am-tile__edge')!
    expect(art.querySelectorAll('.am-tile__age')).toHaveLength(1)
    expect(art.querySelector('.am-tile__age')?.getAttribute('aria-label')).toBe(
      '18+. Сексуальный контент',
    )
    expect(art.querySelector('.am-tile__score')?.textContent?.trim()).toBe('86%')
    const status = edge.querySelector(`.am-tile__list-status[data-list-status="${listStatus}"]`)
    expect(status?.textContent?.trim()).toBe('')
    expect(status?.getAttribute('aria-label')).toBe(label)
    expect(status?.querySelector('svg path')).not.toBeNull()
    const details = edge.querySelector('.am-tile__details')
    expect(details?.textContent).toContain(own)
    expect(details?.querySelector('.am-tile__play')).not.toBeNull()
    expect(art.querySelector<HTMLElement>('.am-tile__fill')?.style.width).toBe('58%')
    expect(hit.querySelector('.am-tile__meta')?.textContent).toContain('★ 8.5')
    expect(hit.querySelectorAll('.am-tile__extras > span')).toHaveLength(2)
    expect(host.querySelectorAll('.am-tile > button')).toHaveLength(3)
  } finally {
    unmount()
  }
})
