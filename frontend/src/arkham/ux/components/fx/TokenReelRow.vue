<script lang="ts" setup>
/* Chaos tokens revealed outside a skill test, arriving by the test's slot reel: they start
 * together and stop left to right; `landed` once the last has. With reduced motion they are
 * simply there. */
import { nextTick, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { chaosTokenImage, type TokenFace } from '@/arkham/types/ChaosToken'
import type { BagFace } from '@/arkham/skillTestPlayback'
import { landReel, rollReel } from '@/arkham/ux/components/fx/tokenReel'

const props = defineProps<{ faces: readonly TokenFace[]; bag: readonly BagFace[]; again: boolean }>()
const emit = defineEmits<{ landed: [] }>()

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
const spinning = reactive(new Set<number>(reduce ? [] : props.faces.keys()))
const discs = ref<HTMLElement[]>([])
let live = true

onMounted(async () => {
  if (!reduce) {
    await Promise.all(
      discs.value.map(async (el) => {
        const order = Number(el.dataset.order)
        await rollReel(el, { face: props.faces[order], bag: props.bag, order, again: props.again, live: () => live })
        spinning.delete(order)
        await nextTick()
        if (live) await landReel(el)
      }),
    )
  }
  if (live) emit('landed')
})
onBeforeUnmount(() => (live = false))
</script>

<template>
  <div class="token-reels" :style="{ '--size': `${faces.length === 1 ? 168 : faces.length <= 3 ? 132 : 108}px`, '--row': Math.min(5, faces.length) }">
    <div v-for="(face, i) in faces" :key="i" ref="discs" class="token-reels__disc" :data-order="i">
      <img v-show="!spinning.has(i)" class="token-reels__token" :src="chaosTokenImage(face)" alt="" />
      <div v-if="spinning.has(i)" class="st-disc__reel"><div class="st-disc__strip" /></div>
      <div class="st-disc__ring" />
    </div>
  </div>
</template>

<style scoped>
/* Five to a row at most, sized to fit it on a phone. */
.token-reels {
  --gap: clamp(8px, 1.6vw, 20px);
  --d: min(var(--size), calc((88vw - var(--gap) * (var(--row) - 1)) / var(--row)));
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: var(--gap);
  max-width: calc(5 * var(--d) + 4 * var(--gap));
}
.token-reels__disc {
  position: relative;
  flex: none;
  width: var(--d);
  height: var(--d);
  border-radius: 50%;
}
.token-reels__token {
  display: block;
  width: 100%;
  height: 100%;
}
</style>
