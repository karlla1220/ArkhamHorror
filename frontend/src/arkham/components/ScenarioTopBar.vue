<script lang="ts" setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import ModifierPip from '@/arkham/components/ModifierPip.vue'
import { cardArt, cardImage } from '@/arkham/cardImages'
import { imgsrc } from '@/arkham/helpers'
import { buildScenarioSymbolTokenReference } from '@/arkham/interpreter'
import { lookupCardName } from '@/arkham/interpreter/choiceDisplay'
import {
  agendaThresholdReading,
  presentableModifiers,
  toWireModifiers,
  wireModifierRows,
} from '@/arkham/modifierDisplay'
import { localizedScenarioName } from '@/arkham/scenarioNames'
import type { Act } from '@/arkham/types/Act'
import type { Agenda } from '@/arkham/types/Agenda'
import * as ArkhamGame from '@/arkham/types/Game'
import type { Game } from '@/arkham/types/Game'
import { MessageType, type Message } from '@/arkham/types/Message'
import { usesHardExpertReference, type Scenario } from '@/arkham/types/Scenario'
import { TokenType } from '@/arkham/types/Token'
import { useDbCardStore } from '@/stores/dbCards'

const props = defineProps<{
  game: Game
  scenario: Scenario
  playerId: string
  shelfOpen: boolean
  shelfAutoOpen: boolean
}>()

const emit = defineEmits<{
  choose: [index: number]
  toggleShelf: []
  openEncounterDiscard: []
  openVictory: []
  openChaosBag: []
}>()

const { t, te } = useI18n()
const dbCards = useDbCardStore()

const choices = computed<readonly Message[]>(() =>
  ArkhamGame.choices(props.game, props.playerId),
)

const scenarioTitle = computed(() =>
  localizedScenarioName(props.scenario.id, props.scenario.name.title, t, te),
)

const referenceCode = computed(() => props.scenario.reference || props.scenario.id)
const referenceBack = computed(() =>
  usesHardExpertReference(props.scenario) ? 'b' : '',
)
const referenceImageUrl = computed(() =>
  cardImage(referenceCode.value, referenceBack.value),
)

// Chaos bag special token totals (Bless / Curse / Frost / Blood)
const bagTokens = computed(() => props.scenario.chaosBag?.chaosTokens ?? [])
const blessCount = computed(
  () => bagTokens.value.filter((tk) => tk.face === 'BlessToken').length,
)
const curseCount = computed(
  () => bagTokens.value.filter((tk) => tk.face === 'CurseToken').length,
)
const frostCount = computed(
  () => bagTokens.value.filter((tk) => tk.face === 'FrostToken').length,
)
const bloodCount = computed(
  () => bagTokens.value.filter((tk) => tk.face === 'BloodToken').length,
)

// Agendas
function agendaArtId(agenda: Agenda): string {
  if (agenda.flipped || agenda.sequence.side.toLowerCase() === 'b') {
    if (['c03276a', 'c03279a'].includes(agenda.id)) {
      return cardArt(agenda.id, 'b')
    }
    return cardArt(agenda.id.replace(/a$/, ''), 'b')
  }
  return cardArt(agenda.id)
}

function agendaImageUrl(agenda: Agenda): string {
  if (agenda.flipped || agenda.sequence.side.toLowerCase() === 'b') {
    if (['c03276a', 'c03279a'].includes(agenda.id)) {
      return cardImage(agenda.id, 'b')
    }
    return cardImage(agenda.id.replace(/a$/, ''), 'b')
  }
  return cardImage(agenda.id)
}

function agendaChoiceIndex(agenda: Agenda): number {
  const targetIdx = choices.value.findIndex(
    (c) => c.tag === MessageType.TARGET_LABEL && c.target.contents === agenda.id,
  )
  if (targetIdx !== -1) return targetIdx
  return choices.value.findIndex(
    (c) =>
      c.tag === MessageType.ABILITY_LABEL &&
      ((c.ability.source.sourceTag === 'OtherSource' &&
        c.ability.source.tag === 'AgendaSource' &&
        c.ability.source.contents === agenda.id) ||
        (c.ability.source.sourceTag === 'ProxySource' &&
          'contents' in c.ability.source.source &&
          c.ability.source.source.contents === agenda.id)),
  )
}

const agendaEntries = computed(() =>
  Object.values(props.game.agendas ?? {}).map((agenda) => {
    const wire = toWireModifiers(presentableModifiers(agenda.modifiers), props.game)
    const threshold = agenda.modifiedDoomThreshold ?? agenda.printedDoomThreshold
    const currentDoom = agenda.doom ?? agenda.tokens?.[TokenType.Doom] ?? 0
    const effectiveDoom = Math.max(currentDoom, props.game.totalDoom ?? 0)
    const pct =
      threshold && threshold > 0
        ? Math.max(0, Math.min(100, (effectiveDoom / threshold) * 100))
        : 0
    const thresholdDrift =
      agenda.modifiedDoomThreshold !== null &&
      agenda.printedDoomThreshold !== null
        ? agenda.modifiedDoomThreshold - agenda.printedDoomThreshold
        : 0
    const thresholdReading = agendaThresholdReading(agenda)
    const remaining = (props.scenario.agendaStack?.[agenda.deckId] ?? []).length
    const completed = (props.scenario.completedAgendaStack?.[agenda.deckId] ?? []).length
    const underCount =
      (props.scenario.cardsUnderAgendaDeck?.length ?? 0) +
      (props.scenario.cardsNextToAgendaDeck?.length ?? 0)
    const extraTokens = Object.entries(agenda.tokens ?? {})
      .filter(([k, v]) => k !== TokenType.Doom && typeof v === 'number' && v > 0)
      .map(([k, v]) => ({ key: k, count: v as number }))

    return {
      agenda,
      name: lookupCardName(dbCards, agenda.id, agenda.id),
      stepLabel: `${agenda.sequence.step}${agenda.sequence.side.toLowerCase()}`,
      artId: agendaArtId(agenda),
      imageUrl: agendaImageUrl(agenda),
      currentDoom,
      effectiveDoom,
      threshold,
      pct,
      thresholdDrift,
      choiceIndex: agendaChoiceIndex(agenda),
      treacheryCount: agenda.treacheries?.length ?? 0,
      underCount,
      remaining,
      completed,
      extraTokens,
      modifierRows: wireModifierRows(wire),
      wireModifiers: wire.length ? JSON.stringify(wire) : undefined,
      wireStats: thresholdReading ? JSON.stringify([thresholdReading]) : undefined,
    }
  }),
)

// Acts
function actArtCode(act: Act): string {
  const side = act.sequence.side.toLowerCase().replace('a', '')
  const sidePart = act.id.endsWith(side) ? '' : side
  let newId = side === 'b' && act.id === 'c10607a' ? '10607' : act.id.replace(/^c/, '')
  if (sidePart === 'd') newId = newId.replace(/c$/, '')
  if (sidePart === 'f') newId = newId.replace(/e$/, '')
  if (sidePart === 'h') newId = newId.replace(/g$/, '')
  return `${newId}${sidePart}`
}

function actChoiceIndex(act: Act): number {
  const targetIdx = choices.value.findIndex(
    (c) => c.tag === MessageType.TARGET_LABEL && c.target.contents === act.id,
  )
  if (targetIdx !== -1) return targetIdx
  return choices.value.findIndex(
    (c) =>
      c.tag === MessageType.ABILITY_LABEL &&
      ((c.ability.source.sourceTag === 'OtherSource' &&
        c.ability.source.tag === 'ActSource' &&
        c.ability.source.contents === act.id) ||
        (c.ability.source.sourceTag === 'ProxySource' &&
          'contents' in c.ability.source.source &&
          c.ability.source.source.contents === act.id)),
  )
}

const actEntries = computed(() =>
  Object.values(props.game.acts ?? {}).map((act) => {
    const wire = toWireModifiers(presentableModifiers(act.modifiers), props.game)
    const code = actArtCode(act)
    const choiceIndex = actChoiceIndex(act)
    const clues = act.tokens?.[TokenType.Clue] ?? 0
    const resources = act.tokens?.[TokenType.Resource] ?? 0
    const remaining = (props.scenario.actStack?.[act.deckId] ?? []).length
    const completed = (props.scenario.completedActStack?.[act.deckId] ?? []).length
    const underCount =
      (props.scenario.cardsUnderActDeck?.length ?? 0) +
      (act.cardsUnderneath?.length ?? 0) +
      (props.scenario.cardsNextToActDeck?.length ?? 0)

    return {
      act,
      name: lookupCardName(dbCards, act.id, act.id),
      stepLabel: `${act.sequence.number}${act.sequence.side.toLowerCase()}`,
      artId: cardArt(code),
      imageUrl: cardImage(code),
      clues,
      resources,
      breaches: act.breaches ?? 0,
      keysCount: act.keys?.length ?? 0,
      treacheryCount: act.treacheries?.length ?? 0,
      underCount,
      remaining,
      completed,
      advanceReady: choiceIndex !== -1 && (act.advanceCost !== undefined || true),
      hasAdvanceCost: act.advanceCost !== undefined && act.advanceCost !== null,
      choiceIndex,
      modifierRows: wireModifierRows(wire),
      wireModifiers: wire.length ? JSON.stringify(wire) : undefined,
    }
  }),
)

// Encounter Deck & Victory Display
const encounterDeckCount = computed(() => props.scenario.encounterDeck?.length ?? 0)
const encounterDiscardCount = computed(() => props.scenario.discard?.length ?? 0)
const victoryCount = computed(() => props.scenario.victoryDisplay?.length ?? 0)

const encounterDeckChoiceIndex = computed(() =>
  choices.value.findIndex(
    (c) => c.tag === MessageType.TARGET_LABEL && c.target.tag === 'EncounterDeckTarget',
  ),
)

// Always-accessible strategic symbol token reference (hover any symbol for full effect, click for Chaos Bag)
const symbolTokenReference = computed(() =>
  buildScenarioSymbolTokenReference(props.game, props.scenario, dbCards, t, te),
)
const activeSymbolTokens = computed(() =>
  symbolTokenReference.value.filter((entry) => entry.count > 0 || entry.effectHtml),
)
</script>

<template>
  <header class="scenario-top-bar" :aria-label="t('hud.scenarioBar.ariaLabel')">
    <!-- Left: Scenario Reference + Global Totals -->
    <div class="stb-left">
      <div
        class="stb-scenario-chip"
        :data-image="referenceImageUrl"
        data-sideways="false"
        :title="t('hud.scenarioBar.referenceCard')"
      >
        <img
          :src="referenceImageUrl"
          alt=""
          class="stb-ref-thumb"
          draggable="false"
        />
        <span class="stb-scenario-name">{{ scenarioTitle }}</span>
      </div>

      <div class="stb-totals">
        <span class="stb-total-pill stb-total-pill--doom" :title="t('gameUi.totalDoom')">
          <img :src="imgsrc('doom.png')" alt="" class="stb-token-icon" />
          {{ game.totalDoom }}
        </span>
        <span class="stb-total-pill stb-total-pill--clue" :title="t('gameUi.totalClues')">
          <img :src="imgsrc('clue.png')" alt="" class="stb-token-icon" />
          {{ game.totalClues }}
        </span>
        <span v-if="blessCount > 0" class="stb-total-pill stb-total-pill--bag">
          <img :src="imgsrc('chaos-tokens/ct-bless.png')" alt="" class="stb-token-icon" />
          {{ blessCount }}
        </span>
        <span v-if="curseCount > 0" class="stb-total-pill stb-total-pill--bag">
          <img :src="imgsrc('chaos-tokens/ct-curse.png')" alt="" class="stb-token-icon" />
          {{ curseCount }}
        </span>
        <span v-if="frostCount > 0" class="stb-total-pill stb-total-pill--bag">
          <img :src="imgsrc('chaos-tokens/ct-frost.png')" alt="" class="stb-token-icon" />
          {{ frostCount }}
        </span>
        <span v-if="bloodCount > 0" class="stb-total-pill stb-total-pill--bag">
          <img :src="imgsrc('chaos-tokens/ct-blood.png')" alt="" class="stb-token-icon" />
          {{ bloodCount }}
        </span>
      </div>
    </div>

    <!-- Center: Agenda & Act Compact Progress Pills -->
    <div class="stb-center">
      <div
        v-for="item in agendaEntries"
        :key="item.agenda.id"
        :role="item.choiceIndex !== -1 ? 'button' : undefined"
        :tabindex="item.choiceIndex !== -1 ? 0 : undefined"
        class="stb-card-pill stb-card-pill--agenda"
        :class="{ 'stb-card-pill--actionable': item.choiceIndex !== -1 }"
        :data-image-id="item.artId"
        data-sideways="true"
        :data-modifiers="item.wireModifiers"
        :data-stats="item.wireStats"
        @click="item.choiceIndex !== -1 && emit('choose', item.choiceIndex)"
        @keydown.enter.prevent="item.choiceIndex !== -1 && emit('choose', item.choiceIndex)"
      >
        <div class="stb-card-pill__thumb-wrap">
          <img :src="item.imageUrl" alt="" class="stb-card-pill__thumb" draggable="false" />
          <ModifierPip
            v-if="item.modifierRows.length > 0"
            :rows="item.modifierRows"
            class="stb-mod-pip"
          />
        </div>
        <div class="stb-card-pill__body">
          <div class="stb-card-pill__top">
            <span class="stb-card-pill__tag stb-card-pill__tag--agenda">
              {{ t('gameUi.agenda') }} {{ item.stepLabel }}
            </span>
            <span v-if="item.remaining + item.completed > 0" class="stb-card-pill__stack">
              {{ item.completed + 1 }}/{{ item.completed + 1 + item.remaining }}
            </span>
            <span class="stb-card-pill__title">{{ item.name }}</span>
          </div>
          <div class="stb-card-pill__meta">
            <span
              v-if="item.threshold !== null"
              class="stb-doom-meter"
              :class="{
                'stb-doom-meter--raised': item.thresholdDrift > 0,
                'stb-doom-meter--lowered': item.thresholdDrift < 0,
              }"
            >
              <span class="stb-doom-meter__fill" :style="{ width: `${item.pct}%` }" />
              <span class="stb-doom-meter__text">
                {{ t('hud.scenarioBar.doomProgress', { current: item.effectiveDoom, threshold: item.threshold }) }}
              </span>
            </span>
            <span v-else class="stb-meta-badge">
              {{ t('token.Doom') }} {{ item.effectiveDoom }}
            </span>
            <span v-for="tk in item.extraTokens" :key="tk.key" class="stb-meta-badge">
              {{ tk.key }} {{ tk.count }}
            </span>
            <span v-if="item.treacheryCount > 0" class="stb-meta-badge stb-meta-badge--warn">
              {{ t('hud.scenarioBar.treacheriesCount', { count: item.treacheryCount }) }}
            </span>
            <span v-if="item.underCount > 0" class="stb-meta-badge">
              {{ t('hud.scenarioBar.underCount', { count: item.underCount }) }}
            </span>
          </div>
        </div>
      </div>

      <div
        v-for="item in actEntries"
        :key="item.act.id"
        :role="item.choiceIndex !== -1 ? 'button' : undefined"
        :tabindex="item.choiceIndex !== -1 ? 0 : undefined"
        class="stb-card-pill stb-card-pill--act"
        :class="{
          'stb-card-pill--actionable': item.choiceIndex !== -1,
          'stb-card-pill--advance': item.choiceIndex !== -1 && item.hasAdvanceCost,
        }"
        :data-image-id="item.artId"
        data-sideways="true"
        :data-modifiers="item.wireModifiers"
        @click="item.choiceIndex !== -1 && emit('choose', item.choiceIndex)"
        @keydown.enter.prevent="item.choiceIndex !== -1 && emit('choose', item.choiceIndex)"
      >
        <div class="stb-card-pill__thumb-wrap">
          <img :src="item.imageUrl" alt="" class="stb-card-pill__thumb" draggable="false" />
          <ModifierPip
            v-if="item.modifierRows.length > 0"
            :rows="item.modifierRows"
            class="stb-mod-pip"
          />
        </div>
        <div class="stb-card-pill__body">
          <div class="stb-card-pill__top">
            <span class="stb-card-pill__tag stb-card-pill__tag--act">
              {{ t('gameUi.act') }} {{ item.stepLabel }}
            </span>
            <span v-if="item.remaining + item.completed > 0" class="stb-card-pill__stack">
              {{ item.completed + 1 }}/{{ item.completed + 1 + item.remaining }}
            </span>
            <span class="stb-card-pill__title">{{ item.name }}</span>
          </div>
          <div class="stb-card-pill__meta">
            <span v-if="item.choiceIndex !== -1" class="stb-meta-badge stb-meta-badge--advance">
              ✦ {{ t('hud.scenarioBar.advanceReady') }}
            </span>
            <span v-if="item.clues > 0" class="stb-meta-badge stb-meta-badge--clue">
              {{ t('hud.scenarioBar.cluesCount', { count: item.clues }) }}
            </span>
            <span v-if="item.resources > 0" class="stb-meta-badge">
              {{ t('token.Resource') }} {{ item.resources }}
            </span>
            <span v-if="item.breaches > 0" class="stb-meta-badge stb-meta-badge--warn">
              {{ t('hud.scenarioBar.breachesCount', { count: item.breaches }) }}
            </span>
            <span v-if="item.keysCount > 0" class="stb-meta-badge">
              {{ t('hud.scenarioBar.keysCount', { count: item.keysCount }) }}
            </span>
            <span v-if="item.treacheryCount > 0" class="stb-meta-badge stb-meta-badge--warn">
              {{ t('hud.scenarioBar.treacheriesCount', { count: item.treacheryCount }) }}
            </span>
            <span v-if="item.underCount > 0" class="stb-meta-badge">
              {{ t('hud.scenarioBar.underCount', { count: item.underCount }) }}
            </span>
          </div>
        </div>
      </div>
    </div>

    <!-- Right: Encounter Deck / Discard / Victory / Shelf Toggle -->
    <div class="stb-right">
      <div
        v-if="activeSymbolTokens.length > 0"
        class="stb-symbol-strip"
        :aria-label="t('gameBar.chaosBag')"
      >
        <button
          v-for="sym in activeSymbolTokens"
          :key="sym.face"
          type="button"
          class="stb-symbol-chip"
          v-tooltip="sym.effectHtml ? { content: sym.effectHtml, html: true } : t('gameBar.chaosBag')"
          @click="emit('openChaosBag')"
        >
          <img :src="sym.image" :alt="sym.face" class="stb-symbol-chip__img" draggable="false" />
          <span v-if="sym.count > 0" class="stb-symbol-chip__count">×{{ sym.count }}</span>
        </button>
      </div>

      <div
        v-if="scenario.hasEncounterDeck"
        :role="encounterDeckChoiceIndex !== -1 ? 'button' : undefined"
        :tabindex="encounterDeckChoiceIndex !== -1 ? 0 : undefined"
        class="stb-util-btn"
        :class="{ 'stb-util-btn--actionable': encounterDeckChoiceIndex !== -1, 'stb-util-btn--passive': encounterDeckChoiceIndex === -1 }"
        :title="t('gameUi.encounterDeck')"
        @click="encounterDeckChoiceIndex !== -1 && emit('choose', encounterDeckChoiceIndex)"
        @keydown.enter.prevent="encounterDeckChoiceIndex !== -1 && emit('choose', encounterDeckChoiceIndex)"
      >
        <span>{{ t('gameUi.encounterDeck') }}</span>
        <strong>{{ encounterDeckCount }}</strong>
      </div>

      <button
        type="button"
        class="stb-util-btn"
        :disabled="encounterDiscardCount === 0"
        @click="emit('openEncounterDiscard')"
      >
        <span>{{ t('hud.scenarioBar.encounterDiscard') }}</span>
        <strong>{{ encounterDiscardCount }}</strong>
      </button>

      <button
        v-if="victoryCount > 0"
        type="button"
        class="stb-util-btn"
        @click="emit('openVictory')"
      >
        <span>{{ t('hud.scenarioBar.victory') }}</span>
        <strong>{{ victoryCount }}</strong>
      </button>

      <button
        type="button"
        class="stb-util-btn stb-util-btn--toggle"
        :class="{ 'stb-util-btn--open': shelfOpen || shelfAutoOpen }"
        :disabled="shelfAutoOpen"
        @click="emit('toggleShelf')"
      >
        <span>
          {{ shelfOpen || shelfAutoOpen ? t('hud.scenarioBar.hideCards') : t('hud.scenarioBar.showCards') }}
        </span>
        <span>{{ shelfOpen || shelfAutoOpen ? '▴' : '▾' }}</span>
      </button>
    </div>
  </header>
</template>

<style scoped>
.scenario-top-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 5px 10px;
  min-height: 46px;
  background: linear-gradient(180deg, rgba(16, 21, 30, 0.96), rgba(11, 15, 22, 0.94));
  border-bottom: 1px solid rgba(196, 169, 118, 0.34);
  color: #f3ead6;
  flex-wrap: wrap;
}

.stb-left,
.stb-center,
.stb-right {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.stb-center {
  flex: 1;
  justify-content: center;
  flex-wrap: wrap;
}

.stb-scenario-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 2px 8px 2px 3px;
  border-radius: 5px;
  background: rgba(26, 33, 46, 0.86);
  border: 1px solid rgba(196, 169, 118, 0.32);
  cursor: default;
}

.stb-ref-thumb {
  width: 24px;
  height: 32px;
  border-radius: 3px;
  object-fit: cover;
  border: 1px solid rgba(255, 255, 255, 0.2);
}

.stb-scenario-name {
  font-size: 0.78rem;
  font-weight: 700;
  color: #f5e8cc;
  max-width: 170px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.stb-totals {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.stb-total-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 7px;
  border-radius: 12px;
  font-size: 0.74rem;
  font-weight: 700;
  border: 1px solid rgba(196, 169, 118, 0.28);
  background: rgba(20, 26, 36, 0.9);
}

.stb-total-pill--doom {
  border-color: rgba(204, 86, 78, 0.55);
  color: #ffd3cc;
}

.stb-total-pill--clue {
  border-color: rgba(86, 204, 168, 0.55);
  color: #c8f7e8;
}

.stb-token-icon {
  width: 15px;
  height: 15px;
  object-fit: contain;
}

.stb-card-pill {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 3px 9px 3px 4px;
  border-radius: 6px;
  border: 1px solid rgba(196, 169, 118, 0.36);
  background: rgba(22, 28, 40, 0.9);
  color: #f4ebd6;
  text-align: left;
  max-width: 310px;
  cursor: default;
  transition: border-color 0.14s ease, box-shadow 0.14s ease;
}

.stb-card-pill:hover {
  border-color: rgba(243, 217, 153, 0.65);
}

.stb-card-pill--agenda {
  border-color: rgba(188, 78, 72, 0.55);
  background: linear-gradient(135deg, rgba(64, 24, 26, 0.78), rgba(20, 22, 30, 0.92));
}

.stb-card-pill--act {
  border-color: rgba(82, 168, 134, 0.55);
  background: linear-gradient(135deg, rgba(22, 54, 46, 0.78), rgba(20, 24, 32, 0.92));
}

.stb-card-pill--actionable {
  cursor: pointer;
  border-color: #f3d999;
  box-shadow: 0 0 10px rgba(243, 217, 153, 0.45);
}

.stb-card-pill--advance {
  border-color: #ffe28a;
  box-shadow: 0 0 14px rgba(255, 226, 138, 0.65);
}

.stb-card-pill__thumb-wrap {
  position: relative;
  flex-shrink: 0;
}

.stb-card-pill__thumb {
  width: 44px;
  height: 32px;
  border-radius: 4px;
  object-fit: cover;
  display: block;
  border: 1px solid rgba(255, 255, 255, 0.22);
}

.stb-mod-pip {
  position: absolute;
  top: -4px;
  right: -4px;
}

.stb-card-pill__body {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.stb-card-pill__top {
  display: flex;
  align-items: center;
  gap: 5px;
}

.stb-card-pill__tag {
  font-size: 0.62rem;
  font-weight: 800;
  padding: 0 4px;
  border-radius: 3px;
  flex-shrink: 0;
}

.stb-card-pill__tag--agenda {
  background: rgba(188, 56, 48, 0.68);
  color: #ffe5e0;
}

.stb-card-pill__tag--act {
  background: rgba(42, 132, 98, 0.68);
  color: #dcfcf0;
}

.stb-card-pill__stack {
  font-size: 0.62rem;
  font-weight: 700;
  color: rgba(243, 234, 214, 0.72);
  flex-shrink: 0;
}

.stb-card-pill__title {
  font-size: 0.75rem;
  font-weight: 700;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.stb-card-pill__meta {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
}

.stb-doom-meter {
  position: relative;
  display: inline-flex;
  align-items: center;
  min-width: 78px;
  padding: 1px 6px;
  border-radius: 4px;
  background: rgba(12, 14, 20, 0.85);
  border: 1px solid rgba(196, 86, 78, 0.45);
  overflow: hidden;
  font-size: 0.66rem;
  font-weight: 700;
}

.stb-doom-meter--raised {
  border-color: rgba(102, 224, 146, 0.65);
}

.stb-doom-meter--lowered {
  border-color: rgba(245, 110, 96, 0.8);
}

.stb-doom-meter__fill {
  position: absolute;
  inset: 0 auto 0 0;
  background: rgba(198, 58, 50, 0.55);
  pointer-events: none;
}

.stb-doom-meter__text {
  position: relative;
  z-index: 1;
}

.stb-meta-badge {
  font-size: 0.64rem;
  font-weight: 700;
  padding: 0 5px;
  border-radius: 3px;
  background: rgba(255, 255, 255, 0.1);
  color: #e6dac2;
}

.stb-meta-badge--advance {
  background: rgba(243, 217, 153, 0.25);
  color: #fff2b8;
  border: 1px solid rgba(243, 217, 153, 0.6);
}

.stb-meta-badge--clue {
  background: rgba(42, 132, 98, 0.35);
  color: #c2f7e4;
}

.stb-meta-badge--warn {
  background: rgba(196, 62, 54, 0.38);
  color: #ffd1cb;
}

.stb-util-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 8px;
  border-radius: 5px;
  border: 1px solid rgba(196, 169, 118, 0.32);
  background: rgba(22, 28, 40, 0.88);
  color: #e8dec8;
  font-size: 0.72rem;
  font-weight: 600;
  cursor: pointer;
}

.stb-util-btn--passive {
  cursor: default;
  opacity: 0.9;
}

.stb-util-btn:disabled {
  opacity: 0.55;
  cursor: default;
}

.stb-util-btn--actionable {
  border-color: #ffe28a;
  background: rgba(74, 58, 24, 0.92);
  color: #fff3c4;
  box-shadow: 0 0 10px rgba(255, 226, 138, 0.45);
}

.stb-util-btn--toggle:hover:not(:disabled) {
  border-color: rgba(243, 217, 153, 0.72);
}

.stb-util-btn--open {
  border-color: rgba(243, 217, 153, 0.65);
  background: rgba(46, 42, 30, 0.9);
}

.stb-symbol-strip {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 2px 5px;
  border-radius: 6px;
  background: rgba(18, 23, 34, 0.88);
  border: 1px solid rgba(196, 169, 118, 0.3);
}

.stb-symbol-chip {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px 4px;
  border-radius: 4px;
  border: 1px solid transparent;
  background: transparent;
  color: #f0e4c8;
  font-size: 0.68rem;
  font-weight: 700;
  cursor: pointer;
}

.stb-symbol-chip:hover {
  border-color: rgba(243, 217, 153, 0.65);
  background: rgba(68, 56, 30, 0.55);
}

.stb-symbol-chip__img {
  width: 19px;
  height: 19px;
  display: block;
}

.stb-symbol-chip__count {
  font-size: 0.65rem;
  color: rgba(243, 234, 214, 0.85);
}
</style>
