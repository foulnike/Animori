import { onScopeDispose, ref, shallowRef } from 'vue'
import { watchCollection } from '@/core/collection'
import { selectEntries } from '@/core/collection-view'
import { planOrder } from '@/core/recs'
import { Logger } from '@/utils/logger'

// Показываем планы сразу. Как только пользователь тронул полку, не двигаем карточки под фокусом.
export function usePlanOrder() {
  const readPlans = () =>
    selectEntries({ status: ['PLANNING'], hideAdult: true }, { key: 'updated' })
  const plans = shallowRef(readPlans())
  const interacted = ref(false)
  async function personalize() {
    const initial = plans.value
    if (initial.length < 2 || interacted.value) return
    try {
      const ids = await planOrder(initial.map((e) => e.mediaId))
      if (
        interacted.value ||
        initial !== plans.value ||
        ids.every((id, i) => initial[i]?.mediaId === id)
      )
        return
      const order = new Map(ids.map((id, i) => [id, i]))
      plans.value = initial.slice().sort((a, b) => order.get(a.mediaId)! - order.get(b.mediaId)!)
    } catch (e) {
      Logger('WARN', 'Не удалось уточнить порядок планов', e)
    }
  }
  void personalize()

  const stopCollection = watchCollection(() => {
    const next = readPlans()
    if (interacted.value) {
      const order = new Map(plans.value.map((e, i) => [e.mediaId, i]))
      next.sort((a, b) => (order.get(a.mediaId) ?? Infinity) - (order.get(b.mediaId) ?? Infinity))
    }
    if (next.length === plans.value.length && next.every((item, i) => item === plans.value[i]))
      return
    plans.value = next
    void personalize()
  })

  onScopeDispose(stopCollection)
  return { plans, interacted }
}
