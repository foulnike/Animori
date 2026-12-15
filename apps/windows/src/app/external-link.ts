import { invoke } from '@tauri-apps/api/core'
import { readonly, shallowRef } from 'vue'

import { Logger } from '@/utils/logger'

interface LinkPrompt {
  id: number
  origin: string
}

const prompt = shallowRef<LinkPrompt | null>(null)
export const externalPrompt = readonly(prompt)
let requesting = false

export async function requestExternalLink(url: string): Promise<void> {
  if (requesting || prompt.value !== null) return
  requesting = true
  try {
    // Разрешённый адрес Rust открывает сразу и возвращает null.
    prompt.value = await invoke<LinkPrompt | null>('animori_open_external', { url, confirm: true })
  } catch (error) {
    Logger('WARN', 'Описание: внешняя ссылка не открылась', error)
  } finally {
    requesting = false
  }
}

export async function answerExternalLink(approved: boolean): Promise<void> {
  const request = prompt.value
  if (requesting || !request) return
  requesting = true
  try {
    await invoke('animori_answer_external', { id: request.id, approved })
  } catch (error) {
    Logger('WARN', 'Описание: переход по внешней ссылке не выполнен', error)
  } finally {
    prompt.value = null
    requesting = false
  }
}
