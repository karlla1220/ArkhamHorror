<script lang="ts" setup>
/* 피니셔 · 타격 (enemy defeat finisher), inside EnemyDefeatArt's body: central concussive pressure
 * ring + dark impact dent + radial spider cracks + heavy 4 deg slump (also the neutral
 * fallback when no weapon/spell source is known). Starts at EnemyDefeatArt's --defeat-at. Its
 * style is unscoped (every name is enemy-defeat-art__* / ed-*) because it also moves
 * EnemyDefeatArt's body and image. */
defineProps<{ src: string; alt: string }>()
</script>

<template>
  <img :src="src" :alt="alt" class="enemy-defeat-art__img" draggable="false" />
  <div v-if="$slots.default" class="enemy-defeat-art__slot enemy-defeat-art__slot--clear">
    <slot />
  </div>
  <span class="enemy-defeat-art__blunt-dent" aria-hidden="true" />
  <span class="enemy-defeat-art__blunt-ring" aria-hidden="true" />
  <svg class="enemy-defeat-art__blunt-cracks" viewBox="0 0 160 226" preserveAspectRatio="none" aria-hidden="true">
    <path
      class="enemy-defeat-art__blunt-crack-rim"
      d="M80 112 L58 88 L46 66 M80 112 L108 96 L128 76 M80 112 L102 140 L114 170 M80 112 L52 130 L34 156 M80 112 L76 148"
    />
    <path
      class="enemy-defeat-art__blunt-crack-core"
      d="M80 112 L58 88 L46 66 M80 112 L108 96 L128 76 M80 112 L102 140 L114 170 M80 112 L52 130 L34 156 M80 112 L76 148"
    />
  </svg>
</template>

<style>
.enemy-defeat-art--blunt .enemy-defeat-art__body {
  transform-origin: 50% 84%;
  will-change: transform, filter;
  animation: ed-blunt-slump 500ms var(--defeat-at) cubic-bezier(0.2, 0.9, 0.3, 1) both;
}

.enemy-defeat-art--blunt .enemy-defeat-art__img {
  animation: ed-tone-blunt 440ms calc(var(--defeat-at) + 40ms) ease-out both;
}

.enemy-defeat-art__blunt-dent {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 64%;
  aspect-ratio: 1;
  translate: -50% -50%;
  border-radius: 50%;
  z-index: 5;
  pointer-events: none;
  opacity: 0;
  background: radial-gradient(circle, rgba(4, 3, 2, 0.68) 0%, rgba(16, 11, 6, 0.32) 48%, transparent 74%);
  animation: ed-fade-in 260ms calc(var(--defeat-at) + 30ms) ease-out both;
}

.enemy-defeat-art__blunt-ring {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 52%;
  aspect-ratio: 1;
  translate: -50% -50%;
  border-radius: 50%;
  z-index: 6;
  pointer-events: none;
  opacity: 0;
  border: 1.5px solid color-mix(in oklch, var(--usable) 65%, transparent);
  box-shadow: 0 0 12px color-mix(in oklch, var(--usable) 30%, transparent);
  animation: ed-blunt-ring 360ms var(--defeat-at) cubic-bezier(0.16, 1, 0.3, 1) both;
}

.enemy-defeat-art__blunt-cracks {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  z-index: 7;
  pointer-events: none;
  border-radius: inherit;
  overflow: hidden;
}

.enemy-defeat-art__blunt-crack-rim {
  fill: none;
  stroke: color-mix(in oklch, var(--usable) 84%, transparent);
  stroke-width: 2.8;
  stroke-linecap: round;
  stroke-dasharray: 180;
  stroke-dashoffset: 180;
  opacity: 0;
  animation:
    ed-crack-draw 190ms calc(var(--defeat-at) + 20ms) ease-out forwards,
    ed-crack-settle 380ms calc(var(--defeat-at) + 180ms) ease-out forwards;
}

.enemy-defeat-art__blunt-crack-core {
  fill: none;
  stroke: #050403;
  stroke-width: 2.1;
  stroke-linecap: round;
  stroke-dasharray: 180;
  stroke-dashoffset: 180;
  opacity: 0;
  animation: ed-crack-core 190ms calc(var(--defeat-at) + 30ms) ease-out forwards;
}

@keyframes ed-blunt-slump {
  0% {
    transform: translate(0, 0) rotate(0deg) scale(1);
    filter: drop-shadow(0 6px 14px rgba(0, 0, 0, 0.55));
  }
  16% { transform: translate(-2px, 5px) rotate(1.4deg) scale(0.915); }
  34% { transform: translate(2px, 2px) rotate(2.6deg) scale(0.96); }
  100% {
    transform: translate(2px, 8px) rotate(4deg) scale(0.945);
    filter: drop-shadow(0 14px 18px rgba(0, 0, 0, 0.92));
  }
}

@keyframes ed-blunt-ring {
  0% { opacity: 0.82; scale: 0.4; }
  100% { opacity: 0; scale: 1.65; }
}

@keyframes ed-crack-draw {
  0% { stroke-dashoffset: 180; opacity: 0.96; }
  100% { stroke-dashoffset: 0; opacity: 0.96; }
}

@keyframes ed-crack-settle {
  0% { opacity: 0.96; }
  100% { opacity: 0.72; }
}

@keyframes ed-crack-core {
  0% { stroke-dashoffset: 180; opacity: 0; }
  20% { opacity: 0.92; }
  100% { stroke-dashoffset: 0; opacity: 0.92; }
}

@keyframes ed-tone-blunt {
  0% { filter: none; }
  100% { filter: grayscale(0.84) sepia(0.22) brightness(0.65) contrast(1.12); }
}

@media (prefers-reduced-motion: reduce) {
  .enemy-defeat-art__blunt-dent,
  .enemy-defeat-art__blunt-crack-rim,
  .enemy-defeat-art__blunt-crack-core {
    animation: none !important;
  }

  .enemy-defeat-art__blunt-ring {
    display: none;
  }

  .enemy-defeat-art__blunt-dent {
    opacity: 1;
  }

  .enemy-defeat-art--blunt .enemy-defeat-art__body {
    transform: translate(2px, 8px) rotate(4deg) scale(0.945);
  }

  .enemy-defeat-art--blunt .enemy-defeat-art__img {
    filter: grayscale(0.84) sepia(0.22) brightness(0.65) contrast(1.12);
  }

  .enemy-defeat-art__blunt-crack-rim {
    stroke-dashoffset: 0;
    opacity: 0.72;
  }

  .enemy-defeat-art__blunt-crack-core {
    stroke-dashoffset: 0;
    opacity: 0.92;
  }
}
</style>
