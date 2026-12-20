const plain = [
  'a[href]',
  '.am-link',
  '.am-modal__link',
  '.am-rich__link',
  '.am-about__more',
  '.am-btn--text',
  '.am-recent__hit',
  '.am-home-hero__open',
].join(',')
const filled =
  '.am-studio, .am-studios__more, .song-toggle, .songs .tracks button, .am-cal .am-home-tabs__item'
const art =
  ':scope > :is(.am-tile__art,.am-face__frame,.am-row__art,.am-hist__art,.am-ps-work__art,.am-mate__art,.am-ps-va__art)'

/** Обратная связь начинается при касании и не задерживает переход или долгое нажатие. */
export function startTapFeedback(): void {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
  document.addEventListener(
    'pointerdown',
    (event) => {
      if (!event.isPrimary || event.pointerType !== 'touch' || !(event.target instanceof Element))
        return
      const action = event.target.closest<HTMLElement>('button, a[href], [role="button"]')
      if (
        !action ||
        action.closest(':disabled, [aria-disabled="true"], [inert], [data-tap-feedback="off"]')
      )
        return

      const day = action.querySelector<HTMLElement>(':scope > .am-cal__num')
      if (day || action.matches(filled)) {
        const target = day ?? action
        const base = getComputedStyle(target).backgroundColor
        target.animate?.(
          [
            { backgroundColor: base },
            { backgroundColor: 'rgb(var(--am-accent-rgb) / 30%)', offset: 0.26 },
            { backgroundColor: base },
          ],
          { duration: 230, easing: 'ease-out' },
        )
        return
      }
      const target = action.querySelector<HTMLElement>(art) ?? action
      const simple = action.matches(plain)
      const rest: Keyframe = simple
        ? {}
        : { outline: '1px solid transparent', outlineOffset: '-1px' }
      const pressed: Keyframe = simple
        ? { opacity: 0.63 }
        : { outline: '1px solid rgb(var(--am-accent-rgb) / 46%)', outlineOffset: '-1px' }
      if (!reduced.matches) pressed.scale = '0.975'
      target.animate?.([rest, { ...pressed, offset: 0.22 }, { ...pressed, offset: 0.48 }, rest], {
        duration: 180,
        easing: 'ease-out',
      })
    },
    { capture: true, passive: true },
  )
}
