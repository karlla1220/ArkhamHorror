<script lang="ts" setup>
import { computed, toRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { CARD_FLIGHT_PILE_ATTR, cardFlightPileStyle, useCardFlightState } from '@/arkham/cardFlight'
import { cardArt, cardImage } from '@/arkham/cardImages'
import { useDebug } from '@/arkham/debug'
import { encounterDiscardCards, isDiscardChoice, useEncounterDiscardDrop } from '@/arkham/encounterPiles'
import type { Game } from '@/arkham/types/Game'
import * as ArkhamGame from '@/arkham/types/Game'

/* One encounter discard in the hand's deck dock: the regular one, or a second encounter deck's
 * (`deckKey`, e.g. the spectral deck). Click opens the pile's card row (Scenario.vue's
 * scenarioHudActions), where a card can be picked or, in debug, dragged out. The slot rings
 * (`--can-interact`) while the question picks a card lying here. In debug the regular discard is
 * also a drop target, and both offer "shuffle back in". */
const props = defineProps<{
  game: Game
  playerId: string
  deckKey?: string
  title: string
  emptyLabel: string
}>()

const emit = defineEmits<{ open: [] }>()

const { t } = useI18n()
const debug = useDebug()

const pile = computed(() => encounterDiscardCards(props.game, props.deckKey))
const count = computed(() => pile.value.length)
const top = computed(() => pile.value[0] ?? null)
const topImage = computed(() => {
  const card = top.value
  return card ? cardImage(card.cardCode, card.mutated ? `_${card.mutated}` : '') : null
})
const topArt = computed(() => {
  const card = top.value
  return card ? cardArt(card.cardCode, card.mutated ? `_${card.mutated}` : '') : undefined
})

const choices = computed(() => ArkhamGame.choices(props.game, props.playerId))
const canInteract = computed(() => choices.value.some((c) => isDiscardChoice(props.game, pile.value, c)))

// Only the regular discard takes debug drops: DebugCardDiscard names no pile, and the engine
// sends an encounter card to the regular discard.
const droppable = computed(() => !props.deckKey)
const drop = useEncounterDiscardDrop(toRef(props, 'game'))

/* A dismissed 공개 card flies home to this pile: every id in it, since the card has usually been
 * buried by whatever resolved behind the overlay (see `laidOutPile` in Game.vue). */
const cardFlightState = useCardFlightState()
const ids = computed(() => pile.value.map((c) => c.id))
const flightStyle = computed(() => cardFlightPileStyle(cardFlightState, ids.value))

function onClick() {
  if (count.value > 0) emit('open')
}

function shuffleBackIn() {
  if (props.deckKey) debug.send(props.game.id, { tag: 'ShuffleEncounterDiscardBackInByKey', contents: props.deckKey })
  else debug.send(props.game.id, { tag: 'ShuffleEncounterDiscardBackIn' })
}
</script>

<template>
  <div class="dock-discard">
    <button
      type="button"
      class="bdd-slot bdd-slot--encounter-discard"
      :class="[
        {
          'bdd-slot--empty': !topImage,
          'bdd-slot--can-interact': canInteract,
        },
        droppable ? drop.dropClasses.value : {},
      ]"
      :disabled="count === 0 && !debug.active"
      :title="`${title} (${count})`"
      :data-image-id="topArt"
      :[CARD_FLIGHT_PILE_ATTR]="ids.join(' ')"
      :style="flightStyle"
      @click="onClick"
      @drop="droppable && drop.onDrop($event)"
      @dragover="droppable && drop.onDragOver($event)"
      @dragleave="droppable && drop.onDragLeave($event)"
      @dragend="drop.draggedOver.value = false"
    >
      <template v-if="topImage">
        <img :src="topImage" :alt="title" class="bdd-slot__img bdd-slot__img--discard" draggable="false" />
        <span class="bdd-slot__count">{{ count }}</span>
      </template>
      <span v-else class="bdd-slot__empty-label">{{ emptyLabel }}</span>
    </button>
    <button
      v-if="debug.active && count > 0"
      type="button"
      class="dock-discard__debug"
      @click="shuffleBackIn"
    >{{ t('scenarioComponent.shuffleBackIn') }}</button>
  </div>
</template>

<style scoped>
.bdd-slot {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 64px;
  height: 90px;
  padding: 0;
  border-radius: 5px;
  border: 1px solid rgba(196, 169, 118, 0.34);
  background: rgba(16, 20, 30, 0.85);
  overflow: hidden;
  flex-shrink: 0;
  transition: border-color 0.14s ease, box-shadow 0.14s ease, transform 0.12s ease;
}

.bdd-slot--encounter-discard:not(:disabled) {
  cursor: pointer;
}

.bdd-slot--encounter-discard:not(:disabled):hover {
  border-color: color-mix(in oklch, var(--usable) 75%, transparent);
}

.bdd-slot--empty {
  border-style: dashed;
  border-color: rgba(196, 169, 118, 0.28);
  background: rgba(12, 15, 22, 0.75);
  cursor: default;
}

.bdd-slot__img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.bdd-slot__img--discard {
  filter: grayscale(0.75) brightness(0.88);
}

.bdd-slot__count {
  position: absolute;
  right: 3px;
  bottom: 3px;
  min-width: 18px;
  height: 18px;
  padding: 0 4px;
  border-radius: 999px;
  border: 1px solid rgba(196, 169, 118, 0.65);
  background: rgba(10, 14, 22, 0.88);
  color: #f6e7c1;
  font-size: 0.68rem;
  font-weight: 800;
  line-height: 16px;
  text-align: center;
  font-variant-numeric: tabular-nums;
  pointer-events: none;
}

.bdd-slot__empty-label {
  padding: 2px 3px;
  color: rgba(212, 198, 170, 0.55);
  font-size: 0.56rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-align: center;
  line-height: 1.2;
  word-break: keep-all;
}

.dock-discard {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
}

.bdd-slot--can-interact {
  border-color: var(--usable);
  box-shadow: 0 0 0 1px var(--usable), 0 0 10px color-mix(in oklch, var(--usable) 70%, transparent);
}

.bdd-slot--can-interact .bdd-slot__img--discard {
  filter: none;
}

.discard--drop-target {
  border-color: var(--usable);
  box-shadow: 0 0 0 2px var(--usable);
}

.discard--drop-refused {
  border-color: var(--threat);
  box-shadow: 0 0 0 2px var(--threat);
}

.dock-discard__debug {
  width: 64px;
  padding: 2px 0;
  border-radius: 4px;
  border: 1px solid rgba(196, 169, 118, 0.45);
  background: rgba(15, 19, 28, 0.9);
  color: #e9dec4;
  font-size: 0.58rem;
  font-weight: 700;
  line-height: 1.2;
  cursor: pointer;
  word-break: keep-all;
}

.dock-discard__debug:hover {
  border-color: var(--usable);
}
</style>
