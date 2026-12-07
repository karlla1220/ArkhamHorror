<script lang="ts" setup>
import { computed, inject } from 'vue'
import { useI18n } from 'vue-i18n'
import Draw from '@/arkham/components/Draw.vue'
import { cardArt, cardImage } from '@/arkham/cardImages'
import { imgsrc } from '@/arkham/helpers'
import { buildScenarioSymbolTokenReference } from '@/arkham/interpreter'
import * as ArkhamGame from '@/arkham/types/Game'
import type { Game } from '@/arkham/types/Game'
import type { Investigator } from '@/arkham/types/Investigator'
import { MessageType } from '@/arkham/types/Message'
import { useDbCardStore } from '@/stores/dbCards'

export interface ScenarioHudActions {
  openChaosBag: () => void
  openEncounterDiscard: () => void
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
const choices = computed(() => ArkhamGame.choices(props.game, props.playerId))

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

const encounterDeckCount = computed(
  () => scenario.value?.encounterDeck?.length ?? 0,
)

const encounterDiscardCount = computed(
  () => scenario.value?.discard?.length ?? 0,
)

const victoryCount = computed(
  () => scenario.value?.victoryDisplay?.length ?? 0,
)

const topEncounterRevealed = computed(() =>
  Object.values(props.game.investigators ?? {}).some((inv) =>
    (inv.modifiers ?? []).some(
      (m) =>
        m.type.tag === 'OtherModifier' &&
        m.type.contents === 'TopCardOfEncounterDeckIsRevealed',
    ),
  ),
)

const topEncounterDeckCard = computed(() =>
  topEncounterRevealed.value ? scenario.value?.encounterDeck?.[0] ?? null : null,
)

const encounterDeckImage = computed(() => {
  const card = topEncounterDeckCard.value
  if (card) {
    return cardImage(card.cardCode, card.mutated ? `_${card.mutated}` : '')
  }
  return imgsrc('backs/back_encounter.jpg')
})

const topEncounterDiscardCard = computed(
  () => scenario.value?.discard?.[0] ?? null,
)

const topEncounterDiscardImage = computed(() => {
  const card = topEncounterDiscardCard.value
  if (!card) return null
  return cardImage(card.cardCode, card.mutated ? `_${card.mutated}` : '')
})

const topEncounterDiscardArt = computed(() => {
  const card = topEncounterDiscardCard.value
  if (!card) return undefined
  return cardArt(card.cardCode, card.mutated ? `_${card.mutated}` : '')
})

const encounterDeckChoiceIndex = computed(() =>
  choices.value.findIndex(
    (c) =>
      c.tag === MessageType.TARGET_LABEL &&
      c.target.tag === 'EncounterDeckTarget',
  ),
)

function onClickEncounterDeck() {
  if (encounterDeckChoiceIndex.value !== -1) {
    emit('choose', encounterDeckChoiceIndex.value)
  }
}

function onOpenChaosBag() {
  hudActions?.openChaosBag()
}

function onOpenEncounterDiscard() {
  if (encounterDiscardCount.value > 0) {
    hudActions?.openEncounterDiscard()
  }
}

function onOpenVictory() {
  if (victoryCount.value > 0) {
    hudActions?.openVictory()
  }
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
        v-if="victoryCount > 0"
        type="button"
        class="bdd-victory-pill"
        :title="`${t('hud.scenarioBar.victory')} (${victoryCount})`"
        @click="onOpenVictory"
      >
        <span>{{ t('hud.scenarioBar.victory') }}</span>
        <strong>{{ victoryCount }}</strong>
      </button>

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
          <div
            :role="encounterDeckChoiceIndex !== -1 ? 'button' : undefined"
            :tabindex="encounterDeckChoiceIndex !== -1 ? 0 : undefined"
            class="bdd-slot bdd-slot--encounter-deck"
            :class="{ 'bdd-slot--actionable': encounterDeckChoiceIndex !== -1 }"
            :title="`${t('gameUi.encounterDeck')} (${encounterDeckCount})`"
            :data-image-id="topEncounterDeckCard ? cardArt(topEncounterDeckCard.cardCode) : undefined"
            @click="onClickEncounterDeck"
            @keydown.enter.prevent="onClickEncounterDeck"
          >
            <img
              :src="encounterDeckImage"
              :alt="t('hud.bottomDock.encounterDeck')"
              class="bdd-slot__img"
              draggable="false"
            />
            <span class="bdd-slot__count">{{ encounterDeckCount }}</span>
          </div>

          <button
            type="button"
            class="bdd-slot bdd-slot--encounter-discard"
            :class="{ 'bdd-slot--empty': !topEncounterDiscardImage }"
            :disabled="encounterDiscardCount === 0"
            :title="`${t('hud.scenarioBar.encounterDiscardPile')} (${encounterDiscardCount})`"
            :data-image-id="topEncounterDiscardArt"
            @click="onOpenEncounterDiscard"
          >
            <template v-if="topEncounterDiscardImage">
              <img
                :src="topEncounterDiscardImage"
                :alt="t('hud.scenarioBar.encounterDiscardPile')"
                class="bdd-slot__img bdd-slot__img--discard"
                draggable="false"
              />
              <span class="bdd-slot__count">{{ encounterDiscardCount }}</span>
            </template>
            <span v-else class="bdd-slot__empty-label">
              {{ t('hud.bottomDock.encounterDiscardEmpty') }}
            </span>
          </button>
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

.bdd-victory-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 28px;
  padding: 0 8px;
  border-radius: 6px;
  border: 1px solid rgba(196, 169, 118, 0.45);
  background: rgba(15, 19, 28, 0.9);
  color: #e9dec4;
  font-size: 0.72rem;
  font-weight: 600;
  cursor: pointer;
  transition: border-color 0.14s ease, background-color 0.14s ease;
}

.bdd-victory-pill:hover {
  border-color: rgba(243, 217, 153, 0.85);
  background: rgba(28, 34, 48, 0.95);
}

.bdd-victory-pill strong {
  color: #f3d999;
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
  border-color: rgba(243, 217, 153, 0.65);
  background: rgba(243, 217, 153, 0.14);
  transform: translateY(-1px);
}

.bdd-symbol-chip__img {
  width: 18px;
  height: 18px;
  display: block;
}

.bdd-symbol-chip__count {
  color: #f3d999;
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
    inset 0 0 0 1px rgba(243, 217, 153, 0.08);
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

.bdd-player-piles :deep(.deck),
.bdd-player-piles :deep(.discard .card) {
  width: 56px;
  max-width: 56px;
  border-radius: 5px;
}

.bdd-player-piles :deep(.discard) {
  width: 56px;
}

.bdd-player-piles :deep(.view-discard-button.cards-under-indicator) {
  width: 56px;
  max-width: 56px;
}

.bdd-player-piles :deep(.discard-empty-frame) {
  width: 56px;
  height: 78px;
}

.bdd-player-piles :deep(.deck-size) {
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
  display: flex;
  align-items: flex-start;
  gap: 6px;
}

.bdd-slot {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 56px;
  height: 78px;
  padding: 0;
  border-radius: 5px;
  border: 1px solid rgba(196, 169, 118, 0.34);
  background: rgba(16, 20, 30, 0.85);
  overflow: hidden;
  flex-shrink: 0;
  transition: border-color 0.14s ease, box-shadow 0.14s ease, transform 0.12s ease;
}

.bdd-slot--actionable {
  border: 2px solid #f3d999;
  box-shadow: 0 0 12px rgba(243, 217, 153, 0.58);
  cursor: pointer;
}

.bdd-slot--actionable:hover {
  transform: translateY(-2px);
}

.bdd-slot--encounter-discard:not(:disabled) {
  cursor: pointer;
}

.bdd-slot--encounter-discard:not(:disabled):hover {
  border-color: rgba(243, 217, 153, 0.75);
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
</style>
