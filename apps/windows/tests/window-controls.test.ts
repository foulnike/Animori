import { afterEach, expect, it, vi } from 'vitest'
import { createApp, type App } from 'vue'
import { assets } from '../src/app/onboarding'
import Onboarding from '../../../packages/onboarding/src/Onboarding.vue'
import WindowControls from '../src/app/components/WindowControls.vue'

const native = vi.hoisted(() => ({
  isDecorated: vi.fn(async () => true),
  setDecorations: vi.fn(),
  isMaximized: vi.fn(async () => false),
  minimize: vi.fn(),
  toggleMaximize: vi.fn(),
  close: vi.fn(),
}))
const flush = vi.hoisted(() => vi.fn(async () => {}))
vi.mock('@tauri-apps/api/core', () => ({ isTauri: () => true }))
vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: () => native }))
vi.mock('../src/app/screens/tier-lists', () => ({ flushTierLists: flush }))
vi.mock('@/utils/logger', () => ({ Logger: vi.fn() }))

let app: App
const host = document.createElement('div')
function mount() {
  app = createApp(WindowControls)
  app.mount(host)
}
function button(name: string) {
  return host.querySelector<HTMLButtonElement>(`[aria-label="${name}"]`)
}
afterEach(() => {
  app.unmount()
  vi.clearAllMocks()
})

it('заменяет системную рамку, меняет состояние окна и сохраняет тир-листы перед закрытием', async () => {
  mount()
  await vi.waitFor(() => expect(button('Развернуть')).toBeTruthy())
  expect(native.setDecorations).toHaveBeenCalledWith(false)
  button('Свернуть')!.click()
  expect(native.minimize).toHaveBeenCalledOnce()
  native.isMaximized.mockResolvedValueOnce(true)
  button('Развернуть')!.click()
  await vi.waitFor(() => expect(button('Восстановить')).toBeTruthy())
  expect(native.toggleMaximize).toHaveBeenCalledOnce()
  window.dispatchEvent(new Event('resize'))
  await vi.waitFor(() => expect(button('Развернуть')).toBeTruthy())
  button('Закрыть окно')!.click()
  await vi.waitFor(() => expect(native.close).toHaveBeenCalledOnce())
  expect(flush).toHaveBeenCalledBefore(native.close)
})

it('встраивает управление в шапку знакомства и сохраняет его между слайдами', async () => {
  app = createApp(Onboarding, assets)
  app.mount(host)
  const header = host.querySelector('header[data-tauri-drag-region]')!
  await vi.waitFor(() => expect(header.querySelector('.am-caption')).toBeTruthy())
  expect(native.setDecorations).toHaveBeenCalledWith(false)
  const minimize = button('Свернуть')!
  minimize.click()
  expect(native.minimize).toHaveBeenCalledOnce()
  host.querySelector<HTMLButtonElement>('.am-intro__next')!.click()
  await vi.waitFor(() => expect(host.querySelector('input[type=checkbox]')).toBeTruthy())
  expect(button('Свернуть')).toBe(minimize)
  expect(native.setDecorations).toHaveBeenCalledOnce()
})

it('не дублирует управление, если системная рамка осталась', async () => {
  native.setDecorations.mockRejectedValueOnce(new Error('Unavailable'))
  mount()
  await vi.waitFor(() => expect(native.setDecorations).toHaveBeenCalledOnce())
  expect(host.querySelector('button')).toBeNull()
})
