import { createApp, nextTick } from 'vue'
import { expect, it, vi } from 'vitest'

import { fetchMediaShots } from '@/api/media-shots'
import { runBackStop } from '@/app/back-stop'
import ShotBox from '@/app/components/ShotBox.vue'
import { installMockBridge, resetMockBridge } from '@core-tests/bridge-module'

vi.mock('@/api/media-shots', () => ({ fetchMediaShots: vi.fn() }))

function mountGallery(mediaId: number) {
  const host = document.body.appendChild(document.createElement('main'))
  const app = createApp(ShotBox, { mediaId, malId: mediaId, trailer: null })
  app.directive('tip', () => undefined)
  app.mount(host)
  return { host, app }
}

it('сохраняет текущий кадр до загрузки следующего и закрывает просмотр по системной кнопке', async () => {
  installMockBridge()
  const examples = Array.from({ length: 10 }, (_, index) => ({
    original: `https://img.example/${index}.jpg`,
    preview: `https://img.example/${index}-small.jpg`,
  }))
  vi.mocked(fetchMediaShots).mockResolvedValue({ shots: examples, clips: [] })

  const pending = Promise.withResolvers<void>()
  vi.stubGlobal(
    'Image',
    class {
      src = ''

      decode(): Promise<void> {
        return this.src === examples[1]!.original ? pending.promise : Promise.resolve()
      }
    },
  )

  const { host, app } = mountGallery(1)

  try {
    await vi.waitFor(() => expect(host.querySelector('.am-shots__more')).not.toBeNull())
    host.querySelector<HTMLButtonElement>('.am-shots__more')!.click()
    await nextTick()
    document.querySelector<HTMLButtonElement>('.am-shots__wall button')!.click()

    const currentSrc = () =>
      document.querySelector<HTMLImageElement>('.am-look__art:last-child')?.getAttribute('src')
    await vi.waitFor(() => expect(currentSrc()).toBe(examples[0]!.original))

    document.querySelector<HTMLButtonElement>('[aria-label="Следующий кадр"]')!.click()
    await nextTick()
    expect(currentSrc()).toBe(examples[0]!.original)
    expect(document.querySelector('.am-look__hold')).toBeNull()

    // Если оригинал не пришёл, остаётся превью того же кадра.
    pending.reject(new Error('Недоступен'))
    await vi.waitFor(() => expect(currentSrc()).toBe(examples[1]!.preview))

    expect(runBackStop()).toBe(true)
    await nextTick()
    await vi.waitFor(() => expect(document.querySelector('.am-look')).toBeNull())
    expect(document.querySelector('.am-shots__wall')).not.toBeNull()
  } finally {
    app.unmount()
    host.remove()
    vi.unstubAllGlobals()
    resetMockBridge()
  }
})

it('листает ленту вслед за пальцем и подводит соседний кадр с противоположной стороны', async () => {
  installMockBridge()
  const shots = [0, 1, 2].map((index) => ({
    original: 'https://img.example/' + index + '.jpg',
    preview: 'https://img.example/' + index + '-small.jpg',
  }))
  vi.mocked(fetchMediaShots).mockResolvedValue({ shots, clips: [] })
  vi.stubGlobal(
    'Image',
    class {
      src = ''
      decode() {
        return Promise.resolve()
      }
    },
  )
  const { host, app } = mountGallery(2)
  try {
    await vi.waitFor(() => expect(host.querySelector('.am-shots button')).toBeTruthy())
    host.querySelector<HTMLButtonElement>('.am-shots button')!.click()
    await vi.waitFor(() => expect(document.querySelector('.am-look__art')).toBeTruthy())
    const track = document.querySelector<HTMLElement>('.am-look__track')!
    const animate = vi.fn(() => ({ finished: Promise.resolve(), cancel: vi.fn() }))
    Object.defineProperty(track, 'animate', { value: animate })
    const touch = (type: string, clientX: number) =>
      track.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          isPrimary: true,
          pointerType: 'touch',
          clientX,
        }),
      )
    for (const dx of [-80, 80]) {
      touch('pointerdown', 130)
      touch('pointermove', 130 + dx)
      await nextTick()
      expect(track.style.transform).toBe('translateX(' + dx + 'px)')
      expect(track.querySelectorAll('img')).toHaveLength(2)
      expect(track.querySelector('img')!.style.transform).toBe(
        dx < 0 ? 'translateX(calc(100% + 12px))' : 'translateX(calc(-100% + -12px))',
      )
      touch('pointerup', 130 + dx)
      await vi.waitFor(() => expect(track.querySelectorAll('img')).toHaveLength(1))
      expect(animate).toHaveBeenLastCalledWith(
        [
          { transform: 'translateX(' + dx + 'px)' },
          {
            transform: dx < 0 ? 'translateX(calc(-100% + -12px))' : 'translateX(calc(100% + 12px))',
          },
        ],
        expect.anything(),
      )
    }
    expect(track.querySelector('img')!.src).toBe(shots[0]!.original)
  } finally {
    app.unmount()
    host.remove()
    vi.unstubAllGlobals()
    resetMockBridge()
  }
})
