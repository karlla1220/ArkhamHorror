<script lang="ts" setup>
import { computed, inject, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import Draw from '@/arkham/ux/components/Draw.vue'
import CardsUnderIndicator from '@/arkham/ux/components/CardsUnderIndicator.vue'
import DockDiscardSlot from '@/arkham/ux/components/DockDiscardSlot.vue'
import EncounterDeck from '@/arkham/ux/components/EncounterDeck.vue'
import VictoryCardMenu from '@/arkham/components/debug/VictoryCardMenu.vue'
import { imgsrc } from '@/arkham/helpers'
import { buildScenarioSymbolTokenReference } from '@/arkham/interpreter'
import { useDebug } from '@/arkham/debug'
import * as DebugMove from '@/arkham/debugCardMove'
import { SPECTRAL_DECK_KEY } from '@/arkham/encounterPiles'
import { toCardContents } from '@/arkham/types/Card'
import * as ArkhamGame from '@/arkham/types/Game'
import { victoryDisplayCard, victoryDisplayHasChoice } from '@/arkham/victoryDisplay'
import type { Game } from '@/arkham/types/Game'
import type { Investigator } from '@/arkham/types/Investigator'
import { useDbCardStore } from '@/stores/dbCards'

export interface ScenarioHudActions {
  openChaosBag: () => void
  openEncounterDiscard: () => void
  openSpectralDiscard: () => void
  openVictory: () => void
}

const props = defineProps<{
  game: Game
  investigator: Investigator
  playerId: string
}>()

const emit = defineEmits<{
  choose: [index: number]
}>()

const { t, te } = useI18n()
const dbCards = useDbCardStore()
const hudActions = inject<ScenarioHudActions | null>('scenarioHudActions', null)

const scenario = computed(() => props.game.scenario)

const chaosTokenCount = computed(
  () => scenario.value?.chaosBag?.chaosTokens?.length ?? 0,
)

const activeSymbolTokens = computed(() =>
  buildScenarioSymbolTokenReference(
    props.game,
    scenario.value,
    dbCards,
    t,
    te,
  ).filter((entry) => entry.count > 0 || entry.liveEffects.length > 0),
)

const hasEncounterDeck = computed(
  () => Boolean(scenario.value?.hasEncounterDeck),
)

// Mirrors Scenario.vue: The Fate of the Vale replaces the encounter deck.
const hideEncounterDeck = computed(() => scenario.value?.id === 'c10651')

// A second encounter deck beside the regular one (The Wages of Sin's spectral deck): its own
// deck and discard pair, which only this dock draws on desktop.
const spectralDeck = computed(() => scenario.value?.encounterDecks?.[SPECTRAL_DECK_KEY]?.[0] ?? null)

const debug = useDebug()
const choices = computed(() => ArkhamGame.choices(props.game, props.playerId))

/* The victory display opens as the discards do: a press on its pill opens the pile's card row
 * (Scenario.vue's scenarioHudActions), where a card a question names is picked, and the pill rings
 * while one is named. A question that only picks from it opens the row itself. In debug it is a
 * popover of its cards instead (CardsUnderIndicator), as each carries its move menu there and can
 * be dragged out. */
const victoryCards = computed(() => (scenario.value?.victoryDisplay ?? []).map(victoryDisplayCard))
const victoryCount = computed(() => victoryCards.value.length)
const victoryHasChoice = computed(() => victoryDisplayHasChoice(victoryCards.value, choices.value))

watch(
  choices,
  (now) => {
    if (debug.active || victoryCount.value === 0) return
    const asked = now.filter((c) => c.tag !== 'SkipTriggersButton')
    if (asked.length > 0 && asked.every((c) => victoryDisplayHasChoice(victoryCards.value, [c]))) hudActions?.openVictory()
  },
  { immediate: true },
)

function startVictoryDrag(event: DragEvent, index: number) {
  const card = victoryCards.value[index]
  if (!card || !event.dataTransfer) return
  const id = toCardContents(card).id
  event.dataTransfer.effectAllowed = 'copy'
  event.dataTransfer.setData('text/plain', JSON.stringify({ tag: 'CardTarget', contents: id }))
  DebugMove.beginCardDrag(id)
}

function onOpenChaosBag() {
  hudActions?.openChaosBag()
}

</script>

<template>
  <section
    class="bottom-deck-dock"
    :aria-label="t('hud.bottomDock.ariaLabel')"
  >
    <!-- Top floating utility bar: Victory pill + Symbol Token Quick Reference + Chaos Bag Medallion -->
    <div v-if="scenario" class="bdd-top-bar">
      <button
        v-if="victoryCount > 0 && !debug.active"
        type="button"
        class="bdd-victory-pill bdd-victory-btn"
        :class="{ 'bdd-victory-btn--can-interact': victoryHasChoice }"
        @click="hudActions?.openVictory()"
      >
        {{ t('hud.scenarioBar.victory') }} <b>{{ victoryCount }}</b>
      </button>
      <CardsUnderIndicator
        v-else-if="victoryCount > 0"
        class="bdd-victory-pill"
        :cards="victoryCards"
        :label="t('hud.scenarioBar.victory')"
        :showLabel="true"
        :game="game"
        :playerId="playerId"
        :isDiscards="true"
        :highlighted="victoryHasChoice"
        :draggableCards="debug.active"
        :autoShowWhenOnlyChoice="true"
        placement="top"
        @choose="emit('choose', $event)"
        @cardDragStart="startVictoryDrag"
      >
        <template v-if="debug.active" #cardOverlay="{ card }">
          <VictoryCardMenu :game="game" :card="card" />
        </template>
      </CardsUnderIndicator>

      <div
        v-if="activeSymbolTokens.length > 0"
        class="bdd-symbol-strip"
        :aria-label="t('hud.skillTest.symbolEffectsHeader')"
      >
        <button
          v-for="sym in activeSymbolTokens"
          :key="sym.face"
          type="button"
          class="bdd-symbol-chip"
          v-tooltip="sym.effectHtml ? { content: sym.effectHtml, html: true } : t('gameBar.chaosBag')"
          @click="onOpenChaosBag"
        >
          <img
            :src="sym.image"
            :alt="sym.face"
            class="bdd-symbol-chip__img"
            draggable="false"
          />
          <span v-if="sym.count > 0" class="bdd-symbol-chip__count">×{{ sym.count }}</span>
        </button>
      </div>

      <button
        type="button"
        class="bdd-chaos-medallion"
        :aria-label="t('hud.bottomDock.chaosBagOpen')"
        :title="t('hud.bottomDock.chaosBagOpen')"
        @click="onOpenChaosBag"
      >
        <img
          :src="imgsrc('chaos-tokens/ct-eldersign.png')"
          alt=""
          class="bdd-chaos-medallion__emblem"
          draggable="false"
        />
        <span class="bdd-chaos-medallion__count">{{ chaosTokenCount }}</span>
      </button>
    </div>

    <!-- 4-Slot Gothic Card Tray: [Player Deck] [Player Discard] | [Encounter Deck] [Encounter Discard] -->
    <div class="bdd-tray">
      <div class="bdd-player-piles">
        <Draw
          :game="game"
          :playerId="playerId"
          :investigator="investigator"
          @choose="emit('choose', $event)"
        />
      </div>

      <template v-if="hasEncounterDeck">
        <div class="bdd-divider" aria-hidden="true" />
        <div class="bdd-encounter-piles">
          <EncounterDeck
            v-if="!hideEncounterDeck"
            :game="game"
            :playerId="playerId"
            @choose="emit('choose', $event)"
          />

          <DockDiscardSlot
            :game="game"
            :playerId="playerId"
            :title="t('hud.scenarioBar.encounterDiscardPile')"
            :emptyLabel="t('hud.bottomDock.encounterDiscardEmpty')"
            @open="hudActions?.openEncounterDiscard()"
          />
        </div>
      </template>

      <template v-if="spectralDeck">
        <div class="bdd-divider" aria-hidden="true" />
        <div class="bdd-encounter-piles bdd-encounter-piles--spectral" :aria-label="t('hud.bottomDock.spectralPair')">
          <EncounterDeck
            :spectral="spectralDeck.length"
            :game="game"
            :playerId="playerId"
            @choose="emit('choose', $event)"
          />
          <DockDiscardSlot
            :game="game"
            :playerId="playerId"
            :deckKey="SPECTRAL_DECK_KEY"
            :title="t('hud.scenarioBar.spectralDiscardPile')"
            :emptyLabel="t('hud.bottomDock.spectralDiscardEmpty')"
            @open="hudActions?.openSpectralDiscard()"
          />
        </div>
      </template>
    </div>
  </section>
</template>

<style scoped>
.bottom-deck-dock {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 6px;
  flex-shrink: 0;
  user-select: none;
}

.bdd-top-bar {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
}

.bdd-victory-btn,
.bdd-victory-pill :deep(.cards-under-indicator) {
  height: 28px;
  padding: 0 8px;
  border-radius: 6px;
  border: 1px solid rgba(196, 169, 118, 0.45);
  background: rgba(15, 19, 28, 0.9);
  color: #e9dec4;
  font-size: 0.72rem;
  font-weight: 600;
}

.bdd-victory-btn:hover,
.bdd-victory-pill :deep(.cards-under-indicator:hover) {
  border-color: color-mix(in oklch, var(--usable) 85%, transparent);
  background: rgba(28, 34, 48, 0.95);
}

.bdd-victory-btn b,
.bdd-victory-pill :deep(.cards-under-indicator__count) {
  color: var(--usable);
}

.bdd-victory-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
}

.bdd-victory-btn--can-interact {
  border-color: var(--usable);
  box-shadow: var(--usable-glow);
}

.bdd-symbol-strip {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 2px 5px;
  border-radius: 999px;
  border: 1px solid rgba(196, 169, 118, 0.34);
  background: rgba(12, 16, 24, 0.88);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.4);
}

.bdd-symbol-chip {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px 4px;
  border: 1px solid transparent;
  border-radius: 999px;
  background: transparent;
  color: #e8dec8;
  font-size: 0.66rem;
  font-weight: 700;
  cursor: pointer;
  transition: border-color 0.14s ease, background-color 0.14s ease, transform 0.12s ease;
}

.bdd-symbol-chip:hover {
  border-color: color-mix(in oklch, var(--usable) 65%, transparent);
  background: color-mix(in oklch, var(--usable) 14%, transparent);
  transform: translateY(-1px);
}

.bdd-symbol-chip__img {
  width: 18px;
  height: 18px;
  display: block;
}

.bdd-symbol-chip__count {
  color: var(--usable);
  font-variant-numeric: tabular-nums;
}

.bdd-chaos-medallion {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 38px;
  height: 38px;
  padding: 0;
  border-radius: 50%;
  border: 1.5px solid rgba(126, 204, 152, 0.72);
  background: radial-gradient(
    circle at 35% 30%,
    rgba(30, 68, 52, 0.95),
    rgba(10, 22, 20, 0.98) 72%
  );
  box-shadow:
    0 0 12px rgba(78, 184, 122, 0.36),
    inset 0 0 8px rgba(126, 204, 152, 0.25);
  cursor: pointer;
  transition: transform 0.14s ease, box-shadow 0.14s ease, border-color 0.14s ease;
}

.bdd-chaos-medallion:hover {
  transform: scale(1.07);
  border-color: rgba(164, 238, 186, 0.95);
  box-shadow:
    0 0 16px rgba(96, 212, 142, 0.55),
    inset 0 0 10px rgba(164, 238, 186, 0.35);
}

.bdd-chaos-medallion__emblem {
  width: 24px;
  height: 24px;
  object-fit: contain;
  filter: drop-shadow(0 0 4px rgba(126, 218, 160, 0.6));
}

.bdd-chaos-medallion__count {
  position: absolute;
  right: -3px;
  bottom: -3px;
  min-width: 17px;
  height: 17px;
  padding: 0 3px;
  border-radius: 999px;
  border: 1px solid rgba(196, 169, 118, 0.7);
  background: #10151f;
  color: #f6e7c1;
  font-size: 0.62rem;
  font-weight: 800;
  line-height: 15px;
  text-align: center;
  font-variant-numeric: tabular-nums;
}

/* 4-slot gothic frame matching the Digital Edition bottom-right tray */
.bdd-tray {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  padding: 6px 8px;
  border-radius: 8px;
  border: 1px solid rgba(196, 169, 118, 0.44);
  background: linear-gradient(
    180deg,
    rgba(13, 17, 26, 0.94),
    rgba(9, 12, 19, 0.97)
  );
  box-shadow:
    0 4px 16px rgba(0, 0, 0, 0.55),
    inset 0 0 0 1px color-mix(in oklch, var(--usable) 8%, transparent);
}

.bdd-player-piles {
  display: flex;
  align-items: flex-start;
  gap: 6px;
}

/* Order inside Draw.vue: Deck left, Discard right (matching Digital Edition) */
.bdd-player-piles :deep(.deck-container) {
  order: 1;
}

.bdd-player-piles :deep(.discard) {
  order: 2;
}

.bdd-player-piles :deep(.deck) {
  width: 64px;
  max-width: 64px;
  border-radius: 5px;
}

.bdd-player-piles :deep(.discard) {
  width: 64px;
}

.bdd-player-piles :deep(.discard-empty-frame) {
  width: 64px;
  height: 90px;
}

/* The top discard is a Card, drawn at --card-width (a phone's sheet sets it to half the deck):
   the deck's width here, as the empty frame. */
.bdd-player-piles :deep(.discard-pile .card) {
  width: 64px;
  min-width: 64px;
  margin: 0;
}

.bdd-player-piles :deep(.deck-size),
.bdd-encounter-piles :deep(.deck-size) {
  font-size: 0.78rem;
  padding: 3px 5px;
  border: 1px solid rgba(196, 169, 118, 0.55);
  background: rgba(10, 14, 22, 0.82);
  color: #f6e7c1;
}

.bdd-divider {
  width: 1px;
  align-self: stretch;
  margin: 2px 1px;
  background: linear-gradient(
    180deg,
    transparent,
    rgba(196, 169, 118, 0.4) 20%,
    rgba(196, 169, 118, 0.4) 80%,
    transparent
  );
}

.bdd-encounter-piles {
  --card-width: 64px;
  display: flex;
  align-items: flex-start;
  gap: 6px;
}


/* Phone: in the investigator sheet (Player.vue teleports it there), the piles first and
   the bag beside them, at a size a finger can take; the bag goes under them when the
   sheet is too narrow for both. */
@media (max-width: 1100px) {
  .bottom-deck-dock {
    zoom: 0.8;
    /* Its box in the sheet (.investigator-and-deck) is a flex row: shrink to it, so this wraps. */
    flex-shrink: 1;
    min-width: 0;
    flex-direction: row-reverse;
    flex-wrap: wrap-reverse;
    justify-content: flex-end;
    align-items: center;
    gap: 10px;
  }
  .bdd-top-bar {
    flex-shrink: 0;
  }
}
</style>
