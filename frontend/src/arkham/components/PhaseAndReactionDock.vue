<script lang="ts" setup>
import { computed, inject, onBeforeUnmount, watchEffect, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ForwardIcon } from '@heroicons/vue/20/solid'
import { useActionHub } from '@/arkham/composables/useActionHub'
import { useBoardHighlight } from '@/arkham/composables/useBoardHighlight'
import {
  formatChoiceDescriptionHtml,
  formatChoiceTitle,
  formatWindowTag,
  resolveEntityOverlayImageId,
  resolveEntityThumbnailUrl,
} from '@/arkham/interpreter/choiceDisplay'
import type { InterpretedChoice, SeatQuestionSummary } from '@/arkham/interpreter'
import { localizedInvestigatorName } from '@/arkham/investigatorName'
import type { Game } from '@/arkham/types/Game'
import { useDbCardStore } from '@/stores/dbCards'

const props = defineProps<{
  game: Game
  playerId: string
}>()

const emit = defineEmits<{
  choose: [index: number]
}>()

const { t } = useI18n()
const dbCards = useDbCardStore()
const { hub, registerRenderedIndices, unregisterRenderedSurface } = useActionHub(
  () => props.game,
  () => props.playerId,
)
const highlight = useBoardHighlight()

const solo = inject<Ref<boolean>>('solo')
const switchInvestigator = inject<((playerId: string) => void)>('switchInvestigator')
const skipAllTriggers = inject<(() => void)>('skipAllTriggers')
const skipAllAvailable = inject<Ref<boolean>>('skipAllAvailable')
const skipAllInProgress = inject<Ref<boolean>>('skipAllInProgress')

const phase = computed(() => props.game.phase)
const phaseStep = computed(() => props.game.phaseStep)

const stack = computed(() => hub.value.reactionStack)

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

watchEffect(() => {
  const indices: number[] = []
  for (const g of triggerGroups.value) {
    for (const item of g.items) indices.push(item.index)
  }
  if (stack.value.skipChoice) indices.push(stack.value.skipChoice.index)
  registerRenderedIndices('phaseAndReactionDock', indices)
})

onBeforeUnmount(() => unregisterRenderedSurface('phaseAndReactionDock'))

const windowHeader = computed(() => {
  if (stack.value.windowTags.length > 0) {
    return stack.value.windowTags.map((tag) => formatWindowTag(tag, t)).join(' · ')
  }
  if (stack.value.forced.length > 0) return t('hud.dock.forcedHeader')
  if (stack.value.reactions.length > 0) return t('hud.dock.reactionHeader')
  if (stack.value.objectives.length > 0) return t('hud.dock.objectiveHeader')
  if (stack.value.fasts.length > 0) return t('hud.dock.fastHeader')
  return t('hud.dock.timingHeader')
})

const otherSeatAlerts = computed(() => {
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
  if (seat.windowKind === 'damageAssignment') return t('hud.dock.seatDamage')
  if (seat.windowKind === 'skillTest') return t('hud.dock.seatTest')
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
    resolveEntityThumbnailUrl(props.game, item.sourceRef) ??
    resolveEntityThumbnailUrl(props.game, item.targetRef)
  )
}

function itemOverlayId(item: InterpretedChoice): string | undefined {
  return (
    resolveEntityOverlayImageId(props.game, item.sourceRef) ??
    resolveEntityOverlayImageId(props.game, item.targetRef)
  )
}

function itemTitle(item: InterpretedChoice): string {
  return formatChoiceTitle(item, props.game, dbCards, t)
}

function itemDescHtml(item: InterpretedChoice): string | null {
  return formatChoiceDescriptionHtml(item, t)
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
    <div v-if="hasTriggers || otherSeatAlerts.length > 0" class="reaction-stack-panel" data-game-actionable="true">
      <div v-if="hasTriggers" class="stack-header" :class="{ 'stack-header--forced': stack.forced.length > 0, 'stack-header--reaction': stack.forced.length === 0 && stack.reactions.length > 0 }">
        <span class="stack-header__title">{{ windowHeader }}</span>
        <span v-if="stack.forced.length + stack.reactions.length + stack.fasts.length + stack.objectives.length > 0" class="stack-header__count">
          {{ stack.forced.length + stack.reactions.length + stack.fasts.length + stack.objectives.length + stack.other.length }}
        </span>
      </div>

      <div v-for="group in triggerGroups" :key="group.kind" class="trigger-group">
        <button
          v-for="item in group.items"
          :key="item.index"
          type="button"
          class="trigger-card"
          :class="`trigger-card--${group.kind}`"
          :data-image-id="itemOverlayId(item)"
          data-card-overlay-above="true"
          @mouseenter="onHoverItem(item)"
          @mouseleave="onLeaveItem"
          @click="triggerChoice(item.index)"
        >
          <img
            v-if="itemThumbnail(item)"
            :src="itemThumbnail(item)!"
            alt=""
            class="trigger-card__thumb"
            draggable="false"
          />
          <div class="trigger-card__body">
            <div class="trigger-card__meta">
              <span class="trigger-card__badge" :class="`trigger-card__badge--${group.kind}`">{{ group.badge }}</span>
              <span v-if="item.sourceRef?.isGhost" class="trigger-card__ghost">{{ t('hud.dock.resolving') }}</span>
            </div>
            <div class="trigger-card__title">{{ itemTitle(item) }}</div>
            <div
              v-if="itemDescHtml(item)"
              class="trigger-card__desc"
              v-html="itemDescHtml(item)"
            />
          </div>
        </button>
      </div>

      <div v-if="stack.skipChoice" class="skip-trigger-row">
        <button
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
        <div class="subphases">
          <div v-tooltip.left="$t('phase.mythosPhaseBeginsStep')" :class="{ current: phaseStep?.contents === 'MythosPhaseBeginsStep' }">1.1</div>
          <div v-tooltip.left="$t('phase.placeDoomOnAgendaStep')" :class="{ current: phaseStep?.contents === 'PlaceDoomOnAgendaStep' }">1.2</div>
          <div v-tooltip.left="$t('phase.checkDoomThresholdStep')" :class="{ current: phaseStep?.contents === 'CheckDoomThresholdStep' }">1.3</div>
          <div v-tooltip.left="$t('phase.eachInvestigatorDrawsEncounterCardStep')" :class="{ current: phaseStep?.contents === 'EachInvestigatorDrawsEncounterCardStep' }">1.4</div>
          <div v-tooltip.left="$t('phase.playerWindow')" :class="{ current: phaseStep?.contents === 'MythosPhaseWindow' }"><i class="fast-icon" /></div>
          <div v-tooltip.left="$t('phase.mythosPhaseEndsStep')" :class="{ current: phaseStep?.contents === 'MythosPhaseEndsStep' }">1.5</div>
        </div>
        <div>{{ $t('phase.mythosPhase') }}</div>
      </div>
      <div class="phase phase-investigation" :class="{ 'active-phase': phase === 'InvestigationPhase' }">
        <div class="subphases">
          <div v-tooltip.left="$t('phase.investigationPhaseBeginsStep')" :class="{ current: phaseStep?.contents === 'InvestigationPhaseBeginsStep' }">2.1</div>
          <div v-tooltip.left="$t('phase.playerWindow')" :class="{ current: phaseStep?.contents === 'InvestigationPhaseBeginsWindow' }"><i class="fast-icon" /></div>
          <div v-tooltip.left="$t('phase.nextInvestigatorsTurnBeginsStep')" :class="{ current: phaseStep?.contents === 'NextInvestigatorsTurnBeginsStep' }">2.2</div>
          <div v-tooltip.left="$t('phase.playerWindow')" :class="{ current: phaseStep?.contents === 'NextInvestigatorsTurnBeginsWindow' }"><i class="fast-icon" /></div>
          <div v-tooltip.left="$t('phase.investigatorTakesActionStep')" :class="{ current: phaseStep?.contents === 'InvestigatorTakesActionStep' }">2.2.1</div>
          <div v-tooltip.left="$t('phase.investigatorsTurnEndsStep')" :class="{ current: phaseStep?.contents === 'InvestigatorsTurnEndsStep' }">2.2.2</div>
          <div v-tooltip.left="$t('phase.investigationPhaseEndsStep')" :class="{ current: phaseStep?.contents === 'InvestigationPhaseEndsStep' }">2.3</div>
        </div>
        <div>{{ $t('phase.investigationPhase') }}</div>
      </div>
      <div class="phase phase-enemy" :class="{ 'active-phase': phase === 'EnemyPhase' }">
        <div class="subphases">
          <div v-tooltip.left="$t('phase.enemyPhaseBeginsStep')" :class="{ current: phaseStep?.contents === 'EnemyPhaseBeginsStep' }">3.1</div>
          <div v-tooltip.left="$t('phase.hunterEnemiesMoveStep')" :class="{ current: phaseStep?.contents === 'HunterEnemiesMoveStep' }">3.2 <span v-if="phaseStep?.contents === 'HunterEnemiesMoveStep'">{{ $t('phase.hunterEnemiesMoveStep') }}</span></div>
          <div v-tooltip.left="$t('phase.playerWindow')" :class="{ current: phaseStep?.contents === 'ResolveAttacksWindow' }"><i class="fast-icon" /></div>
          <div v-tooltip.left="$t('phase.resolveAttacksStep')" :class="{ current: phaseStep?.contents === 'ResolveAttacksStep' }">3.3</div>
          <div v-tooltip.left="$t('phase.playerWindow')" :class="{ current: phaseStep?.contents === 'AfterResolveAttacksWindow' }"><i class="fast-icon" /></div>
          <div v-tooltip.left="$t('phase.enemyPhaseEndsStep')" :class="{ current: phaseStep?.contents === 'EnemyPhaseEndsStep' }">3.4</div>
        </div>
        <div>{{ $t('phase.enemyPhase') }}</div>
      </div>
      <div class="phase phase-upkeep" :class="{ 'active-phase': phase === 'UpkeepPhase' }">
        <div class="subphases">
          <div v-tooltip.left="$t('phase.upkeepPhaseBeginsStep')" :class="{ current: phaseStep?.contents === 'UpkeepPhaseBeginsStep' }">4.1</div>
          <div v-tooltip.left="$t('phase.playerWindow')" :class="{ current: phaseStep?.contents === 'UpkeepPhaseBeginsWindow' }"><i class="fast-icon" /></div>
          <div v-tooltip.left="$t('phase.resetActionsStep')" :class="{ current: phaseStep?.contents === 'ResetActionsStep' }">4.2</div>
          <div v-tooltip.left="$t('phase.readyExhaustedStep')" :class="{ current: phaseStep?.contents === 'ReadyExhaustedStep' }">4.3</div>
          <div v-tooltip.left="$t('phase.drawCardAndGainResourceStep')" :class="{ current: phaseStep?.contents === 'DrawCardAndGainResourceStep' }">4.4</div>
          <div v-tooltip.left="$t('phase.checkHandSizeStep')" :class="{ current: phaseStep?.contents === 'CheckHandSizeStep' }">4.5</div>
          <div v-tooltip.left="$t('phase.upkeepPhaseEndsStep')" :class="{ current: phaseStep?.contents === 'UpkeepPhaseEndsStep' }">4.6</div>
        </div>
        <div>{{ $t('phase.upkeepPhase') }}</div>
      </div>
    </div>
  </aside>
</template>

<style scoped>
.phase-reaction-dock {
  position: relative;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  justify-content: stretch;
  z-index: 1045;
}

.phases {
  display: flex;
  flex: 1;
  height: 100%;
  align-items: flex-end;
  writing-mode: vertical-rl;
  text-orientation: mixed;
  justify-content: space-around;
  background-color: #b8c1c6;
  text-transform: uppercase;
  font-family: Arial, sans-serif;
  user-select: none;

  > div {
    flex: 1;
    text-align: center;
  }

  @media (max-width: 768px) and (orientation: portrait) {
    display: none;
  }
}

.phase {
  display: flex;
  overflow: visible;
  flex-direction: column;
  width: 100%;
}

.subphases {
  position: relative;
  overflow: visible;
  font-size: 0.7em;
  flex: 1;
  writing-mode: lr-tb;
  text-orientation: revert;
  display: flex;
  min-width: min-content;
  flex-direction: column;
  height: 100%;
  justify-content: space-around;
  color: #b8c1c6;
  background: #484e51;
  text-transform: uppercase;
  font-family: Arial, sans-serif;

  .current {
    background: rgba(0, 0, 0, 0.5) !important;
    position: relative;

    span {
      position: absolute;
      right: 100%;
      z-index: var(--z-index-100000);
      background: var(--neutral-extra-dark);
      height: 100%;
      display: flex;
      align-items: center;
      justify-content: center;
      padding-inline: 10px;
      pointer-events: none;
      white-space: nowrap;
    }
  }

  > div {
    width: 100%;
    padding: 0 5px;
    display: flex;
    justify-content: center;
    flex: 1;
    align-items: center;

    &:hover {
      background: rgba(0, 0, 0, 0.5);
    }
  }

  > div:nth-of-type(2n) {
    background: #5a6062;

    &:hover {
      background: rgba(0, 0, 0, 0.5);
    }
  }
}

.active-phase {
  font-weight: bold;
  background-color: #8e9ca4;

  > div:last-child {
    color: #fff;
    background: var(--phase-tint);
    border: 0;
    border-radius: 0;
    text-shadow: 0 1px 3px rgba(0, 0, 0, 0.8);
  }

  .subphases {
    background: color-mix(in srgb, var(--phase-tint) 52%, #282d30);
    color: #f4ecd8;

    > div:nth-of-type(odd) {
      background: color-mix(in srgb, var(--phase-tint) 30%, #484e51);
    }

    > div:nth-of-type(even) {
      background: color-mix(in srgb, var(--phase-tint) 48%, #5a6062);
    }

    .current {
      background: var(--phase-tint) !important;
      color: white;
      box-shadow: inset 0 0 12px color-mix(in srgb, var(--phase-tint) 72%, transparent);

      &::after {
        content: '';
        position: absolute;
        right: -3px;
        top: 50%;
        width: 6px;
        height: 6px;
        transform: translateY(-50%);
        background: color-mix(in srgb, var(--phase-tint) 35%, #f4ecd8);
        border: 1px solid color-mix(in srgb, var(--phase-tint) 55%, #f4ecd8);
        border-radius: 50%;
        box-shadow: 0 0 7px color-mix(in srgb, var(--phase-tint) 85%, transparent);
        z-index: 10;
      }
    }
  }
}

.phase-mythos { --phase-tint: #7b4b91; }
.phase-investigation { --phase-tint: #a87532; }
.phase-enemy { --phase-tint: #9f2929; }
.phase-upkeep { --phase-tint: #315b70; }

.reaction-stack-panel {
  position: absolute;
  top: 10px;
  right: calc(100% + 8px);
  width: 268px;
  max-height: calc(100% - 20px);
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
  border-color: #f3d999;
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

.trigger-card {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  width: 100%;
  padding: 7px 8px;
  border-radius: 6px;
  border: 1px solid rgba(196, 169, 118, 0.35);
  background: rgba(24, 30, 42, 0.92);
  color: #f4eee1;
  text-align: left;
  cursor: pointer;
  transition: transform 0.12s ease, border-color 0.15s ease, box-shadow 0.15s ease, background 0.15s ease;
}

.trigger-card:hover {
  transform: translateX(-2px);
  border-color: #f0d28d;
  box-shadow: 0 0 12px rgba(240, 210, 141, 0.35);
  background: rgba(36, 44, 60, 0.98);
}

.trigger-card--forced {
  border-color: rgba(235, 102, 84, 0.72);
  background: linear-gradient(135deg, rgba(96, 26, 26, 0.92), rgba(34, 20, 24, 0.94));
}

.trigger-card--objective {
  border-color: rgba(242, 204, 102, 0.85);
  background: linear-gradient(135deg, rgba(96, 74, 24, 0.92), rgba(34, 28, 16, 0.94));
}

.trigger-card--reaction {
  border-color: rgba(186, 134, 252, 0.72);
  background: linear-gradient(135deg, rgba(68, 38, 104, 0.92), rgba(26, 22, 44, 0.94));
}

.trigger-card--fast {
  border-color: rgba(102, 194, 164, 0.65);
  background: linear-gradient(135deg, rgba(24, 66, 58, 0.9), rgba(18, 30, 34, 0.94));
}

.trigger-card__thumb {
  width: 36px;
  height: 48px;
  object-fit: cover;
  border-radius: 4px;
  border: 1px solid rgba(255, 255, 255, 0.25);
  flex-shrink: 0;
}

.trigger-card__body {
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.trigger-card__meta {
  display: flex;
  align-items: center;
  gap: 5px;
}

.trigger-card__badge {
  font-size: 0.64rem;
  font-weight: 700;
  text-transform: uppercase;
  padding: 1px 5px;
  border-radius: 3px;
  background: rgba(255, 255, 255, 0.14);
}

.trigger-card__badge--forced {
  background: rgba(235, 86, 68, 0.35);
  color: #ffd3cc;
}

.trigger-card__badge--objective {
  background: rgba(242, 204, 102, 0.32);
  color: #fff0c2;
}

.trigger-card__badge--reaction {
  background: rgba(186, 134, 252, 0.32);
  color: #ebd9ff;
}

.trigger-card__badge--fast {
  background: rgba(102, 194, 164, 0.28);
  color: #c8f7e6;
}

.trigger-card__ghost {
  font-size: 0.62rem;
  color: rgba(240, 220, 175, 0.78);
}

.trigger-card__title {
  font-size: 0.82rem;
  font-weight: 700;
  color: #faf4e6;
  line-height: 1.25;
  word-break: keep-all;
}

.trigger-card__desc {
  font-size: 0.72rem;
  color: rgba(234, 226, 208, 0.86);
  line-height: 1.3;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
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
  border-color: #f3d999;
  background: linear-gradient(180deg, #414e60, #2a3342);
  box-shadow: 0 0 10px rgba(243, 217, 153, 0.28);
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
  border: 1px solid rgba(243, 217, 153, 0.5);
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
  background: rgba(243, 217, 153, 0.24);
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

@media (max-width: 768px) {
  .phase-reaction-dock {
    top: 48px;
    right: 6px;
  }
  .reaction-stack-panel {
    width: 220px;
  }
}
</style>
