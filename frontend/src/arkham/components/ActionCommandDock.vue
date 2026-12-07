<script lang="ts" setup>
import { computed, onBeforeUnmount, ref, watchEffect } from 'vue'
import { useI18n } from 'vue-i18n'
import { useActionHub } from '@/arkham/composables/useActionHub'
import { useBoardHighlight } from '@/arkham/composables/useBoardHighlight'
import {
  actionCategoryLabel,
  formatChoiceTitle,
  resolveEntityThumbnailUrl,
} from '@/arkham/interpreter/choiceDisplay'
import type { ActionCategory, InterpretedChoice } from '@/arkham/interpreter'
import { imgsrc } from '@/arkham/helpers'
import { localizedInvestigatorName } from '@/arkham/investigatorName'
import type { Game } from '@/arkham/types/Game'
import { useDbCardStore } from '@/stores/dbCards'

const props = defineProps<{
  game: Game
  playerId: string
  docked?: boolean
}>()

const emit = defineEmits<{
  choose: [index: number]
}>()

const { t } = useI18n()
const dbCards = useDbCardStore()
const {
  hub,
  openCategoryPicker,
  activePickerCategory,
  registerRenderedIndices,
  unregisterRenderedSurface,
} = useActionHub(() => props.game, () => props.playerId)
const highlight = useBoardHighlight()

const collapsed = ref(false)

const investigator = computed(() => {
  const id = hub.value.investigatorId
  return id ? props.game.investigators?.[id] ?? null : null
})

const investigatorName = computed(() => {
  const title = investigator.value?.name?.title
  return title ? localizedInvestigatorName(title) : ''
})

const investigatorPortrait = computed(() => {
  const code = investigator.value?.cardCode?.replace(/^c/, '')
  return code ? imgsrc(`portraits/${code}.jpg`) : null
})

const dock = computed(() => hub.value.actionDock)

const hasAnyAction = computed(() => {
  const d = dock.value
  return (
    d.investigate.length > 0 ||
    d.fight.length > 0 ||
    d.move.length > 0 ||
    d.evade.length > 0 ||
    d.engage.length > 0 ||
    d.parley.length > 0 ||
    d.explore.length > 0 ||
    d.resign.length > 0 ||
    d.draw.length > 0 ||
    d.resource.length > 0 ||
    d.playCard.length > 0 ||
    d.cardAbility.length > 0 ||
    d.endTurn !== null
  )
})

// Strict visibility: only show during an active player action window (or when real action-dock
// buttons exist with no blocking modal). Never linger during Mythos, setup, or another seat's prompt.
const showDock = computed(
  () =>
    !props.game.inSetup &&
    hub.value.activeFocusSurface === 'none' &&
    (hub.value.windowKind === 'action' || hasAnyAction.value),
)

watchEffect(() => {
  if (!showDock.value) {
    registerRenderedIndices('actionCommandDock', [])
    return
  }
  const d = dock.value
  const indices: number[] = [
    ...d.investigate.map((c) => c.index),
    ...d.move.map((c) => c.index),
    ...d.fight.map((c) => c.index),
    ...d.evade.map((c) => c.index),
    ...d.engage.map((c) => c.index),
    ...d.parley.map((c) => c.index),
    ...d.explore.map((c) => c.index),
    ...d.resign.map((c) => c.index),
    ...d.draw.map((c) => c.index),
    ...d.resource.map((c) => c.index),
    ...d.playCard.map((c) => c.index),
    ...d.cardAbility.map((c) => c.index),
  ]
  if (d.endTurn) indices.push(d.endTurn.index)
  registerRenderedIndices('actionCommandDock', indices)
})

onBeforeUnmount(() => unregisterRenderedSurface('actionCommandDock'))

const coreGridCategories: ActionCategory[] = [
  'investigate',
  'fight',
  'move',
  'evade',
  'draw',
  'resource',
]

function itemsFor(category: ActionCategory): InterpretedChoice[] {
  if (category === 'endTurn') return dock.value.endTurn ? [dock.value.endTurn] : []
  return dock.value[category]
}

function onHoverCategory(category: ActionCategory) {
  const items = itemsFor(category)
  const ids = items.flatMap((c) => c.highlightIds)
  if (ids.length > 0) highlight.setHoverIds(ids)
}

function onLeaveCategory() {
  highlight.clearHover()
}

const DIRECT_EXEC_CATEGORIES = new Set<ActionCategory>(['draw', 'resource', 'endTurn'])

function onClickCategory(category: ActionCategory) {
  const items = itemsFor(category)
  if (items.length === 0) return

  // Pure utility actions (Draw / Resource / End Turn) with a single choice execute immediately.
  if (DIRECT_EXEC_CATEGORIES.has(category) && items.length === 1) {
    highlight.clearHover()
    highlight.clearFocusedTargets()
    emit('choose', items[0].index)
    return
  }

  // Move: highlight reachable destination(s) on the map + show destination chips in TargetPromptBar
  // so the player always sees where they will move before spending an action.
  if (category === 'move') {
    if (highlight.activeCategory.value === 'move') {
      highlight.clearFocusedTargets()
      return
    }
    const ids = items.flatMap((c) => c.highlightIds)
    highlight.setFocusedTargets('move', ids)
    return
  }

  // Fight / Evade / Engage / Parley / Investigate / Explore / Resign / Play Card / Card Abilities:
  // Always open ActionPickerModal (even for 1 option) so the player sees target, method, and cost before committing.
  openCategoryPicker(category)
}

function onClickSingleChoice(item: InterpretedChoice) {
  highlight.clearHover()
  highlight.clearFocusedTargets()
  emit('choose', item.index)
}

function choiceThumb(item: InterpretedChoice): string | null {
  return (
    resolveEntityThumbnailUrl(props.game, item.sourceRef) ??
    resolveEntityThumbnailUrl(props.game, item.targetRef)
  )
}

function choiceTitle(item: InterpretedChoice): string {
  return formatChoiceTitle(item, props.game, dbCards, t)
}
</script>

<template>
  <aside
    v-if="showDock"
    class="action-command-dock"
    :class="{
      'action-command-dock--collapsed': collapsed,
      'action-command-dock--docked': docked,
    }"
    data-game-actionable="true"
    :aria-label="t('hud.actions.ariaLabel')"
  >
    <div class="dock-header">
      <div v-if="docked" class="dock-title-compact">
        {{ t('hud.actions.header') }}
      </div>
      <div v-else class="dock-investigator">
        <img
          v-if="investigatorPortrait"
          :src="investigatorPortrait"
          alt=""
          class="dock-investigator__portrait"
          draggable="false"
        />
        <div class="dock-investigator__info">
          <div class="dock-investigator__name">{{ investigatorName || t('hud.actions.header') }}</div>
          <div v-if="investigator" class="dock-actions-pips" :title="t('hud.actions.remainingActions')">
            <span
              v-for="n in Math.max(3, investigator.remainingActions)"
              :key="n"
              class="action-pip"
              :class="{ 'action-pip--filled': n <= investigator.remainingActions }"
            >
              ▸
            </span>
          </div>
        </div>
      </div>
      <button
        type="button"
        class="dock-collapse-btn"
        :title="collapsed ? t('hud.actions.expand') : t('hud.actions.collapse')"
        @click="collapsed = !collapsed"
      >
        {{ collapsed ? '▲' : '▼' }}
      </button>
    </div>

    <template v-if="!collapsed">
      <div class="core-grid">
        <button
          v-for="cat in coreGridCategories"
          :key="cat"
          type="button"
          class="cmd-btn"
          :class="{
            'cmd-btn--active': itemsFor(cat).length > 0,
            'cmd-btn--selected':
              activePickerCategory === cat || highlight.activeCategory.value === cat,
          }"
          :disabled="itemsFor(cat).length === 0"
          @mouseenter="onHoverCategory(cat)"
          @mouseleave="onLeaveCategory"
          @click="onClickCategory(cat)"
        >
          <span class="cmd-btn__label">{{ actionCategoryLabel(cat, t) }}</span>
          <span v-if="itemsFor(cat).length > 1" class="cmd-btn__count">{{ itemsFor(cat).length }}</span>
        </button>
      </div>

      <!-- Contextual prominent action buttons (Engage / Parley / Explore / Resign / Play Card) -->
      <div
        v-if="
          dock.engage.length > 0 ||
          dock.parley.length > 0 ||
          dock.explore.length > 0 ||
          dock.resign.length > 0 ||
          dock.playCard.length > 0
        "
        class="contextual-stack"
      >
        <button
          v-if="dock.engage.length > 0"
          type="button"
          class="cmd-btn cmd-btn--wide cmd-btn--engage"
          @mouseenter="onHoverCategory('engage')"
          @mouseleave="onLeaveCategory"
          @click="onClickCategory('engage')"
        >
          <span class="cmd-btn__label">{{ actionCategoryLabel('engage', t) }}</span>
          <span v-if="dock.engage.length > 1" class="cmd-btn__count">{{ dock.engage.length }}</span>
        </button>

        <button
          v-if="dock.parley.length > 0"
          type="button"
          class="cmd-btn cmd-btn--wide cmd-btn--special"
          @mouseenter="onHoverCategory('parley')"
          @mouseleave="onLeaveCategory"
          @click="onClickCategory('parley')"
        >
          <span class="cmd-btn__label">{{ actionCategoryLabel('parley', t) }}</span>
          <span v-if="dock.parley.length > 1" class="cmd-btn__count">{{ dock.parley.length }}</span>
        </button>

        <button
          v-if="dock.explore.length > 0"
          type="button"
          class="cmd-btn cmd-btn--wide cmd-btn--special"
          @mouseenter="onHoverCategory('explore')"
          @mouseleave="onLeaveCategory"
          @click="onClickCategory('explore')"
        >
          <span class="cmd-btn__label">{{ actionCategoryLabel('explore', t) }}</span>
          <span v-if="dock.explore.length > 1" class="cmd-btn__count">{{ dock.explore.length }}</span>
        </button>

        <button
          v-if="dock.resign.length > 0"
          type="button"
          class="cmd-btn cmd-btn--wide cmd-btn--resign"
          @mouseenter="onHoverCategory('resign')"
          @mouseleave="onLeaveCategory"
          @click="onClickCategory('resign')"
        >
          <span class="cmd-btn__label">{{ actionCategoryLabel('resign', t) }}</span>
        </button>

        <button
          v-if="dock.playCard.length > 0"
          type="button"
          class="cmd-btn cmd-btn--wide cmd-btn--play"
          @mouseenter="onHoverCategory('playCard')"
          @mouseleave="onLeaveCategory"
          @click="openCategoryPicker('playCard')"
        >
          <span class="cmd-btn__label">{{ actionCategoryLabel('playCard', t) }}</span>
          <span class="cmd-btn__count">{{ dock.playCard.length }}</span>
        </button>
      </div>

      <!-- Direct card/scenario abilities: open ActionPickerModal for preview-before-commit -->
      <div v-if="dock.cardAbility.length > 0" class="ability-stack">
        <button
          type="button"
          class="cmd-btn cmd-btn--wide cmd-btn--card-ability"
          @mouseenter="onHoverCategory('cardAbility')"
          @mouseleave="onLeaveCategory"
          @click="openCategoryPicker('cardAbility')"
        >
          <img
            v-if="dock.cardAbility.length === 1 && choiceThumb(dock.cardAbility[0])"
            :src="choiceThumb(dock.cardAbility[0])!"
            alt=""
            class="cmd-btn__thumb"
            draggable="false"
          />
          <span class="cmd-btn__label">
            {{
              dock.cardAbility.length === 1
                ? choiceTitle(dock.cardAbility[0])
                : actionCategoryLabel('cardAbility', t)
            }}
          </span>
          <span class="cmd-btn__count">{{ dock.cardAbility.length }}</span>
        </button>
      </div>

      <button
        type="button"
        class="cmd-btn cmd-btn--wide cmd-btn--end-turn"
        :disabled="!dock.endTurn"
        @click="dock.endTurn && onClickSingleChoice(dock.endTurn)"
      >
        {{
          investigatorName
            ? t('hud.actions.endInvestigatorTurn', { name: investigatorName })
            : actionCategoryLabel('endTurn', t)
        }}
      </button>
    </template>
  </aside>
</template>

<style scoped>
.action-command-dock {
  position: fixed;
  left: 12px;
  bottom: 12px;
  z-index: 880;
  width: 244px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 9px;
  background: linear-gradient(
    180deg,
    var(--gothic-obsidian-top, rgba(16, 20, 30, 0.96)),
    var(--gothic-obsidian-bottom, rgba(10, 13, 20, 0.98))
  );
  border: 1.5px solid var(--gothic-brass, rgba(196, 169, 118, 0.6));
  border-radius: 8px;
  box-shadow: var(--gothic-frame-shadow, 0 10px 28px rgba(0, 0, 0, 0.65));
  backdrop-filter: blur(8px);
}

.action-command-dock--docked {
  position: relative;
  left: auto;
  bottom: auto;
  z-index: auto;
  width: 100%;
  flex-shrink: 0;
  border-radius: 0;
  border: 0;
  border-top: 1px solid var(--gothic-brass-subtle, rgba(196, 169, 118, 0.38));
  box-shadow: none;
  background: linear-gradient(180deg, rgba(12, 16, 24, 0.96), rgba(9, 12, 19, 0.99));
  box-sizing: border-box;
}

.dock-title-compact {
  font-size: 0.74rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: #f0dfb8;
}

.dock-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding-bottom: 5px;
  border-bottom: 1px solid rgba(196, 169, 118, 0.24);
}

.dock-investigator {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.dock-investigator__portrait {
  width: 30px;
  height: 30px;
  border-radius: 50%;
  object-fit: cover;
  border: 1px solid rgba(243, 217, 153, 0.6);
  flex-shrink: 0;
}

.dock-investigator__info {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.dock-investigator__name {
  font-size: 0.8rem;
  font-weight: 700;
  color: #f4ebd6;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.dock-actions-pips {
  display: flex;
  align-items: center;
  gap: 4px;
}

.action-pip {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 0.68rem;
  border: 1px solid rgba(196, 169, 118, 0.35);
  color: rgba(196, 169, 118, 0.32);
  background: rgba(16, 20, 28, 0.8);
}

.action-pip--filled {
  background: linear-gradient(135deg, #f3d999, #c49b4e);
  border-color: #fff2cc;
  color: #16120c;
  font-weight: 900;
}

.dock-collapse-btn {
  width: 24px;
  height: 24px;
  border-radius: 4px;
  border: 1px solid rgba(196, 169, 118, 0.25);
  background: rgba(24, 30, 42, 0.7);
  color: #d6c8a8;
  font-size: 0.68rem;
  cursor: pointer;
}

.core-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 5px;
}

.contextual-stack,
.ability-stack {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.cmd-btn {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-height: 32px;
  padding: 5px 7px;
  border-radius: 5px;
  border: 1px solid rgba(196, 169, 118, 0.28);
  background: rgba(24, 30, 40, 0.82);
  color: rgba(226, 218, 200, 0.45);
  font-size: 0.78rem;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.14s ease;
}

.cmd-btn:disabled {
  cursor: not-allowed;
  opacity: 0.42;
}

.cmd-btn--active:not(:disabled) {
  color: #f6eedb;
  border-color: rgba(214, 184, 122, 0.65);
  background: linear-gradient(180deg, #2d3848, #1e2632);
}

.cmd-btn--active:not(:disabled):hover,
.cmd-btn--selected {
  border-color: #f6dc9c;
  background: linear-gradient(180deg, #3c4a60, #283344);
  box-shadow: 0 0 10px rgba(246, 220, 156, 0.35);
}

.cmd-btn--wide {
  width: 100%;
  justify-content: space-between;
  padding: 6px 10px;
}

.cmd-btn--engage {
  color: #fff4d6;
  border-color: rgba(240, 178, 86, 0.9);
  background: linear-gradient(180deg, #6e451e, #472b12);
  box-shadow: 0 0 12px rgba(240, 178, 86, 0.32);
  font-size: 0.84rem;
}

.cmd-btn--engage:hover {
  background: linear-gradient(180deg, #865526, #573517);
  border-color: #ffe0a3;
}

.cmd-btn--special {
  color: #e4f7ff;
  border-color: rgba(120, 196, 232, 0.72);
  background: linear-gradient(180deg, #21495e, #163140);
}

.cmd-btn--play {
  color: #e7f7ec;
  border-color: rgba(114, 206, 156, 0.65);
  background: linear-gradient(180deg, #1f4c38, #153326);
}

.cmd-btn--card-ability {
  color: #f7eed6;
  border-color: rgba(206, 176, 114, 0.65);
  background: linear-gradient(180deg, #3d3629, #272219);
  justify-content: flex-start;
}

.cmd-btn--resign {
  color: #ffe3de;
  border-color: rgba(224, 118, 102, 0.68);
  background: linear-gradient(180deg, #5c2722, #3c1916);
}

.cmd-btn--end-turn {
  justify-content: center;
  margin-top: 2px;
  color: #f5ebd2;
  border-color: rgba(196, 169, 118, 0.55);
  background: linear-gradient(180deg, #303744, #202530);
}

.cmd-btn--end-turn:not(:disabled):hover {
  border-color: #f6dc9c;
  background: linear-gradient(180deg, #40495a, #2a3140);
}

.cmd-btn__label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cmd-btn__count {
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: 9px;
  background: rgba(0, 0, 0, 0.45);
  border: 1px solid rgba(246, 220, 156, 0.4);
  color: #f6dc9c;
  font-size: 0.68rem;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.cmd-btn__thumb {
  width: 22px;
  height: 28px;
  object-fit: cover;
  border-radius: 3px;
  border: 1px solid rgba(255, 255, 255, 0.25);
  flex-shrink: 0;
}

@media (max-width: 768px) {
  .action-command-dock {
    left: 6px;
    bottom: 6px;
    width: 210px;
  }
}
</style>
