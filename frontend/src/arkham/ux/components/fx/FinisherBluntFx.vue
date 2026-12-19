<script lang="ts" setup>
import { computed } from 'vue'
import PunchRing from '@/arkham/ux/components/fx/PunchRing.vue'
import { punchAt } from '@/arkham/ux/components/fx/punch'

/* 피니셔 · 타격 (enemy defeat finisher), inside EnemyDefeatArt's body, as the chosen mockup A
 * with the user's change: the last blow (fx/punch, strike `strike` of the attack seeded `seed`,
 * always travelling left to right, from the investigator's side) squashes the art about where
 * it lands and holds it longer than a strike (hitstop, 180 ms), its first frames one dark
 * high-contrast impact frame; then the art is pushed a little to the right going grey, hangs a
 * beat as a blade's halves do, and falls away to the right and back into the dark. Never toward
 * the left. Two shockwave rings spread from the spot. Also the neutral fallback when no weapon or
 * spell source is known (an effect's defeat).
 * Starts at EnemyDefeatArt's --defeat-at. Its style is unscoped (every name is
 * enemy-defeat-art__* / ed-*), as every finisher's is. */
const props = withDefaults(defineProps<{ src: string; alt: string; seed?: number; strike?: number }>(), { seed: 0, strike: 0 })

const blow = computed(() => punchAt(props.seed, props.strike, true))
const style = computed(() => {
  const { at, dir } = blow.value
  return {
    '--blow-at': `${at[0]}% ${at[1]}%`,
    '--blow-dy': dir[1],
    // squashed along the blow's main axis
    '--blow-squash': Math.abs(dir[0]) > Math.abs(dir[1]) ? '0.84 1.08' : '1.08 0.84',
  }
})
</script>

<template>
  <!-- the art and its pre-strike slot knocked out as one; the rings stay where the blow landed -->
  <div class="enemy-defeat-art__blunt-art" :style="style">
    <img :src="src" :alt="alt" class="enemy-defeat-art__img" draggable="false" />
    <span class="enemy-defeat-art__tone enemy-defeat-art__tone--grey" aria-hidden="true"><img :src="src" alt="" class="enemy-defeat-art__img" draggable="false" /></span>
    <span class="enemy-defeat-art__tone enemy-defeat-art__tone--lit" aria-hidden="true"><img :src="src" alt="" class="enemy-defeat-art__img" draggable="false" /></span>
    <span class="enemy-defeat-art__tone enemy-defeat-art__tone--impact" aria-hidden="true"><img :src="src" alt="" class="enemy-defeat-art__img" draggable="false" /></span>
    <div v-if="$slots.default" class="enemy-defeat-art__slot enemy-defeat-art__slot--clear">
      <slot />
    </div>
  </div>
  <span class="enemy-defeat-art__blunt-rings" aria-hidden="true">
    <PunchRing :at="blow.at" delay="calc(var(--defeat-at) + 20ms)" :size="90" :thick="3" :ms="640" />
    <PunchRing :at="blow.at" delay="calc(var(--defeat-at) + 120ms)" :size="70" :thick="1.5" :ms="640" />
  </span>
</template>

<style>
.enemy-defeat-art__blunt-art {
  position: relative;
  width: 100%;
  height: 100%;
  border-radius: inherit;
  transform-origin: var(--blow-at, 50% 50%);
  will-change: transform, opacity;
  animation: ed-blunt-knockout 1400ms var(--defeat-at) linear both;
}

.enemy-defeat-art__blunt-rings {
  position: absolute;
  inset: 0;
  z-index: 7;
  pointer-events: none;
}

@keyframes ed-blunt-knockout {
  0% { translate: 0 0; scale: 1 1; rotate: 0deg; opacity: 1; animation-timing-function: steps(1, end); }
  /* squashed and held */
  1.5% { translate: 2% 0; scale: var(--blow-squash, 0.84 1.08); rotate: 2deg; }
  13% { translate: 2% 0; scale: var(--blow-squash, 0.84 1.08); rotate: 2deg; animation-timing-function: cubic-bezier(0.2, 0.9, 0.3, 1); }
  /* pushed a little to the right, going grey; hangs a beat */
  30% { translate: 4% -0.5%; scale: 0.97 0.97; rotate: 3deg; }
  55% { translate: 5% 0; scale: 0.96 0.96; rotate: 3.5deg; opacity: 1; animation-timing-function: cubic-bezier(0.5, 0, 0.9, 0.6); }
  /* and falls away, right and back into the dark */
  100% { translate: 14% 10%; scale: 0.72 0.72; rotate: 9deg; opacity: 0; }
}

/* the impact frame: two or three frames dark and hard; then lit while it is held; then grey */
.enemy-defeat-art__blunt-art > .enemy-defeat-art__tone {
  animation: ed-blunt-grey 1400ms var(--defeat-at) linear both;
}

.enemy-defeat-art__blunt-art > .enemy-defeat-art__tone--lit {
  animation-name: ed-blunt-lit;
}

.enemy-defeat-art__blunt-art > .enemy-defeat-art__tone--impact {
  animation-name: ed-blunt-impact;
}

.enemy-defeat-art__blunt-art > .enemy-defeat-art__tone--grey > .enemy-defeat-art__img {
  filter: grayscale(0.85) brightness(0.6);
}

.enemy-defeat-art__blunt-art > .enemy-defeat-art__tone--lit > .enemy-defeat-art__img {
  filter: brightness(1.4);
}

.enemy-defeat-art__blunt-art > .enemy-defeat-art__tone--impact > .enemy-defeat-art__img {
  filter: grayscale(1) contrast(2.6) brightness(0.55) sepia(0.5);
}

@keyframes ed-blunt-impact {
  0%, 1.4% { opacity: 0; }
  1.5%, 4.5% { opacity: 1; }
  4.6%, 100% { opacity: 0; }
}

@keyframes ed-blunt-lit {
  0%, 4.4% { opacity: 0; }
  4.5% { opacity: 1; }
  13% { opacity: 0.25; }
  30%, 100% { opacity: 0; }
}

@keyframes ed-blunt-grey {
  0%, 13% { opacity: 0; }
  30% { opacity: 0.8; }
  55%, 100% { opacity: 1; }
}

@media (prefers-reduced-motion: reduce) {
  .enemy-defeat-art__blunt-art {
    animation: none !important;
    translate: 5% 0;
    rotate: 3.5deg;
  }
}
</style>
