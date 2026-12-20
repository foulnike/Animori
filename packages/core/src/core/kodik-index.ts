import type { DataUpdate } from './data-update'
import { Bridge } from '@/bridge'
import { githubLimiter } from '../api/rate-limit'
import seed from './kodik-v1.json'

const FILE = 'animori-kodik.json'
const URL = 'https://github.com/foulnike/animori-data/releases/download/kodik-v1/kodik-v1.json'
const HOUR = 3600000
const MAX_AGE = 72 * HOUR
const CHECK_INTERVAL = 12 * HOUR
const CHECKED_AT_KEY = 'am_kodik_checked_at'
let checkedAt = 0
let builtAt = seed.builtAt
let ids = new Set(seed.ids)
const listeners = new Set<() => void>()

export function onKodikIndexChanged(callback: () => void): () => void {
  listeners.add(callback)
  return () => listeners.delete(callback)
}

function fresh(now: number): boolean {
  return now >= builtAt - 300000 && now - builtAt < MAX_AGE
}

export function kodikIndexStatus() {
  if (!ids.size) return { text: 'не загружен', stale: true }
  const stale = !fresh(Date.now())
  const date = new Date(builtAt).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' })
  const count = ids.size.toLocaleString('ru-RU')
  const state = stale ? 'устарел' : 'актуален'
  return { text: `${date} · ${count} ID · ${state}`, stale }
}

// Обновляем строку при замене файла и при истечении срока на открытом экране.
export function watchKodikStatus(
  show: (value: ReturnType<typeof kodikIndexStatus>) => void,
): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined
  function update() {
    clearTimeout(timer)
    const status = kodikIndexStatus()
    show(status)
    if (!status.stale) timer = setTimeout(update, Math.max(1, builtAt + MAX_AGE - Date.now()))
  }
  update()
  const stop = onKodikIndexChanged(update)
  return () => {
    stop()
    clearTimeout(timer)
  }
}

// Отсутствие в срезе не доказывает отсутствие видео.
export function indexedKodik(id: number | null): boolean {
  return id !== null && fresh(Date.now()) && ids.has(id)
}

export function parseKodikIndex(text: string): typeof seed | null {
  if (text.length > 2000000) return null
  try {
    const data = JSON.parse(text)
    if (
      data.version !== 1 ||
      !Number.isSafeInteger(data.builtAt) ||
      data.builtAt > Date.now() + 300000 ||
      !Array.isArray(data.ids) ||
      data.ids.length < 5000 ||
      !data.ids.every(
        (id: number, i: number) =>
          Number.isSafeInteger(id) && id > 0 && (!i || id > data.ids[i - 1]),
      )
    )
      return null
    return data
  } catch {
    return null
  }
}

function apply(update: typeof seed | null): void {
  if (!update || update.builtAt <= builtAt) return
  builtAt = update.builtAt
  ids = new Set(update.ids)
  for (const listener of listeners) listener()
}

let pending: Promise<DataUpdate> | null = null
let loading: Promise<void> | null = null

export function checkKodikIndex(): Promise<DataUpdate> {
  if (pending) return pending
  pending = (async (): Promise<DataUpdate> => {
    await loading
    await githubLimiter.acquireSlot()
    const res = await Bridge.http.request({ url: URL, timeoutMs: 15000, credentials: 'omit' })
    const update = res.ok ? parseKodikIndex(res.text) : null
    if (!update) return 'failed'
    const newer = update.builtAt > builtAt
    if (newer) {
      if (Bridge.files.available && !(await Bridge.files.write(FILE, res.text))) return 'failed'
      apply(update)
    }
    checkedAt = Date.now()
    await Bridge.storage.set(CHECKED_AT_KEY, { builtAt, checkedAt }).catch(() => {})
    return newer ? 'updated' : 'current'
  })()
    .catch((): DataUpdate => 'failed')
    .finally(() => {
      pending = null
    })
  return pending
}

async function refresh(): Promise<void> {
  const remaining = Math.max(builtAt, checkedAt) + CHECK_INTERVAL - Date.now()
  if (remaining <= 0) await checkKodikIndex()
  setTimeout(() => void refresh(), remaining > 0 ? remaining : CHECK_INTERVAL)
}

export function startKodikIndex(): void {
  if (loading) return
  loading = (async () => {
    const local = Bridge.files.available ? await Bridge.files.read(FILE).catch(() => null) : null
    if (local) apply(parseKodikIndex(local))
    const last = await Bridge.storage
      .get<{ builtAt: number; checkedAt: number } | null>(CHECKED_AT_KEY, null)
      .catch(() => null)
    if (last?.builtAt === builtAt && last.checkedAt > 0 && last.checkedAt <= Date.now()) {
      checkedAt = last.checkedAt
    }
  })()
  void loading.then(refresh)
}
