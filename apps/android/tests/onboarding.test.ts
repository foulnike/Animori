import { createApp, h, nextTick } from 'vue'
import { expect, it, vi } from 'vitest'

import { runBackStop } from '@/app/back-stop'
import { assets } from '@/app/onboarding'
import Onboarding from '../../../packages/onboarding/src/Onboarding.vue'

it('листается свайпами и кнопкой Назад, прогрев начинается только после согласия', async () => {
  const root = document.createElement('div')
  const accepted = vi.fn()
  const app = createApp(() => h(Onboarding, { ...assets, onAccepted: accepted }))
  document.body.appendChild(root)
  app.mount(root)
  const area = root.querySelector('.am-intro__scroll')!
  const heading = () => root.querySelector('h1')?.textContent
  const swipe = async (x: number, y = 0) => {
    area.dispatchEvent(
      Object.assign(new Event('touchstart'), { touches: [{ clientX: 180, clientY: 100 }] }),
    )
    area.dispatchEvent(
      Object.assign(new Event('touchend'), {
        touches: [],
        changedTouches: [{ clientX: 180 + x, clientY: 100 + y }],
      }),
    )
    await nextTick()
  }
  try {
    await swipe(-80, 120)
    expect(heading()).toBe('AniMori')
    await swipe(-110)
    await swipe(-110)
    expect(heading()).toBe('Политика и условия')
    expect(accepted).not.toHaveBeenCalled()
    root.querySelector<HTMLInputElement>('input[type=checkbox]')!.click()
    await nextTick()
    await swipe(-110)
    expect(heading()).toBe('Что посмотреть сегодня?')
    await swipe(110)
    expect(heading()).toBe('Политика и условия')
    await swipe(-110)
    expect(accepted).toHaveBeenCalledOnce()
    expect(runBackStop()).toBe(true)
    await nextTick()
    expect(heading()).toBe('Политика и условия')
    for (const title of [
      'Что посмотреть сегодня?',
      'Ваша коллекция',
      'Ведите списки',
      'Ничего не пропускайте',
      'Разберитесь во вселенной',
      'С того же кадра',
      'Всё на месте',
      'Приятного просмотра',
    ]) {
      await swipe(-110)
      expect(heading()).toBe(title)
      if (title === 'С того же кадра') expect(root.textContent).toContain('альбомном режиме')
    }
    expect(accepted).toHaveBeenCalledOnce()
  } finally {
    app.unmount()
    root.remove()
  }
  expect(runBackStop()).toBe(false)
})
