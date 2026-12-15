import { runInNewContext } from 'node:vm'
import { afterEach, expect, it, vi } from 'vitest'
import { createApp, defineAsyncComponent, h } from 'vue'

import {
  applyStartupAppearance,
  startupAppearanceScript,
} from '../../../packages/startup/appearance.mjs'
import { dismissBoot, waitForIntro } from '../../../packages/startup/boot'
import { startupClockScript, startupNavigationScript } from '../../../packages/startup/vite.mjs'

function setupBoot(reducedMotion = false) {
  vi.stubGlobal('matchMedia', () => ({ matches: reducedMotion }))
  document.body.innerHTML =
    '<div id="app"></div><div id="boot"><div class="am-start__wait"></div></div>'
  const boot = document.getElementById('boot')!
  const wait = boot.querySelector('.am-start__wait')!
  const intro = Promise.withResolvers<void>()
  const fade = Promise.withResolvers<void>()
  const animate = vi.fn(() => ({ finished: fade.promise }))
  Object.assign(boot, { animate })
  Object.assign(wait, {
    getAnimations: () =>
      reducedMotion
        ? []
        : [
            { animationName: 'am-start-progress', finished: new Promise(() => {}) },
            { animationName: 'am-start-wait', finished: intro.promise },
          ],
  })
  return { boot, intro, fade, animate }
}

afterEach(() => {
  vi.unstubAllGlobals()
  document.documentElement.removeAttribute('data-am-reload')
  document.documentElement.removeAttribute('data-am-appearance-ready')
  document.documentElement.removeAttribute('data-am-skin')
  document.documentElement.removeAttribute('data-am-family')
  localStorage.clear()
  document.body.replaceChildren()
  vi.useRealTimers()
})

it.each(['navigate', 'reload'] as const)('помечает перезагрузку до отрисовки (%s)', (type) => {
  runInNewContext(startupNavigationScript, {
    document,
    performance: { getEntriesByType: () => [{ type }] },
  })
  expect(document.documentElement.hasAttribute('data-am-reload')).toBe(type === 'reload')
})

it('при перезагрузке снимает заставку сразу после готовности экрана', async () => {
  const { boot, animate } = setupBoot()
  document.documentElement.setAttribute('data-am-reload', '')
  await waitForIntro()
  expect(boot.isConnected).toBe(true)
  await dismissBoot()
  expect(animate).not.toHaveBeenCalled()
  expect(boot.isConnected).toBe(false)
})

it.each([
  ['dark', 'standard'],
  ['light', 'standard'],
  ['amoled', 'standard'],
  ['dark', 'lain'],
  ['light', 'lain'],
  ['amoled', 'lain'],
] as const)('восстанавливает начальную палитру %s / %s до чтения настроек', (skin, family) => {
  applyStartupAppearance(skin, family)
  document.documentElement.dataset.amSkin = 'amoled'
  document.documentElement.dataset.amFamily = 'standard'
  document.documentElement.removeAttribute('data-am-appearance-ready')

  runInNewContext(startupAppearanceScript, { document, localStorage })

  expect(document.documentElement.dataset.amSkin).toBe(skin)
  expect(document.documentElement.dataset.amFamily).toBe(family)
  expect(document.documentElement.hasAttribute('data-am-appearance-ready')).toBe(false)
})

it('не блокирует применение сохранённой темы при недоступном кеше', () => {
  vi.stubGlobal('localStorage', {
    getItem: () => {
      throw new Error('недоступно')
    },
    setItem: () => {
      throw new Error('недоступно')
    },
  })

  runInNewContext(startupAppearanceScript, { document, localStorage })
  expect(document.documentElement.dataset.amSkin).toBeUndefined()
  applyStartupAppearance('light', 'lain')
  expect(document.documentElement.dataset.amSkin).toBe('light')
  expect(document.documentElement.dataset.amFamily).toBe('lain')
  expect(document.documentElement.hasAttribute('data-am-appearance-ready')).toBe(true)
})

it('запускает интро на видимом кадре после чтения темы', () => {
  const { boot } = setupBoot()
  const frames: FrameRequestCallback[] = []
  let hidden = true
  runInNewContext(startupClockScript, {
    document: {
      documentElement: document.documentElement,
      getElementById: document.getElementById.bind(document),
      addEventListener: document.addEventListener.bind(document),
      removeEventListener: document.removeEventListener.bind(document),
      get hidden() {
        return hidden
      },
    },
    matchMedia,
    performance: { now: () => 125 },
    requestAnimationFrame: (frame: FrameRequestCallback) => frames.push(frame),
    Event,
  })

  expect(boot.hasAttribute('data-intro-pending')).toBe(true)
  expect(frames).toHaveLength(0)
  hidden = false
  document.dispatchEvent(new Event('visibilitychange'))
  expect(frames).toHaveLength(0)
  applyStartupAppearance('light', 'lain')
  frames.shift()!(0)
  expect(boot.hasAttribute('data-intro-pending')).toBe(true)
  frames.shift()!(0)
  expect(boot.hasAttribute('data-intro-pending')).toBe(false)
  expect(boot.getAttribute('data-intro-started')).toBe('125')
})

it('ждёт остаток времени интро, если WebView не вернул анимацию', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'performance'] })
  const { boot } = setupBoot()
  Object.assign(boot.querySelector('.am-start__wait')!, { getAnimations: () => [] })
  boot.style.setProperty('--am-start-length', '2.2s')
  boot.setAttribute('data-intro-started', String(performance.now() - 700))

  const finished = vi.fn()
  const waiting = waitForIntro().then(finished)
  await vi.advanceTimersByTimeAsync(1499)
  expect(finished).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1)
  await waiting
  expect(finished).toHaveBeenCalledOnce()
})

it('дожидается конца интро перед уходом, даже когда экран уже готов', async () => {
  const { boot, intro, fade, animate } = setupBoot()
  const removal = dismissBoot()
  await dismissBoot()
  expect(animate).not.toHaveBeenCalled()
  expect(boot.isConnected).toBe(true)
  expect(boot.hasAttribute('data-revealing')).toBe(false)

  intro.resolve()
  await vi.waitFor(() => expect(animate).toHaveBeenCalledTimes(1))
  expect(boot.isConnected).toBe(true)
  expect(boot.hasAttribute('data-revealing')).toBe(true)
  fade.resolve()
  await removal
  expect(boot.isConnected).toBe(false)
})

it('держит заставку после интро, пока асинхронный экран не смонтирован', async () => {
  const { boot, intro, fade, animate } = setupBoot()
  const screen = Promise.withResolvers<{ render: () => ReturnType<typeof h> }>()
  const firstScreen = defineAsyncComponent(() => screen.promise)
  const app = createApp({
    render: () => h(firstScreen, { onVnodeMounted: dismissBoot }),
  })
  app.mount('#app')
  try {
    intro.resolve()
    await intro.promise
    expect(animate).not.toHaveBeenCalled()
    expect(boot.isConnected).toBe(true)
    expect(boot.hasAttribute('data-revealing')).toBe(false)

    screen.resolve({ render: () => h('main', 'Главная') })
    await vi.waitFor(() => expect(animate).toHaveBeenCalledTimes(1))
    expect(document.querySelector('main')?.textContent).toBe('Главная')
    fade.resolve()
    await vi.waitFor(() => expect(boot.isConnected).toBe(false))
  } finally {
    app.unmount()
  }
})

it('снимает заставку без анимации при включённом уменьшении движения', async () => {
  const { boot, animate } = setupBoot(true)
  await dismissBoot()
  expect(animate).not.toHaveBeenCalled()
  expect(boot.isConnected).toBe(false)
})
