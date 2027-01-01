import { afterEach, expect, it, vi } from 'vitest'
import { createApp, h, withDirectives } from 'vue'
import { tip } from '../src/app/tip'

const host = document.createElement('div')
document.body.appendChild(host)
const app = createApp({
  render: () => withDirectives(h('button'), [[tip, 'Подпись']]),
})
app.mount(host)
const button = host.querySelector('button')!
const visible = () => document.querySelector('[role="tooltip"]:not([hidden])')
function openDialog() {
  const panel = document.createElement('section')
  panel.innerHTML = '<div role="dialog"></div>'
  host.appendChild(panel)
  return panel.firstElementChild!
}

afterEach(() => {
  button.blur()
  host.appendChild(button)
  host.querySelectorAll('section').forEach((el) => el.remove())
  vi.useRealTimers()
})

it('снимает подсказку при открытии окна без blur и разрешает подсказки верхнего окна', async () => {
  button.focus()
  await vi.waitFor(() => expect(visible()).toBeTruthy())
  const dialog = openDialog()
  await vi.waitFor(() => expect(visible()).toBeNull())
  expect(document.activeElement).toBe(button)
  button.blur()
  dialog.appendChild(button)
  button.focus()
  await vi.waitFor(() => expect(visible()).toBeTruthy())
  openDialog()
  await vi.waitFor(() => expect(visible()).toBeNull())
})

it('не показывает отложенную подсказку под диалогом или после активации пультом', () => {
  vi.useFakeTimers()
  button.focus()
  openDialog()
  vi.advanceTimersByTime(300)
  expect(visible()).toBeNull()
  host.querySelector('section')?.remove()
  button.blur()
  button.focus()
  button.click()
  vi.advanceTimersByTime(300)
  expect(visible()).toBeNull()
})
