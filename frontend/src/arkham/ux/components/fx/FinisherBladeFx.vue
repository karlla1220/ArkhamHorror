<script lang="ts" setup>
import { computed, onMounted, ref } from 'vue'
import { bladeCut, cutHalf, cutNeedle, cutShift } from '@/arkham/ux/components/fx/bladeCuts'

/* 피니셔 · 검 (enemy defeat finisher), inside EnemyDefeatArt's body: the last strike's cut, a
 * random way like every strike before it (bladeCuts, seeded by the attack: `seed`, and this is
 * strike `strike`). The blade's line along it, larger than a hit's and slow to go (the last
 * swing lingers): a needle thick in the middle, pointed at each end, exactly on the cut, so the
 * picture parts where the blade went; the picture flashes once (the impact frame). Then the two
 * halves part far along the cut, hang a beat so the cut reads, and fall away into the dark,
 * losing their colour: unlike a hit, they never close. An invisible sizer keeps the card's bounds; the strikes before this one cleave
 * the same two halves and close (EnemyDefeatArt). Starts at EnemyDefeatArt's --defeat-at. Its
 * style is unscoped (every name is enemy-defeat-art__* / ed-*) because it also moves
 * EnemyDefeatArt's body and image. */
const props = defineProps<{ src: string; alt: string; seed?: number; strike?: number }>()
const cut = computed(() => bladeCut(props.seed ?? 0, props.strike ?? 0))
// The art's size in px: the needle's widths are px, whatever the art's size.
const svg = ref<SVGSVGElement | null>(null)
const size = ref<{ w: number; h: number } | null>(null)
onMounted(() => {
  const r = svg.value?.getBoundingClientRect()
  if (r && r.width > 0 && r.height > 0) size.value = { w: r.width, h: r.height }
})
const needle = computed(() => {
  const box = size.value
  if (!box) return null
  const { w, h } = box
  // About twice a hit's on a face-off's art (7 px a side on a PC's), never thinner than a hit's.
  const g = Math.min(7, Math.max(3.2, w * 0.0085))
  return {
    viewBox: `0 0 ${w} ${h}`,
    glow: cutNeedle(cut.value, w, h, { width: g }),
    core: cutNeedle(cut.value, w, h, { width: g * 0.37, taper: 1.2 }),
    hairs:
      cutNeedle(cut.value, w, h, { width: g * 0.14, off: g * 1.7, from: 0.15, to: 0.85 }) +
      cutNeedle(cut.value, w, h, { width: g * 0.12, off: -g * 1.45, from: 0.22, to: 0.92 }),
  }
})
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
    <span class="enemy-defeat-art__tone enemy-defeat-art__tone--grey" aria-hidden="true"><img :src="src" alt="" class="enemy-defeat-art__img" draggable="false" /></span>
    <span class="enemy-defeat-art__tone enemy-defeat-art__tone--impact" aria-hidden="true"><img :src="src" alt="" class="enemy-defeat-art__img" draggable="false" /></span>
  </div>
  <div class="enemy-defeat-art__half enemy-defeat-art__half--bot" :style="parting.b">
    <img :src="src" alt="" aria-hidden="true" class="enemy-defeat-art__img" draggable="false" />
    <span class="enemy-defeat-art__tone enemy-defeat-art__tone--grey" aria-hidden="true"><img :src="src" alt="" class="enemy-defeat-art__img" draggable="false" /></span>
    <span class="enemy-defeat-art__tone enemy-defeat-art__tone--impact" aria-hidden="true"><img :src="src" alt="" class="enemy-defeat-art__img" draggable="false" /></span>
  </div>
  <div v-if="$slots.default" class="enemy-defeat-art__slot enemy-defeat-art__slot--clear">
    <slot />
  </div>
  <span class="enemy-defeat-art__blade-flash" :style="flashStyle" aria-hidden="true" />
  <svg ref="svg" class="enemy-defeat-art__blade-svg" :viewBox="needle?.viewBox" preserveAspectRatio="none" aria-hidden="true" :style="{ '--from-x': `${cut.from[0]}%`, '--from-y': `${cut.from[1]}%` }">
    <template v-if="needle">
      <g class="enemy-defeat-art__blade-needle">
        <path class="enemy-defeat-art__blade-glow" :d="needle.glow" />
        <path class="enemy-defeat-art__blade-core" :d="needle.core" />
      </g>
      <path class="enemy-defeat-art__blade-hairs" :d="needle.hairs" />
    </template>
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
  /* The last swing goes slowly. Faded whole, on the svg: faded inside it, its glow is painted again
     every frame. (The hairlines are gone before it starts to go.) */
  animation: ed-blade-linger 1600ms var(--defeat-at) linear forwards;
}

.enemy-defeat-art__blade-needle,
.enemy-defeat-art__blade-hairs {
  clip-path: circle(0% at var(--from-x) var(--from-y));
}

/* The last swing: sweeps in from where the cut starts, holds bright. */
.enemy-defeat-art__blade-needle {
  animation: ed-blade-sweep 120ms var(--defeat-at) cubic-bezier(0.1, 0.9, 0.2, 1) forwards;
}

.enemy-defeat-art__blade-glow {
  fill: #ffd27a;
  opacity: 0.92;
  filter: drop-shadow(0 0 4px #ff9a3c) drop-shadow(0 0 12px rgba(255, 154, 60, 0.55));
}

.enemy-defeat-art__blade-core {
  fill: #fff;
}

.enemy-defeat-art__blade-hairs {
  fill: #fff6dc;
  animation:
    ed-blade-sweep 90ms var(--defeat-at) cubic-bezier(0.1, 0.9, 0.2, 1) forwards,
    ed-fade-out 360ms calc(var(--defeat-at) + 60ms) ease-out forwards;
}

@keyframes ed-blade-sweep {
  from { clip-path: circle(0% at var(--from-x) var(--from-y)); }
  to { clip-path: circle(170% at var(--from-x) var(--from-y)); }
}

@keyframes ed-blade-linger {
  0%, 30% { opacity: 1; }
  100% { opacity: 0; }
}

@keyframes ed-blade-impact {
  0% { opacity: 0; }
  15% { opacity: 1; }
  45% { opacity: 0.2; }
  100% { opacity: 0; }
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

/* The impact frame: the art flashes once as the last blade lands; then it goes grey. */
.enemy-defeat-art__half .enemy-defeat-art__tone--impact {
  animation: ed-blade-impact 220ms calc(var(--defeat-at) + 20ms) linear;
}

.enemy-defeat-art__half .enemy-defeat-art__tone--impact > .enemy-defeat-art__img {
  filter: brightness(2.6) contrast(1.6) saturate(0);
}

.enemy-defeat-art__half .enemy-defeat-art__tone--grey {
  animation: ed-fade-in 460ms calc(var(--defeat-at) + 140ms) ease-out forwards;
}

.enemy-defeat-art__half--top .enemy-defeat-art__tone--grey > .enemy-defeat-art__img {
  filter: grayscale(0.8) sepia(0.18) brightness(0.74) contrast(1.06);
}

.enemy-defeat-art__half--bot .enemy-defeat-art__tone--grey > .enemy-defeat-art__img {
  filter: grayscale(0.92) sepia(0.16) brightness(0.54) contrast(1.1);
}

@keyframes ed-flash-pop { 0% { opacity: 0; } 25% { opacity: 0.9; } 100% { opacity: 0; } }

@media (prefers-reduced-motion: reduce) {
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
