<script lang="ts" setup>
import { computed } from 'vue'
import PoolItem from '@/arkham/ux/components/PoolItem.vue'

/* 공격 FX · 총기 (gunshot), on the enemy card it hits: the reticle settles (0.25 s), each
 * strike is a shot -- a hole and a flash, a beat apart -- the card jolts, then the damage
 * number lands (0.7 s). The gap between shots is PlaybackFx's --gap (fxTiming). */
const props = defineProps<{ strikes: number; amount: number; showTokens: boolean }>()

// Where the holes land, in % of the card: around the reticle, the first one on it. Above
// the number, which sits low so a card's own tokens (the map's damage pool) don't cover it.
const HOLE_AT = [[50, 52], [61, 62], [39, 60], [59, 42], [42, 44]]
const holes = computed(() => HOLE_AT.slice(0, props.strikes))
</script>

<template>
  <span v-if="strikes > 0" class="playback-fx__reticle" />
  <template v-for="([x, y], i) in holes" :key="i">
    <span class="playback-fx__flash" :style="{ '--i': i }" />
    <span class="playback-fx__hole" :style="{ '--i': i, left: `${x}%`, top: `${y}%` }" />
  </template>
  <PoolItem v-if="showTokens && amount > 0" class="playback-fx__number" type="health" :amount="amount" />
</template>

<style scoped>
.playback-fx__reticle {
  position: absolute;
  left: 50%;
  top: 52%;
  width: 46%;
  aspect-ratio: 1;
  translate: -50% -50%;
  border: 2px solid var(--threat);
  border-radius: 50%;
  opacity: 0;
  animation: fx-aim var(--aim) ease-out forwards, fx-fade 200ms var(--number-at) forwards;
}

.playback-fx__reticle::before,
.playback-fx__reticle::after {
  content: '';
  position: absolute;
  background: var(--threat);
}

.playback-fx__reticle::before { left: 50%; top: -18%; bottom: -18%; width: 2px; margin-left: -1px; }

.playback-fx__reticle::after { top: 50%; left: -18%; right: -18%; height: 2px; margin-top: -1px; }

.playback-fx__flash {
  position: absolute;
  inset: 0;
  background: #fff7d6;
  opacity: 0;
  animation: fx-flash var(--flash) calc(var(--aim) + var(--i) * var(--gap)) ease-out;
}

.playback-fx__hole {
  position: absolute;
  width: 15%;
  aspect-ratio: 1;
  translate: -50% -50%;
  border-radius: 50%;
  background: radial-gradient(circle, #050505 0 35%, #2a1a10 45%, transparent 70%);
  opacity: 0;
  animation: fx-show 1ms calc(var(--aim) + var(--i) * var(--gap)) forwards;
}

.playback-fx__hole::before,
.playback-fx__hole::after {
  content: '';
  position: absolute;
  left: 50%;
  top: 50%;
  width: 175%;
  height: 1px;
  translate: -50% 0;
  background: rgba(20, 10, 5, 0.7);
  rotate: 35deg;
}

.playback-fx__hole::after { width: 140%; rotate: -55deg; }

.playback-fx__number {
  --pool-token-width: 46%;
  position: absolute;
  left: 50%;
  top: 80%;
  translate: -50% -50%;
  opacity: 0;
  animation: fx-pop 250ms var(--number-at) ease-out forwards;
}

@keyframes fx-aim {
  from { opacity: 0; scale: 1.8; }
  to { opacity: 1; scale: 1; }
}

@keyframes fx-flash {
  0% { opacity: 0.85; }
  100% { opacity: 0; }
}

@keyframes fx-show {
  to { opacity: 1; }
}

@keyframes fx-fade {
  to { opacity: 0; }
}

@keyframes fx-pop {
  from { opacity: 0; scale: 1.6; }
  to { opacity: 1; scale: 1; }
}

@media (prefers-reduced-motion: reduce) {
  .playback-fx__reticle,
  .playback-fx__flash,
  .playback-fx__hole { display: none; }
  .playback-fx__number { animation: none; opacity: 1; }
}
</style>


<style>
/* The card being struck moves with it: the box holding the FX layer, whichever component
 * draws it. `translate` and `scale`, not `transform`, so an exhausted card keeps its rotation.
 * The hosts named, not a bare `:has()`: a subject-less :has makes every element a :has subject,
 * so any DOM change anywhere re-checks it up to <html> (seen as style recalcs in a trace). */
:is(.card-wrapper, .engaged-enemy-thumb, .action-announcer__art-wrap):has(> .playback-fx--gunshot) {
  animation: playback-fx-jolt 450ms 250ms linear;
}

@keyframes playback-fx-jolt {
  0%, 100% { translate: 0 0; }
  20% { translate: -3px 1px; }
  40% { translate: 3px -1px; }
  60% { translate: -2px 1px; }
  80% { translate: 2px 0; }
}

@media (prefers-reduced-motion: reduce) {
  :is(.card-wrapper, .engaged-enemy-thumb, .action-announcer__art-wrap):has(> .playback-fx--gunshot) {
    animation: none;
  }
}
</style>
