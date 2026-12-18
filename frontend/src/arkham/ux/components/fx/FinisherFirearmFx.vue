<script lang="ts" setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { gunHole, HOLE_RADIUS, maskFor, RIM_PER_RADIUS } from '@/arkham/ux/components/fx/gunShots'

/* 피니셔 · 총기 (the chosen A, 관통), inside EnemyDefeatArt's body: the killing shot goes through
 * the art, a hole larger than the shots before it (theirs stay, AttackFirearmFx's, in the slot);
 * the art holds lit for a beat, then is thrown back along the shot (--gun-dx/--gun-dy, the
 * face-off's line; right without one) into the dark, its holes with it, never back. The tracer,
 * spark and scraps are the face-off's AttackShotFx. Starts at EnemyDefeatArt's --defeat-at. Its
 * style is unscoped (every name is enemy-defeat-art__* / ed-*) because it also moves
 * EnemyDefeatArt's body and image. */
const props = withDefaults(defineProps<{ src: string; alt: string; seed?: number; strike?: number }>(), { seed: 0, strike: 0 })

const img = ref<HTMLImageElement | null>(null)
const at = computed(() => gunHole(props.seed, props.strike, 'art'))
const rimStyle = computed(() => ({ left: `${at.value[0]}%`, top: `${at.value[1]}%`, width: `${HOLE_RADIUS.final * 2 * RIM_PER_RADIUS * 100}%` }))

let timer: ReturnType<typeof setTimeout> | null = null
let hole: Animation | null = null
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
    hole = el.animate([mask, mask], { duration: 1, fill: 'forwards' })
  }, delay)
})
onBeforeUnmount(() => {
  if (timer !== null) clearTimeout(timer)
  hole?.cancel()
})
</script>

<template>
  <img ref="img" :src="src" :alt="alt" class="enemy-defeat-art__img" draggable="false" />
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
/* The body is what is thrown: the art, the earlier holes' rims in the slot and this one's.
   `forwards`, not `both`: before the shot nothing is lit or moved. */
.enemy-defeat-art--firearm .enemy-defeat-art__body {
  animation: ed-gun-throw 1500ms var(--defeat-at) linear forwards;
}

.enemy-defeat-art--firearm .enemy-defeat-art__img {
  animation: ed-gun-tone 1500ms var(--defeat-at) linear forwards;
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

/* Held a beat where it was hit, then gone back along the shot: slow at first, falling away. */
@keyframes ed-gun-throw {
  0%, 8% { translate: 0 0; scale: 1; rotate: 0deg; opacity: 1; }
  20% {
    translate: calc(var(--gun-dx, 1) * 4%) calc(var(--gun-dy, 0) * 4%);
    scale: 0.97;
    rotate: 0deg;
    opacity: 1;
    animation-timing-function: cubic-bezier(0.4, 0, 0.9, 0.5);
  }
  100% {
    translate: calc(var(--gun-dx, 1) * 30%) calc(var(--gun-dy, 0) * 30% + 6%);
    scale: 0.62;
    rotate: calc(var(--gun-dx, 1) * 8deg);
    opacity: 0;
  }
}

@keyframes ed-gun-tone {
  0%, 8% { filter: brightness(1.6) contrast(1.2); }
  20% { filter: grayscale(0.5) brightness(0.85); }
  100% { filter: grayscale(1) brightness(0.35); }
}

@keyframes ed-gun-rim {
  from { opacity: 0; scale: 1.4; }
  to { opacity: 1; scale: 1; }
}

@media (prefers-reduced-motion: reduce) {
  .enemy-defeat-art--firearm .enemy-defeat-art__body,
  .enemy-defeat-art--firearm .enemy-defeat-art__img,
  .enemy-defeat-art__gun-rim {
    animation: none !important;
  }

  .enemy-defeat-art__gun-rim {
    opacity: 1;
  }

  .enemy-defeat-art--firearm .enemy-defeat-art__img {
    filter: grayscale(1) brightness(0.5);
  }
}
</style>
