<script lang="ts" setup>
import { computed, useTemplateRef } from 'vue'
import { useFitLine } from '@/arkham/composables/useFitLine'
import { formatContent, replaceArkhamDbText } from '@/arkham/helpers'
import { lookupCardName } from '@/arkham/interpreter/choiceDisplay'
import { useDbCardStore } from '@/stores/dbCards'

/* The name on an attached card's strip, and the strip's look: one for a treachery, an asset, an event and
 * a skill, on a place, an enemy or an asset. The card marks its parts: `attachment` its root,
 * `attachment-face` the box round its picture, `attachment-strip` the picture, `attachment-pool` its tokens. */
const props = defineProps<{ cardCode: string }>()

const dbCards = useDbCardStore()
// (a few names carry an icon of the card text: "[tdc_rune_g]")
const name = computed(() => formatContent(replaceArkhamDbText(lookupCardName(dbCards, props.cardCode, ''))))
useFitLine(useTemplateRef<HTMLElement>('line'), () => name.value, () => 5)
</script>

<template>
  <span class="attachment-name"><span ref="line" v-html="name" /></span>
</template>

<style>
/* A strip as wide as what it is on (it takes that width, never gives it one), its art with its name over the
   foot, one height wherever it hangs. The discs on its host's bottom corners stay over the strip's top
   corners, so the name keeps to the foot. The !important and `div`: each card has a width of its
   own, and a location's column sizes every card and token in it (Location.vue). */
.attachment {
  position: relative;
  align-self: stretch;
  width: auto !important;
  contain: inline-size;
}

.attachment-face {
  position: relative;
  width: 100%;
}

div.attachment .attachment-strip.card {
  display: block;
  width: 100% !important;
  min-width: 0;
  max-width: none;
  height: var(--attachment-strip-height);
  margin: 0;
  padding: 0;
  object-fit: cover;
  object-position: 50% 17%;
  border-radius: 0 0 4px 4px;
}

/* A strip has no room to turn: grey, as an exhausted enemy's scene card. */
div.attachment .attachment-strip.exhausted {
  transform: none;
  filter: grayscale(1) brightness(0.85);
}

/* On a phone the map is drawn at about half size: a finger's press lands a little round the strip too,
   beside and below it (above it is its host). */
@media (pointer: coarse) {
  .attachment-face::before {
    content: '';
    position: absolute;
    inset: 0 -8px -8px;
  }
}

.attachment-name {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  padding: 0 4px 3px;
  overflow: hidden;
  border-radius: 0 0 4px 4px;
  background: linear-gradient(transparent 45%, rgba(8, 6, 5, 0.9) 74%);
  box-shadow: inset 0 0 0 1px var(--gothic-brass);
  color: #f3e6c6;
  /* the size a location's name has on its tile (SceneLocationTile, 5.6% of its width) */
  font: 700 7px / 1.1 'GyeonggiBatang', var(--gothic-serif);
  text-align: center;
  text-shadow: 0 0 2px #000, 0 1px 1px #000;
  pointer-events: none;
}

/* Its tokens to the left of the art, clear of the host's left disc and of the name: as large as the strip
   allows, to be read on a phone's map. */
div.attachment .attachment-pool.pool {
  --card-token-width: 24px;
  top: 2px;
  left: 20%;
  width: auto;
  height: auto;
  flex-flow: row nowrap;
}

div.attachment .attachment-pool .poolItem {
  --width: var(--card-token-width);
  width: var(--card-token-width) !important;
  font-size: calc(var(--card-token-width) * 0.62);
}
</style>
