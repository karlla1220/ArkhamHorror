<script lang="ts" setup>
import { computed, useId } from 'vue'
import SplitTokens from '@/arkham/ux/components/fx/SplitTokens.vue'
import { makeSplits } from '@/arkham/ux/components/fx/splitTokens'
import { strikeGapMs } from '@/arkham/ux/components/fx/fxTiming'

/* 공격 FX · 검 (slash), on the enemy card it hits, once per strike: a gold-white blade arc
 * wipes in (100 ms), leaves a cut line, shears the art along the cut and rejoins (560 ms).
 * After the last strike the damage tokens split near the centre. */
const props = defineProps<{ strikes: number; amount: number; showTokens: boolean; ghostImage: string | null }>()

const gradId = `fx-blade-grad-${useId()}`
const gap = computed(() => strikeGapMs('blade', props.strikes))
const ghostStyle = computed(() => (props.ghostImage ? { backgroundImage: `url(${JSON.stringify(props.ghostImage)})` } : undefined))
const tokens = computed(() =>
  props.showTokens ? makeSplits('damage', props.amount, false, 40 + (props.strikes - 1) * gap.value) : [],
)
</script>

<template>
  <div v-for="i in strikes" :key="i" class="playback-fx__strike" :style="{ '--d': `${(i - 1) * gap}ms` }">
    <div v-if="ghostStyle" class="playback-fx__shear playback-fx__shear--a" :style="ghostStyle" />
    <div v-if="ghostStyle" class="playback-fx__shear playback-fx__shear--b" :style="ghostStyle" />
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

.playback-fx__shear {
  position: absolute;
  inset: 0;
  background-size: cover;
  background-position: center;
  opacity: 0;
}

.playback-fx__shear--a {
  clip-path: polygon(0 0, 100% 0, 0 100%);
  animation: fx-shear-a 560ms calc(45ms + var(--d, 0ms)) cubic-bezier(0.2, 0.9, 0.3, 1) both;
}

.playback-fx__shear--b {
  clip-path: polygon(100% 0, 100% 100%, 0 100%);
  animation: fx-shear-b 560ms calc(45ms + var(--d, 0ms)) cubic-bezier(0.2, 0.9, 0.3, 1) both;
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

@keyframes fx-shear-a {
  0% { opacity: 1; translate: 0 0; }
  16% { translate: -3.2cqw 3.2cqw; }
  55% { translate: -2cqw 2cqw; }
  88% { opacity: 1; translate: 0 0; }
  100% { opacity: 0; translate: 0 0; }
}

@keyframes fx-shear-b {
  0% { opacity: 1; translate: 0 0; }
  16% { translate: 3.2cqw -3.2cqw; }
  55% { translate: 2cqw -2cqw; }
  88% { opacity: 1; translate: 0 0; }
  100% { opacity: 0; translate: 0 0; }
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
  .playback-fx__shear,
  .playback-fx__blade-arc,
  .playback-fx__cut { display: none; }
}
</style>


<style>
/* The card being struck moves with it: the box holding the FX layer, whichever component
 * draws it. `translate` and `scale`, not `transform`, so an exhausted card keeps its rotation.
 * The hosts named, not a bare `:has()`: a subject-less :has makes every element a :has subject,
 * so any DOM change anywhere re-checks it up to <html> (seen as style recalcs in a trace). */
:is(.card-wrapper, .engaged-enemy-thumb, .action-announcer__art-wrap):has(> .playback-fx--has-shear) > img {
  animation: playback-fx-cut-dim 600ms 0ms linear;
}

@keyframes playback-fx-cut-dim {
  0% { filter: none; }
  6%, 80% { filter: brightness(0.14); }
  92%, 100% { filter: none; }
}

@media (prefers-reduced-motion: reduce) {
  :is(.card-wrapper, .engaged-enemy-thumb, .action-announcer__art-wrap):has(> .playback-fx--has-shear) > img {
    animation: none;
  }
}
</style>
