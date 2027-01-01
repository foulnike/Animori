// Only the popular schedule is independent of the user's collection.
// Hand it over once. Later reloads, including manual retries, work as usual.
export function firstCalendar(load: (ids: number[]) => Promise<void>, valid: () => boolean) {
  let first: Promise<void> | undefined
  let opened = false
  return {
    warm() {
      if (opened) return Promise.resolve()
      first ??= load([]).catch(() => {
        first = undefined
      })
      return first
    },
    load(ids: number[]) {
      opened = true
      const prepared = first
      first = undefined
      if (!prepared || !valid()) return load(ids)
      return prepared
    },
  }
}
