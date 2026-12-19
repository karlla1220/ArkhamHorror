<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { GRIP_MS, playGrip } from '@/arkham/ux/components/fx/testGrip'

/* A failed test: the tentacles of the automatic-failure token close on the revealed tokens
 * (testGrip.ts). Placed straight inside the duel's row, whose `.st-disc` tokens they hold. */
const props = defineProps<{ playing: boolean }>()
const canvas = ref<HTMLCanvasElement | null>(null)
let stop = () => {}

onMounted(() => {
  const el = canvas.value
  const row = el?.parentElement
  if (!el || !row) return
  const still = !props.playing || window.matchMedia('(prefers-reduced-motion: reduce)').matches
  stop = playGrip(el, row, still)
  if (still) return
  // the tokens give a little as the grip closes
  for (const d of row.querySelectorAll('.st-disc')) {
    d.animate(
      [
        { transform: 'none' },
        { transform: 'scale(.94) rotate(-3deg)', offset: 0.3 },
        { transform: 'scale(1.01) rotate(1deg)', offset: 0.65 },
        { transform: 'none' },
      ],
      { duration: 380, delay: GRIP_MS, easing: 'ease-out' },
    )
  }
})
onBeforeUnmount(() => stop())
</script>

<template>
  <canvas ref="canvas" class="grip" aria-hidden="true" />
</template>

<style scoped>
/* Over the tokens (their rims are held), under the numbers; a little taller than the row. */
.grip {
  position: absolute;
  top: -14px;
  left: 0;
  width: 100%;
  height: calc(100% + 28px);
  z-index: 2;
  pointer-events: none;
}
</style>
