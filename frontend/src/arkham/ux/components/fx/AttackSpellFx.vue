<script lang="ts" setup>
import PoolItem from '@/arkham/ux/components/PoolItem.vue'

/* 공격 FX · 주술, on the enemy card it hits: one big spell whatever the damage (fxTiming's
 * strikesFor). A placeholder arcane pulse until the spell FX is decided. */
defineProps<{ strikes: number; amount: number; showTokens: boolean }>()
</script>

<template>
  <span v-if="strikes > 0" class="playback-fx__sigil" />
  <PoolItem v-if="showTokens && amount > 0" class="playback-fx__number" type="health" :amount="amount" />
</template>

<style scoped>
.playback-fx__number {
  --pool-token-width: 46%;
  position: absolute;
  left: 50%;
  top: 80%;
  translate: -50% -50%;
  opacity: 0;
  animation: fx-pop 250ms var(--number-at) ease-out forwards;
}

.playback-fx__sigil {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 58%;
  aspect-ratio: 1;
  translate: -50% -50%;
  border-radius: 50%;
  border: 2px solid color-mix(in oklch, var(--phase-mythos, #7c5cbf) 75%, var(--usable));
  box-shadow: 0 0 18px color-mix(in oklch, var(--phase-mythos, #7c5cbf) 65%, transparent);
  opacity: 0;
  animation: fx-aim 280ms ease-out forwards, fx-fade 260ms var(--number-at) forwards;
}

@keyframes fx-aim {
  from { opacity: 0; scale: 1.8; }
  to { opacity: 1; scale: 1; }
}

@keyframes fx-fade {
  to { opacity: 0; }
}

@keyframes fx-pop {
  from { opacity: 0; scale: 1.6; }
  to { opacity: 1; scale: 1; }
}

@media (prefers-reduced-motion: reduce) {
  .playback-fx__sigil { display: none; }
  .playback-fx__number { animation: none; opacity: 1; }
}
</style>
