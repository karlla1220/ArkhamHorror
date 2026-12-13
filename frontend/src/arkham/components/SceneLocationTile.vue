<script lang="ts" setup>
/* A location on the board as the top of its card, cut just above its type label, so the location
 * symbol shows whole. A revealed one gets hand-inked discs hanging off its bottom corners,
 * carrying the values of the game (the engine's shroud, the clue tokens there now) and covering what
 * is left of the printed ones; the unrevealed side prints no discs and gets none. Clues there show
 * as a clue token, the empty disc only when there are none (the user's pick): the token is drawn,
 * not the 57px raster, so it stays sharp at any zoom. The card's own
 * title, icon and location symbol stay as printed. Sizes are in tile widths (cqw). */
import { computed, ref } from 'vue'
import { sceneDiscSvg } from '@/arkham/sceneDisc'
import { imgsrc } from '@/arkham/helpers'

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

// height / width of the card image: ko scans are 750x1050, the others 423x600, and the cut is a
// share of the card's height, so it follows the image actually loaded
const aspect = ref(1050 / 750)
function onLoad(e: Event) {
  const img = e.target as HTMLImageElement
  if (img.naturalWidth) aspect.value = img.naturalHeight / img.naturalWidth
}

const shroudDisc = computed(() => sceneDiscSvg(props.seed, true))
const clueDisc = computed(() => sceneDiscSvg(props.seed + 1, false))
const clueEmblem = `url(${imgsrc('web/icons/clue-token.webp')})`

// Teutonic's figures have their own ink heights (3 5 7 9 hang below the baseline): [bottom, top] in
// font units, read from teutonic.woff2. A number is centred on its own ink, so 3 and 0 sit level.
const FIGURE_INK: Record<string, [number, number]> = {
  0: [-19, 613], 1: [6, 650], 2: [-11, 648], 3: [-114, 656], 4: [9, 642],
  5: [-107, 650], 6: [-12, 620], 7: [-154, 646], 8: [-12, 620], 9: [-131, 621],
}
function inkMid(n: number) {
  const ink = [...String(n)].map((c) => FIGURE_INK[c]).filter(Boolean)
  if (ink.length === 0) return undefined
  return { '--ink-mid': (Math.min(...ink.map((i) => i[0])) + Math.max(...ink.map((i) => i[1]))) / 2 }
}
</script>

<template>
  <!-- card--locations: the board location element, as the card <img> was (overlay, action picker,
       peer focus marks and the test intro find it by that class and data-id) -->
  <div class="scene-location card--locations" :style="{ '--card-ratio': aspect }">
    <div class="scene-location__face">
      <img class="scene-location__card" :src="image" alt="" draggable="false" @load="onLoad" />
    </div>
    <span v-if="!unrevealed && shroud !== null" class="scene-location__disc scene-location__disc--shroud">
      <span class="scene-location__ink" v-html="shroudDisc" />
      <b :style="inkMid(shroud)">{{ shroud }}</b>
    </span>
    <span v-if="!unrevealed" class="scene-location__disc scene-location__disc--clues" v-bind="clueAttrs">
      <span v-if="clues > 0" class="scene-location__token" :style="{ '--emblem': clueEmblem }" />
      <span v-else class="scene-location__ink" v-html="clueDisc" />
      <b :style="inkMid(clues)">{{ clues }}</b>
    </span>
  </div>
</template>

<style scoped>
.scene-location {
  position: relative;
  container-type: inline-size;
  line-height: normal;
}

/* The card down to 52.2% of its height: the location symbol whole, the type label just below the cut. */
.scene-location__face {
  overflow: hidden;
  height: calc(100cqw * var(--card-ratio) * 0.522);
  border-radius: 3px;
}

.scene-location__card {
  display: block;
  width: 100%;
  height: auto;
}

/* Bench values: 19.5% wide, 2.5% past the side, 54% of it up over the tile. That covers the top of
   the printed discs (centres x 67 / 680, y ~559 of 1050) that the cut lets in. */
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

/* The clue token: a green disc the size of the inked ones (r 47 of 100), an ink rim with a thin paper
   line inside it, and the clue emblem (the app's 2000px silhouette) in paper over it. */
.scene-location__token {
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

.scene-location__token::after {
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
.scene-location__disc b {
  position: relative;
  font: 400 calc(19.5cqw * 0.52) / 1 Teutonic, 'Times New Roman', serif;
  /* Teutonic draws its figures high in the line box: 0.131em, measured on screen, centres ink whose
     middle is 313 units up (the full-height figures 0 1 2 4 6 8); --ink-mid moves each number by how
     far its own ink middle is from that */
  top: calc(0.131em + (var(--ink-mid, 313) - 313) * 0.001em);
  color: #fbf3e2;
  -webkit-text-stroke: 1.1cqw var(--gothic-parchment-ink);
  paint-order: stroke fill;
}
</style>
