<script lang="ts" setup>
import { computed, onBeforeUnmount, ref, watch, watchEffect } from 'vue'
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
  isGenericChoiceModalQuestion,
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

const displayChoices = computed<InterpretedChoice[]>(() => {
  if (isMoveFocusMode.value) return hub.value.actionDock.move
  return [...hub.value.targetChoices, ...hub.value.fallbackChoices]
})

const doneChoice = computed(() => {
  if (isMoveFocusMode.value) return null
  if (hub.value.activeFocusSurface !== 'targetPrompt') return null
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

const visible = computed(() => {
  if (isMoveFocusMode.value) return true
  if (isGenericChoiceModalQuestion(props.game, props.playerId, hub.value)) return false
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
  const indices = displayChoices.value.map((c) => c.index)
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
  if (hub.value.promptTitle) return hub.value.promptTitle
  if (hub.value.fallbackChoices.length > 0 && hub.value.targetChoices.length === 0) {
    return t('hud.target.availableHeader')
  }
  const targets = hub.value.targetChoices
  const effectiveSourceRef =
    hub.value.promptSourceRef ?? (hub.value.windowKind !== 'action' ? lastActionSourceRef.value : null)
  const sourceName = effectiveSourceRef
    ? resolveEntityDisplayName(props.game, dbCards, effectiveSourceRef, t)
    : ''

  if (targets.length > 0 && targets.every((c) => c.actionCategory === 'fight')) {
    return sourceName
      ? t('hud.target.attackHeaderWithSource', { source: sourceName })
      : t('hud.target.attackHeader')
  }
  if (targets.length > 0 && targets.every((c) => c.actionCategory === 'evade')) {
    return sourceName
      ? t('hud.target.evadeHeaderWithSource', { source: sourceName })
      : t('hud.target.evadeHeader')
  }
  if (targets.length > 0 && targets.every((c) => c.actionCategory === 'engage')) {
    return sourceName
      ? t('hud.target.engageHeaderWithSource', { source: sourceName })
      : t('hud.target.engageHeader')
  }
  const env = hub.value.envelope
  if (env?.leafTag === 'ChooseOneAtATime' || env?.leafTag === 'ChooseOneAtATimeWithAuto') {
    const isEnemyAttackOrder = hub.value.targetChoices.every(
      (c) =>
        c.targetRef?.kind === 'enemy' &&
        (props.game.phase === 'EnemyPhase' ||
          (c.message.tag === 'TargetLabel' &&
            Array.isArray(c.message.messages) &&
            c.message.messages.some(
              (m) =>
                typeof m === 'object' &&
                m !== null &&
                String((m as { tag?: unknown }).tag ?? '').includes('Attack'),
            ))),
    )
    if (isEnemyAttackOrder && hub.value.targetChoices.length > 0) {
      return t('hud.target.enemyAttackOrderHeader')
    }
    return t('hud.target.resolutionOrderHeader')
  }
  if (env?.selectionAmount && env.selectionAmount > 0) {
    return t('hud.target.chooseAmountHeader', { count: env.selectionAmount })
  }
  return t('hud.target.defaultHeader')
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
  padding: 10px 14px;
  border-radius: 8px;
  border: 1px solid rgba(243, 217, 153, 0.72);
  background: rgba(14, 18, 28, 0.94);
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.72);
  backdrop-filter: blur(8px);
}

.target-prompt-bar__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.target-prompt-bar__title {
  font-size: 0.88rem;
  font-weight: 700;
  color: #f6e7c4;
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
