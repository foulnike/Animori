<script setup lang="ts">
import { ref, useId } from 'vue'

import TileMark from './TileMark.vue'

defineProps<{ title: string; icon: InstanceType<typeof TileMark>['$props']['name'] }>()
const expanded = defineModel<boolean>('open', { required: true })
const contentId = useId()
const trigger = ref<HTMLButtonElement | null>(null)

defineExpose({ focus: () => trigger.value?.focus() })
</script>

<template>
  <section class="am-setting-section" :data-icon="icon" :data-open="expanded">
    <h2 class="am-setting-section__heading">
      <button
        ref="trigger"
        class="am-setting-section__trigger"
        type="button"
        :aria-expanded="expanded"
        :aria-controls="contentId"
        @click="expanded = !expanded"
      >
        <span class="am-setting-section__badge">
          <TileMark class="am-setting-section__icon" :name="icon" />
        </span>
        <span class="am-setting-section__title">{{ title }}</span>
        <slot name="status" />
        <TileMark class="am-setting-section__chevron" name="chevronDown" />
      </button>
    </h2>

    <Transition name="am-settings-body">
      <div v-show="expanded" :id="contentId" class="am-setting-section__reveal" :inert="!expanded">
        <div class="am-setting-section__clip">
          <div class="am-setting-section__body">
            <slot />
          </div>
        </div>
      </div>
    </Transition>
  </section>
</template>

<style scoped>
.am-setting-section {
  --am-setting-tone: var(--am-accent);
  position: relative;
  min-width: 0;
  border: 1px solid var(--am-line-soft);
  border-radius: 12px;
  background: var(--am-glass);
  box-shadow:
    var(--am-sh-1),
    inset 0 1px 0 var(--am-edge);
  transition: border-color var(--am-fast) var(--am-ease);
}

.am-setting-section:is([data-icon='look'], [data-icon='debug']) {
  --am-setting-tone: var(--am-accent-2);
}

.am-setting-section:is([data-icon='cloud'], [data-icon='data']) {
  --am-setting-tone: var(--am-good);
}

.am-setting-section[data-icon='adult'] {
  --am-setting-tone: var(--am-warn);
}

.am-setting-section:is(:hover, [data-open='true']) {
  border-color: color-mix(in srgb, var(--am-setting-tone) 30%, var(--am-line));
}

.am-setting-section[data-open='true']:focus-within {
  z-index: 1;
}

.am-setting-section__heading {
  margin: 0;
}

.am-setting-section__trigger {
  display: flex;
  gap: 10px;
  align-items: center;
  width: 100%;
  min-height: 66px;
  padding: 10px clamp(10px, 1.15vw, 18px);
  border: 0;
  border-radius: 11px;
  background: transparent;
  color: var(--am-text);
  font: inherit;
  font-size: 15px;
  font-weight: 650;
  text-align: start;
  cursor: pointer;
  transition: background-color var(--am-fast) var(--am-ease);
}

.am-setting-section__trigger:is(:hover, :focus-visible) {
  background: color-mix(in srgb, var(--am-setting-tone) 5%, transparent);
}

.am-setting-section__trigger:focus-visible {
  outline: 2px solid var(--am-accent);
  outline-offset: -2px;
}

.am-setting-section__title {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}

.am-setting-section__badge {
  display: grid;
  flex: none;
  place-items: center;
  width: 33px;
  height: 33px;
  border: 1px solid color-mix(in srgb, var(--am-setting-tone) 26%, transparent);
  border-radius: 7px;
  color: var(--am-setting-tone);
  background: linear-gradient(
    145deg,
    color-mix(in srgb, var(--am-setting-tone) 19%, transparent),
    transparent
  );
  transition:
    transform var(--am-fast) var(--am-ease),
    border-color var(--am-fast) var(--am-ease);
}

.am-setting-section__trigger:is(:hover, :focus-visible) .am-setting-section__badge {
  transform: translateY(-2px);
  border-color: color-mix(in srgb, var(--am-setting-tone) 55%, transparent);
}

.am-setting-section__badge .am-setting-section__icon {
  width: 20px;
  height: 20px;
  color: inherit;
}

.am-setting-section__chevron {
  width: 15px;
  height: 15px;
  color: var(--am-dim);
  transition: transform var(--am-fast) var(--am-ease);
}

.am-setting-section__trigger[aria-expanded='true'] .am-setting-section__chevron {
  color: var(--am-setting-tone);
  transform: rotate(180deg);
}

.am-setting-section__reveal {
  display: grid;
  grid-template-rows: 1fr;
}

.am-setting-section__clip {
  min-height: 0;
}

.am-setting-section__body {
  container: am-setting-body / inline-size;
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
  padding: 16px clamp(10px, 1.15vw, 18px);
}

.am-setting-section__body :deep(:is(button.am-btn, .am-input, .am-roll__hit, .am-roll__drop)) {
  border-radius: 8px;
}

.am-settings-body-enter-active,
.am-settings-body-leave-active {
  transition:
    grid-template-rows 260ms var(--am-ease),
    opacity 200ms var(--am-ease);
}

.am-settings-body-enter-active .am-setting-section__clip,
.am-settings-body-leave-active .am-setting-section__clip {
  overflow: clip;
}

.am-settings-body-enter-from,
.am-settings-body-leave-to {
  opacity: 0;
  grid-template-rows: 0fr;
}

@media (prefers-reduced-motion: reduce) {
  .am-settings-body-enter-active,
  .am-settings-body-leave-active,
  .am-setting-section,
  .am-setting-section__badge,
  .am-setting-section__chevron {
    transition: none;
  }

  .am-setting-section__trigger:is(:hover, :focus-visible) .am-setting-section__badge {
    transform: none;
  }
}
</style>
