<script lang="ts" setup>
import { explosionSheet } from '@/arkham/ux/components/fx/explosion'
import { BURST_MS } from '@/arkham/ux/components/fx/fxTiming'

/* One explosion (a fireball, its sparks and smoke), centred in the box it is put in: the place that
 * blows up (Location), an enemy it hits (AttackBluntFx) and one it kills (FinisherExplosionFx).
 * `size` is its width in % of that box (the fireball itself fills about 80% of it at its widest).
 * A pre-rendered 6x6 sheet, 320px a frame, so it stays sharp at the face-off's size. */
const sheet = `url(${explosionSheet})`
withDefaults(defineProps<{ size?: number; delay?: string }>(), { size: 150, delay: '0ms' })
</script>

<template>
  <!-- not a span: the portrait it can go off on gives every span in it a height -->
  <i class="explosion-burst" aria-hidden="true" :style="{ width: `${size}%`, '--burst-ms': `${BURST_MS}ms`, '--burst-at': delay }" />
</template>

<style scoped>
.explosion-burst {
  position: absolute;
  top: 50%;
  left: 50%;
  aspect-ratio: 1;
  translate: -50% -50%;
  background: v-bind(sheet) 0 0 / 600% 600% no-repeat;
  opacity: 0;
  pointer-events: none;
  animation:
    burst-shown var(--burst-ms) var(--burst-at) linear,
    burst-col calc(var(--burst-ms) / 6) var(--burst-at) steps(6, jump-none) 6,
    burst-row var(--burst-ms) var(--burst-at) steps(6, jump-none);
}

@keyframes burst-shown {
  from, to { opacity: 1; }
}

@keyframes burst-col {
  from { background-position-x: 0%; }
  to { background-position-x: 100%; }
}

@keyframes burst-row {
  from { background-position-y: 0%; }
  to { background-position-y: 100%; }
}

@media (prefers-reduced-motion: reduce) {
  .explosion-burst { display: none; }
}
</style>
