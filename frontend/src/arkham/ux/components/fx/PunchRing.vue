<script lang="ts" setup>
import type { Pt } from '@/arkham/ux/components/fx/bladeCuts'

/* A blow's shockwave (fx/punch): a thin warm ring from where it lands, spreading past the card's
 * edge as it fades. Laid in the struck picture's box (absolute), at `at` (% of it), `size` (% of
 * its width) at the widest it is drawn, starting `delay` after mount (or after --defeat-at in a
 * finisher, whose caller adds it). */
withDefaults(defineProps<{ at: Pt; delay: string; size?: number; thick?: number; ms?: number }>(), {
  size: 60,
  thick: 2,
  ms: 420,
})
</script>

<template>
  <span
    class="punch-ring"
    aria-hidden="true"
    :style="{ left: `${at[0]}%`, top: `${at[1]}%`, width: `${size}%`, borderWidth: `${thick}px`, animationDuration: `${ms}ms`, animationDelay: delay }"
  />
</template>

<style scoped>
.punch-ring {
  position: absolute;
  aspect-ratio: 1;
  translate: -50% -50%;
  border-radius: 50%;
  border-style: solid;
  border-color: #fff1cf;
  box-shadow: 0 0 6px #ffcf86, inset 0 0 6px #ffcf86;
  pointer-events: none;
  opacity: 0;
  animation-name: punch-ring;
  animation-timing-function: cubic-bezier(0.1, 0.8, 0.3, 1);
  animation-fill-mode: both;
}

@keyframes punch-ring {
  0% { opacity: 0; scale: 0.15; }
  8% { opacity: 0.95; scale: 0.3; }
  100% { opacity: 0; scale: 1.9; }
}

@media (prefers-reduced-motion: reduce) {
  .punch-ring { display: none; }
}
</style>
