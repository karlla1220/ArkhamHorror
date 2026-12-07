<script lang="ts" setup>
import { computed, inject, onBeforeUnmount, ref, watch, watchEffect, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useActionHub } from '@/arkham/composables/useActionHub'
import { useBoardHighlight } from '@/arkham/composables/useBoardHighlight'
import { handleEmbeddedI18n } from '@/arkham/i18n'
import {
  formatChoiceTitle,
  resolveEntityDisplayName,
  resolveEntityOverlayImageId,
  resolveEntityThumbnailUrl,
} from '@/arkham/interpreter/choiceDisplay'
import {
  findAgendaActAdvance,
  isGenericChoiceModalQuestion,
  resolvePromptHeader,
  type InterpretedChoice,
} from '@/arkham/interpreter'
import type { Game } from '@/arkham/types/Game'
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
const {
  hub,
  lastActionSourceRef,
  registerRenderedIndices,
  unregisterRenderedSurface,
} = useActionHub(() => props.game, () => props.playerId)
const highlight = useBoardHighlight()

const isMoveFocusMode = computed(
  () => highlight.activeCategory.value === 'move' && hub.value.actionDock.move.length > 0,
)

// Triggered / nested action prompt (e.g. Ursula Downs reaction "Take an investigate action"
// during or outside a skill test): not a regular turn PlayerWindow, so surface direct 1-click
// action chips with map hover highlights right above the hand fan.
const isTriggeredActionMode = computed(
  () =>
    !isMoveFocusMode.value &&
    hub.value.activeFocusSurface === 'none' &&
    hub.value.windowKind === 'action' &&
    hub.value.envelope !== null &&
    !hub.value.envelope.isPlayerWindow,
)

const actionDockIndexSet = computed(() => {
  const d = hub.value.actionDock
  const ids = new Set<number>()
  for (const list of [
    d.investigate,
    d.fight,
    d.evade,
    d.engage,
    d.move,
    d.parley,
    d.explore,
    d.resign,
    d.playCard,
    d.cardAbility,
    d.draw,
    d.resource,
  ]) {
    for (const c of list) ids.add(c.index)
  }
  if (d.endTurn) ids.add(d.endTurn.index)
  return ids
})

const triggeredActionChoices = computed<InterpretedChoice[]>(() => {
  const d = hub.value.actionDock
  const byIdx = new Map<number, InterpretedChoice>()
  const combined = [
    ...d.investigate,
    ...d.fight,
    ...d.evade,
    ...d.engage,
    ...d.move,
    ...d.parley,
    ...d.explore,
    ...d.resign,
    ...d.playCard,
    ...d.cardAbility,
    ...d.draw,
    ...d.resource,
    ...(d.endTurn ? [d.endTurn] : []),
    ...hub.value.targetChoices,
    ...hub.value.fallbackChoices,
  ]
  for (const item of combined) {
    if (!byIdx.has(item.index)) byIdx.set(item.index, item)
  }
  return Array.from(byIdx.values()).sort((a, b) => a.index - b.index)
})

const displayChoices = computed<InterpretedChoice[]>(() => {
  if (isMoveFocusMode.value) return hub.value.actionDock.move
  if (isTriggeredActionMode.value) return triggeredActionChoices.value
  return [...hub.value.targetChoices, ...hub.value.fallbackChoices]
})

const doneChoice = computed(() => {
  if (isMoveFocusMode.value) return null
  if (hub.value.activeFocusSurface !== 'targetPrompt' && !isTriggeredActionMode.value) return null
  return hub.value.focusChoices.find((c) => c.isSkipOrDone) ?? null
})

const isMulliganPrompt = computed(() =>
  Boolean(doneChoice.value && (doneChoice.value.labelHint ?? '').toLowerCase().includes('mulligan')),
)

// Track initial mulligan target count per player so pre-existing setup discards
// (e.g. Daisy's discard pile before mulligan) are never miscounted as redraws.
const mulliganBaseline = ref<{ playerId: string; initialTargetCount: number } | null>(null)
watch(
  () => [isMulliganPrompt.value, props.playerId, hub.value.targetChoices.length] as const,
  ([active, pid, targetCount]) => {
    if (!active) {
      mulliganBaseline.value = null
      return
    }
    if (
      !mulliganBaseline.value ||
      mulliganBaseline.value.playerId !== pid ||
      targetCount > mulliganBaseline.value.initialTargetCount
    ) {
      mulliganBaseline.value = { playerId: pid, initialTargetCount: targetCount }
    }
  },
  { immediate: true },
)

const mulliganRedrawCount = computed(() => {
  if (!isMulliganPrompt.value || !mulliganBaseline.value) return 0
  return Math.max(0, mulliganBaseline.value.initialTargetCount - hub.value.targetChoices.length)
})

const uiLock = inject<Ref<boolean>>('uiLock', ref(false))

const visible = computed(() => {
  if (uiLock.value) return false
  if (isMoveFocusMode.value) return true
  if (findAgendaActAdvance(props.game, props.playerId) !== null) return false
  if (isGenericChoiceModalQuestion(props.game, props.playerId, hub.value)) return false
  if (
    isTriggeredActionMode.value &&
    (triggeredActionChoices.value.length > 0 || doneChoice.value !== null)
  ) {
    return true
  }
  if (hub.value.fallbackChoices.length > 0) return true
  if (
    hub.value.activeFocusSurface === 'targetPrompt' &&
    (hub.value.targetChoices.length > 0 || doneChoice.value !== null)
  ) {
    return true
  }
  return false
})

watchEffect(() => {
  if (!visible.value) {
    registerRenderedIndices('targetPromptBar', [])
    return
  }
  // When ActionCommandDock is also mounted (move-focus or triggered-action mode),
  // avoid double-registering actionDock indices while still registering any extra target/done choices.
  const excludeActionDock = isMoveFocusMode.value || isTriggeredActionMode.value
  const indices = displayChoices.value
    .filter((c) => !excludeActionDock || !actionDockIndexSet.value.has(c.index))
    .map((c) => c.index)
  if (doneChoice.value) indices.push(doneChoice.value.index)
  registerRenderedIndices('targetPromptBar', indices)
})

onBeforeUnmount(() => unregisterRenderedSurface('targetPromptBar'))

const headerText = computed(() => {
  if (isMoveFocusMode.value) {
    return t('hud.target.moveHeader')
  }
  if (isMulliganPrompt.value) {
    return t('hud.target.mulliganHeader')
  }
  if (hub.value.fallbackChoices.length > 0 && hub.value.targetChoices.length === 0 && !hub.value.promptTitle) {
    return t('hud.target.availableHeader')
  }
  return resolvePromptHeader(hub.value, props.game, dbCards, t, {
    choices: displayChoices.value,
    fallbackSourceRef: lastActionSourceRef.value,
    defaultStyle: 'target',
  })
})

function chipThumb(item: InterpretedChoice): string | null {
  return (
    resolveEntityThumbnailUrl(props.game, item.targetRef) ??
    resolveEntityThumbnailUrl(props.game, item.sourceRef)
  )
}

function chipOverlayId(item: InterpretedChoice): string | undefined {
  return (
    resolveEntityOverlayImageId(props.game, item.targetRef) ??
    resolveEntityOverlayImageId(props.game, item.sourceRef)
  )
}

function chipIsSideways(item: InterpretedChoice): boolean {
  const kind = item.targetRef?.kind ?? item.sourceRef?.kind
  return kind === 'agenda' || kind === 'act'
}

function chipTitle(item: InterpretedChoice): string {
  if (item.targetRef?.kind === 'enemy' && (item.actionCategory === 'fight' || item.actionCategory === 'evade' || item.actionCategory === 'engage')) {
    return resolveEntityDisplayName(props.game, dbCards, item.targetRef, t)
  }
  return formatChoiceTitle(item, props.game, dbCards, t)
}

function chipMeta(item: InterpretedChoice): string | null {
  if (item.actionCategory === 'investigate' && item.sourceRef?.kind === 'location') {
    const loc = props.game.locations?.[item.sourceRef.id]
    if (!loc) return null
    const parts: string[] = []
    const shroud = loc.modifiedShroud ?? loc.shroud
    if (shroud !== null && shroud !== undefined) {
      parts.push(t('hud.revealModal.shroud', { value: shroud }))
    }
    const clues = loc.tokens?.Clue ?? 0
    if (clues > 0) {
      parts.push(t('hud.revealModal.clues', { value: clues }))
    }
    return parts.length > 0 ? parts.join(' · ') : null
  }
  if (item.targetRef?.kind !== 'enemy') return null
  const enemy = props.game.enemies?.[item.targetRef.id]
  if (!enemy) return null
  const parts: string[] = []
  if (item.actionCategory === 'fight' && enemy.modifiedFight !== null && enemy.modifiedFight !== undefined) {
    parts.push(t('hud.target.enemyFightStat', { value: enemy.modifiedFight }))
  } else if (item.actionCategory === 'evade' && enemy.modifiedEvade !== null && enemy.modifiedEvade !== undefined) {
    parts.push(t('hud.target.enemyEvadeStat', { value: enemy.modifiedEvade }))
  }
  if (enemy.modifiedHealth !== null && enemy.modifiedHealth !== undefined) {
    const dmg = enemy.tokens?.Damage ?? 0
    parts.push(
      t('hud.target.enemyHpStat', {
        current: Math.max(0, enemy.modifiedHealth - dmg),
        max: enemy.modifiedHealth,
      }),
    )
  }
  return parts.length > 0 ? parts.join(' · ') : null
}

function doneLabel(item: InterpretedChoice): string {
  if ('label' in item.message && typeof item.message.label === 'string') {
    const raw = item.message.label
    if (raw.startsWith('$')) return handleEmbeddedI18n(raw, t)
    if (te(raw)) return t(raw)
    return raw
  }
  return chipTitle(item)
}

function selectItem(item: InterpretedChoice) {
  highlight.clearHover()
  highlight.clearFocusedTargets()
  emit('choose', item.index)
}

function cancelMoveMode() {
  highlight.clearFocusedTargets()
}
</script>

<template>
  <div
    v-if="visible"
    class="target-prompt-bar"
    data-game-actionable="true"
    role="region"
    :aria-label="headerText"
    @pointerdown.stop
    @dblclick.stop
  >
    <div class="target-prompt-bar__header">
      <span class="target-prompt-bar__title">{{ headerText }}</span>
      <span v-if="isMulliganPrompt && mulliganRedrawCount > 0" class="target-prompt-bar__badge">
        {{ t('hud.target.mulliganSelectedCount', { count: mulliganRedrawCount }) }}
      </span>
      <button
        v-if="isMoveFocusMode"
        type="button"
        class="target-prompt-bar__cancel"
        @click="cancelMoveMode"
      >
        {{ t('cancel') }}
      </button>
    </div>

    <div class="target-prompt-bar__chips">
      <button
        v-for="item in displayChoices"
        :key="item.index"
        type="button"
        class="target-chip"
        :class="{ 'target-chip--fallback': item.isFallback }"
        :data-image-id="chipOverlayId(item)"
        :data-sideways="chipIsSideways(item) ? 'true' : undefined"
        data-card-overlay-above="true"
        @mouseenter="highlight.setHoverIds(item.highlightIds)"
        @mouseleave="highlight.clearHover()"
        @click="selectItem(item)"
      >
        <img
          v-if="chipThumb(item)"
          :src="chipThumb(item)!"
          alt=""
          class="target-chip__thumb"
          draggable="false"
        />
        <span class="target-chip__text">
          <span class="target-chip__label">{{ chipTitle(item) }}</span>
          <span v-if="chipMeta(item)" class="target-chip__meta">{{ chipMeta(item) }}</span>
        </span>
      </button>

      <button
        v-if="doneChoice"
        type="button"
        class="target-chip target-chip--done"
        @click="selectItem(doneChoice)"
      >
        {{ doneLabel(doneChoice) }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.target-prompt-bar {
  position: absolute;
  top: 10px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 950;
  max-width: min(740px, calc(100% - 24px));
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 16px;
  border-radius: 9px;
  border: 1.5px solid var(--gothic-brass-strong, rgba(214, 184, 122, 0.82));
  background: linear-gradient(
    180deg,
    var(--gothic-obsidian-top, rgba(16, 20, 30, 0.96)),
    var(--gothic-obsidian-bottom, rgba(10, 13, 20, 0.98))
  );
  box-shadow: var(--gothic-frame-shadow, 0 14px 36px rgba(0, 0, 0, 0.78));
  backdrop-filter: blur(8px);
}

.target-prompt-bar__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.target-prompt-bar__title {
  font-family: var(--gothic-serif, Georgia, serif);
  font-size: 0.92rem;
  font-weight: 800;
  letter-spacing: 0.015em;
  color: var(--gothic-gold-bright, #fff2cc);
}

.target-prompt-bar__badge {
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 0.72rem;
  font-weight: 700;
  background: rgba(243, 217, 153, 0.22);
  border: 1px solid rgba(243, 217, 153, 0.55);
  color: #fff2b8;
  flex-shrink: 0;
}

.target-prompt-bar__cancel {
  padding: 3px 10px;
  border-radius: 4px;
  border: 1px solid rgba(196, 169, 118, 0.45);
  background: rgba(34, 42, 56, 0.9);
  color: #e6dac2;
  font-size: 0.76rem;
  font-weight: 600;
  cursor: pointer;
}

.target-prompt-bar__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.target-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 10px;
  border-radius: 5px;
  border: 1px solid rgba(214, 184, 122, 0.55);
  background: linear-gradient(180deg, #2a3444, #1b222e);
  color: #f7efde;
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.14s ease;
}

.target-chip:hover {
  border-color: #ffe29e;
  background: linear-gradient(180deg, #3a485e, #252f40);
  box-shadow: 0 0 10px rgba(255, 226, 158, 0.35);
}

.target-chip--fallback {
  border-style: dashed;
  border-color: rgba(242, 178, 92, 0.75);
}

.target-chip--done {
  border-color: rgba(142, 184, 224, 0.65);
  background: linear-gradient(180deg, #24384e, #182736);
}

.target-chip__thumb {
  width: 24px;
  height: 24px;
  border-radius: 4px;
  object-fit: cover;
  border: 1px solid rgba(255, 255, 255, 0.25);
}

.target-chip__text {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  line-height: 1.2;
}

.target-chip__label {
  max-width: 200px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.target-chip__meta {
  font-size: 0.68rem;
  font-weight: 500;
  color: #d8c8a2;
}
</style>
