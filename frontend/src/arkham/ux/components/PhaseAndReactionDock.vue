<script lang="ts" setup>
import { deckTopOwnsChoices, discardOwnsChoices } from '@/arkham/pileChoice'
import WideCardTile from '@/arkham/ux/components/WideCardTile.vue'
import MuteSkipButton from '@/arkham/ux/components/MuteSkipButton.vue'
import { computed, inject, ref, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ForwardIcon } from '@heroicons/vue/20/solid'
import { useActionHub } from '@/arkham/composables/useActionHub'
import { useBoardHighlight } from '@/arkham/composables/useBoardHighlight'
import {
  formatChoiceDescriptionHtml,
  choiceRowTitle,
  resolveEntityOverlayImageId,
  resolveEntityThumbnailUrl,
} from '@/arkham/interpreter/choiceDisplay'
import { mutedCardCodes, reactionStackOf, type InterpretedChoice, type SeatQuestionSummary } from '@/arkham/interpreter'
import { localizedInvestigatorName } from '@/arkham/investigatorName'
import type { Game } from '@/arkham/types/Game'
import * as ArkhamGame from '@/arkham/types/Game'
import { useDbCardStore } from '@/stores/dbCards'

const props = defineProps<{
  game: Game
  playerId: string
}>()

const emit = defineEmits<{
  choose: [index: number]
}>()

const { t, te } = useI18n()
const dbCards = useDbCardStore()
const { hub } = useActionHub(
  () => props.game,
  () => props.playerId,
)
const highlight = useBoardHighlight()

const solo = inject<Ref<boolean>>('solo')
const switchInvestigator = inject<((playerId: string) => void)>('switchInvestigator')
const skipAllTriggers = inject<(() => void)>('skipAllTriggers')
const skipAllAvailable = inject<Ref<boolean>>('skipAllAvailable')
const skipAllInProgress = inject<Ref<boolean>>('skipAllInProgress')
const uiLock = inject<Ref<boolean>>('uiLock', ref(false))

// While the skill test owns the screen it shows the reaction/timing UI itself,
// so the right-rail duplicate panel stays out (one place for triggers). Forced-only
// questions are the centre modal's (ForcedTriggerFocusModal).
// A pile every choice is about (a discard pile, the deck's revealed top card) owns them too: its
// list opens and holds them (pileChoice.ts).
const skillTestOwnsReactions = computed(() => {
  if (uiLock.value) return false
  if (hub.value.surface === 'skillTest' || hub.value.surface === 'forcedTriggers') return true
  const investigator = hub.value.investigatorId ? props.game.investigators[hub.value.investigatorId] : null
  const choices = ArkhamGame.choices(props.game, props.playerId)
  return !!investigator && (discardOwnsChoices(props.game, investigator, choices) || deckTopOwnsChoices(investigator, choices))
})

const phase = computed(() => props.game.phase)
const phaseStep = computed(() => props.game.phaseStep)

const stack = computed(() => reactionStackOf(hub.value, mutedCardCodes(props.game, props.playerId)))

const triggerGroups = computed(() => {
  const groups: Array<{
    kind: 'forced' | 'objective' | 'reaction' | 'fast' | 'other'
    badge: string
    items: InterpretedChoice[]
  }> = []

  if (stack.value.forced.length > 0) {
    groups.push({
      kind: 'forced',
      badge: t('hud.dock.forcedBadge'),
      items: stack.value.forced,
    })
  }
  if (stack.value.objectives.length > 0) {
    groups.push({
      kind: 'objective',
      badge: t('hud.dock.objectiveBadge'),
      items: stack.value.objectives,
    })
  }
  if (stack.value.reactions.length > 0) {
    groups.push({
      kind: 'reaction',
      badge: t('hud.dock.reactionBadge'),
      items: stack.value.reactions,
    })
  }
  if (stack.value.fasts.length > 0) {
    groups.push({
      kind: 'fast',
      badge: t('hud.dock.fastBadge'),
      items: stack.value.fasts,
    })
  }
  if (stack.value.other.length > 0) {
    groups.push({
      kind: 'other',
      badge: t('hud.dock.triggerBadge'),
      items: stack.value.other,
    })
  }
  return groups
})

const hasTriggers = computed(() => triggerGroups.value.length > 0 || stack.value.skipChoice !== null)
const showSkipAll = computed(
  () => Boolean(stack.value.skipChoice && skipAllAvailable?.value && !skipAllInProgress?.value),
)

// What the stack offers, not the engine's window names ("차례 중 · 신속 플레이어 행동 기회"):
// engine terms are never shown (AGENTS.md, Screen rules: text choices).
const windowHeader = computed(() => {
  if (stack.value.forced.length > 0) return t('hud.dock.forcedHeader')
  if (stack.value.reactions.length > 0) return t('hud.dock.reactionHeader')
  if (stack.value.objectives.length > 0) return t('hud.dock.objectiveHeader')
  if (stack.value.fasts.length > 0) return t('hud.dock.fastHeader')
  return t('hud.dock.timingHeader')
})

// Whom the table waits on is the table-status hub's (TurnIndicator). These stay on the
// board's hub: the seats a one-player, many-seat game can switch to and answer now.
const otherSeatAlerts = computed(() => {
  if (!canSwitchSeat()) return []
  return hub.value.seatQuestions.filter(
    (seat) =>
      !seat.isCurrentPlayer &&
      (seat.hasForced || seat.hasReaction || !seat.isSkippable),
  )
})

function seatName(seat: SeatQuestionSummary): string {
  if (!seat.investigatorId) return seat.playerId
  const inv = props.game.investigators?.[seat.investigatorId]
  return inv?.name?.title ? localizedInvestigatorName(inv.name.title) : seat.investigatorId
}

function seatBadgeText(seat: SeatQuestionSummary): string {
  if (seat.hasForced) return t('Forced')
  if (seat.hasReaction) return t('Reaction')
  if (seat.surface === 'damageAssignment') return t('hud.dock.seatDamage')
  if (seat.surface === 'skillTest') return t('hud.dock.seatTest')
  return t('hud.dock.seatAction')
}

function canSwitchSeat(): boolean {
  return Boolean(solo?.value && switchInvestigator)
}

function onSelectSeat(seat: SeatQuestionSummary) {
  if (canSwitchSeat() && switchInvestigator) {
    switchInvestigator(seat.playerId)
  }
}

function itemThumbnail(item: InterpretedChoice): string | null {
  return (
    resolveEntityThumbnailUrl(props.game, item.sourceRef, 130) ??
    resolveEntityThumbnailUrl(props.game, item.targetRef, 130)
  )
}

function itemOverlayId(item: InterpretedChoice): string | undefined {
  return (
    resolveEntityOverlayImageId(props.game, item.sourceRef) ??
    resolveEntityOverlayImageId(props.game, item.targetRef)
  )
}

function itemTitle(item: InterpretedChoice): string {
  return choiceRowTitle(item, props.game, dbCards, t, te)
}

function itemDescHtml(item: InterpretedChoice): string | null {
  return formatChoiceDescriptionHtml(item, t, dbCards)
}

function onHoverItem(item: InterpretedChoice) {
  highlight.setHoverIds(item.highlightIds)
}

function onLeaveItem() {
  highlight.clearHover()
}

function triggerChoice(index: number) {
  highlight.clearHover()
  emit('choose', index)
}
</script>

<template>
  <aside class="phase-reaction-dock" :aria-label="t('hud.dock.ariaLabel')">
    <div v-if="!skillTestOwnsReactions && (hasTriggers || otherSeatAlerts.length > 0)" class="reaction-stack-panel" data-game-actionable="true">
      <div v-if="hasTriggers" class="stack-header" :class="{ 'stack-header--forced': stack.forced.length > 0, 'stack-header--reaction': stack.forced.length === 0 && stack.reactions.length > 0 }">
        <span class="stack-header__title">{{ windowHeader }}</span>
        <span v-if="stack.forced.length + stack.reactions.length + stack.fasts.length + stack.objectives.length > 0" class="stack-header__count">
          {{ stack.forced.length + stack.reactions.length + stack.fasts.length + stack.objectives.length + stack.other.length }}
        </span>
      </div>

      <div v-for="group in triggerGroups" :key="group.kind" class="trigger-group">
        <WideCardTile
          v-for="item in group.items"
          :key="item.index"
          :title="itemTitle(item)"
          :image="itemThumbnail(item)"
          :overlay-id="itemOverlayId(item)"
          :badge="group.badge"
          :tone="group.kind"
          :note="item.sourceRef?.isGhost ? t('hud.dock.resolving') : null"
          :desc-html="itemDescHtml(item)"
          @mouseenter="onHoverItem(item)"
          @mouseleave="onLeaveItem"
          @click="triggerChoice(item.index)"
        />
      </div>

      <!-- With no skip (an action window) the row keeps only 🔕▾, the one way to mute a card. -->
      <div v-if="hasTriggers" class="skip-trigger-row" :class="{ 'skip-trigger-row--mute-only': !stack.skipChoice }">
        <button
          v-if="stack.skipChoice"
          type="button"
          class="skip-trigger-btn"
          :disabled="Boolean(skipAllInProgress)"
          @click="triggerChoice(stack.skipChoice.index)"
        >
          {{
            stack.skipChoice.message.tag === 'SkipTriggersButton'
              ? t('investigator.skipTriggers')
              : itemTitle(stack.skipChoice)
          }}
        </button>
        <button
          v-if="showSkipAll && skipAllTriggers"
          type="button"
          class="skip-all-btn"
          v-tooltip="$t('investigator.skipAllTriggers')"
          :aria-label="$t('investigator.skipAllTriggers')"
          @click="skipAllTriggers()"
        >
          <ForwardIcon class="skip-all-btn__icon" aria-hidden="true" />
        </button>
        <MuteSkipButton :game="game" :playerId="playerId" />
      </div>

      <div v-if="otherSeatAlerts.length > 0" class="other-seat-alerts">
        <button
          v-for="seat in otherSeatAlerts"
          :key="seat.playerId"
          type="button"
          class="seat-alert-btn"
          :disabled="!canSwitchSeat()"
          @click="onSelectSeat(seat)"
        >
          <span class="seat-alert-btn__badge">{{ seatBadgeText(seat) }}</span>
          <span class="seat-alert-btn__name">{{ seatName(seat) }}</span>
          <span v-if="canSwitchSeat()" class="seat-alert-btn__arrow">→</span>
        </button>
      </div>
    </div>

    <div class="phases">
      <div class="phase phase-mythos" :class="{ 'active-phase': phase === 'MythosPhase' }">
        <div class="phase-header" v-tooltip.left="$t('phase.mythosPhase')">
          <span class="phase-numeral">I</span>
          <span class="phase-name">{{ $t('phase.mythosPhase') }}</span>
        </div>
        <div class="subphases">
          <div v-tooltip.left="$t('phase.mythosPhaseBeginsStep')" :class="{ current: phaseStep?.contents === 'MythosPhaseBeginsStep' }">1.1</div>
          <div v-tooltip.left="$t('phase.placeDoomOnAgendaStep')" :class="{ current: phaseStep?.contents === 'PlaceDoomOnAgendaStep' }">1.2</div>
          <div v-tooltip.left="$t('phase.checkDoomThresholdStep')" :class="{ current: phaseStep?.contents === 'CheckDoomThresholdStep' }">1.3</div>
          <div v-tooltip.left="$t('phase.eachInvestigatorDrawsEncounterCardStep')" :class="{ current: phaseStep?.contents === 'EachInvestigatorDrawsEncounterCardStep' }">1.4</div>
          <div v-tooltip.left="$t('phase.playerWindow')" :class="{ current: phaseStep?.contents === 'MythosPhaseWindow' }"><i class="fast-icon" /></div>
          <div v-tooltip.left="$t('phase.mythosPhaseEndsStep')" :class="{ current: phaseStep?.contents === 'MythosPhaseEndsStep' }">1.5</div>
        </div>
      </div>

      <div class="phase phase-investigation" :class="{ 'active-phase': phase === 'InvestigationPhase' }">
        <div class="phase-header" v-tooltip.left="$t('phase.investigationPhase')">
          <span class="phase-numeral">II</span>
          <span class="phase-name">{{ $t('phase.investigationPhase') }}</span>
        </div>
        <div class="subphases">
          <div v-tooltip.left="$t('phase.investigationPhaseBeginsStep')" :class="{ current: phaseStep?.contents === 'InvestigationPhaseBeginsStep' }">2.1</div>
          <div v-tooltip.left="$t('phase.playerWindow')" :class="{ current: phaseStep?.contents === 'InvestigationPhaseBeginsWindow' }"><i class="fast-icon" /></div>
          <div v-tooltip.left="$t('phase.nextInvestigatorsTurnBeginsStep')" :class="{ current: phaseStep?.contents === 'NextInvestigatorsTurnBeginsStep' }">2.2</div>
          <div v-tooltip.left="$t('phase.playerWindow')" :class="{ current: phaseStep?.contents === 'NextInvestigatorsTurnBeginsWindow' }"><i class="fast-icon" /></div>
          <div v-tooltip.left="$t('phase.investigatorTakesActionStep')" :class="{ current: phaseStep?.contents === 'InvestigatorTakesActionStep' }">2.2.1</div>
          <div v-tooltip.left="$t('phase.investigatorsTurnEndsStep')" :class="{ current: phaseStep?.contents === 'InvestigatorsTurnEndsStep' }">2.2.2</div>
          <div v-tooltip.left="$t('phase.investigationPhaseEndsStep')" :class="{ current: phaseStep?.contents === 'InvestigationPhaseEndsStep' }">2.3</div>
        </div>
      </div>

      <div class="phase phase-enemy" :class="{ 'active-phase': phase === 'EnemyPhase' }">
        <div class="phase-header" v-tooltip.left="$t('phase.enemyPhase')">
          <span class="phase-numeral">III</span>
          <span class="phase-name">{{ $t('phase.enemyPhase') }}</span>
        </div>
        <div class="subphases">
          <div v-tooltip.left="$t('phase.enemyPhaseBeginsStep')" :class="{ current: phaseStep?.contents === 'EnemyPhaseBeginsStep' }">3.1</div>
          <div v-tooltip.left="$t('phase.hunterEnemiesMoveStep')" :class="{ current: phaseStep?.contents === 'HunterEnemiesMoveStep' }">3.2 <span v-if="phaseStep?.contents === 'HunterEnemiesMoveStep'">{{ $t('phase.hunterEnemiesMoveStep') }}</span></div>
          <div v-tooltip.left="$t('phase.playerWindow')" :class="{ current: phaseStep?.contents === 'ResolveAttacksWindow' }"><i class="fast-icon" /></div>
          <div v-tooltip.left="$t('phase.resolveAttacksStep')" :class="{ current: phaseStep?.contents === 'ResolveAttacksStep' }">3.3</div>
          <div v-tooltip.left="$t('phase.playerWindow')" :class="{ current: phaseStep?.contents === 'AfterResolveAttacksWindow' }"><i class="fast-icon" /></div>
          <div v-tooltip.left="$t('phase.enemyPhaseEndsStep')" :class="{ current: phaseStep?.contents === 'EnemyPhaseEndsStep' }">3.4</div>
        </div>
      </div>

      <div class="phase phase-upkeep" :class="{ 'active-phase': phase === 'UpkeepPhase' }">
        <div class="phase-header" v-tooltip.left="$t('phase.upkeepPhase')">
          <span class="phase-numeral">IV</span>
          <span class="phase-name">{{ $t('phase.upkeepPhase') }}</span>
        </div>
        <div class="subphases">
          <div v-tooltip.left="$t('phase.upkeepPhaseBeginsStep')" :class="{ current: phaseStep?.contents === 'UpkeepPhaseBeginsStep' }">4.1</div>
          <div v-tooltip.left="$t('phase.playerWindow')" :class="{ current: phaseStep?.contents === 'UpkeepPhaseBeginsWindow' }"><i class="fast-icon" /></div>
          <div v-tooltip.left="$t('phase.resetActionsStep')" :class="{ current: phaseStep?.contents === 'ResetActionsStep' }">4.2</div>
          <div v-tooltip.left="$t('phase.readyExhaustedStep')" :class="{ current: phaseStep?.contents === 'ReadyExhaustedStep' }">4.3</div>
          <div v-tooltip.left="$t('phase.drawCardAndGainResourceStep')" :class="{ current: phaseStep?.contents === 'DrawCardAndGainResourceStep' }">4.4</div>
          <div v-tooltip.left="$t('phase.checkHandSizeStep')" :class="{ current: phaseStep?.contents === 'CheckHandSizeStep' }">4.5</div>
          <div v-tooltip.left="$t('phase.upkeepPhaseEndsStep')" :class="{ current: phaseStep?.contents === 'UpkeepPhaseEndsStep' }">4.6</div>
        </div>
      </div>
    </div>
  </aside>
</template>

<style scoped>
.phase-reaction-dock {
  position: relative;
  flex-shrink: 0;
  width: 52px;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  justify-content: stretch;
  background: linear-gradient(180deg, rgba(12, 16, 24, 0.96), rgba(8, 11, 17, 0.98));
  border-left: 1px solid rgba(196, 169, 118, 0.32);
  z-index: 1045;
}

.phases {
  display: flex;
  flex-direction: column;
  flex: 1;
  height: 100%;
  user-select: none;

  /* A phone has no room for the phase column in either orientation (a fold held either way
     laid it over the investigator row and the hand); the phase shows as the round's title. */
  @media (max-width: 1100px) {
    display: none;
  }
}

.phase {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
  border-bottom: 1px solid rgba(196, 169, 118, 0.22);
  background: rgba(12, 16, 24, 0.55);
  transition: background 0.2s ease;
}

.phase:last-child {
  border-bottom: none;
}

.phase-header {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  padding: 6px 3px 4px;
  flex-shrink: 0;
}

.phase-numeral {
  width: 26px;
  height: 26px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-family: Georgia, serif;
  font-size: 0.74rem;
  font-weight: 700;
  color: rgba(214, 206, 189, 0.52);
  border: 1px solid rgba(196, 169, 118, 0.28);
  background: rgba(20, 26, 36, 0.85);
  transition: all 0.2s ease;
}

.phase-name {
  font-size: 0.56rem;
  font-weight: 700;
  letter-spacing: -0.02em;
  color: rgba(214, 206, 189, 0.48);
  text-align: center;
  line-height: 1.1;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.subphases {
  position: relative;
  overflow: visible;
  flex: 1;
  display: flex;
  flex-direction: column;
  justify-content: space-evenly;
  padding: 2px 4px 5px;
  gap: 2px;

  > div {
    position: relative;
    flex: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 4px;
    font-size: 0.64rem;
    font-weight: 600;
    color: rgba(196, 204, 214, 0.48);
    background: rgba(255, 255, 255, 0.025);
    border: 1px solid transparent;
    transition: all 0.14s ease;

    &:hover {
      background: color-mix(in oklch, var(--usable) 14%, transparent);
      color: #f5ebd4;
      border-color: rgba(196, 169, 118, 0.35);
    }
  }

  .current {
    span {
      position: absolute;
      right: calc(100% + 8px);
      z-index: var(--z-index-100000);
      background: rgba(14, 18, 26, 0.96);
      border: 1px solid color-mix(in oklch, var(--usable) 65%, transparent);
      border-radius: 5px;
      color: #fff3d1;
      padding: 3px 9px;
      font-size: 0.72rem;
      pointer-events: none;
      white-space: nowrap;
      box-shadow: 0 6px 18px rgba(0, 0, 0, 0.65);
    }
  }
}

.active-phase {
  background: linear-gradient(180deg, color-mix(in srgb, var(--phase-tint) 24%, rgba(14, 18, 26, 0.96)), color-mix(in srgb, var(--phase-tint) 12%, rgba(10, 14, 20, 0.96)));
  box-shadow: inset 2px 0 0 var(--phase-tint);

  .phase-numeral {
    color: #16120c;
    background: linear-gradient(135deg, var(--usable), #c49b4e);
    border-color: #fff2cc;
    box-shadow: 0 0 11px color-mix(in oklch, var(--usable) 65%, transparent);
    transform: scale(1.06);
  }

  .phase-name {
    color: #f5e6c4;
  }

  .subphases {
    > div {
      color: rgba(242, 232, 212, 0.78);
      background: color-mix(in srgb, var(--phase-tint) 18%, rgba(20, 24, 34, 0.7));
    }

    .current {
      background: linear-gradient(90deg, color-mix(in srgb, var(--phase-tint) 82%, #1a1510), var(--phase-tint)) !important;
      border-color: color-mix(in oklch, var(--usable) 85%, transparent);
      color: #fff9ea;
      font-weight: 800;
      box-shadow: 0 0 10px color-mix(in srgb, var(--phase-tint) 65%, transparent);

      &::after {
        content: '';
        position: absolute;
        left: -4px;
        top: 50%;
        width: 6px;
        height: 6px;
        transform: translateY(-50%);
        background: #ffe8a6;
        border: 1px solid #fff7dc;
        border-radius: 50%;
        box-shadow: 0 0 8px rgba(255, 232, 166, 0.9);
        z-index: 10;
      }
    }
  }
}

.phase-mythos { --phase-tint: #8a56a8; }
.phase-investigation { --phase-tint: #c48a3a; }
.phase-enemy { --phase-tint: #b83838; }
.phase-upkeep { --phase-tint: #3b7491; }

.reaction-stack-panel {
  position: absolute;
  top: 88px;
  right: calc(100% + 8px);
  width: 268px;
  max-height: calc(100% - 102px);
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px;
  background: rgba(12, 16, 24, 0.94);
  border: 1px solid rgba(196, 169, 118, 0.48);
  border-radius: 8px;
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.68);
  backdrop-filter: blur(8px);
  z-index: 910;
}

.skip-trigger-row {
  display: flex;
  align-items: stretch;
  gap: 4px;
  margin-top: 2px;
}
.skip-trigger-row--mute-only {
  justify-content: flex-end;
}

.skip-all-btn {
  flex-shrink: 0;
  width: 34px;
  border-radius: 5px;
  border: 1px solid rgba(196, 169, 118, 0.6);
  background: linear-gradient(180deg, #323c4a, #212833);
  color: #f3e6c8;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}

.skip-all-btn:hover {
  border-color: var(--usable);
  background: linear-gradient(180deg, #414e60, #2a3342);
}

.skip-all-btn__icon {
  width: 15px;
  height: 15px;
}

.stack-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 5px 8px;
  border-radius: 5px;
  background: rgba(34, 44, 58, 0.85);
  border: 1px solid rgba(196, 169, 118, 0.35);
  color: #f3e8d2;
  font-size: 0.78rem;
  font-weight: 700;
  letter-spacing: 0.02em;
}

.stack-header--forced {
  background: linear-gradient(90deg, rgba(138, 36, 36, 0.9), rgba(74, 24, 24, 0.85));
  border-color: rgba(245, 130, 110, 0.65);
}

.stack-header--reaction {
  background: linear-gradient(90deg, rgba(92, 54, 132, 0.9), rgba(45, 34, 72, 0.85));
  border-color: rgba(206, 164, 255, 0.55);
}

.stack-header__count {
  min-width: 20px;
  height: 20px;
  padding: 0 6px;
  border-radius: 10px;
  background: rgba(0, 0, 0, 0.38);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 0.72rem;
}

.trigger-group {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.skip-trigger-btn {
  width: 100%;
  margin-top: 2px;
  padding: 8px 10px;
  border-radius: 5px;
  border: 1px solid rgba(196, 169, 118, 0.65);
  background: linear-gradient(180deg, #323c4a, #212833);
  color: #f3e6c8;
  font-size: 0.82rem;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.15s ease;
}

.skip-trigger-btn:hover {
  border-color: var(--usable);
  background: linear-gradient(180deg, #414e60, #2a3342);
  box-shadow: 0 0 10px color-mix(in oklch, var(--usable) 28%, transparent);
}

.other-seat-alerts {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding-top: 6px;
  border-top: 1px solid rgba(196, 169, 118, 0.25);
}

.seat-alert-btn {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  padding: 6px 8px;
  border-radius: 5px;
  border: 1px solid color-mix(in oklch, var(--usable) 50%, transparent);
  background: rgba(66, 52, 26, 0.88);
  color: #fff2cf;
  font-size: 0.76rem;
  font-weight: 600;
  cursor: pointer;
}

.seat-alert-btn:disabled {
  opacity: 0.75;
  cursor: default;
}

.seat-alert-btn__badge {
  padding: 1px 5px;
  border-radius: 3px;
  background: color-mix(in oklch, var(--usable) 24%, transparent);
  font-size: 0.66rem;
  font-weight: 700;
}

.seat-alert-btn__name {
  flex: 1;
  text-align: left;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.seat-alert-btn__arrow {
  font-weight: 700;
}

/* Phone: no column of its own; it floats at the map's top right, as big as what it
   holds (the phase list is hidden above), so the investigator row and the
   hand below keep the full width. */
@media (max-width: 1100px) {
  /* Anchored to the foot, not the top: the top bar's height varies (cards hanging under an
     agenda, off-map cards), and a fixed top let the panel ride over it and its menu. */
  .phase-reaction-dock {
    position: fixed;
    top: auto;
    bottom: calc(var(--foot-hand) + var(--foot-strip) + var(--foot-row) + 8px);
    right: 6px;
    width: auto;
    height: auto;
    background: none;
    border-left: 0;
    /* Under the investigator row (left-hud-column, 880): the portrait's sheet opens over it. */
    z-index: 870;
  }
  /* The dock has no height here, so the desktop's top offset and max-height (from the
     column's height) crushed the panel to its padding; it stands on the dock's foot, just
     above the investigator row, and grows up. */
  .reaction-stack-panel {
    top: auto;
    bottom: 0;
    right: 0;
    width: 220px;
    max-height: 45dvh;
  }
}
</style>
