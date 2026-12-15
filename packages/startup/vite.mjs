import { readFileSync } from 'node:fs'

import { STARTUP_APPEARANCE_READY, startupAppearanceScript } from './appearance.mjs'

// Режим перезагрузки должен быть известен до первого кадра заставки.
export const startupNavigationScript = `
  if (performance.getEntriesByType('navigation')[0]?.type === 'reload') {
    document.documentElement.setAttribute('data-am-reload', '')
  }
`

export const startupClockScript = `
  (() => {
    const boot = document.getElementById('boot')
    if (!boot || document.documentElement.hasAttribute('data-am-reload') ||
        matchMedia('(prefers-reduced-motion: reduce)').matches) return

    boot.setAttribute('data-intro-pending', '')
    const begin = () => {
      if (document.hidden || !document.documentElement.hasAttribute('data-am-appearance-ready')) return
      requestAnimationFrame(() => requestAnimationFrame(() => {
        if (document.hidden || !boot.hasAttribute('data-intro-pending')) return
        boot.setAttribute('data-intro-started', String(performance.now()))
        boot.removeAttribute('data-intro-pending')
        document.removeEventListener('visibilitychange', begin)
        boot.dispatchEvent(new Event('animori:intro-started'))
      }))
    }

    document.addEventListener('visibilitychange', begin)
    document.addEventListener(${JSON.stringify(STARTUP_APPEARANCE_READY)}, begin, { once: true })
    begin()
  })()
`

/** Разметка и стили заставки нужны в первом кадре, до загрузки основного модуля. */
export function startupScreen() {
  return {
    name: 'animori-startup-screen',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        const styles = readFileSync(new URL('./screen.css', import.meta.url), 'utf8')
        const screen = readFileSync(new URL('./screen.html', import.meta.url), 'utf8')
        const head = `<script>${startupAppearanceScript}${startupNavigationScript}</script>`
        return html
          .replace('<!-- startup-styles -->', () => `${head}\n<style>\n${styles}</style>`)
          .replace(
            '<!-- startup-screen -->',
            () => `${screen}\n<script>${startupClockScript}</script>`,
          )
      },
    },
  }
}
