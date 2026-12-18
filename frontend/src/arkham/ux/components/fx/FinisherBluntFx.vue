<script lang="ts" setup>
/* 피니셔 · 타격 (enemy defeat finisher), inside EnemyDefeatArt's body, as the harmony mockup
 * draws it: a dent where the blow landed and spider cracks running out from it, one dark line
 * each with a faint brass glow, as the card slumps and loses its colour (also the neutral
 * fallback when no weapon/spell source is known). Starts at EnemyDefeatArt's --defeat-at. Its
 * style is unscoped (every name is enemy-defeat-art__* / ed-*) because it also moves
 * EnemyDefeatArt's body and image. */
defineProps<{ src: string; alt: string }>()

// From the blow (50%, 52%) out to the edges, in % of the card; the last three are short branches.
const CRACKS = [
  'M50 52 L18 22', 'M50 52 L84 18', 'M50 52 L92 60', 'M50 52 L70 94', 'M50 52 L24 88', 'M50 52 L6 56',
  'M34 36 L26 40', 'M68 34 L76 28', 'M72 70 L82 74',
]
</script>

<template>
  <img :src="src" :alt="alt" class="enemy-defeat-art__img" draggable="false" />
  <div v-if="$slots.default" class="enemy-defeat-art__slot enemy-defeat-art__slot--clear">
    <slot />
  </div>
  <span class="enemy-defeat-art__blunt-dent" aria-hidden="true" />
  <svg class="enemy-defeat-art__blunt-cracks" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
    <path v-for="d in CRACKS" :key="d" class="enemy-defeat-art__blunt-crack" pathLength="100" :d="d" />
  </svg>
</template>

<style>
.enemy-defeat-art--blunt .enemy-defeat-art__body {
  will-change: transform, filter;
  animation: ed-blunt-slump 900ms var(--defeat-at) cubic-bezier(0.2, 0.9, 0.3, 1) both;
}

.enemy-defeat-art__blunt-dent {
  position: absolute;
  left: 50%;
  top: 52%;
  width: 34%;
  aspect-ratio: 1;
  translate: -50% -50%;
  border-radius: 50%;
  z-index: 5;
  pointer-events: none;
  opacity: 0;
  background: radial-gradient(circle, rgba(0, 0, 0, 0.8) 0 22%, rgba(27, 14, 6, 0.53) 45%, transparent 70%);
  animation: ed-blunt-dent 420ms var(--defeat-at) cubic-bezier(0.2, 0.9, 0.3, 1) both;
}

.enemy-defeat-art__blunt-cracks {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  z-index: 7;
  pointer-events: none;
  overflow: visible;
}

.enemy-defeat-art__blunt-crack {
  fill: none;
  stroke: #0d0705;
  stroke-width: 2.6;
  stroke-linecap: round;
  vector-effect: non-scaling-stroke;
  stroke-dasharray: 100;
  stroke-dashoffset: 100;
  filter: drop-shadow(0 0 1.5px color-mix(in oklch, var(--usable) 80%, transparent));
  animation: ed-crack-run 520ms calc(var(--defeat-at) + 60ms) cubic-bezier(0.2, 0.9, 0.3, 1) forwards;
}

/* The card falls a little and loses its colour, once. */
@keyframes ed-blunt-slump {
  0% { transform: none; filter: none; }
  20% { transform: translateY(1.5%) scale(0.99); }
  100% {
    transform: rotate(4deg) translateY(6%) scale(0.96);
    filter: grayscale(0.85) sepia(0.25) brightness(0.55);
  }
}

@keyframes ed-blunt-dent {
  0% { opacity: 0; scale: 0.3; }
  100% { opacity: 1; scale: 1; }
}

@keyframes ed-crack-run {
  to { stroke-dashoffset: 0; }
}

@media (prefers-reduced-motion: reduce) {
  .enemy-defeat-art__blunt-dent,
  .enemy-defeat-art__blunt-crack {
    animation: none !important;
  }

  .enemy-defeat-art__blunt-dent {
    opacity: 1;
  }

  .enemy-defeat-art__blunt-crack {
    stroke-dashoffset: 0;
  }

  .enemy-defeat-art--blunt .enemy-defeat-art__body {
    transform: rotate(4deg) translateY(6%) scale(0.96);
    filter: grayscale(0.85) sepia(0.25) brightness(0.55);
  }
}
</style>
