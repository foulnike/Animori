import { createApp, h } from 'vue'
import { expect, it } from 'vitest'
import MediaTile from '@/app/components/MediaTile.vue'
import { tip } from '@/app/tip'

function renderTile(props: Partial<InstanceType<typeof MediaTile>['$props']>, ranked = false) {
  const host = document.createElement('ul')
  const app = createApp({
    render: () =>
      h(
        MediaTile,
        { title: 'Тайтл', ...props },
        ranked ? { rank: () => h('span', { class: 'rank' }, '#100') } : {},
      ),
  })
  app.directive('tip', tip)
  app.mount(host)
  const result = host.cloneNode(true) as HTMLElement
  app.unmount()
  return result
}

it('keeps rank, rating and progress on the poster and personal details below it', () => {
  const tile = renderTile(
    {
      score: '88%',
      regulated: true,
      listStatus: 'REPEATING',
      done: 0.5,
      own: '6 / 12 эп.',
      play: 'yes',
      repeat: 1,
      note: 'Текст',
      ownScore: '★ 9.0',
      ongoing: true,
    },
    true,
  )
  const art = tile.querySelector('.am-tile__art')!
  expect(art.querySelector('.rank')?.textContent).toBe('#100')
  expect(art.querySelector('.am-tile__score svg')).toBeTruthy()
  expect(art.querySelector('.am-tile__age--regulated svg')).toBeTruthy()
  expect(art.querySelector('[data-list-status="REPEATING"] svg')).toBeTruthy()
  expect(art.querySelector<HTMLElement>('.am-tile__fill')?.style.width).toBe('50%')
  expect(art.querySelector('.am-tile__details')?.textContent).toContain('6 / 12')
  expect(art.querySelector('.am-tile__meta')).toBeNull()
  expect(tile.querySelector('.am-tile__my-score')?.textContent).toBe('★ 9.0')
  expect(tile.querySelectorAll('.am-tile__extras svg')).toHaveLength(2)
  expect(tile.querySelector('.am-tile__live')?.textContent).toBe('Выходит')
})
it('keeps the bookmark and announcement, suppressing playback and ongoing status', () => {
  const tile = renderTile({
    adult: true,
    regulated: true,
    listStatus: 'PLANNING',
    soon: true,
    ongoing: true,
    play: 'checking',
  })
  expect(tile.querySelectorAll('.am-tile__age')).toHaveLength(1)
  expect(tile.querySelector('.am-tile__age--regulated')).toBeNull()
  expect(tile.querySelector('.am-tile__soon svg')).toBeTruthy()
  expect(tile.querySelector('[data-list-status="PLANNING"]')).toBeTruthy()
  expect(tile.querySelector('.am-tile__play, .am-tile__live')).toBeNull()
})
