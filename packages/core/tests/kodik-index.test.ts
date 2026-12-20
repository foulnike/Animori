import { expect, it, vi } from 'vitest'
import { installMockBridge } from './mocks/bridge-module'
import seed from '@/core/kodik-v1.json'
import { checkKodikIndex, startKodikIndex, watchKodikStatus } from '@/core/kodik-index'

vi.mock('@/api/rate-limit', () => ({ githubLimiter: { acquireSlot: async () => {} } }))

const url = 'https://github.com/foulnike/animori-data/releases/download/kodik-v1/kodik-v1.json'

it('вручную проверяет свежий индекс, объединяет запросы и оставляет рабочую версию при ошибке', async () => {
  const mock = installMockBridge()
  const show = vi.fn()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(seed.builtAt + 60000)
  const stop = watchKodikStatus(show)
  try {
    const text = JSON.stringify({ ...seed, builtAt: Date.now() })
    mock.setHttpResponse(url, { text })
    const first = checkKodikIndex()
    expect(checkKodikIndex()).toBe(first)
    expect(await first).toBe('updated')
    expect(mock.calls.http).toHaveLength(1)
    expect(show).toHaveBeenCalledTimes(2)
    expect(await checkKodikIndex()).toBe('current')
    mock.setHttpResponse(url, { text: '{}' })
    expect(await checkKodikIndex()).toBe('failed')
    expect(mock.getFile('animori-kodik.json')).toBe(text)
  } finally {
    stop()
    vi.useRealTimers()
  }
})

it('после перезапуска отсчитывает 12 часов от последней успешной проверки', async () => {
  const mock = installMockBridge()
  const hour = 3600000
  const builtAt = seed.builtAt + hour
  const checkedAt = builtAt + 15 * hour
  const text = JSON.stringify({ ...seed, builtAt })
  mock.setFile('animori-kodik.json', text)
  mock.setHttpResponse(url, { text })
  await mock.bridge.storage.set('am_kodik_checked_at', { builtAt, checkedAt })
  vi.useFakeTimers()
  try {
    vi.setSystemTime(checkedAt + 11 * hour)
    startKodikIndex()
    await vi.advanceTimersByTimeAsync(hour - 1)
    expect(mock.calls.http).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(1)
    expect(mock.calls.http).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(12 * hour)
    expect(mock.calls.http).toHaveLength(2)
    expect(mock.calls.storageSet.at(-1)?.value).toEqual({ builtAt, checkedAt: Date.now() })
  } finally {
    vi.clearAllTimers()
    vi.useRealTimers()
  }
})
