/* global document: readonly */

const CACHE_KEY = 'am_start_appearance'

export const STARTUP_APPEARANCE_READY = 'animori:appearance-ready'

// Синхронно красит первый фон. Источником настроек остаётся хранилище приложения.
export const startupAppearanceScript = `
  try {
    const [skin, family] = (localStorage.getItem(${JSON.stringify(CACHE_KEY)}) ?? '').split(':')
    if (['dark', 'light', 'amoled'].includes(skin) && ['standard', 'lain'].includes(family)) {
      document.documentElement.dataset.amSkin = skin
      document.documentElement.dataset.amFamily = family
    }
  } catch {
    // Заставка дождётся настроек, если WebView не дал прочитать кеш.
  }
`

export function applyStartupAppearance(skin, family) {
  const root = document.documentElement
  root.dataset.amSkin = skin
  root.dataset.amFamily = family

  try {
    localStorage.setItem(CACHE_KEY, `${skin}:${family}`)
  } catch {
    // Доступность кеша не влияет на применение темы.
  }

  if (!root.hasAttribute('data-am-appearance-ready')) {
    root.setAttribute('data-am-appearance-ready', '')
    document.dispatchEvent(new Event(STARTUP_APPEARANCE_READY))
  }
}
