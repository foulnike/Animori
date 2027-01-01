<script setup lang="ts">
withDefaults(
  defineProps<{
    kind?: 'rail' | 'logos' | 'grid' | 'story' | 'crew' | 'tracks' | 'hero' | 'lines'
    label?: string
  }>(),
  { kind: 'rail', label: 'Загрузка' },
)
</script>

<template>
  <div
    data-wait
    class="am-shape"
    :class="'am-shape--' + kind"
    role="status"
    aria-busy="true"
    :aria-label="label"
  >
    <template v-if="kind === 'hero'">
      <span class="cover" />
      <span class="copy"><i /><i /><i /><i /></span>
      <span class="description"><i /><i /><i /><i /></span>
    </template>
    <template v-else-if="kind === 'lines'"><i /><i /><i /></template>
    <template v-else>
      <span
        v-for="i in kind === 'tracks' ? 3 : kind === 'crew' ? 6 : kind === 'grid' ? 6 : 14"
        :key="i"
        class="unit"
      >
        <b /><span class="copy"><i /><i /></span>
      </span>
    </template>
  </div>
</template>

<style scoped>
.am-shape {
  display: grid;
  position: relative;
  min-width: 0;
  width: 100%;
  overflow: hidden;
  grid-auto-flow: column;
  grid-auto-columns: var(--am-tile);
  gap: var(--am-home-poster-gap, var(--am-gap, 16px));
  pointer-events: none;
  user-select: none;
  isolation: isolate;
}
.unit,
.copy,
.description {
  display: flex;
  flex-direction: column;
  gap: 9px;
  min-width: 0;
}
.unit {
  padding-bottom: 12px;
}
b,
i,
.cover {
  display: block;
  background: var(--am-fill-2);
  border-radius: var(--am-poster-radius, 5px);
}
b,
.cover {
  aspect-ratio: 2/3;
  width: 100%;
}
i {
  height: 12px;
  width: 87%;
}
i:last-child {
  width: 53%;
  height: 9px;
}
.am-shape--logos {
  grid-auto-columns: clamp(112px, 10vw, 156px);
  gap: 10px;
}
.am-shape--logos .unit {
  padding: 10px;
  align-items: center;
  border: 1px solid var(--am-fill-2);
  border-radius: 6px;
}
.am-shape--logos b {
  height: 52px;
  aspect-ratio: auto;
}
.am-shape--logos .copy {
  width: 80%;
}
.am-shape--logos i {
  width: 100%;
}
.am-shape--logos i:last-child {
  display: none;
}
.am-shape--grid,
.am-shape--crew,
.am-shape--tracks,
.am-shape--lines {
  grid-auto-flow: row;
  grid-auto-columns: auto;
}
.am-shape--grid {
  grid-template-columns: repeat(auto-fill, minmax(min(100%, var(--am-tile)), 1fr));
}
.am-shape--story {
  grid-auto-columns: clamp(98px, 10vw, 156px);
  padding-top: 16px;
}
.am-shape--story .copy {
  align-items: center;
}
.am-shape--crew {
  grid-template-columns: repeat(auto-fit, minmax(min(175px, 100%), 1fr));
}
.am-shape--tracks .unit,
.am-shape--crew .unit {
  flex-direction: row;
  align-items: center;
  padding: 4px;
}
.am-shape--crew b,
.am-shape--tracks b {
  width: 42px;
  height: 42px;
}
.am-shape--crew .copy,
.am-shape--tracks .copy {
  flex: 1;
}
.am-shape--lines {
  gap: 10px;
  padding-block: 8px;
}
.am-shape--hero {
  grid-template-columns: clamp(140px, 14vw, 224px) 1fr 1fr;
  grid-auto-columns: auto;
  align-items: center;
  padding: clamp(16px, 3vw, 48px);
  gap: 4%;
  background: var(--am-fill-2);
  border-radius: var(--am-media-panel-radius, 8px);
}
.am-shape--hero .copy {
  gap: 16px;
}
.am-shape--hero .copy i:first-child {
  height: clamp(22px, 2.4vw, 36px);
}
.am-shape--hero .copy i:last-child {
  height: 38px;
  margin-top: 8px;
}
.am-shape--hero .description i {
  width: 100%;
}
.am-shape--hero .description i:last-child {
  width: 65%;
}
@media (max-width: 900px) {
  .am-shape--hero {
    grid-template-columns: clamp(110px, 22vw, 168px) 1fr;
  }
  .description {
    display: none;
  }
}
@media (max-width: 600px) {
  .am-shape--hero {
    display: flex;
    flex-direction: column;
    gap: 20px;
    padding: 24px;
  }
  .cover {
    width: min(52%, 190px);
  }
  .am-shape--hero .copy {
    align-items: center;
    width: 92%;
  }
  .am-shape--grid,
  .am-shape--crew {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (prefers-reduced-motion: no-preference) {
  .am-shape {
    animation: am-shape-in 0.16s ease-out both;
  }
  .am-shape::after {
    content: '';
    position: absolute;
    inset: 0;
    background: linear-gradient(105deg, transparent 35%, var(--am-fill-2), transparent 65%);
    animation: am-shape-wave 1.8s ease-in-out infinite;
  }
  :global(.am-lite .am-shape::after) {
    display: none;
  }
}
@keyframes am-shape-wave {
  from {
    transform: translateX(-85%);
  }
  to {
    transform: translateX(85%);
  }
}
@keyframes am-shape-in {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}
</style>
