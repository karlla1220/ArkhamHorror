<script lang="ts" setup>
/* The damage and horror of an enemy's attack as two parchment discs at the bottom corners of its
 * scene card (values from the tuning bench: disc, ink stamp, white number with an ink outline).
 * It lays itself over the box it is put in (absolute, inset 0) and ignores the pointer, so the card
 * under it keeps its clicks and its hover overlay. The parent sizes it: --disc (default 14.5% of the
 * card width, the focus card), --disc-inset from the sides (default 3%) and --disc-bottom (default the
 * same); negative values hang the discs off the corners, as the location tile's do. */
import { useI18n } from 'vue-i18n'
import { imgsrc } from '@/arkham/helpers'
import { figureInk } from '@/arkham/teutonicFigures'

defineProps<{
  /** The in-play enemy's healthDamage / sanityDamage from the game state; 0 or absent draws no disc. */
  damage?: number | null
  horror?: number | null
  /** The scenario acting on you through this enemy: the --threat ring breathes on the discs. */
  threat?: boolean
}>()

const { t } = useI18n()
const stamps = {
  '--stamp-damage': `url(${imgsrc('web/icons/health-icon.webp')})`,
  '--stamp-horror': `url(${imgsrc('web/icons/horror-icon.webp')})`,
}
</script>

<template>
  <span class="scene-discs" :class="{ 'scene-discs--threat': threat }" :style="stamps">
    <span
      v-if="(damage ?? 0) > 0"
      class="scene-discs__disc scene-discs__disc--damage"
      :aria-label="`${t('hud.damage.addDamage')} ${damage}`"
    ><span class="scene-discs__stamp" aria-hidden="true" /><b :style="figureInk(damage)">{{ damage }}</b></span>
    <span
      v-if="(horror ?? 0) > 0"
      class="scene-discs__disc scene-discs__disc--horror"
      :aria-label="`${t('hud.damage.addHorror')} ${horror}`"
    ><span class="scene-discs__stamp" aria-hidden="true" /><b :style="figureInk(horror)">{{ horror }}</b></span>
  </span>
</template>

<style scoped>
/* Lengths inside a disc are shares of the disc (--u is 1% of it), so a disc reads the same at any size. */
.scene-discs {
  --disc: 14.5cqw;
  --disc-inset: 3cqw;
  --u: calc(var(--disc) / 100);
  --paper:
    radial-gradient(circle at 32% 26%, rgba(255, 236, 190, 0.35) 0%, rgba(255, 226, 170, 0) 60%),
    url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='120' height='120'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='4' seed='14' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0.3  0 0 0 0 0.2  0 0 0 0 0.1  0 0 0 0.6 -0.24'/></filter><rect width='100%25' height='100%25' filter='url(%23n)'/></svg>"),
    url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='200' height='200'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.03' numOctaves='4' seed='3' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0.42  0 0 0 0 0.25  0 0 0 0 0.08  0 0 0 1 -0.6'/></filter><rect width='100%25' height='100%25' filter='url(%23n)'/></svg>"),
    radial-gradient(circle at 40% 35%, #d8b987 0%, #bc9861 100%);
  --ink: var(--gothic-parchment-ink);
  position: absolute;
  inset: 0;
  container-type: inline-size;
  pointer-events: none;
}

.scene-discs__disc {
  --kind: color-mix(in oklch, var(--health) 72%, var(--ink));
  position: absolute;
  bottom: var(--disc-bottom, var(--disc-inset));
  left: var(--disc-inset);
  display: grid;
  place-items: center;
  width: var(--disc);
  height: var(--disc);
  border-radius: 50%;
  background: var(--paper);
  box-shadow:
    inset 0 0 0 calc(var(--u) * 2.76) color-mix(in srgb, var(--kind) 45%, var(--ink)),
    inset 0 0 0 calc(var(--u) * 5.17) rgba(255, 240, 210, 0.21),
    inset calc(var(--u) * 1.24) calc(var(--u) * 1.66) calc(var(--u) * 2.9) rgba(255, 246, 222, 0.17),
    inset calc(var(--u) * -1.66) calc(var(--u) * -2.07) calc(var(--u) * 3.72) rgba(70, 36, 8, 0.17),
    0 calc(var(--u) * 2.07) calc(var(--u) * 5.52) rgba(0, 0, 0, 0.53);
}

.scene-discs__disc--horror {
  --kind: color-mix(in oklch, var(--sanity) 62%, var(--ink));
  left: auto;
  right: var(--disc-inset);
}

/* The kind's icon as an ink stamp under the number. A span, not an <i>: base.css turns every <i> in a
   <button> (the engaged token is one) into display: contents, which drew no stamp. */
.scene-discs__stamp {
  grid-area: 1 / 1;
  width: 78%;
  height: 78%;
  background: var(--kind);
  opacity: 0.82;
  mask: var(--stamp-damage) center / contain no-repeat;
}

.scene-discs__disc--horror .scene-discs__stamp {
  mask-image: var(--stamp-horror);
}

/* White with an ink outline, in Teutonic like the location discs (the user's pick, for legibility). */
.scene-discs__disc b {
  /* centred on the disc's centre point, like the fight/health/evade numbers (SceneEnemyStats.vue);
     positioned, so it paints over the stamp (a stacking context from its opacity and mask) */
  position: absolute;
  left: 50%;
  top: 50%;
  /* line-height 1 puts Teutonic's figures high in their box: 0.063em down (hhea 750/-250, and measured)
     centres the full-height ones; --ink-mid (teutonicFigures.ts) moves each number onto its own ink */
  transform: translate(-50%, calc(-50% + 0.063em + (var(--ink-mid, 313) - 313) * 0.001em));
  font: 400 calc(var(--disc) * 0.53) / 1 Teutonic, 'Times New Roman', serif;
  color: #fbf3e2;
  -webkit-text-stroke: calc(var(--u) * 10.3) var(--ink);
  paint-order: stroke fill;
}

/* The app's threat language (tokens.css --threat, the reveal's red-into-black halo): a dark-red
 * ring, a low ember, darkness seeping out, one slow breath. No bounce: ominous, not loud. */
.scene-discs__disc::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.6s;
}

.scene-discs--threat .scene-discs__disc::after {
  opacity: 1;
  animation: scene-discs-breathe 3.6s ease-in-out infinite;
  box-shadow:
    inset 0 0 0 calc(var(--u) * 3.1) var(--threat),
    inset 0 0 calc(var(--u) * 16.6) color-mix(in oklch, var(--threat) 38%, transparent),
    0 0 0 calc(var(--u) * 3.1) color-mix(in oklch, var(--threat) 55%, black),
    0 0 calc(var(--u) * 19.7) calc(var(--u) * 5.2) color-mix(in oklch, var(--threat) 60%, transparent),
    0 0 calc(var(--u) * 52.4) calc(var(--u) * 19.7) rgba(0, 0, 0, 0.52);
}

@keyframes scene-discs-breathe {
  50% { opacity: 0.55; }
}

@media (prefers-reduced-motion: reduce) {
  .scene-discs--threat .scene-discs__disc::after { animation: none; }
  .scene-discs__disc::after { transition: none; }
}
</style>
