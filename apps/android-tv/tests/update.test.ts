// Обновление на приставке. Проверяется выбор файла в выпуске: при сбое сети приставка
// молча остаётся без обновления, и заметить это можно только здесь.
//
// Мост подменён заглушкой ядра, окно — настоящее: `deviceAbi` читает разрядность из
// `window.AnimoriUpdate`, и без окна проверить выбор между armv7 и arm64 нечем.

import { createApp, h, nextTick, ref } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { type MockBridgeHandle } from '@core-tests/bridge'
import { useInstantPace } from '@core-tests/instant-pace'

type Update = typeof import('../src/app/update')

const RELEASES = 'https://api.github.com/repos/foulnike/Animori/releases?per_page=30'

/** Адрес файла в выпуске: имя и ссылка идут в паре, как их отдаёт GitHub. */
function asset(name: string): { name: string; browser_download_url: string } {
  return { name, browser_download_url: `https://example.invalid/${name}` }
}

/** Выпуск с тегом приставки: тело нужно только потому, что его читает разбор. */
function release(tag: string, files: Array<{ name: string; browser_download_url: string }>) {
  return {
    tag_name: tag,
    body: 'Правки',
    assets: files,
  }
}

let update: Update
let bridge: MockBridgeHandle

/** Ответ списка выпусков: порядок в нём — как у GitHub, от новых к старым. */
function releases(list: unknown[]): void {
  bridge.setHttpResponse(RELEASES, {
    status: 200,
    statusText: 'OK',
    ok: true,
    headers: {},
    text: JSON.stringify(list),
  })
}

/** Расставляет разрядность устройства: апдейтер без неё не знает, какой файл брать. */
function withAbi(abi: string): void {
  ;(window as unknown as { AnimoriUpdate?: { abi?: () => string } }).AnimoriUpdate = {
    abi: () => abi,
  }
}

beforeEach(async () => {
  vi.resetModules()

  useInstantPace()

  const mocks = await import('@core-tests/bridge-module')
  bridge = mocks.installMockBridge()
  update = await import('../src/app/update')
})

afterEach(() => {
  vi.doUnmock('@/api/rate-limit')
  delete (window as unknown as { AnimoriUpdate?: unknown }).AnimoriUpdate
})

describe('выбор файла в выпуске', () => {
  it('берёт файл своей разрядности по точному имени', async () => {
    withAbi('arm64-v8a')
    releases([
      release('android-tv-v3.2.0', [
        asset('AniMori_3.2.0_armv7.apk'),
        asset('AniMori_3.2.0_arm64.apk'),
      ]),
    ])

    const offer = await update.checkUpdate()

    expect(offer?.url).toBe('https://example.invalid/AniMori_3.2.0_arm64.apk')
  })

  it('на 32-разрядной приставке берёт свой файл, а не чужой', async () => {
    withAbi('armeabi-v7a')
    releases([
      release('android-tv-v3.2.0', [
        asset('AniMori_3.2.0_armv7.apk'),
        asset('AniMori_3.2.0_arm64.apk'),
      ]),
    ])

    const offer = await update.checkUpdate()

    expect(offer?.url).toBe('https://example.invalid/AniMori_3.2.0_armv7.apk')
  })

  it('переименованный файл не принимается: молча ставить чужое нельзя', async () => {
    withAbi('arm64-v8a')
    // Файл выпуска назван иначе, чем ждёт приставка. Раньше запасной перебор взял бы его.
    releases([release('android-tv-v3.2.0', [asset('AniMori_3.2.0.apk')])])

    const offer = await update.checkUpdate()

    expect(offer).toBeNull()
  })

  it('файл чужой версии не принимается: запасного круга больше нет', async () => {
    withAbi('arm64-v8a')
    // Тот же вид файла и то же окончание — но другой номер. Раньше такой подходил.
    releases([release('android-tv-v3.2.0', [asset('AniMori_9.9.9_arm64.apk')])])

    const offer = await update.checkUpdate()

    expect(offer).toBeNull()
  })

  it('файл с тем же именем, но чужой разрядности, не подставляется', async () => {
    withAbi('arm64-v8a')
    releases([release('android-tv-v3.2.0', [asset('AniMori_3.2.0_armv7.apk')])])

    const offer = await update.checkUpdate()

    expect(offer).toBeNull()
  })

  it('неизвестная разрядность берёт 32-разрядный файл, а не отказывает', async () => {
    // Приставка без разрядности в мосте — обычное дело для отладочной сборки.
    releases([
      release('android-tv-v3.2.0', [
        asset('AniMori_3.2.0_armv7.apk'),
        asset('AniMori_3.2.0_arm64.apk'),
      ]),
    ])

    const offer = await update.checkUpdate()

    expect(offer?.url).toBe('https://example.invalid/AniMori_3.2.0_armv7.apk')
  })

  it('выпуск вовсе без файлов — это не обновление, а не поломка', async () => {
    withAbi('arm64-v8a')
    releases([release('android-tv-v3.2.0', [])])

    await expect(update.checkUpdate()).resolves.toBeNull()
  })
})

describe('сравнение версий', () => {
  it('двузначный номер больше однозначного, а строками — нет', () => {
    expect(update.newer('3.0.10', '3.0.9')).toBe(true)
    expect(update.newer('3.0.9', '3.0.10')).toBe(false)
  })

  it('та же версия обновлением не считается', () => {
    expect(update.newer('3.1.0', '3.1.0')).toBe(false)
  })

  it('короткий номер не отличается от длинного: 3.1 — это 3.1.0', () => {
    // Строковое сравнение решило бы иначе, а числа по частям — как человек и ждёт:
    // нули в конце ничего не значат, и обновлением это не считается.
    expect(update.newer('3.1', '3.1.0')).toBe(false)
    expect(update.newer('3.1.1', '3.1.0')).toBe(true)
  })

  it('мусор в номере не ломает сравнение', () => {
    expect(update.newer('3.1.x', '3.0.9')).toBe(true)
  })
})

describe('отбор выпуска', () => {
  it('чужой тег игнорируется: у настольного приложения свой апдейтер', async () => {
    withAbi('arm64-v8a')
    // Выпуск настольного приложения стоит в том же списке и по времени новее.
    releases([
      release('windows-v9.0.0', [asset('AniMori_9.0.0_arm64.apk')]),
      release('android-tv-v3.2.0', [asset('AniMori_3.2.0_arm64.apk')]),
    ])

    const offer = await update.checkUpdate()

    expect(offer?.version).toBe('3.2.0')
  })

  it('префикс тега отрезается по нему же, а не по длине', async () => {
    // Префикс уже менялся один раз, и отрез по номеру длины съел бы версию.
    withAbi('arm64-v8a')
    releases([release('android-tv-v3.2.0', [asset('AniMori_3.2.0_arm64.apk')])])

    const offer = await update.checkUpdate()

    expect(offer?.version).toBe('3.2.0')
  })

  it('сохраняет длинные и короткие заметки целиком', async () => {
    withAbi('arm64-v8a')

    const long = 'я'.repeat(900)
    releases([
      { tag_name: 'android-tv-v3.2.0', body: long, assets: [asset('AniMori_3.2.0_arm64.apk')] },
    ])

    const complete = await update.checkUpdate()
    expect(complete?.notes).toBe(long)

    bridge.setHttpResponse(RELEASES, {
      status: 200,
      statusText: 'OK',
      ok: true,
      headers: {},
      text: JSON.stringify([release('android-tv-v3.2.0', [asset('AniMori_3.2.0_arm64.apk')])]),
    })

    const whole = await update.checkUpdate()
    expect(whole?.notes).toBe('Правки')
  })

  it('выпуск не новее установленной не предлагается', async () => {
    withAbi('arm64-v8a')
    // В конфиге проверок версия стоит 'test' и разбирается в числа как ноль, поэтому
    // отказ даёт только нулевой выпуск: любой настоящий номер здесь «новее».
    releases([release('android-tv-v0.0.0', [asset('AniMori_0.0.0_arm64.apk')])])

    const offer = await update.checkUpdate()

    expect(offer).toBeNull()
  })

  it('отказ сети не превращается в предложение обновиться', async () => {
    withAbi('arm64-v8a')
    bridge.setHttpError(RELEASES, 'network')

    await expect(update.checkUpdate()).rejects.toThrow()
  })
})

describe('фоновая проверка', () => {
  it('неудача не выходит наружу: обновление просто не находится', async () => {
    withAbi('arm64-v8a')
    bridge.setHttpError(RELEASES, 'network')

    // Обещание разрешается, а не отбрасывается: вызывающий не должен ловить отказ.
    await expect(update.startUpdateCheck()).resolves.toBeUndefined()
    expect(update.updateOffer.value).toBeNull()
  })

  it('удачная проверка кладёт предложение на место', async () => {
    withAbi('arm64-v8a')
    releases([release('android-tv-v3.2.0', [asset('AniMori_3.2.0_arm64.apk')])])

    await update.startUpdateCheck()

    expect(update.updateOffer.value?.version).toBe('3.2.0')
  })
})

function mountUpdateBox(
  UpdateBox: typeof import('../src/app/components/UpdateBox.vue').default,
  open = ref(true),
) {
  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp({
    render: () => h(UpdateBox, { open: open.value, onClose: () => (open.value = false) }),
  })
  app.mount(host)
  return { app, host }
}

describe('передача файла системе', () => {
  it('моста нет — это не отказ, а ожидаемый первый шаг', () => {
    // Человек ушёл в настройки за правом установки: скачивания не было.
    expect(update.installUpdate('https://example.invalid/a.apk')).toBe(false)
  })

  it('файл уходит системе, когда право уже есть', () => {
    let given = ''
    ;(window as unknown as { AnimoriUpdate?: { install?: (u: string) => boolean } }).AnimoriUpdate =
      {
        install: (url: string) => {
          given = url
          return true
        },
      }

    expect(update.installUpdate('https://example.invalid/a.apk')).toBe(true)
    expect(given).toBe('https://example.invalid/a.apk')
  })

  it('показывает загрузку при повторном открытии и разрешает повторить после ошибки', async () => {
    const { default: UpdateBox } = await import('../src/app/components/UpdateBox.vue')
    const open = ref(true)
    let state = 'idle'
    const install = vi.fn(() => {
      state = 'downloading'
      return true
    })
    ;(window as unknown as { AnimoriUpdate: unknown }).AnimoriUpdate = {
      install,
      downloadState: () => state,
    }
    update.updateOffer.value = {
      version: '3.3.1',
      notes: '### Добавлено\n- Онбординг.',
      url: 'https://example.invalid/a.apk',
    }
    const { app, host } = mountUpdateBox(UpdateBox, open)
    const action = () => document.querySelector<HTMLButtonElement>('.am-modal__actions .am-up__go')!

    try {
      await nextTick()
      expect(document.querySelector('.am-up__notes strong')?.textContent).toBe('Добавлено')
      action().click()
      await nextTick()
      expect(action().getAttribute('aria-busy')).toBe('true')
      expect(action().querySelector('.am-up__spinner')).not.toBeNull()
      action().click()
      expect(install).toHaveBeenCalledTimes(1)

      document.querySelector<HTMLButtonElement>('.am-modal__actions .am-btn--ghost')!.click()
      await nextTick()
      expect(open.value).toBe(false)
      open.value = true
      await nextTick()
      expect(action().getAttribute('aria-disabled')).toBe('true')

      state = 'failed'
      window.dispatchEvent(new Event('animori:update-download'))
      await nextTick()
      expect(action().querySelector('.am-up__spinner')).toBeNull()
      expect(document.querySelector('.am-up__warn')?.textContent).toContain(
        'Подготовку можно повторить',
      )
      action().click()
      expect(install).toHaveBeenCalledTimes(2)

      state = 'idle'
      window.dispatchEvent(new Event('animori:update-download'))
      await nextTick()
      expect(action().getAttribute('aria-busy')).toBeNull()
      expect(document.querySelector('.am-up__warn')).toBeNull()
    } finally {
      app.unmount()
      host.remove()
    }
  })
})

it('прокручивает список изменений с пульта и возвращает фокус к установке', async () => {
  const { default: UpdateBox } = await import('../src/app/components/UpdateBox.vue')
  update.updateOffer.value = {
    version: '3.3.1',
    notes: 'Изменение\n'.repeat(80),
    url: 'https://example.invalid/a.apk',
  }
  const { app, host } = mountUpdateBox(UpdateBox)

  try {
    await nextTick()
    const body = document.querySelector<HTMLElement>('#am-tv-update-notes')!
    Object.defineProperties(body, { clientHeight: { value: 150 }, scrollHeight: { value: 500 } })
    body.dispatchEvent(new Event('scroll'))
    await nextTick()

    const install = document.querySelector<HTMLButtonElement>('.am-modal__actions .am-up__go')!
    const down = document.querySelector<HTMLButtonElement>('[aria-label="Прокрутить вниз"]')!
    const key = (control: HTMLElement, name: string) =>
      control.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true }))
    install.focus()
    key(install, 'ArrowUp')
    expect(document.activeElement).toBe(down)

    key(down, 'ArrowDown')
    expect(body.scrollTop).toBeGreaterThan(0)
    expect(document.activeElement).toBe(down)

    key(down, 'ArrowRight')
    expect(document.activeElement).toBe(install)
  } finally {
    app.unmount()
    host.remove()
  }
})

it('удерживает фокус в ряду действий обновления при повторных нажатиях влево и вправо', async () => {
  const { default: UpdateBox } = await import('../src/app/components/UpdateBox.vue')
  update.updateOffer.value = {
    version: '3.4.3',
    notes: 'Исправления',
    url: 'https://example.invalid/a.apk',
  }
  const { app, host } = mountUpdateBox(UpdateBox)
  const background = document.createElement('button')
  document.body.append(background)
  const escape = () => background.focus()
  window.addEventListener('keydown', escape)
  try {
    await nextTick()
    const install = document.querySelector<HTMLButtonElement>('.am-modal__actions .am-up__go')!
    const later = document.querySelector<HTMLButtonElement>('.am-modal__actions .am-btn--ghost')!
    expect(document.activeElement).toBe(install)
    for (const key of ['ArrowLeft', 'ArrowRight']) {
      for (const repeat of [false, true]) {
        const event = new KeyboardEvent('keydown', { key, repeat, bubbles: true, cancelable: true })
        document.activeElement!.dispatchEvent(event)
        expect(event.defaultPrevented).toBe(true)
        expect(document.activeElement).toBe(key === 'ArrowLeft' ? later : install)
      }
    }
  } finally {
    window.removeEventListener('keydown', escape)
    background.remove()
    app.unmount()
    host.remove()
  }
})
