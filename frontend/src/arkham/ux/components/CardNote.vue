<script setup lang="ts">
/* A note about a card that its print does not say (its errata), boxed apart from the card's own
 * text. The hover overlay and the card view show the same box. Colour: --card-note-ink. */
defineProps<{ head: string; html: string }>()
</script>

<template>
  <div class="card-note">
    <b class="card-note__head">{{ head }}</b>
    <span v-html="html" />
  </div>
</template>

<style scoped>
.card-note {
  padding: 8px 12px;
  border-radius: 8px;
  background: #111827;
  color: var(--card-note-ink, #fff7d6);
  font-size: 0.8rem;
  font-weight: 600;
  line-height: 1.4;
  word-break: keep-all;
}
.card-note__head {
  display: block;
  font-size: 0.7rem;
  opacity: 0.8;
}
</style>
