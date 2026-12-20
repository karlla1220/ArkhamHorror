<script lang="ts" setup>
import { type Component, computed, onBeforeUnmount, onMounted, ref } from 'vue'
import type { AttackFx } from '@/arkham/interpreter/logPlayback'
import FinisherBladeFx from '@/arkham/ux/components/fx/FinisherBladeFx.vue'
import FinisherBluntFx from '@/arkham/ux/components/fx/FinisherBluntFx.vue'
import FinisherExplosionFx from '@/arkham/ux/components/fx/FinisherExplosionFx.vue'
import FinisherFirearmFx from '@/arkham/ux/components/fx/FinisherFirearmFx.vue'
import FinisherSpellFx from '@/arkham/ux/components/fx/FinisherSpellFx.vue'
import { playCleaves } from '@/arkham/ux/components/fx/cleave'
import { playPunches } from '@/arkham/ux/components/fx/punch'
import { GUN_AIM_MS, GUN_TRAVEL_MS, strikeGapMs } from '@/arkham/ux/components/fx/fxTiming'

/* Reusable defeated-enemy card art with a cause-specific restrained defeat finisher (no
 * rubber stamp on the card; the surrounding panel's heading carries the label). Each
 * finisher is its own file under fx/ (FinisherBladeFx, FinisherFirearmFx, FinisherSpellFx, FinisherExplosionFx,
 * FinisherBluntFx, the last also the neutral fallback).
 *
 * Reusable in ActionAnnouncer (standalone/effect defeat or N-1 + finisher) and in the
 * combined lethal face-off scene. Place optional pre-finisher PlaybackFx inside the default
 * slot; it renders over the live card and yields cleanly when the finisher fires at
 * `delayMs` (fxTiming's enemyDefeatTiming). Under `prefers-reduced-motion: reduce`, each
 * cause settles immediately to its final defeated silhouette with no motion. */
const props = withDefaults(
  defineProps<{
    /** Resolved enemy card image URL (e.g. thumbOf(image, 240) or full card art). */
    src: string
    /** Defeat cause from logPlayback's single AttackFx classifier. */
    cause: AttackFx
    /** Milliseconds from mount before the defeat finisher begins (default 160 ms breath). */
    delayMs?: number
    /** Accessible alt text (empty for decorative playback scenes). */
    alt?: string
    /** True when pre-finisher PlaybackFx strikes (N-1 > 0) are mounted in the default slot. */
    hasPreShots?: boolean
    /** A blade's strikes before the finisher, when they start (ms from mount), and what seeds
     *  their cuts (the attack's row): each cleaves the art and closes, the finisher is the next. */
    preShots?: number
    strikeAtMs?: number
    seed?: number
  }>(),
  {
    delayMs: 160,
    alt: '',
    hasPreShots: false,
    preShots: 0,
    strikeAtMs: 0,
    seed: 0,
  },
)

const body = ref<HTMLElement | null>(null)
let cleaves: Animation[] = []
const preShotsReady = ref(false)
let cleaveTimer: ReturnType<typeof setTimeout> | null = null
// A blade's strikes before the finisher cleave the finisher's own two halves and close, as the
// map's card does (fx/cleave), their arcs drawn by the PlaybackFx in the slot. Started at the
// first strike, when the art has its size.
// A blow's strikes (fx/punch) squash and knock the art itself the same way, its rings drawn by
// the PlaybackFx in the slot.
onMounted(() => {
  if (props.preShots <= 0 || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
  cleaveTimer = setTimeout(() => {
    preShotsReady.value = true
    if (props.cause === 'firearm') return
    const root = body.value
    if (root && props.cause === 'blunt') {
      cleaves = playPunches({ box: root, body: [root] }, props.seed, props.preShots, 0, strikeGapMs('blunt', props.preShots))
      return
    }
    const a = root?.querySelector('.enemy-defeat-art__half--top')
    const b = root?.querySelector('.enemy-defeat-art__half--bot')
    if (root && a && b) cleaves = playCleaves({ box: root, sideA: [a], sideB: [b] }, props.seed, props.preShots, 45, strikeGapMs('blade', props.preShots))
  }, Math.max(0, props.strikeAtMs))
})
onBeforeUnmount(() => {
  if (cleaveTimer !== null) clearTimeout(cleaveTimer)
  cleaves.forEach((c) => c.cancel())
})

const FINISHERS: Readonly<Record<AttackFx, Component>> = { blade: FinisherBladeFx, firearm: FinisherFirearmFx, spell: FinisherSpellFx, explosion: FinisherExplosionFx, blunt: FinisherBluntFx }
const rootStyle = computed(() => ({
  '--defeat-at': `${Math.max(0, props.delayMs)}ms`,
  // A gun's first shot lands after its aim and the tracer's flight (gunShots), from the strikes' start.
  '--pre-jolt-at': `${Math.max(0, props.strikeAtMs) + GUN_AIM_MS + GUN_TRAVEL_MS}ms`,
}))
</script>

<template>
  <div
    class="enemy-defeat-art"
    :class="[
      `enemy-defeat-art--${cause}`,
      // Only a gun's: a blade's and a blow's strikes move the art themselves (cleave, punch).
      { 'enemy-defeat-art--pre': hasPreShots && cause === 'firearm' },
    ]"
    :style="rootStyle"
  >
    <div ref="body" class="enemy-defeat-art__body">
      <component
        :is="FINISHERS[cause]"
        :src="src"
        :alt="alt"
        v-bind="
          cause === 'blade' || cause === 'blunt' || cause === 'firearm'
            ? { seed, strike: preShots }
            : cause === 'spell'
              ? { seed, delayMs }
              : {}
        "
      >
        <template v-if="$slots.default && preShotsReady" #default><slot /></template>
      </component>
    </div>
  </div>
</template>

<!-- Unscoped: the finishers under fx/ share these names and keyframes (ed-fade-in/out). -->
<style>
.enemy-defeat-art {
  position: relative;
  flex: none;
  border-radius: 7px;
  perspective: 520px;
}

/* Subtle jolt on the outer host as a gun's first pre-finisher shot lands (N-1 > 0), not before:
   a jolt off its shot reads as the picture shaking by itself.
   Uses `translate` so it never collides with `.enemy-defeat-art__body`'s transform. */
.enemy-defeat-art--pre {
  animation: ed-pre-jolt 360ms var(--pre-jolt-at, 240ms) linear;
}

.enemy-defeat-art__body {
  position: relative;
  width: 100%;
  height: 100%;
  border-radius: inherit;
  overflow: visible;
}

.enemy-defeat-art__img,
.enemy-defeat-art__sizer {
  display: block;
  width: var(--defeat-art-width, auto);
  height: var(--defeat-art-height, auto);
  max-width: var(--defeat-art-max-width, 380px);
  max-height: var(--defeat-art-max-height, 260px);
  /* A host may show the illustration alone, full-bleed (the face-off): cover, zoomed toward
     where the printed card draws its art (as .card-token-art does); the host clips. */
  object-fit: var(--defeat-art-fit, contain);
  object-position: var(--defeat-art-position, 50% 50%);
  scale: var(--defeat-art-zoom, 1);
  object-view-box: var(--defeat-art-view-box, none);
  transform-origin: var(--defeat-art-position, 50% 50%);
  border-radius: inherit;
}

/* The picture in another tone (lit, grey), laid over it: a copy that wears the filter once, its
   wrapper faded in and out. Never an animated `filter` on the picture: that is worked out again
   over the whole picture every frame, from the moment the animation is waiting to start, and on a
   slow GPU took the face-off to 35 fps. */
.enemy-defeat-art__tone {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  opacity: 0;
  pointer-events: none;
}

.enemy-defeat-art__tone > .enemy-defeat-art__img {
  width: 100%;
  height: 100%;
  max-width: none;
  max-height: none;
}

.enemy-defeat-art__slot {
  position: absolute;
  inset: 0;
  z-index: 5;
  border-radius: inherit;
  pointer-events: none;
}

/* Blade/spell/blunt clear pre-shot overlays as the finisher comes, gone by its first frame,
   so its slash or fracture is the only one on the card. */
.enemy-defeat-art__slot--clear {
  animation: ed-fade-out 140ms max(0ms, calc(var(--defeat-at) - 140ms)) ease-out forwards;
}

@keyframes ed-pre-jolt {
  0%, 100% { translate: 0 0; }
  20% { translate: -3px 1px; }
  40% { translate: 3px -1px; }
  60% { translate: -2px 1px; }
  80% { translate: 2px 0; }
}

@keyframes ed-fade-in { from { opacity: 0; } to { opacity: 1; } }

@keyframes ed-fade-out { from { opacity: 1; } to { opacity: 0; } }

/* Reduced motion: settle immediately into each cause's defeated silhouette with no flashes
   (each finisher file settles its own parts). */
@media (prefers-reduced-motion: reduce) {
  .enemy-defeat-art--pre,
  .enemy-defeat-art__body,
  .enemy-defeat-art__img,
  .enemy-defeat-art__slot--clear {
    animation: none !important;
  }

  .enemy-defeat-art__tone {
    animation: none !important;
  }

  .enemy-defeat-art__tone--grey {
    opacity: 1;
  }

  .enemy-defeat-art__slot--clear {
    display: none;
  }
}
</style>
