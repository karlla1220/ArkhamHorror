<script lang="ts" setup>
import { computed } from 'vue'
import SplitTokens from '@/arkham/ux/components/fx/SplitTokens.vue'
import { makeSplits } from '@/arkham/ux/components/fx/splitTokens'
import { strikeGapMs } from '@/arkham/ux/components/fx/fxTiming'

/* 공격 FX · 타격 (a punch), on the enemy card it hits, once per strike, as the harmony mockup
 * draws it: a starburst at the knuckles, manga focus lines and a white flash, the card knocked
 * back hard. No cracks or debris: those are the defeat's (FinisherBluntFx). After the last
 * strike the damage tokens split near the centre. */
const props = defineProps<{ strikes: number; amount: number; showTokens: boolean }>()

const gap = computed(() => strikeGapMs('blunt', props.strikes))
const tokens = computed(() =>
  props.showTokens ? makeSplits('damage', props.amount, false, (props.strikes - 1) * gap.value) : [],
)
</script>

<template>
  <div v-for="i in strikes" :key="i" class="playback-fx__strike" :style="{ '--d': `${(i - 1) * gap}ms` }">
    <span class="playback-fx__punch-lines" />
    <span class="playback-fx__smash-flash" />
    <span class="playback-fx__punch-star" />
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
  animation: fx-smash-flash 240ms var(--d, 0ms) ease-out both;
}

/* The starburst at the knuckles. */
.playback-fx__punch-star {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 92cqw;
  aspect-ratio: 1;
  translate: -50% -50%;
  opacity: 0;
  clip-path: polygon(50% 0, 57% 32%, 80% 8%, 66% 38%, 100% 30%, 70% 50%, 98% 72%, 64% 62%, 76% 96%, 52% 68%, 30% 100%, 38% 64%, 4% 80%, 32% 50%, 0 26%, 36% 36%, 22% 4%, 44% 30%);
  background: radial-gradient(circle, #fff 0 20%, #ffe7a8 38%, #ff9a3c 66%, #e0412d 90%);
  animation: fx-punch-star 280ms var(--d, 0ms) cubic-bezier(0.2, 1.4, 0.4, 1) both;
}

/* Manga focus lines around the blow. */
.playback-fx__punch-lines {
  position: absolute;
  inset: -30%;
  opacity: 0;
  background: repeating-conic-gradient(from 3deg, #fff8e6 0 1.3deg, transparent 1.3deg 9deg);
  mask-image: radial-gradient(circle, transparent 0 22%, #000 32%, #000 58%, transparent 70%);
  animation: fx-punch-lines 340ms var(--d, 0ms) ease-out both;
}

@keyframes fx-smash-flash {
  0% { opacity: 0; scale: 0.4; }
  15% { opacity: 1; scale: 1; }
  100% { opacity: 0; scale: 1.3; }
}

@keyframes fx-punch-star {
  0% { opacity: 0; scale: 0.2; rotate: -8deg; }
  16% { opacity: 1; scale: 1.1; }
  45% { opacity: 0.95; scale: 1; rotate: 4deg; }
  100% { opacity: 0; scale: 1.3; rotate: 6deg; }
}

@keyframes fx-punch-lines {
  0% { opacity: 0; scale: 1.3; }
  12% { opacity: 0.95; scale: 1; }
  70% { opacity: 0.55; scale: 0.9; }
  100% { opacity: 0; scale: 0.86; }
}

@media (prefers-reduced-motion: reduce) {
  .playback-fx__smash-flash,
  .playback-fx__punch-star,
  .playback-fx__punch-lines { display: none; }
}
</style>

<style>
/* The card being struck is knocked back (the mockup's hf-punch): the box holding the FX layer,
 * whichever component draws it. `translate`, `scale` and `rotate`, not `transform`, so an
 * exhausted card keeps its rotation.
 * The hosts named, not a bare `:has()`: a subject-less :has makes every element a :has subject,
 * so any DOM change anywhere re-checks it up to <html> (seen as style recalcs in a trace). */
:is(.card-wrapper, .engaged-enemy-thumb, .action-announcer__art-wrap):has(> .playback-fx--blunt) {
  animation: playback-fx-punch 560ms 0ms cubic-bezier(0.2, 0.9, 0.3, 1);
}

@keyframes playback-fx-punch {
  0% { translate: 0 0; scale: 1 1; rotate: 0deg; filter: none; }
  5%, 15% { translate: 9px 0; scale: 0.9 1.05; rotate: 2deg; filter: brightness(1.8) contrast(1.3); }
  30% { translate: -4px 0; scale: 1.04 0.97; rotate: -1deg; filter: brightness(1.1); }
  48% { translate: 2px 0; scale: 0.99 1.01; rotate: 0deg; filter: none; }
  70% { translate: -1px 0; }
  100% { translate: 0 0; scale: 1 1; rotate: 0deg; }
}

@media (prefers-reduced-motion: reduce) {
  :is(.card-wrapper, .engaged-enemy-thumb, .action-announcer__art-wrap):has(> .playback-fx--blunt) {
    animation: none;
  }
}
</style>
