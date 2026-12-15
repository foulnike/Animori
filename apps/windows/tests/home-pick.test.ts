import { createApp, h, nextTick, ref } from 'vue'
import { expect, it, vi } from 'vitest'

import FilterSheet from '@/app/components/FilterSheet.vue'
import { emptyHomePick, hiddenListIds, type HomePick } from '@/app/screens/home-pick'
import { tip } from '@/app/tip'

vi.mock('@/core/collection', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/core/collection')>()
  const entries = [
    { mediaId: 1, status: 'COMPLETED' },
    { mediaId: 2, status: 'PLANNING' },
    { mediaId: 3, status: 'DROPPED' },
    { mediaId: 4, status: 'PAUSED' },
    { mediaId: 5, status: 'CURRENT' },
    { mediaId: 6, status: 'REPEATING' },
    { mediaId: 7, status: null },
  ]
  return { ...actual, eachEntry: () => entries.values() }
})

vi.mock('@/core/recs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/core/recs')>()
  return { ...actual, tagChoices: async () => [] }
})

function button(text: string): HTMLButtonElement {
  const match = [...document.querySelectorAll('button')].find(
    (element) => element.textContent?.trim() === text,
  )
  if (!match) throw new Error(`Кнопка «${text}» не найдена`)
  return match
}

it('применяет выбранные статусы к своему списку и очищает их при сбросе', async () => {
  const open = ref(false)
  const pick = ref(emptyHomePick())
  const host = document.createElement('main')
  document.body.append(host)
  const app = createApp({
    render: () =>
      h(FilterSheet, {
        open: open.value,
        pick: pick.value,
        onApply: (value: HomePick) => {
          pick.value = value
        },
      }),
  })
  app.directive('tip', tip)
  app.mount(host)

  try {
    open.value = true
    await nextTick()
    button('Просмотрено').click()
    button('Брошено').click()
    await nextTick()

    expect(button('В планах').getAttribute('aria-pressed')).toBe('false')
    expect(button('Отложено').getAttribute('aria-pressed')).toBe('false')
    expect([...hiddenListIds(pick.value.hiddenStatuses)]).toEqual([])
    button('Готово').click()
    expect([...hiddenListIds(pick.value.hiddenStatuses)]).toEqual([1, 3])

    button('В планах').click()
    button('Отложено').click()
    button('Готово').click()
    expect([...hiddenListIds(pick.value.hiddenStatuses)]).toEqual([1, 2, 3, 4])

    button('Сбросить фильтры').click()
    await nextTick()
    button('Готово').click()
    expect(pick.value).toEqual(emptyHomePick())
  } finally {
    app.unmount()
    host.remove()
  }
})
