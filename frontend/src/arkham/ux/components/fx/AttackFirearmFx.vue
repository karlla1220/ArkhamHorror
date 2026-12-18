<script lang="ts" setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useAttackCutin } from '@/arkham/composables/useAttackCutin'
import { type GunPicture, gunHole, gunImpactsMs, HOLE_RADIUS, maskFor, RIM_PER_RADIUS } from '@/arkham/ux/components/fx/gunShots'

/* 공격 FX · 총기 (the chosen A, 관통), on the picture it hits: each shot goes through it. The
 * picture itself gets a hole (its mask: the board shows through) with a scorched, torn rim, flares
 * for a beat (hit-stop) and is pushed back along the shot and settles. The tracer, the spark and
 * the scraps out the back are the shot's line (AttackShotFx), drawn by the host that knows the
 * shooter. Holes and timing: gunShots.
 *
 * What is the picture: a scene card's art and frame (SceneEnemyFace; its discs and token rail ride
 * along, its diamonds stay put: the health is read there), a printed card or a panel's image (the
 * host's own <img>), or a defeat's art (EnemyDefeatArt, whose finisher makes the last hole). The
 * holes stay while the row plays and close with it (the animations are cancelled on unmount). */
const props = defineProps<{ strikes: number; seed: number }>()

const layer = ref<HTMLElement | null>(null)
const rims = ref<{ left: string; top: string; width: string; animationDelay: string }[]>([])
let running: Animation[] = []

const PICTURES = ':scope > img, :scope img.enemy-defeat-art__img, :scope > .scene-face > .scene-face__art, :scope > .scene-face > .scene-face__frame:not(.scene-face__half-b)'
const PLATES = ':scope > .scene-face [data-plate], :scope > .scene-face > .scene-face__tokens'

onMounted(() => {
  const own = layer.value
  if (!own || props.strikes <= 0 || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
  const fx = own.parentElement!
  const host = fx.closest('.enemy-defeat-art__body') ?? fx.parentElement
  if (!host) return
  const pictures = [...host.querySelectorAll<HTMLElement>(PICTURES)]
  // The holes are placed in the picture's box: the scene card's frame (the art sits under it).
  const refEl = host.querySelector(':scope > .scene-face > .scene-face__frame') ?? pictures[0]
  if (!refEl) return
  const ref = refEl.getBoundingClientRect()
  if (ref.width === 0) return
  const picture: GunPicture = host.matches('.enemy-defeat-art__body') ? 'art' : 'card'
  const radius = HOLE_RADIUS[picture]
  const movers = [...pictures, ...host.querySelectorAll<HTMLElement>(PLATES), own]
  // Pushed along the shot: the cut-in's line from the shooter (a face-off's runs left to right).
  const cut = useAttackCutin().active.value
  const len = Math.hypot(cut?.lungeX ?? 1, cut?.lungeY ?? 0) || 1
  const dir = [(cut?.lungeX ?? 1) / len, (cut?.lungeY ?? 0) / len]
  const kick = Math.min(10, Math.max(4, ref.width * 0.04))

  const layerBox = own.getBoundingClientRect()
  const scale = layerBox.width / (own.offsetWidth || layerBox.width || 1)
  const holes = gunImpactsMs(props.strikes).map((ms, i) => ({ ms, at: gunHole(props.seed, i, picture) }))
  rims.value = holes.map(({ ms, at }) => ({
    left: `${(ref.left + (ref.width * at[0]) / 100 - layerBox.left) / scale}px`,
    top: `${(ref.top + (ref.height * at[1]) / 100 - layerBox.top) / scale}px`,
    width: `${(ref.width * radius * 2 * RIM_PER_RADIUS) / scale}px`,
    animationDelay: `${ms}ms`,
  }))

  holes.forEach(({ ms }, i) => {
    const through = holes.slice(0, i + 1).map((h) => ({ at: h.at, radius }))
    for (const el of pictures) {
      const mask = maskFor(el, ref, through)
      // Held from this shot on (a later shot's mask, made later, wins); nothing before it.
      running.push(el.animate([mask, mask], { duration: 1, delay: ms, fill: 'forwards' }))
      running.push(el.animate([{ filter: 'brightness(1.5) contrast(1.15)' }, { filter: 'brightness(1.5) contrast(1.15)', offset: 0.6 }, { filter: 'none' }], { duration: 140, delay: ms }))
    }
    for (const el of movers)
      running.push(el.animate([{ translate: '0 0' }, { translate: `${dir[0] * kick}px ${dir[1] * kick}px`, offset: 0.25 }, { translate: '0 0' }], { duration: 200, delay: ms + 40, easing: 'ease-out', composite: 'add' }))
  })
})

onBeforeUnmount(() => running.forEach((a) => a.cancel()))
</script>

<template>
  <span ref="layer" class="playback-fx__gun">
    <span v-for="(r, i) in rims" :key="i" class="playback-fx__rim" :style="r">
      <svg viewBox="-50 -50 100 100" aria-hidden="true">
        <path d="M0 -22 L4 -44 M16 -14 L38 -30 M22 6 L46 14 M8 20 L14 44 M-14 18 L-34 36 M-22 -4 L-46 -10 M-12 -18 L-26 -40" />
      </svg>
    </span>
  </span>
</template>

<style scoped>
.playback-fx__gun {
  position: absolute;
  inset: 0;
}

/* The scorch round a hole and the tears out of it; the hole itself is the picture's mask. Hidden
   until its shot (forwards, not both: nothing waits on the picture). */
.playback-fx__rim {
  position: absolute;
  aspect-ratio: 1;
  translate: -50% -50%;
  border-radius: 50%;
  opacity: 0;
  background: radial-gradient(circle, transparent 0 24%, rgba(10, 5, 2, 0.95) 27%, rgba(70, 35, 12, 0.75) 36%, rgba(40, 20, 8, 0.35) 46%, transparent 58%);
  animation: fx-rim 90ms ease-out forwards;
}

.playback-fx__rim svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
}

.playback-fx__rim path {
  fill: none;
  stroke: rgba(12, 6, 3, 0.85);
  stroke-width: 2.2;
  stroke-linecap: round;
}

@keyframes fx-rim {
  from { opacity: 0; scale: 1.4; }
  to { opacity: 1; scale: 1; }
}
</style>
