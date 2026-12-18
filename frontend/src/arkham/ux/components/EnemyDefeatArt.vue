<script lang="ts" setup>
import { computed } from 'vue'
import type { AttackFx } from '@/arkham/interpreter/logPlayback'
import FinisherBladeFx from '@/arkham/ux/components/fx/FinisherBladeFx.vue'
import FinisherBluntFx from '@/arkham/ux/components/fx/FinisherBluntFx.vue'
import FinisherFirearmFx from '@/arkham/ux/components/fx/FinisherFirearmFx.vue'
import FinisherSpellFx from '@/arkham/ux/components/fx/FinisherSpellFx.vue'

/* Reusable defeated-enemy card art with a cause-specific restrained defeat finisher (no
 * rubber stamp on the card; the surrounding panel's heading carries the label). Each
 * finisher is its own file under fx/ (FinisherBladeFx, FinisherFirearmFx, FinisherSpellFx,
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
  }>(),
  {
    delayMs: 160,
    alt: '',
    hasPreShots: false,
  },
)

const FINISHERS = { blade: FinisherBladeFx, firearm: FinisherFirearmFx, spell: FinisherSpellFx, blunt: FinisherBluntFx }
const rootStyle = computed(() => ({
  '--defeat-at': `${Math.max(0, props.delayMs)}ms`,
}))
</script>

<template>
  <div
    class="enemy-defeat-art"
    :class="[
      `enemy-defeat-art--${cause}`,
      { 'enemy-defeat-art--pre': hasPreShots },
    ]"
    :style="rootStyle"
  >
    <div class="enemy-defeat-art__body">
      <component :is="FINISHERS[cause] ?? FinisherBluntFx" :src="src" :alt="alt">
        <template v-if="$slots.default" #default><slot /></template>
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

/* Subtle jolt on the outer host when pre-finisher PlaybackFx strikes land (N-1 > 0).
   Uses `translate` so it never collides with `.enemy-defeat-art__body`'s transform. */
.enemy-defeat-art--pre {
  animation: ed-pre-jolt 360ms 240ms linear;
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

  .enemy-defeat-art__slot--clear {
    display: none;
  }
}
</style>
