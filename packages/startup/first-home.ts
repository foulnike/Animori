import { initDatasetNames, updateDatasetNamesInBackground } from '@/core/dataset-names'
import { startKodikIndex } from '@/core/kodik-index'
import { Logger } from '@/utils/logger'

let started = false
export function startCatalogData() {
  if (started) return
  started = true
  startKodikIndex()
  void updateDatasetNamesInBackground().then((result) => {
    if (result === 'failed') started = false
  })
}

export function prepareFirstHome(calendar: () => Promise<void>, tv = false) {
  let active = true
  void initDatasetNames().catch(() => false)
  const preview = import('./warm-home').catch(() => null)
  return {
    accept() {
      startCatalogData()
      void preview
        .then((home) => home?.warmHome(calendar, tv, () => active))
        .catch((error) => Logger('WARN', 'First home preview', error))
    },
    finish() {
      active = false
    },
  }
}
