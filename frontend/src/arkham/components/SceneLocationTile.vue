<script lang="ts" setup>
/* A location on the board as a wide scene tile, composed in HTML (nothing is baked): the card image
 * itself shows the art (cropped by CSS) with the title strip from the ACT frame laid over it and the
 * name as text; a revealed one adds its shroud and clue discs. There is no bottom band: the card's
 * own location symbol stays visible. The strips are local-only assets (public/img/arkham/ko/scene/
 * location, gitignored); when one is missing the parent keeps showing the card. Sizes are in tile
 * widths (cqw); values from the tuning bench. */
import { computed, ref } from 'vue'
import { sceneDiscSvg } from '@/arkham/sceneDisc'

const props = defineProps<{
  /** The card image the board would show (already localized, the unrevealed side when unrevealed). */
  image: string
  /** The unrevealed side: green strip, and no discs (that side prints no shroud or clues). */
  unrevealed?: boolean
  name: string
  /** Shroud as the engine uses it; null draws no shroud disc. */
  shroud: number | null
  /** Clue tokens on the location right now. */
  clues: number
  /** Stable per location, so each disc keeps its own hand-drawn wobble. */
  seed: number
  /** Extra attributes for the clue disc (the debug drag-off the clue pool had). */
  clueAttrs?: Record<string, unknown>
}>()

const emit = defineEmits<{ missing: [] }>()

const base = `${import.meta.env.BASE_URL}img/arkham/ko/scene/location`
const failed = ref(false)
function onError() {
  if (failed.value) return
  failed.value = true
  emit('missing')
}

const shroudDisc = computed(() => sceneDiscSvg(props.seed, true))
const clueDisc = computed(() => sceneDiscSvg(props.seed + 1, false))
</script>

<template>
  <div v-if="!failed" class="scene-location">
    <div class="scene-location__face">
      <img class="scene-location__card" :src="image" alt="" draggable="false" />
      <img
        class="scene-location__strip"
        :src="`${base}/${unrevealed ? 'strip-unrevealed' : 'strip'}.webp`"
        alt=""
        draggable="false"
        @error="onError"
      />
      <span class="scene-location__name">{{ name }}</span>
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

/* Art from card y 40 to 540 (of 1050) across the art column x 15..735 (of 750); the strip sits
   3.25% above the art, so the face is that much taller and the art starts lower. */
.scene-location__face {
  position: relative;
  overflow: hidden;
  height: calc(100cqw * 500 / 720 + 3.25cqw);
  border-radius: 3px;
}

.scene-location__card {
  position: absolute;
  left: calc(-15 / 720 * 100%);
  top: calc(40 / 720 * -100cqw + 3.25cqw);
  width: calc(750 / 720 * 100%);
  max-width: none;
}

.scene-location__strip {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  pointer-events: none;
}

/* Centred on the strip's parchment band (strip y 0..8.2% of its width). */
.scene-location__name {
  position: absolute;
  top: 4.5cqw;
  left: 0;
  right: 0;
  transform: translateY(-50%);
  overflow: hidden;
  padding: 0 14cqw;
  white-space: nowrap;
  text-overflow: ellipsis;
  text-align: center;
  font: 600 5.1cqw / 1.1 'GyeonggiBatangOTF', var(--gothic-serif);
  color: var(--gothic-parchment-ink);
}

.scene-location__disc {
  position: absolute;
  top: calc(100% - 19.5cqw * 0.54);
  /* -2.5%: the disc covers the one printed on the card image below it */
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
