<script lang="ts" setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import ModifierPip from '@/arkham/components/ModifierPip.vue'
import { cardArt, cardImage } from '@/arkham/cardImages'
import { localizeEngineText } from '@/arkham/engineText'
import { imgsrc, replaceIcons } from '@/arkham/helpers'
import { handleI18n } from '@/arkham/i18n'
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
import { actionsToList } from '@/arkham/types/Action'
import type { Agenda } from '@/arkham/types/Agenda'
import * as ArkhamGame from '@/arkham/types/Game'
import type { Game } from '@/arkham/types/Game'
import { MessageType, type Message } from '@/arkham/types/Message'
import { usesHardExpertReference, type Scenario } from '@/arkham/types/Scenario'
import { TokenType } from '@/arkham/types/Token'
import { useDbCardStore } from '@/stores/dbCards'

interface CardActionBadge {
  index: number
  kind: 'action' | 'advance' | 'fast' | 'reaction' | 'target'
  iconClass: string | null
  label: string
  tooltipHtml: string | null
}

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

function formatAbilityTooltip(raw: string | null | undefined): string | null {
  if (!raw) return null
  const localized = raw.startsWith('$') ? handleI18n(raw, t) : localizeEngineText(raw)
  return replaceIcons(localized).replace(/_([^_]*)_/g, '<b>$1</b>')
}

function extractCardActions(
  entityId: string,
  sourceTag: 'AgendaSource' | 'ActSource',
  hasAdvanceCost: boolean,
): CardActionBadge[] {
  const result: CardActionBadge[] = []
  choices.value.forEach((c, index) => {
    if (c.tag === MessageType.TARGET_LABEL && c.target.contents === entityId) {
      result.push({
        index,
        kind: hasAdvanceCost ? 'advance' : 'target',
        iconClass: null,
        label: hasAdvanceCost ? t('hud.scenarioBar.advanceReady') : t('gameUi.choose'),
        tooltipHtml: null,
      })
      return
    }
    if (c.tag !== MessageType.ABILITY_LABEL) return
    const src = c.ability.source
    const matches =
      (src.sourceTag === 'OtherSource' && src.tag === sourceTag && src.contents === entityId) ||
      (src.sourceTag === 'ProxySource' && 'contents' in src.source && src.source.contents === entityId)
    if (!matches) return

    const rawType = c.ability.type
    const ty = rawType.tag === 'DelayedAbility' ? rawType.abilityType : rawType
    const tooltipHtml = formatAbilityTooltip(c.ability.tooltip)

    if (ty.tag === 'Objective') {
      result.push({
        index,
        kind: 'advance',
        iconClass: null,
        label: t('hud.scenarioBar.advanceReady'),
        tooltipHtml,
      })
      return
    }

    if (ty.tag === 'ActionAbility') {
      const actions = actionsToList(ty.actions)
      const primary = actions.find((a) => a !== 'Activate') ?? actions[0] ?? null
      const label = primary && te(primary) ? t(primary) : t('hud.investigatorHud.act')
      result.push({
        index,
        kind: 'action',
        iconClass: 'action-icon',
        label,
        tooltipHtml,
      })
      return
    }

    if (ty.tag === 'FastAbility') {
      result.push({
        index,
        kind: 'fast',
        iconClass: 'free-icon',
        label: t('hud.dock.fastBadge'),
        tooltipHtml,
      })
      return
    }

    if (
      ty.tag === 'ReactionAbility' ||
      ty.tag === 'ConstantReaction' ||
      ty.tag === 'CustomizationReaction'
    ) {
      result.push({
        index,
        kind: 'reaction',
        iconClass: 'reaction-icon',
        label: t('hud.dock.reactionBadge'),
        tooltipHtml,
      })
      return
    }

    result.push({
      index,
      kind: 'action',
      iconClass: null,
      label: t('gameUi.choose'),
      tooltipHtml,
    })
  })
  return result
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
    const isFlipped = agenda.flipped || agenda.sequence.side.toLowerCase() === 'b'
    const actions = extractCardActions(agenda.id, 'AgendaSource', false)
    const primaryChoiceIndex = actions.length === 1 ? actions[0].index : -1
    const name = lookupCardName(dbCards, agenda.id, agenda.id)
    const stepLabel = `${agenda.sequence.step}${agenda.sequence.side.toLowerCase()}`

    return {
      agenda,
      name,
      stepLabel,
      ariaLabel: `${t('gameUi.agenda')} ${stepLabel} — ${name}`,
      artId: agendaArtId(agenda),
      imageUrl: agendaImageUrl(agenda),
      artCrop: isFlipped ? 'full' : 'left',
      currentDoom,
      effectiveDoom,
      threshold,
      pct,
      thresholdDrift,
      actions,
      primaryChoiceIndex,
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

const actEntries = computed(() =>
  Object.values(props.game.acts ?? {}).map((act) => {
    const wire = toWireModifiers(presentableModifiers(act.modifiers), props.game)
    const code = actArtCode(act)
    const hasAdvanceCost = act.advanceCost !== undefined && act.advanceCost !== null
    const actions = extractCardActions(act.id, 'ActSource', hasAdvanceCost)
    const primaryChoiceIndex = actions.length === 1 ? actions[0].index : -1
    const clues = act.tokens?.[TokenType.Clue] ?? 0
    const resources = act.tokens?.[TokenType.Resource] ?? 0
    const remaining = (props.scenario.actStack?.[act.deckId] ?? []).length
    const completed = (props.scenario.completedActStack?.[act.deckId] ?? []).length
    const underCount =
      (props.scenario.cardsUnderActDeck?.length ?? 0) +
      (act.cardsUnderneath?.length ?? 0) +
      (props.scenario.cardsNextToActDeck?.length ?? 0)
    const sideLower = act.sequence.side.toLowerCase()
    const isFrontSide = sideLower === 'a' || sideLower === 'c' || sideLower === 'e' || sideLower === 'g'
    const name = lookupCardName(dbCards, act.id, act.id)
    const stepLabel = `${act.sequence.number}${sideLower}`

    return {
      act,
      name,
      stepLabel,
      ariaLabel: `${t('gameUi.act')} ${stepLabel} — ${name}`,
      artId: cardArt(code),
      imageUrl: cardImage(code),
      artCrop: isFrontSide ? 'right' : 'full',
      clues,
      resources,
      breaches: act.breaches ?? 0,
      keysCount: act.keys?.length ?? 0,
      treacheryCount: act.treacheries?.length ?? 0,
      underCount,
      remaining,
      completed,
      hasAdvanceCost,
      hasAdvanceAction: actions.some((a) => a.kind === 'advance'),
      actions,
      primaryChoiceIndex,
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

    <!-- Center: Agenda & Act Artwork Cards -->
    <div class="stb-center">
      <div
        v-for="item in agendaEntries"
        :key="item.agenda.id"
        :role="item.primaryChoiceIndex !== -1 ? 'button' : undefined"
        :tabindex="item.primaryChoiceIndex !== -1 ? 0 : undefined"
        :aria-label="item.ariaLabel"
        class="stb-card-pill stb-card-pill--agenda"
        :class="{ 'stb-card-pill--actionable': item.actions.length > 0 }"
        :data-image-id="item.artId"
        data-sideways="true"
        :data-modifiers="item.wireModifiers"
        :data-stats="item.wireStats"
        @click="item.primaryChoiceIndex !== -1 && emit('choose', item.primaryChoiceIndex)"
        @keydown.enter.prevent="item.primaryChoiceIndex !== -1 && emit('choose', item.primaryChoiceIndex)"
      >
        <div class="stb-card-pill__thumb-wrap">
          <div class="stb-card-pill__thumb-frame">
            <img
              :src="item.imageUrl"
              alt=""
              class="stb-card-pill__thumb"
              :class="`stb-card-pill__thumb--${item.artCrop}`"
              draggable="false"
            />
          </div>
          <ModifierPip
            v-if="item.modifierRows.length > 0"
            :rows="item.modifierRows"
            class="stb-mod-pip"
          />
        </div>
        <div class="stb-card-pill__body">
          <div class="stb-card-pill__title">{{ item.name }}</div>
          <div class="stb-card-pill__meta">
            <span
              v-if="item.threshold !== null"
              class="stb-doom-meter"
              :class="{
                'stb-doom-meter--raised': item.thresholdDrift > 0,
                'stb-doom-meter--lowered': item.thresholdDrift < 0,
              }"
              :title="t('token.Doom')"
            >
              <span class="stb-doom-meter__fill" :style="{ width: `${item.pct}%` }" />
              <img :src="imgsrc('doom.png')" alt="" class="stb-doom-icon" draggable="false" />
              <span class="stb-doom-meter__text">{{ item.effectiveDoom }} / {{ item.threshold }}</span>
            </span>
            <span v-else class="stb-doom-meter stb-doom-meter--open" :title="t('token.Doom')">
              <img :src="imgsrc('doom.png')" alt="" class="stb-doom-icon" draggable="false" />
              <span class="stb-doom-meter__text">{{ item.effectiveDoom }}</span>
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
        <div v-if="item.actions.length > 0" class="stb-card-pill__actions">
          <button
            v-for="act in item.actions"
            :key="act.index"
            type="button"
            class="stb-action-btn"
            :class="`stb-action-btn--${act.kind}`"
            v-tooltip="act.tooltipHtml ? { content: act.tooltipHtml, html: true } : undefined"
            @click.stop="emit('choose', act.index)"
          >
            <i v-if="act.iconClass" :class="act.iconClass" class="stb-action-btn__icon" aria-hidden="true" />
            <span v-else class="stb-action-btn__glyph" aria-hidden="true">✦</span>
            <span>{{ act.label }}</span>
          </button>
        </div>
      </div>

      <div
        v-for="item in actEntries"
        :key="item.act.id"
        :role="item.primaryChoiceIndex !== -1 ? 'button' : undefined"
        :tabindex="item.primaryChoiceIndex !== -1 ? 0 : undefined"
        :aria-label="item.ariaLabel"
        class="stb-card-pill stb-card-pill--act"
        :class="{
          'stb-card-pill--actionable': item.actions.length > 0,
          'stb-card-pill--advance': item.hasAdvanceAction,
        }"
        :data-image-id="item.artId"
        data-sideways="true"
        :data-modifiers="item.wireModifiers"
        @click="item.primaryChoiceIndex !== -1 && emit('choose', item.primaryChoiceIndex)"
        @keydown.enter.prevent="item.primaryChoiceIndex !== -1 && emit('choose', item.primaryChoiceIndex)"
      >
        <div class="stb-card-pill__thumb-wrap">
          <div class="stb-card-pill__thumb-frame">
            <img
              :src="item.imageUrl"
              alt=""
              class="stb-card-pill__thumb"
              :class="`stb-card-pill__thumb--${item.artCrop}`"
              draggable="false"
            />
          </div>
          <ModifierPip
            v-if="item.modifierRows.length > 0"
            :rows="item.modifierRows"
            class="stb-mod-pip"
          />
        </div>
        <div class="stb-card-pill__body">
          <div class="stb-card-pill__title">{{ item.name }}</div>
          <div
            v-if="item.clues > 0 || item.resources > 0 || item.breaches > 0 || item.keysCount > 0 || item.treacheryCount > 0 || item.underCount > 0"
            class="stb-card-pill__meta"
          >
            <span v-if="item.clues > 0" class="stb-meta-badge stb-meta-badge--clue" :title="t('token.Clue')">
              <img :src="imgsrc('clue.png')" alt="" class="stb-meta-icon" draggable="false" />
              {{ item.clues }}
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
        <div v-if="item.actions.length > 0" class="stb-card-pill__actions">
          <button
            v-for="act in item.actions"
            :key="act.index"
            type="button"
            class="stb-action-btn"
            :class="`stb-action-btn--${act.kind}`"
            v-tooltip="act.tooltipHtml ? { content: act.tooltipHtml, html: true } : undefined"
            @click.stop="emit('choose', act.index)"
          >
            <i v-if="act.iconClass" :class="act.iconClass" class="stb-action-btn__icon" aria-hidden="true" />
            <span v-else class="stb-action-btn__glyph" aria-hidden="true">✦</span>
            <span>{{ act.label }}</span>
          </button>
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
  gap: 12px;
  padding: 6px 12px;
  min-height: 66px;
  background: linear-gradient(180deg, rgba(16, 21, 30, 0.97), rgba(10, 14, 21, 0.95));
  border-bottom: 1px solid rgba(196, 169, 118, 0.36);
  color: #f3ead6;
  flex-wrap: wrap;
}

.stb-left,
.stb-center,
.stb-right {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.stb-center {
  flex: 1;
  justify-content: center;
  flex-wrap: wrap;
  gap: 10px;
}

.stb-scenario-chip {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 3px 10px 3px 4px;
  border-radius: 6px;
  background: rgba(24, 31, 44, 0.88);
  border: 1px solid rgba(196, 169, 118, 0.34);
  cursor: default;
}

.stb-ref-thumb {
  width: 30px;
  height: 42px;
  border-radius: 3px;
  object-fit: cover;
  border: 1px solid rgba(255, 255, 255, 0.22);
}

.stb-scenario-name {
  font-size: 0.82rem;
  font-weight: 700;
  color: #f5e8cc;
  max-width: 175px;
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
  gap: 10px;
  padding: 4px 12px 4px 4px;
  border-radius: 7px;
  border: 1px solid rgba(196, 169, 118, 0.36);
  background: rgba(20, 25, 36, 0.92);
  color: #f4ebd6;
  text-align: left;
  min-height: 58px;
  max-width: 420px;
  cursor: default;
  transition: border-color 0.14s ease, box-shadow 0.14s ease, transform 0.14s ease;
}

.stb-card-pill:hover {
  border-color: rgba(243, 217, 153, 0.72);
}

.stb-card-pill--agenda {
  border-color: rgba(192, 82, 74, 0.58);
  background: linear-gradient(135deg, rgba(66, 22, 24, 0.84), rgba(18, 21, 29, 0.94));
}

.stb-card-pill--act {
  border-color: rgba(78, 170, 134, 0.58);
  background: linear-gradient(135deg, rgba(20, 56, 46, 0.84), rgba(18, 22, 30, 0.94));
}

.stb-card-pill--actionable {
  cursor: pointer;
  border-color: #f3d999;
  box-shadow: 0 0 12px rgba(243, 217, 153, 0.42);
}

.stb-card-pill--advance {
  border-color: #ffe28a;
  box-shadow: 0 0 16px rgba(255, 226, 138, 0.65);
}

.stb-card-pill__thumb-wrap {
  position: relative;
  flex-shrink: 0;
}

.stb-card-pill__thumb-frame {
  position: relative;
  width: 92px;
  height: 52px;
  border-radius: 5px;
  overflow: hidden;
  border: 1px solid rgba(255, 255, 255, 0.24);
  background: rgba(8, 10, 15, 0.9);
}

.stb-card-pill__thumb {
  display: block;
  object-fit: cover;
}

.stb-card-pill__thumb--left {
  position: absolute;
  left: 0;
  top: -12%;
  width: 205%;
  height: 128%;
  max-width: none;
  object-position: left center;
}

.stb-card-pill__thumb--right {
  position: absolute;
  right: 0;
  top: -12%;
  width: 205%;
  height: 128%;
  max-width: none;
  object-position: right center;
}

.stb-card-pill__thumb--full {
  width: 100%;
  height: 100%;
  object-position: center;
}

.stb-mod-pip {
  position: absolute;
  top: -4px;
  right: -4px;
  z-index: 2;
}

.stb-card-pill__body {
  min-width: 0;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 4px;
}

.stb-card-pill__title {
  font-size: 0.84rem;
  font-weight: 700;
  line-height: 1.2;
  color: #f9f0dc;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 200px;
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
  gap: 5px;
  min-width: 68px;
  padding: 2px 8px 2px 5px;
  border-radius: 999px;
  background: rgba(12, 14, 20, 0.88);
  border: 1px solid rgba(196, 86, 78, 0.52);
  overflow: hidden;
  font-size: 0.74rem;
  font-weight: 700;
  color: #ffe2dc;
}

.stb-doom-meter--open {
  min-width: auto;
}

.stb-doom-meter--raised {
  border-color: rgba(102, 224, 146, 0.7);
}

.stb-doom-meter--lowered {
  border-color: rgba(245, 110, 96, 0.85);
}

.stb-doom-meter__fill {
  position: absolute;
  inset: 0 auto 0 0;
  background: rgba(198, 58, 50, 0.52);
  pointer-events: none;
}

.stb-doom-icon {
  position: relative;
  z-index: 1;
  width: 15px;
  height: 15px;
  object-fit: contain;
  flex-shrink: 0;
}

.stb-doom-meter__text {
  position: relative;
  z-index: 1;
  font-variant-numeric: tabular-nums;
}

.stb-meta-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 0.68rem;
  font-weight: 700;
  padding: 1px 6px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.1);
  color: #e6dac2;
}

.stb-meta-icon {
  width: 13px;
  height: 13px;
  object-fit: contain;
}

.stb-meta-badge--clue {
  background: rgba(42, 132, 98, 0.4);
  border: 1px solid rgba(86, 204, 168, 0.45);
  color: #d2fbf0;
}

.stb-meta-badge--warn {
  background: rgba(196, 62, 54, 0.38);
  color: #ffd1cb;
}

.stb-card-pill__actions {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  margin-left: 2px;
  flex-shrink: 0;
}

.stb-action-btn {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 5px 10px;
  border-radius: 6px;
  border: 1px solid #f5d887;
  background: linear-gradient(180deg, rgba(164, 122, 34, 0.94), rgba(108, 76, 18, 0.96));
  color: #fff8de;
  font-size: 0.76rem;
  font-weight: 800;
  line-height: 1.1;
  white-space: nowrap;
  cursor: pointer;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.45), 0 0 10px rgba(245, 216, 135, 0.35);
  transition: transform 0.12s ease, filter 0.12s ease, box-shadow 0.12s ease;
}

.stb-action-btn:hover {
  transform: translateY(-1px);
  filter: brightness(1.1);
  box-shadow: 0 3px 10px rgba(0, 0, 0, 0.5), 0 0 14px rgba(255, 226, 138, 0.55);
}

.stb-action-btn--advance {
  border-color: #ffe799;
  background: linear-gradient(180deg, rgba(46, 148, 108, 0.95), rgba(26, 98, 72, 0.96));
  color: #effff8;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.45), 0 0 12px rgba(104, 232, 180, 0.45);
}

.stb-action-btn--fast,
.stb-action-btn--reaction {
  border-color: rgba(243, 217, 153, 0.85);
  background: linear-gradient(180deg, rgba(64, 86, 128, 0.94), rgba(38, 52, 82, 0.96));
  color: #eef4ff;
}

.stb-action-btn__icon {
  font-style: normal;
  font-size: 0.9rem;
  line-height: 1;
}

.stb-action-btn__icon::before {
  margin-right: 1px;
}

.stb-action-btn__glyph {
  font-size: 0.78rem;
  line-height: 1;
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
