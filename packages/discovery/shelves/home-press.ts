import { inject, type InjectionKey } from 'vue'
import type { HomeEntry } from './home-entry'

export type HomePress = (
  row: HomeEntry,
  canHide?: boolean,
) => Record<string, (event: PointerEvent) => void>
export const homePressKey: InjectionKey<HomePress> = Symbol('homePress')

// На ТВ у тех же полок своя навигация с пульта.
export function useHomePress(): HomePress {
  return inject(homePressKey, () => ({}))
}
