import { createApp, h, nextTick, ref, type VNode } from 'vue'
import { expect, it, vi } from 'vitest'

import ArtworkImage from '@/app/components/ArtworkImage.vue'
import MediaRow from '@/app/components/MediaRow.vue'
import TierPoster from '@/app/components/TierPoster.vue'

function mount(render: () => VNode) {
  const host = document.createElement('div')
  const app = createApp({ render })
  app.directive('tip', () => undefined)
  document.body.append(host)
  app.mount(host)
  return {
    host,
    close() {
      app.unmount()
      host.remove()
    },
  }
}

it('показывает новый кадр только после декодирования и до тех пор сохраняет старый', async () => {
  const first = 'https://example.test/first.webp'
  const second = 'https://example.test/second.webp'
  const src = ref(first)
  const { host, close } = mount(() => h(ArtworkImage, { src: src.value }))

  function readyImage(url: string, decoded: Promise<void>) {
    const image = [...host.querySelectorAll('img')].find((item) => item.src === url)!
    Object.defineProperty(image, 'naturalWidth', { value: 300 })
    image.decode = vi.fn(() => decoded)
    image.dispatchEvent(new Event('load'))
    return image
  }

  try {
    const visible = '.am-artwork__image--shown'
    expect(host.querySelector(visible)).toBeNull()
    const original = readyImage(first, Promise.resolve())
    await vi.waitFor(() => expect(original.matches(visible)).toBe(true))

    src.value = second
    await nextTick()
    let finish!: () => void
    const candidate = readyImage(
      second,
      new Promise<void>((resolve) => {
        finish = resolve
      }),
    )
    expect(candidate.matches(visible)).toBe(false)
    expect(original.matches(visible)).toBe(true)
    finish()
    await vi.waitFor(() => expect(candidate.matches(visible)).toBe(true))
  } finally {
    close()
  }
})

it.each([
  {
    view: 'Моё',
    render: (cover: string) => h(MediaRow, { title: 'Тайтл', cover, art: true }),
    fallback: '.am-row__art-letter',
  },
  {
    view: 'Тир-лист',
    render: (cover: string) => h(TierPoster, { id: 21, title: 'Тайтл', cover, selected: false }),
    fallback: '.am-tier-poster__frame .am-tile-mark',
  },
])('восстанавливает заглушку при ошибке загрузки постера ($view)', async ({ render, fallback }) => {
  const { host, close } = mount(() => render('https://example.test/cover.webp'))

  try {
    const image = host.querySelector<HTMLImageElement>('img[data-artwork-layer]')!
    expect(image.getAttribute('draggable')).toBe('false')
    image.dispatchEvent(new Event('error'))
    await vi.waitFor(() => {
      expect(host.querySelector(fallback)).not.toBeNull()
      expect(host.querySelector('img')).toBeNull()
    })
  } finally {
    close()
  }
})
