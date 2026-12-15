import { createApp, nextTick } from 'vue'
import { expect, it, vi } from 'vitest'

import { fetchMediaShots } from '@/api/media-shots'
import ShotBox from '@/app/components/ShotBox.vue'

vi.mock('@/api/media-shots', () => ({ fetchMediaShots: vi.fn() }))

it('держит открытый кадр до загрузки последнего выбранного', async () => {
  const shots = [1, 2, 3].map((number) => ({
    original: `https://img.example/${number}.jpg`,
    preview: `https://img.example/${number}-preview.jpg`,
  }))
  vi.mocked(fetchMediaShots).mockResolvedValue({ shots, clips: [] })

  const second = Promise.withResolvers<void>()
  const third = Promise.withResolvers<void>()
  const pending = new Map([
    [shots[1]!.original, second.promise],
    [shots[2]!.original, third.promise],
  ])
  vi.stubGlobal(
    'Image',
    class {
      src = ''
      decode(): Promise<void> {
        return pending.get(this.src) ?? Promise.resolve()
      }
    },
  )

  const host = document.createElement('main')
  document.body.append(host)
  const app = createApp(ShotBox, { mediaId: 1, malId: 1, trailer: null })
  app.directive('tip', () => undefined)
  app.mount(host)

  const counter = () => document.querySelector('.am-look__num')?.textContent
  try {
    const tile = await vi.waitFor(() => {
      const element = host.querySelector<HTMLButtonElement>('.am-shots__cell')
      expect(element).not.toBeNull()
      return element!
    })
    tile.click()
    await nextTick()
    expect(counter()).toBe('1 из 3')

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
    await nextTick()
    expect(counter()).toBe('1 из 3')

    third.resolve()
    await vi.waitFor(() => expect(counter()).toBe('3 из 3'))
    second.resolve()
    await second.promise
    await nextTick()
    expect(counter()).toBe('3 из 3')
    expect(document.querySelector(`.am-look__art[src="${shots[2]!.original}"]`)).not.toBeNull()
  } finally {
    app.unmount()
    host.remove()
    vi.unstubAllGlobals()
  }
})
