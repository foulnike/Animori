import { expect, it, vi } from 'vitest'
import { installMockBridge } from './mocks/bridge-module'
import seed from '@/core/kodik-v1.json'
import { checkKodikIndex, watchKodikStatus } from '@/core/kodik-index'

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
