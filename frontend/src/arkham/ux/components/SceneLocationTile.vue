<script lang="ts" setup>
/* A location on the board as the top of its card, cut just above its type label, so the location
 * symbol shows whole. A revealed one gets hand-inked discs hanging off its bottom corners,
 * carrying the values of the game (the engine's shroud, the clue tokens there now) and covering what
 * is left of the printed ones; the unrevealed side prints no discs and gets none. Clues there show
 * as a clue token, the empty disc only when there are none (the user's pick): the token is drawn,
 * not the 57px raster, so it stays sharp at any zoom. The frame's blank title strip (green on the
 * unrevealed side) lies over the top, with the name and subtitle as text: some scans have no
 * translation, and it covers the printed connection symbol, which the map's lines already say. The
 * location symbol stays as printed. Sizes are in tile widths (cqw). */
import { computed, onMounted, ref, useTemplateRef, watch } from 'vue'
import { sceneDiscSvg } from '@/arkham/sceneDisc'
import { formatContent, imgsrc, replaceArkhamDbText } from '@/arkham/helpers'
import { figureInk } from '@/arkham/teutonicFigures'

const props = defineProps<{
  /** The card image the board would show (already localized, the unrevealed side when unrevealed). */
  image: string
  unrevealed?: boolean
  /** Name of the side shown; null (a card the data does not know) leaves the printed title. */
  name: string | null
  subname?: string | null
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
// This app's own images with no words on them, like the enemy's frame (sceneEnemy.ts).
const strip = computed(() =>
  `${import.meta.env.BASE_URL}img/arkham/scene/location-strip${props.unrevealed ? '-unrevealed' : ''}.webp`)
// a few names carry an icon of the card text ("[day]", "[tdc_rune_m]")
const html = (text: string) => formatContent(replaceArkhamDbText(text))

// The name and subtitle stay on one line inside the strip: a long one's letters close up, then it
// shrinks. Every size is a share of the tile, so one measure holds at any zoom; layout widths, as a
// tile being turned over has next to none on screen.
const tileEl = useTemplateRef('tile')
const nameEl = useTemplateRef('nameText')
const subnameEl = useTemplateRef('subnameText')
/** `room` and `padding` are the line's widest and its own side padding, in tile widths. */
function fitLine(el: HTMLElement | null, room: number, padding: number) {
  const tile = tileEl.value?.offsetWidth
  if (!el || !tile) return
  const ratio = () => (room - padding) / (el.offsetWidth / tile - padding)
  el.style.removeProperty('--fit')
  el.style.letterSpacing = ''
  if (ratio() >= 1) return
  el.style.letterSpacing = '-0.05em'
  el.style.setProperty('--fit', String(Math.min(1, ratio())))
}
function fitLines() {
  fitLine(nameEl.value, 0.72, 0)
  fitLine(subnameEl.value, 0.6, 0.06)
}
watch(() => [props.name, props.subname], fitLines, { flush: 'post' })
onMounted(() => {
  fitLines()
  // the serif loads late and is wider than its fallback
  void document.fonts?.ready.then(fitLines)
})
</script>

<template>
  <!-- card--locations: the board location element, as the card <img> was (overlay, action picker,
       peer focus marks and the test intro find it by that class and data-id) -->
  <div ref="tile" class="scene-location card--locations" :style="{ '--card-ratio': aspect }">
    <div class="scene-location__face" :class="{ 'scene-location__face--strip': name }">
      <img class="scene-location__card" :src="image" alt="" draggable="false" @load="onLoad" />
      <template v-if="name">
        <img class="scene-location__strip" :src="strip" alt="" draggable="false" />
        <span ref="nameText" class="scene-location__name" v-html="html(name)" />
        <span v-if="subname" ref="subnameText" class="scene-location__subname" v-html="html(subname)" />
      </template>
    </div>
    <span v-if="!unrevealed && shroud !== null" class="scene-location__disc scene-location__disc--shroud">
      <span class="scene-location__ink" v-html="shroudDisc" />
      <b :style="figureInk(shroud)">{{ shroud }}</b>
    </span>
    <span v-if="!unrevealed" class="scene-location__disc scene-location__disc--clues" v-bind="clueAttrs">
      <span v-if="clues > 0" class="scene-location__token" :style="{ '--emblem': clueEmblem }" />
      <span v-else class="scene-location__ink" v-html="clueDisc" />
      <b :style="figureInk(clues)">{{ clues }}</b>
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
  position: relative;
  overflow: hidden;
  height: calc(100cqw * var(--card-ratio) * 0.522);
  border-radius: 3px;
}

.scene-location__card {
  display: block;
  width: 100%;
  height: auto;
}

/* Under the strip: the art column (x 15..735 of 750) spans the tile, and the card starts at y 40 of
   1050, 3.25% down, where the strip's edge covers its start. The bottom cut stays. */
.scene-location__face--strip {
  --from: calc(3.25cqw - 40 / 720 * 100cqw);
  height: calc(750 / 720 * 100cqw * var(--card-ratio) * 0.522 + var(--from));
}

.scene-location__face--strip .scene-location__card {
  width: calc(750 / 720 * 100%);
  max-width: none;
  margin: var(--from) 0 0 calc(-15 / 720 * 100%);
}

.scene-location__strip {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
}

/* Centred on the strip's parchment band (strip y 0..8.2% of its width). */
.scene-location__name {
  position: absolute;
  top: 4.5cqw;
  left: 50%;
  transform: translate(-50%, -50%);
  white-space: nowrap;
  font: 600 calc(5.1cqw * var(--fit, 1)) / 1.1 'GyeonggiBatang', var(--gothic-serif);
  color: var(--gothic-parchment-ink);
}

/* A paper ribbon under the name, over the strip's point (as the enemy's scene card had). */
.scene-location__subname {
  position: absolute;
  top: 8cqw;
  left: 50%;
  transform: translateX(-50%);
  padding: 0.5cqw 3cqw 0.6cqw;
  white-space: nowrap;
  font: 700 calc(3.5cqw * var(--fit, 1)) / 1.2 'GyeonggiBatang', var(--gothic-serif);
  color: var(--gothic-parchment-ink);
  background: var(--gothic-parchment-bg);
  border-radius: 0.8cqw;
  box-shadow:
    inset 0 0 0 0.3cqw color-mix(in srgb, var(--gothic-parchment-ink) 80%, transparent),
    0 0.5cqw 1.2cqw rgba(0, 0, 0, 0.6);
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
