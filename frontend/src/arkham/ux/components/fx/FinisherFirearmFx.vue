<script lang="ts" setup>
import { useId } from 'vue'

/* 피니셔 · 총기 (enemy defeat finisher), inside EnemyDefeatArt's body: narrow brass muzzle glint ->
 * charred through-bore hole + radial tear hairlines + backward perspective topple + soft
 * rising gunsmoke wisp. Starts at EnemyDefeatArt's --defeat-at. Its style is unscoped (every
 * name is enemy-defeat-art__* / ed-*) because it also moves EnemyDefeatArt's body and image. */
defineProps<{ src: string; alt: string }>()
const smokeGradId = `enemy-defeat-smoke-${useId()}`
</script>

<template>
  <img :src="src" :alt="alt" class="enemy-defeat-art__img" draggable="false" />
  <div v-if="$slots.default" class="enemy-defeat-art__slot enemy-defeat-art__slot--reticle-clear">
    <slot />
  </div>
  <span class="enemy-defeat-art__gun-flash" aria-hidden="true" />
  <span class="enemy-defeat-art__gun-bore" aria-hidden="true" />
  <svg class="enemy-defeat-art__gun-tear" viewBox="0 0 160 226" preserveAspectRatio="none" aria-hidden="true">
    <path d="M83 99 L66 86 M83 99 L104 91 M83 99 L94 119 M83 99 L64 112 M83 99 L81 77" />
    <path class="enemy-defeat-art__gun-tear-rim" d="M84 98 L68 86 M84 98 L103 91 M84 98 L93 117" />
  </svg>
  <svg class="enemy-defeat-art__gun-smoke" viewBox="0 0 80 120" aria-hidden="true">
    <defs>
      <linearGradient :id="smokeGradId" x1="0%" y1="100%" x2="0%" y2="0%">
        <stop offset="0%" stop-color="rgba(224, 214, 196, 0.72)" />
        <stop offset="55%" stop-color="rgba(182, 174, 162, 0.34)" />
        <stop offset="100%" stop-color="rgba(140, 136, 130, 0)" />
      </linearGradient>
    </defs>
    <path :stroke="`url(#${smokeGradId})`" d="M40 116 C30 92, 54 74, 37 50 C24 31, 46 18, 42 4" />
  </svg>
</template>

<style>
.enemy-defeat-art--firearm .enemy-defeat-art__body {
  transform-origin: 50% 82%;
  will-change: transform, filter;
  animation: ed-gun-knockback 520ms var(--defeat-at) cubic-bezier(0.22, 1, 0.36, 1) both;
}

.enemy-defeat-art--firearm .enemy-defeat-art__img {
  animation: ed-tone-gun 460ms calc(var(--defeat-at) + 30ms) ease-out both;
}

.enemy-defeat-art__gun-flash {
  position: absolute;
  left: 52%;
  top: 44%;
  width: 74%;
  aspect-ratio: 1;
  translate: -50% -50%;
  border-radius: 50%;
  z-index: 7;
  pointer-events: none;
  opacity: 0;
  background: radial-gradient(
    circle,
    color-mix(in oklch, var(--hovered) 94%, white) 0%,
    color-mix(in oklch, var(--usable) 44%, transparent) 32%,
    transparent 68%
  );
  animation: ed-gun-flash 210ms var(--defeat-at) ease-out both;
}

.enemy-defeat-art__gun-bore {
  position: absolute;
  left: 52%;
  top: 44%;
  width: 25%;
  aspect-ratio: 1;
  translate: -50% -50%;
  border-radius: 50%;
  z-index: 6;
  pointer-events: none;
  opacity: 0;
  background: radial-gradient(
    circle,
    #010204 0 38%,
    #1a1008 48%,
    rgba(56, 30, 10, 0.85) 60%,
    color-mix(in oklch, var(--usable) 42%, transparent) 69%,
    transparent 80%
  );
  box-shadow: inset 0 2px 6px rgba(0, 0, 0, 0.98), 0 0 8px rgba(0, 0, 0, 0.75);
  animation: ed-gun-bore 140ms calc(var(--defeat-at) + 25ms) ease-out forwards;
}

.enemy-defeat-art__gun-tear {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  z-index: 6;
  pointer-events: none;
  opacity: 0;
  animation: ed-fade-in 180ms calc(var(--defeat-at) + 35ms) ease-out forwards;
}

.enemy-defeat-art__gun-tear path {
  fill: none;
  stroke: rgba(8, 5, 3, 0.94);
  stroke-width: 2;
  stroke-linecap: round;
}

.enemy-defeat-art__gun-tear path.enemy-defeat-art__gun-tear-rim {
  stroke: color-mix(in oklch, var(--usable) 56%, transparent);
  stroke-width: 1.1;
}

.enemy-defeat-art__gun-smoke {
  position: absolute;
  left: 52%;
  top: 42%;
  width: 48%;
  height: 54%;
  translate: -50% -90%;
  z-index: 8;
  pointer-events: none;
  opacity: 0;
  animation: ed-gun-smoke 1180ms calc(var(--defeat-at) + 90ms) ease-out both;
}

.enemy-defeat-art__gun-smoke path {
  fill: none;
  stroke-width: 8.5;
  stroke-linecap: round;
  filter: blur(2.4px);
}

@keyframes ed-gun-knockback {
  0% {
    transform: rotateX(0deg) rotate(0deg) translateY(0) scale(1);
    filter: drop-shadow(0 6px 14px rgba(0, 0, 0, 0.55));
  }
  18% { transform: rotateX(22deg) rotate(-3.6deg) translateY(-2px) scale(0.94); }
  100% {
    transform: rotateX(16deg) rotate(-2.8deg) translateY(8px) scale(0.925);
    filter: drop-shadow(0 18px 20px rgba(0, 0, 0, 0.92));
  }
}

@keyframes ed-gun-flash {
  0% { opacity: 0; scale: 0.45; }
  22% { opacity: 0.95; scale: 1; }
  100% { opacity: 0; scale: 1.25; }
}

@keyframes ed-gun-bore {
  0% { opacity: 0; scale: 1.5; }
  100% { opacity: 1; scale: 1; }
}

@keyframes ed-gun-smoke {
  0% { opacity: 0; transform: translateY(10px) scaleY(0.45); }
  22% { opacity: 0.72; }
  72% { opacity: 0.45; }
  100% { opacity: 0.16; transform: translateY(-20px) scaleY(1.12); }
}

/* Firearm keeps pre-shot bullet holes tilting with the card, only clearing any active reticle. */
/* The doubled class outranks AttackFirearmFx's scoped .playback-fx__reticle[data-v]. */
.enemy-defeat-art__slot--reticle-clear.enemy-defeat-art__slot--reticle-clear .playback-fx__reticle {
  animation: ed-reticle-aim 250ms ease-out forwards, ed-fade-out 120ms var(--defeat-at) ease-out forwards;
}

@keyframes ed-reticle-aim {
  from { opacity: 0; scale: 1.8; }
  to { opacity: 1; scale: 1; }
}

@keyframes ed-tone-gun {
  0% { filter: none; }
  20% { filter: brightness(1.18) contrast(1.1); }
  100% { filter: grayscale(0.84) sepia(0.2) brightness(0.64) contrast(1.1); }
}

@media (prefers-reduced-motion: reduce) {
  .enemy-defeat-art__gun-bore,
  .enemy-defeat-art__gun-tear {
    animation: none !important;
  }

  .enemy-defeat-art__gun-flash,
  .enemy-defeat-art__gun-smoke {
    display: none;
  }

  .enemy-defeat-art__gun-bore,
  .enemy-defeat-art__gun-tear {
    opacity: 1;
  }

  .enemy-defeat-art--firearm .enemy-defeat-art__body {
    transform: rotateX(16deg) rotate(-2.8deg) translateY(8px) scale(0.925);
  }

  .enemy-defeat-art--firearm .enemy-defeat-art__img {
    filter: grayscale(0.84) sepia(0.2) brightness(0.64) contrast(1.1);
  }
}
</style>
