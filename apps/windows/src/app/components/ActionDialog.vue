<script setup lang="ts">
import DialogMotion from '../../../../../packages/discovery/DialogMotion.vue'
import { onBeforeUnmount, ref, watch } from 'vue'

import { holdDialog } from '../dialog-focus'

withDefaults(defineProps<{ title: string; compact?: boolean; wide?: boolean; open?: boolean }>(), {
  open: true,
})
const emit = defineEmits<{ closed: []; close: [] }>()
const root = ref<HTMLElement | null>(null)
let release: (() => void) | undefined

function afterLeave() {
  releaseFocus()
  emit('closed')
}

function releaseFocus(): void {
  release?.()
  release = undefined
}

watch(
  root,
  (element) => {
    if (!element) return
    releaseFocus()
    release = holdDialog(element)
    element.querySelector<HTMLButtonElement>('[data-initial-focus]')?.focus({ preventScroll: true })
  },
  { flush: 'post' },
)

onBeforeUnmount(releaseFocus)
</script>

<template>
  <Teleport to="body">
    <DialogMotion @after-leave="afterLeave">
      <div
        v-if="open"
        ref="root"
        class="am-action-dialog"
        @click.self="emit('close')"
        role="dialog"
        aria-modal="true"
        :aria-label="title"
        @keydown.esc.stop.prevent="emit('close')"
      >
        <div
          class="am-action-dialog__box am-dialog-panel"
          :class="{
            'is-compact': compact,
            'is-wide': wide,
            'am-action-dialog__box--full-bleed': $slots.header,
          }"
        >
          <slot name="header">
            <header class="am-action-dialog__head">
              <h2>{{ title }}</h2>
              <button
                type="button"
                class="am-dialog-close"
                aria-label="Закрыть"
                @click="emit('close')"
              ></button
              ><slot name="summary" />
            </header>
          </slot>
          <slot />
          <footer v-if="$slots.actions" class="am-action-dialog__actions">
            <slot name="actions" />
          </footer>
        </div>
      </div>
    </DialogMotion>
  </Teleport>
</template>

<style scoped>
.am-action-dialog {
  position: fixed;
  inset: 0;
  z-index: 100;
  display: grid;
  place-items: center;
  padding: clamp(12px, 3vw, 24px);
  background: color-mix(in srgb, var(--am-bg) 76%, transparent);
  backdrop-filter: blur(var(--am-blur));
}

.am-action-dialog__box {
  width: min(100%, 532px);
  max-height: 100%;
  min-height: 0;
  display: grid;
  gap: 18px;
  overflow: auto;
  padding: clamp(15px, 3vw, 24px);
  border: 1px solid var(--am-line);
  border-radius: var(--am-r-l);
  background: var(--am-panel);
  color: var(--am-text);
  box-shadow: 0 15px 40px rgb(0 0 0 / 22%);
}

.am-action-dialog__box.is-compact {
  width: min(100%, 448px);
}

.am-action-dialog__box.is-wide {
  width: min(100%, 920px);
}

.am-action-dialog__box--full-bleed {
  gap: 0;
  padding: 0;
  border-radius: 12px;
}

html[data-am-family='lain'] .am-action-dialog__box--full-bleed {
  border-radius: var(--am-r-s);
}

.am-action-dialog__head {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 6px;
}
.am-action-dialog__head > :deep(:nth-child(n + 3)) {
  grid-column: 1/-1;
}
.am-action-dialog__head h2 {
  margin: 0;
  color: var(--am-text);
  font-size: clamp(18px, 3vw, 22px);
  font-weight: 650;
  line-height: 1.2;
  letter-spacing: -0.025em;
}

.am-action-dialog__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
}
</style>
