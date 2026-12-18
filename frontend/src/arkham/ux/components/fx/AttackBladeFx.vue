<script lang="ts" setup>
import { computed, useId } from 'vue'
import SplitTokens from '@/arkham/ux/components/fx/SplitTokens.vue'
import { makeSplits } from '@/arkham/ux/components/fx/splitTokens'
import { strikeGapMs } from '@/arkham/ux/components/fx/fxTiming'
import { bladeCut, cutHalf, cutShift, cutStroke } from '@/arkham/ux/components/fx/bladeCuts'

/* 공격 FX · 검 (slash), on the enemy card it hits, once per strike along that strike's cut
 * (bladeCuts): a gold-white blade arc sweeps in from where the cut starts (100 ms) and leaves a
 * cut line. A scene card cleaves itself (SceneEnemyFace); a printed card (no scene face) is cut
 * here from copies of its own image (`ghostImage`): the two sides part along the cut and close
 * (560 ms). After the last strike the damage tokens split near the centre. */
const props = defineProps<{ strikes: number; amount: number; showTokens: boolean; ghostImage: string | null; seed: number }>()

const gradId = `fx-blade-grad-${useId()}`
const gap = computed(() => strikeGapMs('blade', props.strikes))
const ghostStyle = computed(() => (props.ghostImage ? { backgroundImage: `url(${JSON.stringify(props.ghostImage)})` } : undefined))
// A strike's cut line lasts until the one after next starts: one earlier cut stays at most.
const cutMs = computed(() => (props.strikes > 1 ? Math.min(620, 2 * gap.value) : 620))
// A printed card is about 1.4 times as tall as wide; its copies part in its own width (cqw).
const swings = computed(() =>
  Array.from({ length: props.strikes }, (_, i) => {
    const cut = bladeCut(props.seed, i)
    const [sx, sy] = cutShift(cut, 100, 140, 5, 2)
    return {
      stroke: cutStroke(cut),
      a: cutHalf(cut, 1),
      b: cutHalf(cut, -1),
      style: { '--d': `${i * gap.value}ms`, '--cut-ms': `${cutMs.value}ms`, '--from-x': `${cut.from[0]}%`, '--from-y': `${cut.from[1]}%`, '--sx': `${sx}cqw`, '--sy': `${sy}cqw` },
    }
  }),
)
const tokens = computed(() =>
  props.showTokens ? makeSplits('damage', props.amount, false, 40 + (props.strikes - 1) * gap.value) : [],
)
</script>

<template>
  <div v-for="(sw, i) in swings" :key="i" class="playback-fx__strike" :style="sw.style">
    <div v-if="ghostStyle" class="playback-fx__shear playback-fx__shear--a" :style="[ghostStyle, { clipPath: sw.a }]" />
    <div v-if="ghostStyle" class="playback-fx__shear playback-fx__shear--b" :style="[ghostStyle, { clipPath: sw.b }]" />
    <svg class="playback-fx__svg playback-fx__cut" viewBox="0 0 100 100" preserveAspectRatio="none">
      <line v-bind="sw.stroke.line" />
    </svg>
    <div class="playback-fx__blade-arc">
      <svg class="playback-fx__svg" viewBox="0 0 100 100" preserveAspectRatio="none">
        <defs>
          <linearGradient :id="`${gradId}-${i}`" v-bind="sw.stroke.gradient">
            <stop offset="0" stop-color="#fffaf0" />
            <stop offset="0.45" stop-color="#ffe09a" />
            <stop offset="1" stop-color="#e0412d" stop-opacity="0" />
          </linearGradient>
        </defs>
        <path :fill="`url(#${gradId}-${i})`" :d="sw.stroke.outer" />
        <path fill="#fff" opacity="0.95" :d="sw.stroke.core" />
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
  animation: fx-shear-a 560ms calc(45ms + var(--d, 0ms)) cubic-bezier(0.2, 0.9, 0.3, 1) both;
}

.playback-fx__shear--b {
  animation: fx-shear-b 560ms calc(45ms + var(--d, 0ms)) cubic-bezier(0.2, 0.9, 0.3, 1) both;
}

.playback-fx__blade-arc {
  position: absolute;
  inset: 0;
  clip-path: circle(0% at var(--from-x) var(--from-y));
  filter: drop-shadow(0 0 4px #ffd27a) drop-shadow(0 0 14px #ff9a3c);
  animation:
    fx-slash-wipe 100ms calc(0ms + var(--d, 0ms)) cubic-bezier(0.1, 0.9, 0.2, 1) forwards,
    fx-fade 220ms calc(90ms + var(--d, 0ms)) ease-out forwards;
}

.playback-fx__cut {
  opacity: 0;
  animation: fx-cutline var(--cut-ms, 620ms) calc(40ms + var(--d, 0ms)) ease-out both;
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
  16% { translate: var(--sx) var(--sy); }
  55% { translate: calc(var(--sx) * 0.6) calc(var(--sy) * 0.6); }
  88% { opacity: 1; translate: 0 0; }
  100% { opacity: 0; translate: 0 0; }
}

@keyframes fx-shear-b {
  0% { opacity: 1; translate: 0 0; }
  16% { translate: calc(var(--sx) * -1) calc(var(--sy) * -1); }
  55% { translate: calc(var(--sx) * -0.6) calc(var(--sy) * -0.6); }
  88% { opacity: 1; translate: 0 0; }
  100% { opacity: 0; translate: 0 0; }
}

@keyframes fx-cutline {
  0% { opacity: 0; }
  5% { opacity: 1; }
  45% { opacity: 0.85; }
  100% { opacity: 0; }
}

/* The arc sweeps in from where the cut starts. */
@keyframes fx-slash-wipe {
  0% { clip-path: circle(0% at var(--from-x) var(--from-y)); }
  100% { clip-path: circle(160% at var(--from-x) var(--from-y)); }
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
