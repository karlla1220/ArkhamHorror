<script lang="ts" setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { TENTACLE_HIT_MS, playTentacles } from '@/arkham/ux/components/fx/tentacles'
import { playMindHit } from '@/arkham/ux/components/fx/mindHit'

/* 피니셔 · 주술 (enemy defeat finisher), inside EnemyDefeatArt's body: the tentacles' grip (A′,
 * fx/tentacles 'gripKill'), from EnemyDefeatArt's --defeat-at. They creep in from past the
 * picture's edges, grip it (the mind hit: two indigo ghosts, a shudder) and crush it: only the
 * enemy's picture is squeezed away -- the tentacles keep their size and their roots stay past the
 * edge, else they would read as paper cut-outs (the user, 2026-12-18) -- then they sink back out.
 * Its style is unscoped (every name is enemy-defeat-art__* / ed-*) because it also moves
 * EnemyDefeatArt's image. */
const props = withDefaults(defineProps<{ src: string; alt: string; seed?: number; delayMs?: number }>(), { seed: 0, delayMs: 0 })

const img = ref<HTMLImageElement | null>(null)
const canvas = ref<HTMLCanvasElement | null>(null)
let stop = () => {}
let running: Animation[] = []
onMounted(() => {
  if (!canvas.value || !img.value) return
  stop = playTentacles(canvas.value, 'gripKill', props.seed, props.delayMs)
  running = playMindHit(img.value, [...img.value.parentElement!.querySelectorAll('.enemy-defeat-art__img')], props.delayMs + TENTACLE_HIT_MS.gripKill)
})
onBeforeUnmount(() => {
  stop()
  running.forEach((a) => a.cancel())
})
</script>

<template>
  <img ref="img" :src="src" :alt="alt" class="enemy-defeat-art__img" draggable="false" />
  <span class="enemy-defeat-art__tone enemy-defeat-art__tone--grey" aria-hidden="true"><img :src="src" alt="" class="enemy-defeat-art__img" draggable="false" /></span>
  <div v-if="$slots.default" class="enemy-defeat-art__slot enemy-defeat-art__slot--clear">
    <slot />
  </div>
  <span class="enemy-defeat-art__spell" aria-hidden="true">
    <span class="enemy-defeat-art__spell-veil" />
    <canvas ref="canvas" class="enemy-defeat-art__spell-canvas" />
  </span>
</template>

<style>
/* only the picture is crushed, from the grip (0.6 s in) */
.enemy-defeat-art--spell .enemy-defeat-art__img {
  animation: ed-spell-crush 2000ms calc(var(--defeat-at) + 600ms) ease-in forwards;
}

.enemy-defeat-art--spell .enemy-defeat-art__tone--grey {
  animation: ed-spell-dark 2000ms calc(var(--defeat-at) + 600ms) ease-in forwards;
}

.enemy-defeat-art--spell .enemy-defeat-art__tone--grey > .enemy-defeat-art__img {
  filter: grayscale(0.8) brightness(0.3);
}

/* the tentacles' layer: the picture's box, which cuts them, so their roots stay past its edge */
.enemy-defeat-art__spell {
  position: absolute;
  inset: 0;
  z-index: 6;
  overflow: hidden;
  border-radius: inherit;
  pointer-events: none;
}

.enemy-defeat-art__spell-veil {
  position: absolute;
  inset: 0;
  background: rgba(12, 8, 22, 1);
  opacity: 0;
  animation: ed-spell-veil 2700ms var(--defeat-at) linear forwards;
}

.enemy-defeat-art__spell-canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

@keyframes ed-spell-crush {
  /* times the host's zoom (--defeat-art-zoom), which the picture's own scale carries */
  0% { scale: var(--defeat-art-zoom, 1); }
  10% { scale: calc(var(--defeat-art-zoom, 1) * 0.95) calc(var(--defeat-art-zoom, 1) * 0.98); }
  35% { scale: calc(var(--defeat-art-zoom, 1) * 0.9) calc(var(--defeat-art-zoom, 1) * 0.96); }
  75% { scale: calc(var(--defeat-art-zoom, 1) * 0.6) calc(var(--defeat-art-zoom, 1) * 0.9); }
  100% { scale: calc(var(--defeat-art-zoom, 1) * 0.35) calc(var(--defeat-art-zoom, 1) * 0.85); opacity: 0; }
}

@keyframes ed-spell-dark {
  0%, 10% { opacity: 0; }
  35% { opacity: 0.5; }
  75%, 100% { opacity: 1; }
}

@keyframes ed-spell-veil {
  0% { opacity: 0; }
  20% { opacity: 0.5; }
  100% { opacity: 0.7; }
}

@media (prefers-reduced-motion: reduce) {
  .enemy-defeat-art--spell .enemy-defeat-art__img {
    animation: none !important;
  }

  .enemy-defeat-art__spell {
    display: none;
  }
}
</style>
