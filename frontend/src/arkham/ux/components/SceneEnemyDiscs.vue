<script lang="ts" setup>
/* The damage and horror of an enemy's attack as their two tokens at the bottom corners of its
 * scene card (tokens.css --horror-token-*: the damage token fills the disc's height, the horror
 * token keeps its scale), a white Arkham number on a soft disc of the token's ink on each.
 * It lays itself over the box it is put in (absolute, inset 0) and ignores the pointer, so the card
 * under it keeps its clicks and its hover overlay. The parent sizes it: --disc (default 14.5% of the
 * card width, the focus card), --disc-inset from the sides (default 3%) and --disc-bottom (default the
 * same); negative values hang the discs off the corners, as the location tile's do. */
import { useI18n } from 'vue-i18n'
import { imgsrc } from '@/arkham/helpers'

defineProps<{
  /** The in-play enemy's healthDamage / sanityDamage from the game state; 0 or absent draws no disc. */
  damage?: number | null
  horror?: number | null
  /** The scenario acting on you through this enemy: the --threat ring breathes on the discs. */
  threat?: boolean
}>()

const { t } = useI18n()
const stamps = {
  '--token-damage': `url(${imgsrc('tokens/damage-token.png')})`,
  '--token-horror': `url(${imgsrc('tokens/horror-token.png')})`,
}
</script>

<template>
  <span class="scene-discs" :class="{ 'scene-discs--threat': threat }" :style="stamps">
    <span
      v-if="(damage ?? 0) > 0"
      class="scene-discs__disc scene-discs__disc--damage" data-plate="damage"
      :aria-label="`${t('hud.damage.addDamage')} ${damage}`"
    ><b>{{ damage }}</b></span>
    <span
      v-if="(horror ?? 0) > 0"
      class="scene-discs__disc scene-discs__disc--horror" data-plate="horror"
      :aria-label="`${t('hud.damage.addHorror')} ${horror}`"
    ><b>{{ horror }}</b></span>
  </span>
</template>

<style scoped>
/* Lengths inside a disc are shares of the disc (--u is 1% of it), so a disc reads the same at any size. */
.scene-discs {
  --disc: 14.5cqw;
  --disc-inset: 3cqw;
  --u: calc(var(--disc) / 100);
  --ink: var(--gothic-parchment-ink);
  position: absolute;
  inset: 0;
  container-type: inline-size;
  pointer-events: none;
}

.scene-discs__disc {
  --plate: var(--damage-token-ink);
  position: absolute;
  bottom: var(--disc-bottom, var(--disc-inset));
  left: var(--disc-inset);
  isolation: isolate;
  width: var(--disc);
  height: var(--disc);
  background: var(--token-damage) center / auto 100% no-repeat;
  filter: drop-shadow(0 calc(var(--u) * 2.07) calc(var(--u) * 4) rgba(0, 0, 0, 0.6));
}

.scene-discs__disc--horror {
  --plate: var(--horror-token-ink);
  left: auto;
  right: var(--disc-inset);
  background-image: var(--token-horror);
  background-size: auto calc(100% * var(--horror-token-height));
}

/* A soft disc of the token's ink under the number, on the disc's centre point like the number. */
.scene-discs__disc::before {
  content: '';
  position: absolute;
  left: 50%;
  top: 50%;
  width: calc(var(--disc) * 0.54);
  aspect-ratio: 1;
  transform: translate(-50%, -50%);
  border-radius: 50%;
  background: radial-gradient(closest-side, var(--plate) 70%, transparent);
}

/* White Arkham with an ink outline, centred on the disc's centre point as the parchment discs were
 * (SceneEnemyStats.vue): line-height 1 puts Arkham's figures high in their box. hhea 750/-250 sets
 * the baseline 0.75em down and every figure's ink runs -76..626 (measured in Chromium, all ten
 * alike), so its middle sits 0.025em above the box middle: 0.025em down centres it. */
.scene-discs__disc b {
  position: absolute;
  left: 50%;
  top: 50%;
  transform: translate(-50%, calc(-50% + 0.025em));
  font: 400 calc(var(--disc) * 0.46) / 1 Arkham, Georgia, serif;
  color: #fbf3e2;
  -webkit-text-stroke: calc(var(--u) * 6) var(--ink);
  paint-order: stroke fill;
}

/* The app's threat language (tokens.css --threat): a dark-red ring that follows the token's own
 * outline (a copy of the token under it, its drop-shadows the ring), one slow breath. */
.scene-discs__disc::after {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -1;
  background: inherit;
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.6s;
}

.scene-discs--threat .scene-discs__disc::after {
  opacity: 1;
  animation: scene-discs-breathe 3.6s ease-in-out infinite;
  filter:
    drop-shadow(0 0 max(1px, calc(var(--u) * 3)) var(--threat))
    drop-shadow(0 0 max(1px, calc(var(--u) * 3)) var(--threat))
    drop-shadow(0 0 max(4px, calc(var(--u) * 14)) color-mix(in oklch, var(--threat) 80%, transparent));
}

@keyframes scene-discs-breathe {
  50% { opacity: 0.55; }
}

@media (prefers-reduced-motion: reduce) {
  .scene-discs--threat .scene-discs__disc::after { animation: none; }
  .scene-discs__disc::after { transition: none; }
}
</style>
