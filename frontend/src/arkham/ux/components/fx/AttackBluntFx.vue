<script lang="ts" setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import PunchRing from '@/arkham/ux/components/fx/PunchRing.vue'
import SplitTokens from '@/arkham/ux/components/fx/SplitTokens.vue'
import { makeSplits } from '@/arkham/ux/components/fx/splitTokens'
import { strikeGapMs } from '@/arkham/ux/components/fx/fxTiming'
import { playPunches, punchAt } from '@/arkham/ux/components/fx/punch'

/* 공격 FX · 타격 (a blow), on the enemy card it hits, once per strike (fx/punch, the chosen
 * mockup A): the card itself squashes where it is struck, holds, is knocked along the blow and
 * wobbles home, and a shockwave ring spreads from the spot past its edge. The ring is drawn here;
 * the card moves itself: a scene card in SceneEnemyFace (its diamonds stay, its plates follow),
 * the defeat's art in EnemyDefeatArt, a printed card (an <img> beside this layer) here. After the
 * last strike the damage tokens split near the centre. */
const props = defineProps<{ strikes: number; amount: number; showTokens: boolean; seed: number }>()

const gap = computed(() => strikeGapMs('blunt', props.strikes))
const rings = computed(() => Array.from({ length: props.strikes }, (_, i) => ({ at: punchAt(props.seed, i).at, delay: `${i * gap.value}ms` })))
const tokens = computed(() =>
  props.showTokens ? makeSplits('damage', props.amount, false, (props.strikes - 1) * gap.value) : [],
)

const layer = ref<HTMLElement | null>(null)
let running: Animation[] = []
onMounted(() => {
  const host = layer.value?.closest('.playback-fx')?.parentElement
  if (!host || host.querySelector(':scope > .scene-face')) return
  const imgs = [...host.querySelectorAll(':scope > img')]
  if (imgs.length) running = playPunches({ box: imgs[0], body: imgs }, props.seed, props.strikes, 0, gap.value)
})
onBeforeUnmount(() => running.forEach((a) => a.cancel()))
</script>

<template>
  <span ref="layer" class="playback-fx__strikes">
    <!-- one ring a strike (.playback-fx__strike, as every attack FX marks its strikes) -->
    <PunchRing v-for="(r, i) in rings" :key="i" class="playback-fx__strike" :at="r.at" :delay="r.delay" />
  </span>
  <SplitTokens :tokens="tokens" />
</template>

<style scoped>
.playback-fx__strikes {
  position: absolute;
  inset: 0;
}
</style>
