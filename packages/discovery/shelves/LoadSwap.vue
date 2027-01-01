<script setup lang="ts">
// Сохраняем исходную разметку полок, сеток и навигации с пульта.
import { nextTick } from 'vue'

type Exit = { node: HTMLElement; done: () => void }
let exiting: Exit | undefined
const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
function animate(
  node: HTMLElement,
  frames: Parameters<HTMLElement['animate']>[0],
  duration: number,
  done: () => void,
) {
  if (!node.animate || reduced()) {
    done()
    return
  }
  const animation = node.animate(frames, {
    duration,
    easing: 'cubic-bezier(.22,.7,.25,1)',
    fill: 'backwards',
  })
  void animation.finished.then(done, done)
}

function leave(el: Element, done: () => void) {
  if (!(el instanceof HTMLElement) || !el.hasAttribute('data-wait') || reduced() || !el.animate) {
    done()
    return
  }
  const exit = { node: el, done }
  exiting = exit
  // Если взамен ничего не смонтировано, сворачиваем занятую высоту.
  void nextTick(() => {
    if (exiting !== exit) return
    exiting = undefined
    const height = el.offsetHeight
    Object.assign(el.style, { overflow: 'hidden', minHeight: '0', pointerEvents: 'none' })
    animate(
      el,
      [
        { height: height + 'px', opacity: 1 },
        { opacity: 0, offset: 0.65 },
        { height: '0px', opacity: 0, paddingBlock: '0', marginBlock: '0', borderBlockWidth: '0' },
      ],
      240,
      done,
    )
  })
}

function enter(el: Element, done: () => void) {
  const old = exiting
  exiting = undefined
  if (!old || !(el instanceof HTMLElement)) {
    old?.done()
    done()
    return
  }
  const node = old.node
  const height = node.offsetHeight
  const width = node.offsetWidth
  const left = node.offsetLeft
  const top = node.offsetTop
  Object.assign(node.style, {
    position: 'absolute',
    width: width + 'px',
    height: height + 'px',
    left: left + 'px',
    top: top + 'px',
    margin: '0',
    pointerEvents: 'none',
    overflow: 'hidden',
  })
  animate(node, [{ opacity: 1 }, { opacity: 0 }], 160, old.done)
  const target = el.offsetHeight
  const resize = target && Math.abs(target - height) > 8
  animate(
    el,
    resize
      ? [
          { opacity: 0, height: height + 'px', overflow: 'hidden' },
          { opacity: 1, height: target + 'px', overflow: 'hidden' },
        ]
      : [{ opacity: 0 }, { opacity: 1 }],
    240,
    done,
  )
}
</script>
<template>
  <Transition :css="false" @enter="enter" @leave="leave"><slot /></Transition>
</template>
