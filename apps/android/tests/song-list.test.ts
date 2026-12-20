import { createApp, nextTick } from 'vue'
import { expect, it, vi } from 'vitest'
import { fetchMalThemes } from '@/api/animethemes'
import { Bridge } from '@/bridge'
import SongList from '@/app/components/SongList.vue'

vi.mock('@/api/animethemes', () => ({ fetchMalThemes: vi.fn() }))
vi.mock('@/bridge', () => ({ Bridge: { clipboard: { writeText: vi.fn(async () => {}) } } }))

it('запрашивает темы до раскрытия и копирует исполнителя и название без номера заставки', async () => {
  const song = { seq: '1', title: 'Moon', artist: 'Star', audio: null, links: [] }
  vi.mocked(fetchMalThemes).mockResolvedValue({
    openings: [song],
    endings: [{ ...song, title: 'Sun', artist: '' }],
  })
  const host = document.createElement('main')
  const app = createApp(SongList, { malId: 42 })
  app.mount(host)
  try {
    expect(fetchMalThemes).toHaveBeenCalledWith(42)
    expect(host.querySelector('[aria-expanded="false"]')).not.toBeNull()
    const toggle = host.querySelector('button[aria-expanded]')! as HTMLButtonElement
    toggle.click()
    await vi.waitFor(() => expect(host.querySelectorAll('.tracks button')).toHaveLength(2))
    expect(fetchMalThemes).toHaveBeenCalledWith(42)
    const buttons = host.querySelectorAll<HTMLButtonElement>('.tracks button')
    buttons[0]!.click()
    await nextTick()
    expect(Bridge.clipboard.writeText).toHaveBeenCalledWith('Star — Moon')
    await nextTick()
    expect(host.querySelector('[role="status"]')?.textContent).toBe('')
    expect(buttons[0]!.querySelector('svg')?.innerHTML).not.toEqual(
      buttons[1]!.querySelector('svg')?.innerHTML,
    )
    buttons[1]!.click()
    expect(Bridge.clipboard.writeText).toHaveBeenCalledWith('Sun')
    expect(host.querySelector('audio')).toBeNull()
    toggle.click()
    await nextTick()
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    toggle.click()
    expect(fetchMalThemes).toHaveBeenCalledTimes(1)
  } finally {
    app.unmount()
  }
})
