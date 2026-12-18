<script lang="ts" setup>
import { computed, useId } from 'vue'
import SplitTokens from '@/arkham/ux/components/fx/SplitTokens.vue'
import { makeSplits } from '@/arkham/ux/components/fx/splitTokens'
import { strikeGapMs } from '@/arkham/ux/components/fx/fxTiming'

/* 공격 FX · 검 (slash), on the enemy card it hits, once per strike: a gold-white blade arc
 * wipes in (100 ms) and leaves a cut line; the card itself opens along the cut and closes
 * again (560 ms). After the last strike the damage tokens split near the centre.
 * The card is cut, not a copy of it: the board draws an enemy its own way (the scene card's
 * crop and diamonds), and a printed image laid over it split as a different picture. */
const props = defineProps<{ strikes: number; amount: number; showTokens: boolean }>()

const gradId = `fx-blade-grad-${useId()}`
const gap = computed(() => strikeGapMs('blade', props.strikes))
const tokens = computed(() =>
  props.showTokens ? makeSplits('damage', props.amount, false, 40 + (props.strikes - 1) * gap.value) : [],
)
</script>

<template>
  <div v-for="i in strikes" :key="i" class="playback-fx__strike" :style="{ '--d': `${(i - 1) * gap}ms` }">
    <svg class="playback-fx__svg playback-fx__cut" viewBox="0 0 100 100" preserveAspectRatio="none">
      <line x1="104" y1="-4" x2="-4" y2="104" />
    </svg>
    <div class="playback-fx__blade-arc">
      <svg class="playback-fx__svg" viewBox="0 0 100 100" preserveAspectRatio="none">
        <defs>
          <linearGradient :id="`${gradId}-${i}`" x1="1" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#fffaf0" />
            <stop offset="0.45" stop-color="#ffe09a" />
            <stop offset="1" stop-color="#e0412d" stop-opacity="0" />
          </linearGradient>
        </defs>
        <path :fill="`url(#${gradId}-${i})`" d="M104,-4 Q42,30 -4,104 Q48,42 104,-4 Z" />
        <path fill="#fff" opacity="0.95" d="M103,-3 Q45,33 -2,102 Q47,38 103,-3 Z" />
      </svg>
    </div>
  </div>
  <SplitTokens :tokens="tokens" />
</template>

<style scoped>
.playback-fx__strike {
  position: absolute;
  inset: 0;
}

.playback-fx__blade-arc {
  position: absolute;
  inset: 0;
  clip-path: polygon(100% 0, 100% 0, 100% 0, 100% 0);
  filter: drop-shadow(0 0 4px #ffd27a) drop-shadow(0 0 14px #ff9a3c);
  animation:
    fx-slash-wipe 100ms calc(0ms + var(--d, 0ms)) cubic-bezier(0.1, 0.9, 0.2, 1) forwards,
    fx-fade 220ms calc(90ms + var(--d, 0ms)) ease-out forwards;
}

.playback-fx__cut {
  opacity: 0;
  animation: fx-cutline 620ms calc(40ms + var(--d, 0ms)) ease-out both;
}

.playback-fx__cut line {
  stroke: #fffaf0;
  stroke-width: 2;
  vector-effect: non-scaling-stroke;
  filter: drop-shadow(0 0 3px #ffd27a) drop-shadow(0 0 8px var(--damage-token-ink));
}

.playback-fx__svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
}

@keyframes fx-fade {
  to { opacity: 0; }
}

@keyframes fx-cutline {
  0% { opacity: 0; }
  5% { opacity: 1; }
  45% { opacity: 0.85; }
  100% { opacity: 0; }
}

@keyframes fx-slash-wipe {
  0% { clip-path: polygon(100% -10%, 110% -10%, 110% 10%, 100% 10%); }
  100% { clip-path: polygon(-20% -20%, 120% -20%, 120% 120%, -20% 120%); }
}

@media (prefers-reduced-motion: reduce) {
  .playback-fx__blade-arc,
  .playback-fx__cut { display: none; }
}
</style>


<style>
/* The card it hits opens along the cut and closes: the box holding the FX layer, whichever
 * component draws it, masks its own content (not the FX layer) with a slit on the cut's line.
 * "to bottom right" puts the gradient's middle through the top-right and bottom-left corners
 * at any card shape, where the cut line runs. The slit's width is a registered property so it
 * animates.
 * The hosts named, not a bare `:has()`: a subject-less :has makes every element a :has subject,
 * so any DOM change anywhere re-checks it up to <html> (seen as style recalcs in a trace). */
@property --playback-fx-slit {
  syntax: '<percentage>';
  inherits: false;
  initial-value: 0%;
}

:is(.card-wrapper, .engaged-enemy-thumb, .action-announcer__art-wrap):has(> .playback-fx--blade) > :not(.playback-fx) {
  mask-image: linear-gradient(
    to bottom right,
    #000 calc(50% - var(--playback-fx-slit)),
    transparent calc(50% - var(--playback-fx-slit)),
    transparent calc(50% + var(--playback-fx-slit)),
    #000 calc(50% + var(--playback-fx-slit))
  );
  animation: playback-fx-slit 560ms 45ms cubic-bezier(0.2, 0.9, 0.3, 1) both;
}

@keyframes playback-fx-slit {
  0% { --playback-fx-slit: 0%; }
  16% { --playback-fx-slit: 2.4%; }
  55% { --playback-fx-slit: 1.4%; }
  88%, 100% { --playback-fx-slit: 0%; }
}

@media (prefers-reduced-motion: reduce) {
  :is(.card-wrapper, .engaged-enemy-thumb, .action-announcer__art-wrap):has(> .playback-fx--blade) > :not(.playback-fx) {
    animation: none;
    mask-image: none;
  }
}
</style>
