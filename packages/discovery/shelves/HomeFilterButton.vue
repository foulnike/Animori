<script setup lang="ts">
defineProps<{ count: number }>()
</script>

<template>
  <button
    class="am-sift__open"
    type="button"
    aria-haspopup="dialog"
    :aria-label="count ? 'Фильтры, активно ' + count : 'Фильтры'"
    :class="{ 'am-sift__open--active': count > 0 }"
  >
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      aria-hidden="true"
    >
      <path d="M3 7h3m5 0h10M3 17h10m5 0h3" />
      <circle cx="8.5" cy="7" r="2.5" />
      <circle cx="15.5" cy="17" r="2.5" />
    </svg>
    Фильтры
    <span v-if="count" class="am-sift__num" aria-hidden="true">{{ count }}</span>
  </button>
</template>

<style scoped>
.am-sift__open {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: var(--am-touch);
  padding: 0 14px;
  border: 1px solid color-mix(in srgb, var(--am-accent) 48%, var(--am-line));
  border-radius: 6px;
  background: linear-gradient(
    115deg,
    color-mix(in srgb, var(--am-accent) 18%, var(--am-bg)),
    color-mix(in srgb, var(--am-accent-2) 14%, var(--am-bg))
  );
  color: var(--am-text);
  font:
    600 var(--tv-small, 14px)/1.2 system-ui,
    sans-serif;
  cursor: pointer;
  transition:
    border-color var(--am-fast),
    background-color var(--am-fast);
}
.am-sift__open svg {
  width: 1.3em;
  height: 1.3em;
  color: var(--am-accent);
}
.am-sift__open--active,
.am-sift__open:is(:focus-visible, :active) {
  border-color: var(--am-accent);
  background: color-mix(in srgb, var(--am-accent) 24%, var(--am-bg));
}
@media (hover: hover) {
  .am-sift__open:hover {
    border-color: var(--am-accent);
    background: color-mix(in srgb, var(--am-accent) 26%, var(--am-bg));
  }
}
.am-sift__num {
  padding: 3px 6px;
  border-radius: 4px;
  background: var(--am-accent);
  color: var(--am-bg);
  font-size: 0.86em;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
</style>
