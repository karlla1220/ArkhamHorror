<script lang="ts" setup>
import { useId } from 'vue'

/* 피니셔 · 검 (enemy defeat finisher), inside EnemyDefeatArt's body: thin brass slash (top-right
 * -> bottom-left) -> brief pause -> 2-half clip-path clean cleave sliding into dark sepia-
 * grayscale. An invisible sizer keeps the card's bounds while the two clipped halves slide
 * apart. Starts at EnemyDefeatArt's --defeat-at. Its style is unscoped (every name is enemy-
 * defeat-art__* / ed-*) because it also moves EnemyDefeatArt's body and image. */
defineProps<{ src: string; alt: string }>()
const bladeGradId = `enemy-defeat-blade-${useId()}`
</script>

<template>
  <img :src="src" alt="" aria-hidden="true" class="enemy-defeat-art__sizer" draggable="false" />
  <span class="enemy-defeat-art__blade-gap" aria-hidden="true" />
  <div class="enemy-defeat-art__half enemy-defeat-art__half--top">
    <img :src="src" :alt="alt" class="enemy-defeat-art__img" draggable="false" />
  </div>
  <div class="enemy-defeat-art__half enemy-defeat-art__half--bot">
    <img :src="src" alt="" aria-hidden="true" class="enemy-defeat-art__img" draggable="false" />
  </div>
  <div v-if="$slots.default" class="enemy-defeat-art__slot enemy-defeat-art__slot--clear">
    <slot />
  </div>
  <span class="enemy-defeat-art__blade-flash" aria-hidden="true" />
  <svg class="enemy-defeat-art__blade-svg" viewBox="0 0 160 226" preserveAspectRatio="none" aria-hidden="true">
    <defs>
      <linearGradient :id="bladeGradId" x1="100%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="#fffef6" />
        <stop offset="55%" stop-color="#f3d999" />
        <stop offset="100%" stop-color="#ffffff" />
      </linearGradient>
    </defs>
    <path class="enemy-defeat-art__blade-seam" d="M164 51 L-4 171" />
    <path class="enemy-defeat-art__blade-line" :stroke="`url(#${bladeGradId})`" d="M174 44 L-14 178" />
  </svg>
</template>

<style>
.enemy-defeat-art__sizer {
  visibility: hidden;
  pointer-events: none;
}

.enemy-defeat-art__blade-gap {
  position: absolute;
  inset: 2px;
  border-radius: inherit;
  z-index: 0;
  pointer-events: none;
  background: radial-gradient(ellipse at 50% 50%, rgba(2, 3, 6, 0.94), rgba(4, 6, 10, 0.16) 72%, transparent);
  opacity: 0;
  animation: ed-fade-in 340ms calc(var(--defeat-at) + 140ms) ease-out both;
}

.enemy-defeat-art__half {
  /* Across the cut (it falls right to left, a slope of about 0.7 on a card): apart along its
     normal, and along it the top half up-right, the bottom one down-left. */
  --blade-top-to: translate(5px, -10px);
  --blade-bot-to: translate(-6px, 12px);
  position: absolute;
  inset: 0;
  border-radius: inherit;
  z-index: 2;
  will-change: transform, filter, opacity;
}

.enemy-defeat-art__half--top {
  clip-path: polygon(0 0, 100% 0, 100% 24.5%, 0 74.5%);
  animation: ed-blade-top 480ms calc(var(--defeat-at) + 140ms) cubic-bezier(0.22, 1, 0.36, 1) both;
}

.enemy-defeat-art__half--bot {
  clip-path: polygon(100% 24%, 100% 100%, 0 100%, 0 74%);
  animation: ed-blade-bot 520ms calc(var(--defeat-at) + 140ms) cubic-bezier(0.22, 1, 0.36, 1) both;
}

.enemy-defeat-art__blade-flash {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  z-index: 7;
  pointer-events: none;
  opacity: 0;
  background: linear-gradient(
    144deg,
    transparent 38%,
    color-mix(in oklch, var(--usable) 36%, transparent) 50%,
    transparent 62%
  );
  animation: ed-flash-pop 180ms calc(var(--defeat-at) + 30ms) ease-out both;
}

.enemy-defeat-art__blade-svg {
  position: absolute;
  inset: -16%;
  width: 132%;
  height: 132%;
  z-index: 8;
  pointer-events: none;
  overflow: visible;
}

.enemy-defeat-art__blade-line {
  fill: none;
  stroke-width: 3.3;
  stroke-linecap: round;
  stroke-dasharray: 260;
  stroke-dashoffset: 260;
  opacity: 0;
  filter: drop-shadow(0 0 5px color-mix(in oklch, var(--usable) 90%, transparent));
  animation:
    ed-stroke-draw 140ms var(--defeat-at) cubic-bezier(0.12, 0.9, 0.2, 1) forwards,
    ed-fade-out 240ms calc(var(--defeat-at) + 140ms) ease-out forwards;
}

.enemy-defeat-art__blade-seam {
  fill: none;
  stroke: var(--hovered);
  stroke-width: 1.6;
  stroke-linecap: round;
  opacity: 0;
  filter: drop-shadow(0 0 4px var(--usable));
  animation: ed-seam-hold 290ms calc(var(--defeat-at) + 55ms) ease-out both;
}

/* The halves part across the cut and slide along it, never turning: a turn swings one half's
   edge over the other's, and the card's text then reads twice along the cut. */
@keyframes ed-blade-top {
  0% { transform: translate(0, 0); }
  100% {
    transform: var(--blade-top-to);
    filter: drop-shadow(-2px 5px 10px rgba(0, 0, 0, 0.82));
  }
}

@keyframes ed-blade-bot {
  0% { transform: translate(0, 0); }
  100% {
    transform: var(--blade-bot-to);
    filter: drop-shadow(4px 9px 14px rgba(0, 0, 0, 0.92));
  }
}

.enemy-defeat-art__half .enemy-defeat-art__img {
  width: 100%;
  height: 100%;
  max-width: none;
  max-height: none;
  object-fit: cover;
  object-position: var(--defeat-art-position, 50% 50%);
}

.enemy-defeat-art__half--top .enemy-defeat-art__img {
  animation: ed-tone-sepia-top 440ms calc(var(--defeat-at) + 140ms) ease-out both;
}

.enemy-defeat-art__half--bot .enemy-defeat-art__img {
  animation: ed-tone-sepia-bot 480ms calc(var(--defeat-at) + 140ms) ease-out both;
}

@keyframes ed-stroke-draw { 0% { stroke-dashoffset: 260; opacity: 1; } 100% { stroke-dashoffset: 0; opacity: 1; } }

@keyframes ed-seam-hold { 0% { opacity: 0; } 20% { opacity: 0.95; } 64% { opacity: 0.85; } 100% { opacity: 0; } }

@keyframes ed-flash-pop { 0% { opacity: 0; } 25% { opacity: 0.9; } 100% { opacity: 0; } }

@keyframes ed-tone-sepia-top {
  0% { filter: none; }
  100% { filter: grayscale(0.8) sepia(0.18) brightness(0.74) contrast(1.06); }
}

@keyframes ed-tone-sepia-bot {
  0% { filter: none; }
  100% { filter: grayscale(0.92) sepia(0.16) brightness(0.54) contrast(1.1); }
}

@media (prefers-reduced-motion: reduce) {
  .enemy-defeat-art__half--top .enemy-defeat-art__img {
    filter: grayscale(0.8) sepia(0.18) brightness(0.74) contrast(1.06);
  }

  .enemy-defeat-art__half--bot .enemy-defeat-art__img {
    filter: grayscale(0.92) sepia(0.16) brightness(0.54) contrast(1.1);
  }

  .enemy-defeat-art__half,
  .enemy-defeat-art__blade-gap {
    animation: none !important;
  }

  .enemy-defeat-art__blade-flash,
  .enemy-defeat-art__blade-svg {
    display: none;
  }

  .enemy-defeat-art__blade-gap {
    opacity: 1;
  }

  .enemy-defeat-art__half--top {
    transform: var(--blade-top-to);
  }

  .enemy-defeat-art__half--bot {
    transform: var(--blade-bot-to);
  }
}
</style>
