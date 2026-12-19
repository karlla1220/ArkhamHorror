<script lang="ts" setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { gunHole, HOLE_RADIUS, maskFor, RIM_PER_RADIUS } from '@/arkham/ux/components/fx/gunShots'

/* 피니셔 · 총기 (the chosen A, 관통, its death as B's), inside EnemyDefeatArt's body: the killing
 * shot goes through the art, a hole larger than the shots before it (theirs stay, AttackFirearmFx's,
 * in the slot); the art flares, loses its colour, holds a beat, then gives way: it sinks straight
 * down, folding a little forward, and is gone, its holes with it. (Thrown back is the blunt's.) The tracer,
 * spark and scraps are the face-off's AttackShotFx. Starts at EnemyDefeatArt's --defeat-at. Its
 * style is unscoped (every name is enemy-defeat-art__* / ed-*) because it also moves
 * EnemyDefeatArt's body and image. */
const props = withDefaults(defineProps<{ src: string; alt: string; seed?: number; strike?: number }>(), { seed: 0, strike: 0 })

const img = ref<HTMLImageElement | null>(null)
const at = computed(() => gunHole(props.seed, props.strike, 'art'))
const rimStyle = computed(() => ({ left: `${at.value[0]}%`, top: `${at.value[1]}%`, width: `${HOLE_RADIUS.final * RIM_PER_RADIUS * 100}%` }))

let timer: ReturnType<typeof setTimeout> | null = null
let holed: Animation[] = []
// The hole is the art's mask, with every shot's: made at --defeat-at, after the shots before it
// made theirs, so it is the one that holds.
onMounted(() => {
  const el = img.value
  if (!el || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
  const delay = parseFloat(getComputedStyle(el).getPropertyValue('--defeat-at')) || 0
  timer = setTimeout(() => {
    const box = el.getBoundingClientRect()
    if (box.width === 0) return
    const holes = Array.from({ length: props.strike + 1 }, (_, i) => ({
      at: gunHole(props.seed, i, 'art'),
      radius: i === props.strike ? HOLE_RADIUS.final : HOLE_RADIUS.art,
    }))
    const mask = maskFor(el, box, holes)
    // Through its tones too.
    holed = [...el.parentElement!.querySelectorAll('.enemy-defeat-art__img')].map((i) => i.animate([mask, mask], { duration: 1, fill: 'forwards' }))
  }, delay)
})
onBeforeUnmount(() => {
  if (timer !== null) clearTimeout(timer)
  holed.forEach((a) => a.cancel())
})
</script>

<template>
  <img ref="img" :src="src" :alt="alt" class="enemy-defeat-art__img" draggable="false" />
  <span class="enemy-defeat-art__tone enemy-defeat-art__tone--grey" aria-hidden="true"><img :src="src" alt="" class="enemy-defeat-art__img" draggable="false" /></span>
  <span class="enemy-defeat-art__tone enemy-defeat-art__tone--lit" aria-hidden="true"><img :src="src" alt="" class="enemy-defeat-art__img" draggable="false" /></span>
  <div v-if="$slots.default" class="enemy-defeat-art__slot">
    <slot />
  </div>
  <span class="enemy-defeat-art__gun-rim" :style="rimStyle" aria-hidden="true">
    <svg viewBox="-50 -50 100 100">
      <path d="M0 -22 L4 -44 M16 -14 L38 -30 M22 6 L46 14 M8 20 L14 44 M-14 18 L-34 36 M-22 -4 L-46 -10 M-12 -18 L-26 -40" />
    </svg>
  </span>
</template>

<style>
/* The body is what falls: the art, the earlier holes' rims in the slot and this one's, from its
   foot. `forwards`, not `both`: before the shot nothing is lit or moved. */
.enemy-defeat-art--firearm .enemy-defeat-art__body {
  transform-origin: 50% 100%;
  animation: ed-gun-collapse 1400ms calc(var(--defeat-at) + 120ms) linear forwards;
}

/* The hit's flare, then its colour goes. */
.enemy-defeat-art--firearm .enemy-defeat-art__tone--lit {
  animation: ed-gun-lit 620ms var(--defeat-at) linear forwards;
}

.enemy-defeat-art--firearm .enemy-defeat-art__tone--grey {
  animation: ed-gun-grey 620ms var(--defeat-at) linear forwards;
}

.enemy-defeat-art--firearm .enemy-defeat-art__tone--lit > .enemy-defeat-art__img {
  filter: brightness(1.5) contrast(1.15);
}

.enemy-defeat-art--firearm .enemy-defeat-art__tone--grey > .enemy-defeat-art__img {
  filter: grayscale(0.9) brightness(0.55);
}

/* The shots before are the gun's own push (AttackFirearmFx), not the shared pre-shot jolt. */
.enemy-defeat-art--firearm.enemy-defeat-art--pre {
  animation: none;
}

.enemy-defeat-art__gun-rim {
  position: absolute;
  aspect-ratio: 1;
  translate: -50% -50%;
  border-radius: 50%;
  z-index: 6;
  pointer-events: none;
  opacity: 0;
  background: radial-gradient(circle, transparent 0 24%, rgba(10, 5, 2, 0.95) 27%, rgba(70, 35, 12, 0.75) 36%, rgba(40, 20, 8, 0.35) 46%, transparent 58%);
  animation: ed-gun-rim 90ms var(--defeat-at) ease-out forwards;
}

.enemy-defeat-art__gun-rim svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
}

.enemy-defeat-art__gun-rim path {
  fill: none;
  stroke: rgba(12, 6, 3, 0.85);
  stroke-width: 2.2;
  stroke-linecap: round;
}

/* A beat still, a first give, then down out of its place, slow at first. */
@keyframes ed-gun-collapse {
  0%, 22% { translate: 0 0; rotate: 0deg; scale: 1; opacity: 1; }
  40% {
    translate: 0 3%;
    rotate: -2deg;
    scale: 1 0.97;
    opacity: 1;
    animation-timing-function: cubic-bezier(0.5, 0, 0.9, 0.6);
  }
  100% { translate: 0 55%; rotate: -5deg; scale: 1 0.9; opacity: 0; }
}

@keyframes ed-gun-lit {
  0%, 20% { opacity: 1; }
  100% { opacity: 0; }
}

@keyframes ed-gun-grey {
  0%, 20% { opacity: 0; }
  100% { opacity: 1; }
}

@keyframes ed-gun-rim {
  from { opacity: 0; scale: 1.4; }
  to { opacity: 1; scale: 1; }
}

@media (prefers-reduced-motion: reduce) {
  .enemy-defeat-art--firearm .enemy-defeat-art__body,
  .enemy-defeat-art__gun-rim {
    animation: none !important;
  }

  .enemy-defeat-art__gun-rim {
    opacity: 1;
  }
}
</style>
