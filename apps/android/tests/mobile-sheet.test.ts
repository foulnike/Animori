import { createApp, h, nextTick } from 'vue'
import { expect, it, vi } from 'vitest'
import { runBackStop } from '@/app/back-stop'
import EntrySheet from '@/app/components/EntrySheet.vue'
import { syncInsets } from '@/app/insets'

it('Назад закрывает сначала выбор закладки, затем редактор записи', async () => {
  const onClose = vi.fn()
  const host = document.body.appendChild(document.createElement('div'))
  const app = createApp({
    render: () =>
      h(EntrySheet, {
        title: 'Тайтл',
        status: 'CURRENT',
        score10: 7,
        progress: 2,
        partsTotal: 12,
        repeat: 0,
        startedAt: null,
        completedAt: null,
        notes: null,
        onClose,
      }),
  })
  const overflow = document.body.style.overflow
  app.mount(host)
  try {
    await nextTick()
    const editor = document.querySelector<HTMLElement>('.am-sheet')!
    editor.querySelector<HTMLButtonElement>('.am-roll__hit')!.click()
    await nextTick()
    expect(document.querySelector('[role="dialog"][aria-label="Закладка"]')).toBeTruthy()
    expect(editor.inert).toBe(true)
    expect(runBackStop()).toBe(true)
    await nextTick()
    expect(editor.inert).toBe(false)
    expect(onClose).not.toHaveBeenCalled()
    expect(document.body.style.overflow).toBe('hidden')
    expect(runBackStop()).toBe(true)
    await vi.waitFor(() => expect(onClose).toHaveBeenCalledOnce())
  } finally {
    app.unmount()
    host.remove()
  }
  expect(document.body.style.overflow).toBe(overflow)
})

it('при повороте сбрасывает боковые поля выреза экрана', () => {
  const style = document.documentElement.style
  const portrait = { insetTop: () => 24, insetBottom: () => 16 }
  try {
    vi.stubGlobal('AnimoriOrient', { ...portrait, insetLeft: () => 32, insetRight: () => 8 })
    syncInsets()
    expect(style.getPropertyValue('--am-sys-left')).toBe('32px')
    expect(style.getPropertyValue('--am-sys-right')).toBe('8px')
    vi.stubGlobal('AnimoriOrient', portrait)
    syncInsets()
    expect(style.getPropertyValue('--am-sys-left')).toBe('0px')
    expect(style.getPropertyValue('--am-sys-right')).toBe('0px')
    expect(style.getPropertyValue('--am-sys-bottom')).toBe('16px')
  } finally {
    vi.unstubAllGlobals()
    for (const side of ['left', 'right', 'top', 'bottom']) style.removeProperty('--am-sys-' + side)
  }
})
