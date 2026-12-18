<script lang="ts" setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import SplitTokens from '@/arkham/ux/components/fx/SplitTokens.vue'
import { makeSplits } from '@/arkham/ux/components/fx/splitTokens'
import { TENTACLE_END_MS, TENTACLE_HIT_MS, playTentacles, spellHitMotion } from '@/arkham/ux/components/fx/tentacles'
import { playMindHit, playSqueeze } from '@/arkham/ux/components/fx/mindHit'

/* 공격 FX · 주술, on the enemy card it hits: one big spell whatever the damage (fxTiming's
 * strikesFor). Thorned tentacles rise inside the card (fx/tentacles, cut by this layer's box): at 1
 * damage they lash once (A), at 2 or more they creep in, grip and squeeze it (A′). As they land, the
 * card takes the mind hit (fx/mindHit: its picture as two indigo ghosts, a shudder) and the damage
 * tokens split.
 *
 * A scene card (no `ghostImage`) draws its tentacles and its own reaction in SceneEnemyFace, under
 * its diamonds, which never move; here a printed card's are drawn: the tentacles in this layer, the
 * ghosts from a copy of its image, the shudder and squeeze on its <img>. */
const props = defineProps<{ strikes: number; amount: number; showTokens: boolean; ghostImage: string | null; seed: number }>()

const motion = computed(() => spellHitMotion(props.amount))
const hitMs = computed(() => TENTACLE_HIT_MS[motion.value])
const canvas = ref<HTMLCanvasElement | null>(null)
const picture = ref<HTMLElement | null>(null)
const ghostStyle = computed(() => (props.ghostImage ? { backgroundImage: `url(${JSON.stringify(props.ghostImage)})` } : undefined))
const tokens = computed(() => (props.showTokens ? makeSplits('damage', props.amount, false, hitMs.value - 185) : []))

let stop = () => {}
let running: Animation[] = []
onMounted(() => {
  if (props.strikes <= 0 || !canvas.value || !picture.value) return
  stop = playTentacles(canvas.value, motion.value, props.seed)
  const img = picture.value.closest('.playback-fx')?.parentElement?.querySelector(':scope > img')
  const moving = img ? [img] : []
  running = [...playMindHit(picture.value, moving, hitMs.value), ...(motion.value === 'grip' ? playSqueeze(moving, hitMs.value) : [])]
})
onBeforeUnmount(() => {
  stop()
  running.forEach((a) => a.cancel())
})
</script>

<template>
  <template v-if="ghostStyle && strikes > 0">
    <!-- the picture the ghosts are copied from (fx/mindHit), never shown itself -->
    <div ref="picture" class="playback-fx__spell-picture" :style="ghostStyle" />
    <span class="playback-fx__spell-veil" :style="{ '--spell-ms': `${TENTACLE_END_MS[motion]}ms` }" />
    <canvas ref="canvas" class="playback-fx__spell-canvas" />
  </template>
  <SplitTokens :tokens="tokens" />
</template>

<style scoped>
.playback-fx__spell-picture {
  position: absolute;
  inset: 0;
  background-size: cover;
  background-position: center;
  visibility: hidden;
}

/* the card dims under the tentacles while they are up */
.playback-fx__spell-veil {
  position: absolute;
  inset: 0;
  background: rgba(12, 8, 22, 1);
  opacity: 0;
  animation: fx-spell-veil var(--spell-ms) ease-out both;
}

.playback-fx__spell-canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

@keyframes fx-spell-veil {
  0% { opacity: 0; }
  20%, 80% { opacity: 0.5; }
  100% { opacity: 0; }
}

@media (prefers-reduced-motion: reduce) {
  .playback-fx__spell-veil,
  .playback-fx__spell-canvas { display: none; }
}
</style>
