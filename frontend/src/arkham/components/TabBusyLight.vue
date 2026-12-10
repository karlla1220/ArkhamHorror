<script lang="ts" setup>
/* A light running round a tab whose seat has something to decide. A conic gradient,
 * twice the tab's width and square, turns inside a clip the shape of the tab's 2px
 * edge: only the rotation changes, so the gradient is drawn once and the turning
 * stays on the compositor. A faint border is the gradient's resting colour; a soft
 * steady glow stands in for a bloom the clip would cut off. Nothing outside the clip
 * is clipped, so a corner icon still stands out. */
</script>

<template>
  <!-- A div, not a span: the tab styles its name span (fit-content, padding), and a
       child's root takes the parent's scoped styles -- a span here shrank to 20px. -->
  <div class="tab-busy" aria-hidden="true"><div class="tab-busy__edge" /></div>
</template>

<style scoped>
.tab-busy {
  position: absolute;
  inset: -2px;
  border-radius: 4px 4px 0 0;
  pointer-events: none;
  z-index: 1;
  box-shadow: 0 0 10px color-mix(in oklch, var(--usable) 35%, transparent);
}
/* The tab's 2px edge and nothing inside it: the middle is masked out, so the turning
   gradient shows only as a band. */
.tab-busy__edge {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  overflow: hidden;
  padding: 2px;
  -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
  -webkit-mask-composite: xor;
  mask-composite: exclude;
}
.tab-busy__edge::before {
  content: '';
  position: absolute;
  left: 50%;
  top: 50%;
  width: 200%;
  aspect-ratio: 1;
  background: conic-gradient(color-mix(in oklch, var(--usable) 25%, transparent) 0 70%, color-mix(in oklch, var(--usable) 60%, transparent) 88%, var(--hub-highlight) 100%);
  transform: translate(-50%, -50%) rotate(0deg);
  animation: tab-busy-turn 3s linear infinite;
}
@keyframes tab-busy-turn {
  to { transform: translate(-50%, -50%) rotate(360deg); }
}
@media (prefers-reduced-motion: reduce) {
  .tab-busy__edge::before { animation: none; background: color-mix(in oklch, var(--usable) 60%, transparent); }
}
</style>
