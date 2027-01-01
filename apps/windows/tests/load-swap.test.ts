import { createApp, h, nextTick, ref } from 'vue'
import { it, expect, vi } from 'vitest'
import LoadSwap from '../../../packages/discovery/shelves/LoadSwap.vue'
import LoadingShape from '../../../packages/discovery/shelves/LoadingShape.vue'

it.each(['ready', 'empty'])(
  'transitions from a non-interactive placeholder to %s',
  async (result) => {
    const host = document.createElement('div')
    document.body.append(host)
    const proto = HTMLElement.prototype
    const original = Object.getOwnPropertyDescriptor(proto, 'animate')
    const animate = vi.fn((_frames: Keyframe[]) => ({ finished: Promise.resolve() }))
    Object.defineProperty(proto, 'animate', { value: animate, configurable: true })
    const state = ref('loading')
    const app = createApp({
      render: () =>
        h(LoadSwap, null, {
          default: () =>
            state.value === 'loading'
              ? h(LoadingShape)
              : state.value === 'ready'
                ? h('section', 'ready')
                : null,
        }),
    })
    try {
      app.mount(host)
      expect(host.querySelector('[data-wait]')).toBeTruthy()
      expect(host.querySelector('button,a,[tabindex]')).toBeNull()
      state.value = result
      await nextTick()
      await nextTick()
      await nextTick()
      expect(host.querySelector('[data-wait]')).toBeNull()
      const frames = animate.mock.calls.map(([keys]) => keys)
      if (result === 'ready') {
        expect(host.textContent).toBe('ready')
        expect(frames).toContainEqual([{ opacity: 1 }, { opacity: 0 }])
        expect(frames).toContainEqual([{ opacity: 0 }, { opacity: 1 }])
      } else {
        expect(host.childElementCount).toBe(0)
        expect(frames.flat()).toContainEqual(expect.objectContaining({ height: '0px', opacity: 0 }))
      }
    } finally {
      app.unmount()
      host.remove()
      if (original) Object.defineProperty(proto, 'animate', original)
      else Reflect.deleteProperty(proto, 'animate')
    }
  },
)
