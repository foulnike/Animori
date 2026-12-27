import { invoke } from '@tauri-apps/api/core'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createApp, nextTick, type App } from 'vue'

import DesktopDialogs from '../src/app/components/DesktopDialogs.vue'
import { requestExternalLink } from '../src/app/external-link'

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(),
  isTauri: () => true,
  Channel: class {},
}))

const ipc = vi.mocked(invoke)
let app: App | undefined

function mount(): void {
  const root = document.createElement('main')
  document.body.append(root)
  app = createApp(DesktopDialogs)
  app.mount(root)
}

function button(text: string): HTMLButtonElement {
  const match = [...document.querySelectorAll('button')].find(
    (element) => element.textContent?.trim() === text,
  )
  if (!match) throw new Error(`Кнопка «${text}» не найдена`)
  return match
}

beforeEach(() => {
  ipc.mockReset()
  sessionStorage.clear()
})

afterEach(() => {
  app?.unmount()
  app = undefined
  document.body.replaceChildren()
})

it('показывает полосу только во время загрузки и позволяет повторить после ошибки', async () => {
  ipc.mockResolvedValueOnce({ version: '3.3.0', notes: '### Добавлено\n- Онбординг.' })
  const installation = Promise.withResolvers<void>()
  ipc.mockReturnValueOnce(installation.promise)
  mount()

  await vi.waitFor(() => expect(document.body.textContent).toContain('3.3.0'))
  expect(document.querySelector('.am-desktop-dialog__changelog h4')?.textContent).toBe('Добавлено')
  expect(document.querySelector('progress')).toBeNull()
  button('Установить').click()
  await nextTick()
  expect(button('Скачиваем…').disabled).toBe(true)
  expect(document.querySelector('progress')).toBeNull()

  const args = ipc.mock.calls[1]?.[1] as {
    version: string
    progress: { onmessage: (event: object) => void }
  }
  expect(args.version).toBe('3.3.0')
  args.progress.onmessage({ state: 'downloading', received: 25, total: null })
  await nextTick()
  expect(document.querySelector('progress')?.hasAttribute('value')).toBe(false)
  args.progress.onmessage({ state: 'downloading', received: 25, total: 100 })
  await nextTick()
  expect(document.querySelector('progress')?.value).toBe(25)

  args.progress.onmessage({ state: 'preparing' })
  await nextTick()
  expect(document.querySelector('progress')).toBeNull()
  expect(document.body.textContent).not.toContain('25%')
  expect(button('Устанавливаем…').querySelector('.am-desktop-dialog__spinner')).not.toBeNull()

  installation.reject(new Error('Обновление не установлено'))
  await vi.waitFor(() => expect(button('Повторить').disabled).toBe(false))
  button('Позже').click()
  await nextTick()
  await vi.waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeNull())
})

it('открывает подтверждение только по ответу Rust и передаёт выбор без URL', async () => {
  ipc.mockResolvedValueOnce(null)
  mount()

  ipc.mockResolvedValueOnce(null)
  await requestExternalLink('https://anilist.co/')
  await nextTick()
  expect(document.querySelector('[role="dialog"]')).toBeNull()

  ipc.mockResolvedValueOnce({ id: 8, origin: 'https://x.com' })
  await requestExternalLink('https://x.com/author')
  await nextTick()
  expect(document.querySelector('.am-desktop-dialog__domain')?.textContent).toContain(
    'https://x.com',
  )
  expect(document.activeElement).toBe(button('Отмена'))
  const cancellation = Promise.withResolvers<void>()
  ipc.mockReturnValueOnce(cancellation.promise)
  button('Отмена').click()
  button('Открыть').click()
  expect(ipc).toHaveBeenLastCalledWith('animori_answer_external', { id: 8, approved: false })
  cancellation.resolve()
  await vi.waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeNull())

  ipc.mockResolvedValueOnce({ id: 9, origin: 'https://x.com' })
  await requestExternalLink('https://x.com/author')
  await nextTick()
  button('Открыть').click()
  expect(ipc).toHaveBeenLastCalledWith('animori_answer_external', { id: 9, approved: true })
  await vi.waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeNull())
})
