<script lang="ts" setup>
import ExplosionBurst from '@/arkham/ux/components/fx/ExplosionBurst.vue'

/* 피니셔 · 폭발 (enemy defeat finisher), inside EnemyDefeatArt's body: an explosion
 * (ExplosionBurst) over the art where a blow would land. The art is lit and thrown up with it,
 * chars behind the fireball, and as the smoke clears hangs a beat burnt black before it sinks
 * into the dark. Starts at EnemyDefeatArt's --defeat-at. Its style is unscoped (every name is
 * enemy-defeat-art__* / ed-*), as every finisher's is. */
defineProps<{ src: string; alt: string }>()
</script>

<template>
  <div class="enemy-defeat-art__blast-art">
    <img :src="src" :alt="alt" class="enemy-defeat-art__img" draggable="false" />
    <span class="enemy-defeat-art__tone enemy-defeat-art__tone--grey" aria-hidden="true"><img :src="src" alt="" class="enemy-defeat-art__img" draggable="false" /></span>
    <span class="enemy-defeat-art__tone enemy-defeat-art__tone--lit" aria-hidden="true"><img :src="src" alt="" class="enemy-defeat-art__img" draggable="false" /></span>
    <div v-if="$slots.default" class="enemy-defeat-art__slot enemy-defeat-art__slot--clear">
      <slot />
    </div>
  </div>
  <ExplosionBurst class="enemy-defeat-art__blast" :size="120" delay="var(--defeat-at)" />
</template>

<style>
.enemy-defeat-art__blast-art {
  position: relative;
  width: 100%;
  height: 100%;
  border-radius: inherit;
  will-change: transform, opacity;
  animation: ed-blast-throw 1500ms var(--defeat-at) linear both;
}

.enemy-defeat-art__blast {
  z-index: 7;
}

@keyframes ed-blast-throw {
  0% { translate: 0 0; scale: 1; rotate: 0deg; opacity: 1; animation-timing-function: cubic-bezier(0.1, 0.8, 0.3, 1); }
  8% { translate: 0 -3%; scale: 1.1; rotate: -2deg; }
  14% { translate: 1.5% -1%; scale: 1.06; rotate: 1.5deg; }
  20% { translate: -1% -2%; scale: 1.05; rotate: -1deg; }
  30%, 62% { translate: 0 0; scale: 1; rotate: 0deg; opacity: 1; animation-timing-function: cubic-bezier(0.5, 0, 0.9, 0.6); }
  100% { translate: 0 10%; scale: 0.9; rotate: 0deg; opacity: 0; }
}

.enemy-defeat-art__blast-art > .enemy-defeat-art__tone {
  animation: ed-blast-char 1500ms var(--defeat-at) linear both;
}

.enemy-defeat-art__blast-art > .enemy-defeat-art__tone--lit {
  animation-name: ed-blast-lit;
}

.enemy-defeat-art__blast-art > .enemy-defeat-art__tone--grey > .enemy-defeat-art__img {
  filter: grayscale(0.85) sepia(0.45) brightness(0.48) contrast(1.15);
}

.enemy-defeat-art__blast-art > .enemy-defeat-art__tone--lit > .enemy-defeat-art__img {
  filter: brightness(1.7) sepia(0.35) saturate(1.4);
}

@keyframes ed-blast-lit {
  0% { opacity: 0; }
  4% { opacity: 1; }
  28%, 100% { opacity: 0; }
}

@keyframes ed-blast-char {
  0%, 14% { opacity: 0; }
  36%, 100% { opacity: 1; }
}

@media (prefers-reduced-motion: reduce) {
  .enemy-defeat-art__blast-art {
    animation: none !important;
  }
}
</style>
