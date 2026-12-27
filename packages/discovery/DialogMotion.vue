<template>
  <Transition
    name="am-dialog"
    appear
    @before-leave="(el) => el.setAttribute('inert', '')"
    @before-enter="(el) => el.removeAttribute('inert')"
  >
    <slot />
  </Transition>
</template>

<style src="./modal.css"></style>
