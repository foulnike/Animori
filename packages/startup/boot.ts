/** На холодном запуске ждёт полного интро от первого видимого кадра. */
export async function waitForIntro(): Promise<void> {
  const boot = document.getElementById('boot')
  if (
    !boot ||
    document.documentElement.hasAttribute('data-am-reload') ||
    matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    return
  }

  if (boot.hasAttribute('data-intro-pending')) {
    await new Promise<void>((resolve) =>
      boot.addEventListener('animori:intro-started', () => resolve(), { once: true }),
    )
  }

  const progress = boot.querySelector('.am-start__wait')
  // Полоса показывается в конце интро; движение её заполнения зациклено.
  const reveal = progress
    ?.getAnimations?.()
    .find(
      (animation) => 'animationName' in animation && animation.animationName === 'am-start-wait',
    )
  await reveal?.finished.catch(() => undefined)

  // WebView может ещё не вернуть CSSAnimation. Минимальное время от видимого
  // кадра действует и в этом случае, и если CSS-анимацию отменили.
  const started = boot.getAttribute('data-intro-started')
  if (started === null) return

  const length = getComputedStyle(boot).getPropertyValue('--am-start-length').trim()
  const duration = Number.parseFloat(length) * (length.endsWith('ms') ? 1 : 1000)
  const remaining =
    (Number.isFinite(duration) ? duration : 2200) - (performance.now() - Number(started))
  if (remaining > 0) await new Promise<void>((resolve) => setTimeout(resolve, remaining))
}

/** Вызывается после монтирования первого экрана или онбординга. */
export async function dismissBoot(): Promise<void> {
  const boot = document.getElementById('boot')
  if (!boot || boot.hasAttribute('data-leaving')) return

  if (document.documentElement.hasAttribute('data-am-reload')) {
    boot.remove()
    return
  }

  boot.setAttribute('data-leaving', '')
  await waitForIntro()

  if (!matchMedia('(prefers-reduced-motion: reduce)').matches && boot.animate) {
    boot.setAttribute('data-revealing', '')
    const fade = boot.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: 200,
      easing: 'ease-in',
      fill: 'forwards',
    })
    await fade.finished.catch(() => undefined)
  }
  boot.remove()
}
