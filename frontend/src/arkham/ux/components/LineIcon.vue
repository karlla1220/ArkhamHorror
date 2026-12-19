<script lang="ts" setup>
/* The focus stages' tool glyphs as thin line drawings in the text's colour: emoji (👁, 🔍)
 * drew a coloured, glossy eye that read as grotesque on the dark candlelit panels. */
defineProps<{ name: 'eye' | 'zoom' | 'minus' }>()
</script>

<template>
  <svg class="line-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <template v-if="name === 'eye'">
      <path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z" />
      <circle cx="12" cy="12" r="2.6" />
    </template>
    <path v-else-if="name === 'minus'" d="M5 12h14" />
    <template v-else>
      <circle cx="10.5" cy="10.5" r="6" />
      <path d="m15 15 5.5 5.5" />
    </template>
  </svg>
</template>

<style scoped>
.line-icon {
  width: 1.15em;
  height: 1.15em;
  flex: none;
  vertical-align: -0.2em;
}
</style>
