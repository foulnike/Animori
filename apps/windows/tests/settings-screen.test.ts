import { createApp, nextTick } from 'vue'
import { expect, it, vi } from 'vitest'

import { startRouter } from '@/app/router'
import SettingsScreen from '@/app/screens/SettingsScreen.vue'
import { installMockBridge, resetMockBridge } from '@core-tests/bridge-module'

it('открывает нужный раздел по ссылке и скрывает элементы свёрнутых разделов', async () => {
  const { bridge } = installMockBridge()
  vi.spyOn(bridge.proxyDiagnostics, 'status').mockResolvedValue({
    outcome: 'off',
    server: '',
    hasCredentials: false,
    auth: 'none',
  })
  const oldUrl = window.location.href
  window.history.replaceState(null, '', '#/settings/import')
  const stopRouter = startRouter()
  const host = document.createElement('main')
  document.body.append(host)
  const app = createApp(SettingsScreen)
  app.directive('tip', () => undefined)
  app.mount(host)

  try {
    const buttons = [...host.querySelectorAll<HTMLButtonElement>('.am-setting-section__trigger')]
    expect(buttons).toHaveLength(8)
    const imports = buttons.find((button) => button.textContent?.trim() === 'Импорт списка')!
    const appearance = buttons.find((button) => button.textContent?.trim() === 'Оформление')!
    const bodyFor = (button: HTMLButtonElement) =>
      document.getElementById(button.getAttribute('aria-controls')!)!

    await vi.waitFor(() => expect(document.activeElement).toBe(imports))
    expect(imports.getAttribute('aria-expanded')).toBe('true')
    expect(bodyFor(imports).style.display).not.toBe('none')
    expect(bodyFor(appearance).hasAttribute('inert')).toBe(true)
    expect(bodyFor(appearance).style.display).toBe('none')

    appearance.click()
    await nextTick()
    expect(appearance.getAttribute('aria-expanded')).toBe('true')
    expect(bodyFor(appearance).hasAttribute('inert')).toBe(false)
    expect(bodyFor(appearance).querySelectorAll('[aria-pressed="true"]')).toHaveLength(2)

    imports.click()
    await nextTick()
    expect(imports.getAttribute('aria-expanded')).toBe('false')
    expect(bodyFor(imports).hasAttribute('inert')).toBe(true)
  } finally {
    app.unmount()
    host.remove()
    stopRouter()
    window.history.replaceState(null, '', oldUrl)
    resetMockBridge()
  }
})
