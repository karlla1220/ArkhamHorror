<script lang="ts" setup>
/* 피니셔 · 주술 (enemy defeat finisher), inside EnemyDefeatArt's body: the big spell: a thin
 * violet-gold occult circle/hexagram drawn then cooling + umbral edge void creeping inward +
 * subtle withering contraction + faint ascending ash motes. Starts at EnemyDefeatArt's
 * --defeat-at. Its style is unscoped (every name is enemy-defeat-art__* / ed-*) because it
 * also moves EnemyDefeatArt's body and image. */
defineProps<{ src: string; alt: string }>()
</script>

<template>
  <img :src="src" :alt="alt" class="enemy-defeat-art__img" draggable="false" />
  <div v-if="$slots.default" class="enemy-defeat-art__slot enemy-defeat-art__slot--clear">
    <slot />
  </div>
  <span class="enemy-defeat-art__spell-void" aria-hidden="true" />
  <svg class="enemy-defeat-art__spell-glyph" viewBox="0 0 120 120" aria-hidden="true">
    <circle cx="60" cy="60" r="46" />
    <circle cx="60" cy="60" r="36" stroke-width="1" />
    <polygon points="60,16 98,82 22,82" />
    <polygon points="60,104 22,38 98,38" />
  </svg>
  <span class="enemy-defeat-art__spell-ash" style="--ax: 36%; --ay: 56%; --dx: -10px; --d: 0ms" aria-hidden="true" />
  <span class="enemy-defeat-art__spell-ash" style="--ax: 64%; --ay: 52%; --dx: 12px; --d: 90ms" aria-hidden="true" />
  <span class="enemy-defeat-art__spell-ash" style="--ax: 50%; --ay: 40%; --dx: -6px; --d: 160ms" aria-hidden="true" />
  <span class="enemy-defeat-art__spell-ash" style="--ax: 44%; --ay: 68%; --dx: 8px; --d: 220ms" aria-hidden="true" />
</template>

<style>
.enemy-defeat-art--spell .enemy-defeat-art__body {
  transform-origin: 50% 52%;
  will-change: transform, filter;
  animation: ed-spell-wither 560ms calc(var(--defeat-at) + 80ms) cubic-bezier(0.22, 1, 0.36, 1) both;
}

.enemy-defeat-art--spell .enemy-defeat-art__img {
  animation: ed-tone-spell 560ms calc(var(--defeat-at) + 60ms) ease-out both;
}

.enemy-defeat-art__spell-void {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  z-index: 5;
  pointer-events: none;
  opacity: 0;
  background: radial-gradient(
    ellipse 64% 68% at 50% 48%,
    color-mix(in oklch, var(--mystic-dark) 16%, transparent) 22%,
    color-mix(in oklch, var(--mystic-dark) 48%, rgba(10, 6, 18, 0.85)) 68%,
    rgba(5, 3, 10, 0.96) 100%
  );
  box-shadow: inset 0 0 22px color-mix(in oklch, var(--mystic) 28%, transparent);
  animation: ed-fade-in 520ms calc(var(--defeat-at) + 50ms) ease-out both;
}

.enemy-defeat-art__spell-glyph {
  position: absolute;
  left: 50%;
  top: 48%;
  width: 76%;
  aspect-ratio: 1;
  translate: -50% -50%;
  z-index: 7;
  pointer-events: none;
}

.enemy-defeat-art__spell-glyph circle,
.enemy-defeat-art__spell-glyph polygon {
  fill: none;
  stroke: color-mix(in oklch, var(--mystic) 78%, white);
  stroke-width: 1.5;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-dasharray: 340;
  stroke-dashoffset: 340;
  opacity: 0;
  filter: drop-shadow(0 0 5px color-mix(in oklch, var(--mystic) 85%, transparent));
  animation:
    ed-glyph-draw 360ms var(--defeat-at) cubic-bezier(0.2, 0.9, 0.3, 1) forwards,
    ed-glyph-cool 520ms calc(var(--defeat-at) + 320ms) ease-out forwards;
}

.enemy-defeat-art__spell-ash {
  position: absolute;
  left: var(--ax);
  top: var(--ay);
  width: 3.5px;
  height: 3.5px;
  border-radius: 50%;
  background: color-mix(in oklch, var(--mystic) 75%, white);
  box-shadow: 0 0 5px color-mix(in oklch, var(--mystic) 85%, transparent);
  z-index: 8;
  pointer-events: none;
  opacity: 0;
  animation: ed-ash-float 820ms calc(var(--defeat-at) + 140ms + var(--d, 0ms)) ease-out both;
}

@keyframes ed-spell-wither {
  0% {
    transform: scale(1) skewY(0deg);
    filter: drop-shadow(0 6px 14px rgba(0, 0, 0, 0.55));
  }
  35% { transform: scale(0.97) skewY(-1.6deg); }
  100% {
    transform: scale(0.935) translateY(4px) skewY(-0.6deg);
    filter: drop-shadow(0 12px 20px rgba(8, 4, 16, 0.92));
  }
}

@keyframes ed-glyph-draw {
  0% { stroke-dashoffset: 340; opacity: 0.98; }
  100% { stroke-dashoffset: 0; opacity: 0.98; }
}

@keyframes ed-glyph-cool {
  0% { opacity: 0.98; stroke: color-mix(in oklch, var(--mystic) 78%, white); }
  100% { opacity: 0.68; stroke: color-mix(in oklch, var(--mystic) 85%, var(--usable)); }
}

@keyframes ed-ash-float {
  0% { opacity: 0; transform: translate(0, 6px) scale(0.8); }
  25% { opacity: 0.8; }
  100% { opacity: 0; transform: translate(var(--dx), -34px) scale(0.2); }
}

@keyframes ed-tone-spell {
  0% { filter: none; }
  30% { filter: grayscale(0.45) contrast(1.22) brightness(0.86) hue-rotate(-14deg); }
  100% { filter: grayscale(0.88) brightness(0.54) contrast(1.16); opacity: 0.9; }
}

@media (prefers-reduced-motion: reduce) {
  .enemy-defeat-art__spell-void,
  .enemy-defeat-art__spell-glyph circle,
  .enemy-defeat-art__spell-glyph polygon {
    animation: none !important;
  }

  .enemy-defeat-art__spell-ash {
    display: none;
  }

  .enemy-defeat-art__spell-void {
    opacity: 1;
  }

  .enemy-defeat-art--spell .enemy-defeat-art__body {
    transform: scale(0.935) translateY(4px) skewY(-0.6deg);
  }

  .enemy-defeat-art--spell .enemy-defeat-art__img {
    filter: grayscale(0.88) brightness(0.54) contrast(1.16);
    opacity: 0.9;
  }

  .enemy-defeat-art__spell-glyph circle,
  .enemy-defeat-art__spell-glyph polygon {
    stroke-dashoffset: 0;
    opacity: 0.68;
  }
}
</style>
