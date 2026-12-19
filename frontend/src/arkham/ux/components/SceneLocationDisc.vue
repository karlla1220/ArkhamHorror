<script lang="ts" setup>
/* A place's live value as the map draws it: its shroud on a hand-inked disc, its clues on a clue
 * token (the empty disc when there are none). The location tile hangs them off its corners; the
 * enlarged card (CardBadges) lays them over the printed ones. Sizes are in the width of the
 * container it stands in (cqw); the caller places it. */
import { computed } from 'vue'
import { sceneDiscSvg } from '@/arkham/sceneDisc'
import { imgsrc } from '@/arkham/helpers'
import { figureInk } from '@/arkham/teutonicFigures'

const props = defineProps<{ kind: 'shroud' | 'clues'; value: number; seed: number }>()
const disc = computed(() => (props.kind === 'shroud' ? sceneDiscSvg(props.seed, true) : sceneDiscSvg(props.seed + 1, false)))
const clueEmblem = `url(${imgsrc('web/icons/clue-token.webp')})`
</script>

<template>
  <span class="scene-location-disc">
    <span v-if="kind === 'clues' && value > 0" class="scene-location-disc__token" :style="{ '--emblem': clueEmblem }" />
    <span v-else class="scene-location-disc__ink" v-html="disc" />
    <b :style="figureInk(value)">{{ value }}</b>
  </span>
</template>

<style scoped>
.scene-location-disc {
  position: absolute;
  display: grid;
  place-items: center;
  width: 19.5cqw;
  height: 19.5cqw;
  filter: drop-shadow(0 0.3cqw 0.9cqw rgba(0, 0, 0, 0.5));
}

.scene-location-disc__ink,
.scene-location-disc__ink :deep(svg) {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

/* The clue token: a green disc the size of the inked ones (r 47 of 100), an ink rim with a thin paper
   line inside it, and the clue emblem (the app's 2000px silhouette) in paper over it. */
.scene-location-disc__token {
  position: absolute;
  inset: 3%;
  border-radius: 50%;
  background: radial-gradient(circle at 38% 32%,
    color-mix(in oklch, var(--spooky-green) 85%, white),
    color-mix(in oklch, var(--spooky-green-dark) 80%, var(--spooky-green)) 75%);
  box-shadow:
    inset 0 0 0 0.8cqw var(--gothic-parchment-ink),
    inset 0 0 0 1.15cqw color-mix(in oklch, #efe7d6 55%, transparent);
}

.scene-location-disc__token::after {
  content: '';
  position: absolute;
  inset: 12%;
  background: #efe7d6;
  opacity: 0.9;
  mask: var(--emblem) center / contain no-repeat;
  /* the emblem's drawing sits left and low in its image: measured on screen, then nudged right by eye */
  translate: 3.8% -3%;
}

/* White with an ink outline, in the app's Teutonic face (the user's pick for location discs). */
.scene-location-disc b {
  /* centred on the disc's centre point, like the enemy fight/health/evade numbers */
  position: absolute;
  left: 50%;
  top: 50%;
  /* line-height 1 puts Teutonic's figures high in their box: 0.063em down (hhea 750/-250, and measured)
     centres the full-height ones; --ink-mid (teutonicFigures.ts) moves each number onto its own ink */
  transform: translate(-50%, calc(-50% + 0.063em + (var(--ink-mid, 313) - 313) * 0.001em));
  font: 400 calc(19.5cqw * 0.52) / 1 Teutonic, 'Times New Roman', serif;
  color: #fbf3e2;
  -webkit-text-stroke: 1.1cqw var(--gothic-parchment-ink);
  paint-order: stroke fill;
}
</style>
