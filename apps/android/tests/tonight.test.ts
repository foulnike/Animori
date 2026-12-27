import { createApp, h, nextTick } from 'vue'
import { it, expect, vi } from 'vitest'
import { runBackStop } from '@/app/back-stop'
import TonightDialog from '../../../packages/discovery/tonight/TonightDialog.vue'
import { reset } from '../../../packages/discovery/tonight/session'

it('обрабатывает системный возврат и сохраняет ответы при закрытии', async () => {
  reset()
  const opener = document.createElement('button')
  document.body.append(opener)
  opener.focus()
  const close = vi.fn()
  const mount = () => {
    const app = createApp({
      render: () => h(TonightDialog, { phone: true, local: () => [], onClose: close }),
    })
    app.mount(document.createElement('div'))
    return app
  }
  const button = (q: string) => document.querySelector<HTMLButtonElement>('.tonight ' + q)!
  let app = mount()
  try {
    await nextTick()
    expect(document.querySelector('.picker-phone')).toBeTruthy()

    button('.modes button').click()
    await nextTick()

    button('.options button:nth-child(2)').click()
    await nextTick()
    button('.nav .primary').click()
    await nextTick()
    expect(runBackStop()).toBe(true)
    await nextTick()
    const chosen = '.options button:nth-child(2)'
    expect(button(chosen).getAttribute('aria-pressed')).toBe('true')

    app.unmount()
    expect(document.activeElement).toBe(opener)
    app = mount()
    await nextTick()
    expect(button(chosen).getAttribute('aria-pressed')).toBe('true')
    expect(runBackStop()).toBe(true)
    await nextTick()
    expect(button('.modes button')).toBeTruthy()
    expect(runBackStop()).toBe(true)
    expect(close).toHaveBeenCalledOnce()
  } finally {
    app.unmount()
    opener.remove()
    reset()
  }
})
