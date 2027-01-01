/// `visibility: hidden` место занимает, а фокус не берёт: не отсечь его — `focus()` молча не сработает и пульт застрянет. `opacity` не проверяем намеренно: полупрозрачный элемент фокус принимает.
export function seen(el: HTMLElement): boolean {
  if (typeof el.checkVisibility === 'function') {
    return el.checkVisibility({ checkVisibilityCSS: true })
  }
  return getComputedStyle(el).visibility !== 'hidden'
}

/// Верхнее из открытых окон; `null` — открытых окон нет. `offsetParent` не годится (у `position: fixed` он всегда null), а верхнее — последнее в разметке.
export function topDialog(): HTMLElement | null {
  const all = document.querySelectorAll<HTMLElement>('[role="dialog"]')
  for (let i = all.length - 1; i >= 0; i--) {
    const node = all[i]
    if (node !== undefined && !node.closest('[inert]') && seen(node)) return node
  }
  return null
}
