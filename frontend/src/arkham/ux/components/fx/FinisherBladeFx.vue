<script lang="ts" setup>
import { computed, useId } from 'vue'
import { bladeCut, cutHalf, cutShift, cutStroke } from '@/arkham/ux/components/fx/bladeCuts'

/* 피니셔 · 검 (enemy defeat finisher), inside EnemyDefeatArt's body: the last strike's cut, a
 * random way like every strike before it (bladeCuts, seeded by the attack: `seed`, and this is
 * strike `strike`). A brass slash along it, then the two halves part far along the cut, hang a
 * beat so the cut reads, and fall away into the dark, losing their colour: unlike a hit, they
 * never close. An invisible sizer keeps the card's bounds; the strikes before this one cleave
 * the same two halves and close (EnemyDefeatArt). Starts at EnemyDefeatArt's --defeat-at. Its
 * style is unscoped (every name is enemy-defeat-art__* / ed-*) because it also moves
 * EnemyDefeatArt's body and image. */
const props = defineProps<{ src: string; alt: string; seed?: number; strike?: number }>()
const bladeGradId = `enemy-defeat-blade-${useId()}`

const cut = computed(() => bladeCut(props.seed ?? 0, props.strike ?? 0))
const stroke = computed(() => cutStroke(cut.value))
// In % of the art box: well along the cut and off it, the top-left side one way, the other back.
const parting = computed(() => {
  const [tx, ty] = cutShift(cut.value, 100, 100, 14, 6)
  const half = (sign: 1 | -1) => ({
    clipPath: cutHalf(cut.value, sign),
    '--tx': `${tx * sign}%`,
    '--ty': `${ty * sign}%`,
    '--fall-rot': `${tx * sign > 0 ? 6 : -6}deg`,
  })
  return { a: half(1), b: half(-1) }
})
// The flash is a band along the cut: its gradient runs across it. A CSS angle θ points to
// (sin θ, -cos θ), so across the cut (dx, dy) is atan2(-dy, -dx).
const flashStyle = computed(() => {
  const dx = cut.value.to[0] - cut.value.from[0]
  const dy = cut.value.to[1] - cut.value.from[1]
  return { '--flash-angle': `${(Math.atan2(-dy, -dx) * 180) / Math.PI}deg` }
})
</script>

<template>
  <img :src="src" alt="" aria-hidden="true" class="enemy-defeat-art__sizer" draggable="false" />
  <span class="enemy-defeat-art__blade-gap" aria-hidden="true" />
  <div class="enemy-defeat-art__half enemy-defeat-art__half--top" :style="parting.a">
    <img :src="src" :alt="alt" class="enemy-defeat-art__img" draggable="false" />
  </div>
  <div class="enemy-defeat-art__half enemy-defeat-art__half--bot" :style="parting.b">
    <img :src="src" alt="" aria-hidden="true" class="enemy-defeat-art__img" draggable="false" />
  </div>
  <div v-if="$slots.default" class="enemy-defeat-art__slot enemy-defeat-art__slot--clear">
    <slot />
  </div>
  <span class="enemy-defeat-art__blade-flash" :style="flashStyle" aria-hidden="true" />
  <svg class="enemy-defeat-art__blade-svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
    <defs>
      <linearGradient :id="bladeGradId" v-bind="stroke.gradient">
        <stop offset="0%" stop-color="#fffef6" />
        <stop offset="55%" stop-color="#f3d999" />
        <stop offset="100%" stop-color="#ffffff" />
      </linearGradient>
    </defs>
    <line class="enemy-defeat-art__blade-seam" v-bind="stroke.line" />
    <line class="enemy-defeat-art__blade-line" :stroke="`url(#${bladeGradId})`" v-bind="stroke.line" />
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
  position: absolute;
  inset: 0;
  border-radius: inherit;
  z-index: 2;
  will-change: translate, opacity;
  /* The clip and the shift (--tx, --ty, --fall-rot) are the cut's, set inline. */
  animation: ed-blade-part 1500ms calc(var(--defeat-at) + 140ms) linear both;
}

.enemy-defeat-art__blade-flash {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  z-index: 7;
  pointer-events: none;
  opacity: 0;
  background: linear-gradient(
    var(--flash-angle, 144deg),
    transparent 38%,
    color-mix(in oklch, var(--usable) 36%, transparent) 50%,
    transparent 62%
  );
  animation: ed-flash-pop 180ms calc(var(--defeat-at) + 30ms) ease-out both;
}

.enemy-defeat-art__blade-svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  z-index: 8;
  pointer-events: none;
  overflow: visible;
}

.enemy-defeat-art__blade-line {
  fill: none;
  stroke-width: 3.3;
  vector-effect: non-scaling-stroke;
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
  vector-effect: non-scaling-stroke;
  stroke-linecap: round;
  opacity: 0;
  filter: drop-shadow(0 0 4px var(--usable));
  animation: ed-seam-hold 290ms calc(var(--defeat-at) + 55ms) ease-out both;
}

/* The halves part along the cut (eased out), hang a beat, then fall away (eased in): the whole
   runs linear so each step keeps its own pace. Never turning while they part: a turn swings one
   half's edge over the other's, and the card's text then reads twice along the cut. */
@keyframes ed-blade-part {
  0% { translate: 0 0; rotate: 0deg; opacity: 1; animation-timing-function: cubic-bezier(0.2, 0.9, 0.3, 1); }
  18% { translate: var(--tx) var(--ty); rotate: 0deg; opacity: 1; }
  55% {
    translate: calc(var(--tx) * 1.08) calc(var(--ty) * 1.08);
    rotate: 0deg;
    opacity: 1;
    animation-timing-function: cubic-bezier(0.5, 0, 0.9, 0.6);
  }
  100% { translate: calc(var(--tx) * 1.3) calc(var(--ty) * 1.3 + 60%); rotate: var(--fall-rot); opacity: 0; }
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

  .enemy-defeat-art__half {
    translate: var(--tx) var(--ty);
  }
}
</style>
