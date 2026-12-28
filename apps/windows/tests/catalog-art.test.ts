import { createApp, h, nextTick, ref } from 'vue'
import { expect, it } from 'vitest'
import CatalogImage from '../../../packages/discovery/shelves/CatalogImage.vue'
import { isDefaultArt } from '../../../packages/discovery/shelves/catalog-art'

const cdn = 'https://s4.anilist.co/file/anilistcdn/'

it('отличает заглушки AniList от обычных изображений', () => {
  expect(isDefaultArt(cdn + 'staff/medium/default.jpg?v=2')).toBe(true)
  expect(isDefaultArt(cdn + 'media/anime/cover/large/default.jpg')).toBe(true)
  expect(isDefaultArt('https://example.org/staff/medium/default.jpg')).toBe(false)
  expect(isDefaultArt(cdn + 'character/large/b123-default.jpg')).toBe(false)
})

it('пропускает загрузку заглушки и восстанавливает портрет при смене адреса', async () => {
  const src = ref(cdn + 'character/large/default.jpg')
  const host = document.createElement('div')
  const app = createApp(() => h(CatalogImage, { src: src.value }))
  app.mount(host)
  try {
    expect(host.querySelector('img')).toBeNull()
    expect(host.querySelector('.am-sakura')).toBeTruthy()
    src.value = '/missing.jpg'
    await nextTick()
    host.querySelector('img')!.dispatchEvent(new Event('error'))
    await nextTick()
    expect(host.querySelector('.am-sakura')).toBeTruthy()
    src.value = '/portrait.jpg'
    await nextTick()
    expect(host.querySelector('img')?.getAttribute('src')).toBe('/portrait.jpg')
    expect(host.querySelector('.am-sakura')).toBeNull()
  } finally {
    app.unmount()
  }
})
