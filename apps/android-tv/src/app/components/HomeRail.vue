<script setup lang="ts" generic="T">
defineProps<{
  items: readonly T[]
  label: string
  flat?: boolean
  finite?: boolean
  resetKey?: string | number
}>()
</script>

<template>
  <ul :key="resetKey" class="am-rail" data-am-row :aria-label="label">
    <slot v-for="item in items" :item="item" />
  </ul>
</template>
