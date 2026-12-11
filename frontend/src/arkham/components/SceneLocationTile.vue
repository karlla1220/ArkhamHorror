<script lang="ts" setup>
/* A location on the board as the top of its card, cut just above the printed shroud and clue discs
 * so they barely enter it. A revealed one gets hand-inked discs hanging off its bottom corners,
 * carrying the values of the game (the engine's shroud, the clue tokens there now) and covering what
 * is left of the printed ones; the unrevealed side prints no discs and gets none. The card's own
 * title, icon and location symbol stay as printed. Sizes are in tile widths (cqw). */
import { computed } from 'vue'
import { sceneDiscSvg } from '@/arkham/sceneDisc'

const props = defineProps<{
  /** The card image the board would show (already localized, the unrevealed side when unrevealed). */
  image: string
  unrevealed?: boolean
  /** Shroud as the engine uses it; null leaves the printed disc showing. */
  shroud: number | null
  /** Clue tokens on the location right now. */
  clues: number
  /** Stable per location, so each disc keeps its own hand-drawn wobble. */
  seed: number
  /** Extra attributes for the clue disc (the debug drag-off the clue pool had). */
  clueAttrs?: Record<string, unknown>
}>()

const shroudDisc = computed(() => sceneDiscSvg(props.seed, true))
const clueDisc = computed(() => sceneDiscSvg(props.seed + 1, false))
</script>

<template>
  <div class="scene-location">
    <div class="scene-location__face">
      <img class="scene-location__card" :src="image" alt="" draggable="false" />
    </div>
    <span v-if="!unrevealed && shroud !== null" class="scene-location__disc scene-location__disc--shroud">
      <span class="scene-location__ink" v-html="shroudDisc" />
      <b>{{ shroud }}</b>
    </span>
    <span v-if="!unrevealed" class="scene-location__disc scene-location__disc--clues" v-bind="clueAttrs">
      <span class="scene-location__ink" v-html="clueDisc" />
      <b>{{ clues }}</b>
    </span>
  </div>
</template>

<style scoped>
.scene-location {
  position: relative;
  container-type: inline-size;
  line-height: normal;
}

/* The card down to y 540 of 1050, above the printed discs. Card images come at two aspects
   (ko scans 750x1050, the others 423x600): 72.5cqw sits between the two cuts (72.0 / 73.0). */
.scene-location__face {
  overflow: hidden;
  height: 72.5cqw;
  border-radius: 3px;
}

.scene-location__card {
  display: block;
  width: 100%;
  height: auto;
}

/* Bench values: 19.5% wide, 2.5% past the side, 54% of it up over the tile. That covers the top of
   the printed discs (centres x 67 / 680, y ~559 of the card) that the cut lets in. */
.scene-location__disc {
  position: absolute;
  top: calc(100% - 19.5cqw * 0.54);
  left: -2.5cqw;
  display: grid;
  place-items: center;
  width: 19.5cqw;
  height: 19.5cqw;
  filter: drop-shadow(0 0.3cqw 0.9cqw rgba(0, 0, 0, 0.5));
}

.scene-location__disc--clues {
  left: auto;
  right: -2.5cqw;
}

.scene-location__ink,
.scene-location__ink :deep(svg) {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

/* Like the card's printed numbers: white with an ink outline, the HUD's heavy serif. */
.scene-location__disc b {
  position: relative;
  font: 800 calc(19.5cqw * 0.52) / 1 'Times New Roman', 'Noto Serif KR', serif;
  color: #fbf3e2;
  -webkit-text-stroke: 0.75cqw var(--gothic-parchment-ink);
  paint-order: stroke fill;
}
</style>
