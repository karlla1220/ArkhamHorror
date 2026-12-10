<script lang="ts" setup>
/* A light running round a tab whose seat has something to decide. It travels the
 * outline at one speed all the way round -- dashes along the tab's own shape, not a
 * turning conic gradient, which sweeps a wide tab's long sides faster than its ends.
 * A faint border underneath, a bright head with a tail behind it (nine faint dashes
 * sharing the head's front end, each 4 longer than the last), and a blurred copy that
 * blooms out past the edge. Nothing is clipped, so a corner icon still stands out. */
// Longest first; the last is the head.
const LENGTHS = [...Array.from({ length: 9 }, (_, i) => 40 - 4 * i), 4]
</script>

<template>
  <!-- A div, not a span: the tab styles its name span (fit-content, padding), and a
       child's root takes the parent's scoped styles -- a span here shrank to 20px. -->
  <div class="tab-busy" aria-hidden="true">
    <svg v-for="layer in ['bloom', 'line']" :key="layer" :class="`tab-busy__${layer}`">
      <rect v-if="layer === 'line'" class="tab-busy__base" pathLength="100" />
      <rect v-for="len in LENGTHS" :key="len" class="tab-busy__run" :style="{ '--len': len }" pathLength="100" />
    </svg>
  </div>
</template>

<style scoped>
.tab-busy {
  position: absolute;
  inset: -1px;
  pointer-events: none;
  z-index: 1;
}
.tab-busy svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
}
.tab-busy__bloom {
  filter: blur(6px);
  opacity: 0.75;
}
.tab-busy rect {
  x: 1px;
  y: 1px;
  width: calc(100% - 2px);
  height: calc(100% - 2px);
  rx: 3px;
  fill: none;
  stroke-width: 2;
}
.tab-busy__base {
  stroke: rgba(245, 222, 155, 0.25);
}
.tab-busy__run {
  stroke: #fff4c2;
  stroke-opacity: 0.1;
  stroke-dasharray: var(--len) calc(100 - var(--len));
  animation: tab-busy-run 3.6s linear infinite;
  /* Each starts as far into the run as it is shorter than the longest, which lines
     the front ends up. (An offset worked out in the keyframes would be a unitless
     calc, not a valid dash offset: the light would stand still.) */
  animation-delay: calc((var(--len) - 40) * 0.036s);
}
.tab-busy__run:last-child {
  stroke-opacity: 1;
  stroke-linecap: round;
}
.tab-busy__bloom .tab-busy__run {
  stroke-width: 3;
}
@keyframes tab-busy-run {
  from { stroke-dashoffset: 0; }
  to { stroke-dashoffset: -100; }
}
@media (prefers-reduced-motion: reduce) {
  .tab-busy__run { animation: none; display: none; }
  .tab-busy__base { stroke: rgba(245, 222, 155, 0.6); }
}
</style>
