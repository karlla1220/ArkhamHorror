<script lang="ts" setup>
import { computed } from 'vue'
import SplitTokens from '@/arkham/ux/components/fx/SplitTokens.vue'
import { makeSplits } from '@/arkham/ux/components/fx/splitTokens'
import { strikeGapMs } from '@/arkham/ux/components/fx/fxTiming'

/* 공격 FX · 타격 (smash), on the enemy card it hits, once per strike: a warm burst, shock
 * rings, cracks and flying chips, the card squashing back. After the last strike the damage
 * tokens split near the centre. */
const props = defineProps<{ strikes: number; amount: number; showTokens: boolean }>()

// Radial cracks & flying debris chips [dx(cqw), dy(cqw), rot(deg)].
const SMASH_CRACKS = [
  'M50 50 L58 38 L62 40 L70 24 L76 22 L84 6',
  'M50 50 L64 54 L72 50 L86 58 L98 56',
  'M50 50 L52 64 L46 72 L50 84 L44 98',
  'M50 50 L38 56 L34 52 L20 60 L4 58',
  'M50 50 L42 40 L44 32 L32 18 L28 4',
] as const
const SMASH_CHIPS: readonly (readonly [number, number, number])[] = [
  [-30, -22, -140],
  [26, -28, 120],
  [34, 10, 200],
  [-34, 14, -90],
  [6, 32, 160],
  [-10, -34, -60],
]
const gap = computed(() => strikeGapMs('blunt', props.strikes))
const tokens = computed(() =>
  props.showTokens ? makeSplits('damage', props.amount, false, (props.strikes - 1) * gap.value) : [],
)
</script>

<template>
  <div v-for="i in strikes" :key="i" class="playback-fx__strike" :style="{ '--d': `${(i - 1) * gap}ms` }">
    <span class="playback-fx__smash-flash" />
    <svg class="playback-fx__svg playback-fx__smash-cracks" viewBox="0 0 100 100" preserveAspectRatio="none">
      <template v-for="(d, idx) in SMASH_CRACKS" :key="idx">
        <path class="playback-fx__crack-dark" :d="d" />
        <path class="playback-fx__crack-glint" :d="d" />
      </template>
    </svg>
    <span class="playback-fx__smash-ring" />
    <span class="playback-fx__smash-ring playback-fx__smash-ring--r2" />
    <span
      v-for="([dx, dy, rot], idx) in SMASH_CHIPS"
      :key="idx"
      class="playback-fx__smash-chip"
      :style="{ '--dx': `${dx}cqw`, '--dy': `${dy}cqw`, '--r': `${rot}deg` }"
    />
  </div>
  <SplitTokens :tokens="tokens" />
</template>

<style scoped>
.playback-fx__strike {
  position: absolute;
  inset: 0;
}

.playback-fx__smash-flash {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 80cqw;
  aspect-ratio: 1;
  translate: -50% -50%;
  border-radius: 50%;
  opacity: 0;
  background: radial-gradient(circle, #fffdf2 0 10%, rgba(255, 217, 138, 0.8) 26%, transparent 60%);
  animation: fx-smash-flash 240ms calc(0ms + var(--d, 0ms)) ease-out both;
}

.playback-fx__smash-ring {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 70cqw;
  aspect-ratio: 1;
  translate: -50% -50%;
  border-radius: 50%;
  border: 2.6cqw solid #ffe6b0;
  box-shadow: 0 0 14px #ffb04a, inset 0 0 10px #ffb04a;
  opacity: 0;
  animation: fx-smash-ring 440ms calc(15ms + var(--d, 0ms)) cubic-bezier(0.1, 0.8, 0.3, 1) both;
}

.playback-fx__smash-ring--r2 {
  border-color: var(--gothic-brass);
  border-width: 1.4cqw;
  box-shadow: none;
  animation-delay: calc(95ms + var(--d, 0ms));
}

.playback-fx__smash-cracks {
  opacity: 0;
  animation: fx-smash-cracks 900ms calc(10ms + var(--d, 0ms)) ease-out both;
}

.playback-fx__smash-cracks path {
  fill: none;
  stroke-linejoin: bevel;
  stroke-linecap: round;
}

.playback-fx__crack-dark {
  stroke: #140806;
  stroke-width: 1.6;
}

.playback-fx__crack-glint {
  stroke: #ffcf8a;
  stroke-width: 0.5;
  translate: 0.5px 0.5px;
}

.playback-fx__smash-chip {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 3.6cqw;
  height: 2.6cqw;
  background: #2a1a10;
  border: 1px solid var(--gothic-brass);
  opacity: 0;
  animation: fx-smash-chip 520ms calc(10ms + var(--d, 0ms)) cubic-bezier(0.15, 0.8, 0.3, 1) both;
}

.playback-fx__svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
}

@keyframes fx-smash-flash {
  0% { opacity: 0; scale: 0.4; }
  15% { opacity: 1; scale: 1; }
  100% { opacity: 0; scale: 1.3; }
}

@keyframes fx-smash-ring {
  0% { opacity: 0.95; scale: 0.12; }
  100% { opacity: 0; scale: 1.6; }
}

@keyframes fx-smash-cracks {
  0% { opacity: 0; clip-path: circle(0% at 50% 50%); }
  2% { opacity: 1; }
  14% { clip-path: circle(75% at 50% 50%); }
  60% { opacity: 1; }
  100% { opacity: 0; clip-path: circle(75% at 50% 50%); }
}

@keyframes fx-smash-chip {
  0% { opacity: 1; translate: 0 0; rotate: 0deg; }
  100% { opacity: 0; translate: var(--dx) var(--dy); rotate: var(--r); }
}

@media (prefers-reduced-motion: reduce) {
  .playback-fx__smash-flash,
  .playback-fx__smash-ring,
  .playback-fx__smash-cracks,
  .playback-fx__smash-chip { display: none; }
}
</style>


<style>
/* The card being struck moves with it: the box holding the FX layer, whichever component
 * draws it. `translate` and `scale`, not `transform`, so an exhausted card keeps its rotation.
 * The hosts named, not a bare `:has()`: a subject-less :has makes every element a :has subject,
 * so any DOM change anywhere re-checks it up to <html> (seen as style recalcs in a trace). */
:is(.card-wrapper, .engaged-enemy-thumb, .action-announcer__art-wrap):has(> .playback-fx--blunt) {
  animation: playback-fx-squash 540ms 0ms cubic-bezier(0.2, 0.9, 0.3, 1);
}

@keyframes playback-fx-squash {
  0% { scale: 1 1; translate: 0 0; filter: none; }
  8% { scale: 0.88 1.07; translate: 5px 0; filter: brightness(1.6) contrast(1.2); }
  22% { scale: 1.06 0.95; translate: -3px 0; filter: brightness(1.1); }
  40% { scale: 0.98 1.02; translate: 2px 0; filter: none; }
  60% { scale: 1.01 0.99; translate: -1px 0; }
  100% { scale: 1 1; translate: 0 0; }
}

@media (prefers-reduced-motion: reduce) {
  :is(.card-wrapper, .engaged-enemy-thumb, .action-announcer__art-wrap):has(> .playback-fx--blunt) {
    animation: none;
  }
}
</style>
