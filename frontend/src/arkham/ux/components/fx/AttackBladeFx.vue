<script lang="ts" setup>
import { computed, onMounted, ref } from 'vue'
import SplitTokens from '@/arkham/ux/components/fx/SplitTokens.vue'
import { makeSplits } from '@/arkham/ux/components/fx/splitTokens'
import { strikeGapMs } from '@/arkham/ux/components/fx/fxTiming'
import { bladeCut, cutHalf, cutNeedle, cutShift } from '@/arkham/ux/components/fx/bladeCuts'

/* 공격 FX · 검 (slash), on the enemy card it hits, once per strike along that strike's cut
 * (bladeCuts): the blade's line sweeps in from where the cut starts, a needle thick in the
 * middle and coming to a point at each end (a white core in a warm glow), with two hairlines
 * beside it that go first; the struck picture flashes once as it lands (the impact frame,
 * fx/cleave). A scene card cleaves itself (SceneEnemyFace); a printed card (no scene face) is cut
 * here from copies of its own image (`ghostImage`): the two sides part along the cut and close
 * (560 ms). After the last strike the damage tokens split near the centre. */
const props = defineProps<{ strikes: number; amount: number; showTokens: boolean; ghostImage: string | null; seed: number }>()

const gap = computed(() => strikeGapMs('blade', props.strikes))
const ghostStyle = computed(() => (props.ghostImage ? { backgroundImage: `url(${JSON.stringify(props.ghostImage)})` } : undefined))
// The card's size in px: the needle's widths are px whatever the card (% of a big card fattens it).
const probe = ref<HTMLElement | null>(null)
const size = ref<{ w: number; h: number } | null>(null)
onMounted(() => {
  const r = probe.value?.getBoundingClientRect()
  if (r && r.width > 0 && r.height > 0) size.value = { w: r.width, h: r.height }
})
// A printed card is about 1.4 times as tall as wide; its copies part in its own width (cqw).
const swings = computed(() =>
  Array.from({ length: props.strikes }, (_, i) => {
    const cut = bladeCut(props.seed, i)
    const [sx, sy] = cutShift(cut, 100, 140, 5, 2)
    const box = size.value
    return {
      a: cutHalf(cut, 1),
      b: cutHalf(cut, -1),
      needle: box && {
        viewBox: `0 0 ${box.w} ${box.h}`,
        glow: cutNeedle(cut, box.w, box.h, { width: 3.2 }),
        core: cutNeedle(cut, box.w, box.h, { width: 1.3, taper: 1.2 }),
        hairs:
          cutNeedle(cut, box.w, box.h, { width: 0.5, off: 5.5, from: 0.18, to: 0.82 }) +
          cutNeedle(cut, box.w, box.h, { width: 0.4, off: -4.7, from: 0.25, to: 0.9 }),
      },
      style: { '--d': `${i * gap.value}ms`, '--from-x': `${cut.from[0]}%`, '--from-y': `${cut.from[1]}%`, '--sx': `${sx}cqw`, '--sy': `${sy}cqw` },
    }
  }),
)
const tokens = computed(() =>
  props.showTokens ? makeSplits('damage', props.amount, false, 40 + (props.strikes - 1) * gap.value) : [],
)
</script>

<template>
  <span ref="probe" class="playback-fx__probe" aria-hidden="true" />
  <div v-for="(sw, i) in swings" :key="i" class="playback-fx__strike" :style="sw.style">
    <div v-if="ghostStyle" class="playback-fx__shear playback-fx__shear--a" :style="[ghostStyle, { clipPath: sw.a }]" />
    <div v-if="ghostStyle" class="playback-fx__shear playback-fx__shear--b" :style="[ghostStyle, { clipPath: sw.b }]" />
    <template v-if="sw.needle">
      <svg class="playback-fx__svg playback-fx__needle" :viewBox="sw.needle.viewBox" preserveAspectRatio="none">
        <path class="playback-fx__needle-glow" :d="sw.needle.glow" />
        <path class="playback-fx__needle-core" :d="sw.needle.core" />
      </svg>
      <svg class="playback-fx__svg playback-fx__hairs" :viewBox="sw.needle.viewBox" preserveAspectRatio="none">
        <path :d="sw.needle.hairs" />
      </svg>
    </template>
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
  /* and flash as the blade lands, the impact frame (a scene card's flash is in fx/cleave) */
  animation:
    fx-shear-a 560ms calc(45ms + var(--d, 0ms)) cubic-bezier(0.2, 0.9, 0.3, 1) both,
    fx-impact 180ms calc(20ms + var(--d, 0ms)) linear;
}

.playback-fx__shear--b {
  animation:
    fx-shear-b 560ms calc(45ms + var(--d, 0ms)) cubic-bezier(0.2, 0.9, 0.3, 1) both,
    fx-impact 180ms calc(20ms + var(--d, 0ms)) linear;
}

.playback-fx__probe {
  position: absolute;
  inset: 0;
  visibility: hidden;
}

/* The needle sweeps in from where the cut starts, holds, then fades. */
.playback-fx__needle {
  clip-path: circle(0% at var(--from-x) var(--from-y));
  animation:
    fx-slash-wipe 90ms var(--d, 0ms) cubic-bezier(0.1, 0.9, 0.2, 1) forwards,
    fx-needle-fade 520ms var(--d, 0ms) linear forwards;
}

.playback-fx__needle-glow {
  fill: #ffd27a;
  opacity: 0.9;
  filter: drop-shadow(0 0 3px #ff9a3c);
}

.playback-fx__needle-core {
  fill: #fff;
}

/* The hairlines beside it: quicker in, gone first. */
.playback-fx__hairs {
  clip-path: circle(0% at var(--from-x) var(--from-y));
  animation:
    fx-slash-wipe 70ms var(--d, 0ms) cubic-bezier(0.1, 0.9, 0.2, 1) forwards,
    fx-fade 220ms calc(30ms + var(--d, 0ms)) ease-out forwards;
}

.playback-fx__hairs path {
  fill: #fff6dc;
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

@keyframes fx-needle-fade {
  0%, 35% { opacity: 1; }
  100% { opacity: 0; }
}

@keyframes fx-impact {
  0% { filter: none; }
  15% { filter: brightness(2.6) contrast(1.6) saturate(0); }
  40% { filter: brightness(1.25); }
  100% { filter: none; }
}

/* The arc sweeps in from where the cut starts. */
@keyframes fx-slash-wipe {
  0% { clip-path: circle(0% at var(--from-x) var(--from-y)); }
  100% { clip-path: circle(160% at var(--from-x) var(--from-y)); }
}

@media (prefers-reduced-motion: reduce) {
  .playback-fx__shear,
  .playback-fx__needle,
  .playback-fx__hairs { display: none; }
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
