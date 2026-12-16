<script lang="ts" setup>
import { computed, ref } from 'vue'
import { useEnemyFirstFight } from '@/arkham/composables/useEnemyFirstFight'
import { useI18n } from 'vue-i18n'
import { enemyOfChoice, useActionHub } from '@/arkham/composables/useActionHub'
import { useBoardHighlight } from '@/arkham/composables/useBoardHighlight'
import {
  actionCategoryLabel,
  formatChoiceTitle,
  resolveEntityThumbnailUrl,
} from '@/arkham/interpreter/choiceDisplay'
import { choicesOf, type ActionCategory, type InterpretedChoice } from '@/arkham/interpreter'
import { investigatorPortrait } from '@/arkham/cardImages'
import { imgsrc } from '@/arkham/helpers'
import { TokenType } from '@/arkham/types/Token'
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
  choicesForCategory,
} = useActionHub(() => props.game, () => props.playerId)
const highlight = useBoardHighlight()
const enemyFirst = useEnemyFirstFight()

const collapsed = ref(false)

const investigator = computed(() => {
  const id = hub.value.investigatorId
  return id ? props.game.investigators?.[id] ?? null : null
})

const investigatorName = computed(() => {
  const title = investigator.value?.name?.title
  return title ? localizedInvestigatorName(title) : ''
})

const portrait = computed(() =>
  investigator.value ? investigatorPortrait(props.game, investigator.value.id, '', 47) : null,
)

// The phone's row draws resource and draw as their piles (CSS hides these wider).
const resourcesCount = computed(() => investigator.value?.tokens?.[TokenType.Resource] ?? 0)
const deckCount = computed(() => investigator.value?.deckSize ?? investigator.value?.deck?.length ?? 0)

const cardAbilities = computed(() => choicesForCategory('cardAbility'))
const endTurn = computed(() => choicesForCategory('endTurn')[0] ?? null)

const hasAnyAction = computed(() => choicesOf(hub.value, 'action').length > 0)

// Strict visibility: only show during an active player action window (or when real action-dock
// buttons exist with no blocking modal). Never linger during Mythos, setup, or another seat's prompt.
const showDock = computed(
  () =>
    !props.game.inSetup &&
    (hub.value.surface === 'actions' || (hub.value.surface === 'triggers' && hasAnyAction.value)),
)

const coreGridCategories: ActionCategory[] = [
  'investigate',
  'fight',
  'move',
  'evade',
  'draw',
  'resource',
]

const CONTEXTUAL_BUTTONS = [
  { cat: 'engage', mod: 'engage' },
  { cat: 'parley', mod: 'special' },
  { cat: 'explore', mod: 'special' },
  { cat: 'resign', mod: 'resign' },
  { cat: 'playCard', mod: 'play' },
] as const

const contextualButtons = computed(() =>
  CONTEXTUAL_BUTTONS.map((b) => ({ ...b, count: choicesForCategory(b.cat).length })).filter((b) => b.count > 0),
)

function onHoverCategory(category: ActionCategory) {
  const items = choicesForCategory(category)
  const ids = items.flatMap((c) => c.highlightIds)
  if (ids.length > 0) highlight.setHoverIds(ids)
}

function onLeaveCategory() {
  highlight.clearHover()
}

const DIRECT_EXEC_CATEGORIES = new Set<ActionCategory>(['draw', 'resource', 'endTurn'])

// The location a choice is about (a location's own investigate), or null for an asset's.
const locationOfChoice = (c: InterpretedChoice): string | null =>
  c.sourceRef?.kind === 'location' ? c.sourceRef.id : c.targetRef?.kind === 'location' ? c.targetRef.id : null

function onClickCategory(category: ActionCategory) {
  const items = choicesForCategory(category)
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

  // Fight and evade (A): light every enemy some attack (or evasion) can reach, then the enemy opens its own attack list.
  // Weapon abilities only learn their enemies from the server preview, so those join when it lands.
  // Investigate the same way with locations: an asset's investigate (Flashlight, Local Map) is the weapon.
  if (category === 'fight' || category === 'evade' || category === 'investigate') {
    const targetOf = category === 'investigate' ? locationOfChoice : enemyOfChoice
    if (highlight.activeCategory.value === category) {
      highlight.clearFocusedTargets()
      return
    }
    const direct = items.map(targetOf).filter((id): id is string => id !== null)
    const weapons = items.filter((c) => targetOf(c) === null)
    if (direct.length === 0 && (!enemyFirst || weapons.length === 0)) {
      openCategoryPicker(category)
      return
    }
    highlight.setFocusedTargets(category, direct)
    if (enemyFirst && weapons.length > 0) {
      void enemyFirst.ensurePreviews(weapons).then(() => {
        if (highlight.activeCategory.value !== category) return
        const reachable = [...enemyFirst.previews.value.values()].flatMap((p) => (p.modes ?? []).flatMap((m) => [...m.enemyIds]))
        if (reachable.length === 0 && direct.length === 0) {
          highlight.clearFocusedTargets()
          openCategoryPicker(category)
          return
        }
        highlight.setFocusedTargets(category, new Set([...direct, ...reachable]))
      })
    }
    return
  }

  // Engage / Parley / Explore / Resign / Play Card / Card Abilities:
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
    resolveEntityThumbnailUrl(props.game, item.sourceRef, 40) ??
    resolveEntityThumbnailUrl(props.game, item.targetRef, 40)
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
          v-if="portrait"
          :src="portrait"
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
            'cmd-btn--active': choicesForCategory(cat).length > 0,
            'cmd-btn--selected':
              activePickerCategory === cat || highlight.activeCategory.value === cat,
          }"
          :disabled="choicesForCategory(cat).length === 0"
          :data-dock-category="cat"
          @mouseenter="onHoverCategory(cat)"
          @mouseleave="onLeaveCategory"
          @click="onClickCategory(cat)"
        >
          <span class="cmd-btn__label">{{ actionCategoryLabel(cat, t) }}</span>
          <span v-if="choicesForCategory(cat).length > 1" class="cmd-btn__count">{{ choicesForCategory(cat).length }}</span>
          <span v-if="cat === 'resource' || cat === 'draw'" class="cmd-btn__pile" :class="`cmd-btn__pile--${cat}`" aria-hidden="true">
            <template v-if="cat === 'draw'"><i class="cmd-btn__back" /><i class="cmd-btn__back" /></template>
            <img :src="imgsrc(cat === 'resource' ? 'tokens/resource.png' : 'backs/back_player.jpg')" alt="" draggable="false" />
            <b class="cmd-btn__pile-count">{{ cat === 'resource' ? resourcesCount : deckCount }}</b>
            <em class="cmd-btn__plus">+</em>
          </span>
        </button>
      </div>

      <!-- Contextual prominent action buttons (Engage / Parley / Explore / Resign / Play Card) -->
      <div v-if="contextualButtons.length > 0" class="contextual-stack">
        <button
          v-for="b in contextualButtons"
          :key="b.cat"
          type="button"
          class="cmd-btn cmd-btn--wide"
          :class="`cmd-btn--${b.mod}`"
          :data-dock-category="b.cat"
          @mouseenter="onHoverCategory(b.cat)"
          @mouseleave="onLeaveCategory"
          @click="b.cat === 'playCard' ? openCategoryPicker(b.cat) : onClickCategory(b.cat)"
        >
          <span class="cmd-btn__label">{{ actionCategoryLabel(b.cat, t) }}</span>
          <span v-if="b.count > 1 || b.cat === 'playCard'" class="cmd-btn__count">{{ b.count }}</span>
        </button>
      </div>

      <!-- Direct card/scenario abilities: open ActionPickerModal for preview-before-commit -->
      <div v-if="cardAbilities.length > 0" class="ability-stack">
        <button
          type="button"
          class="cmd-btn cmd-btn--wide cmd-btn--card-ability"
          data-dock-category="cardAbility"
          @mouseenter="onHoverCategory('cardAbility')"
          @mouseleave="onLeaveCategory"
          @click="openCategoryPicker('cardAbility')"
        >
          <img
            v-if="cardAbilities.length === 1 && choiceThumb(cardAbilities[0])"
            :src="choiceThumb(cardAbilities[0])!"
            alt=""
            class="cmd-btn__thumb"
            draggable="false"
          />
          <span class="cmd-btn__label">
            {{
              cardAbilities.length === 1
                ? choiceTitle(cardAbilities[0])
                : actionCategoryLabel('cardAbility', t)
            }}
          </span>
          <span class="cmd-btn__count">{{ cardAbilities.length }}</span>
        </button>
      </div>

      <button
        type="button"
        class="cmd-btn cmd-btn--wide cmd-btn--end-turn"
        :disabled="!endTurn"
        @click="endTurn && onClickSingleChoice(endTurn)"
      >
        <span class="cmd-btn__end-full">{{
          investigatorName
            ? t('hud.actions.endInvestigatorTurn', { name: investigatorName })
            : actionCategoryLabel('endTurn', t)
        }}</span>
        <span class="cmd-btn__end-short">{{ actionCategoryLabel('endTurn', t) }}</span>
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
    var(--gothic-obsidian-top),
    var(--gothic-obsidian-bottom)
  );
  border: 1.5px solid var(--gothic-brass);
  border-radius: 8px;
  box-shadow: var(--gothic-frame-shadow);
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
  border-top: 1px solid var(--gothic-brass-subtle);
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
  border: 1px solid color-mix(in oklch, var(--usable) 60%, transparent);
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
  background: linear-gradient(135deg, var(--usable), #c49b4e);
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

.cmd-btn__pile,
.cmd-btn__end-short {
  display: none;
}

/* Phone (the mockup's board): the docked dock lies over the investigator row's right
   end (InvestigatorHudDock places the row; distances from the seat portraits,
   --hud-seats-w, match it): resource and draw as their piles with a +, over the resource
   pile and in the draw slot, while either is offered; once neither is, the end-turn button in
   their place. While the portrait's sheet is open, the end-turn button also sits at the
   sheet's foot beside the piles. Investigate, move, fight and evade are on the map, card
   abilities on their card (the card view), a hand card in the hand. */
@media (max-width: 1100px) {
  .action-command-dock--docked {
    position: absolute;
    left: 0;
    right: 0;
    bottom: var(--foot-strip);
    height: var(--foot-row);
    width: auto;
    padding: 0;
    border: 0;
    background: none;
    box-shadow: none;
    backdrop-filter: none;
    z-index: 4;
    pointer-events: none;
  }
  .action-command-dock--docked .dock-header,
  .action-command-dock--docked .ability-stack,
  .action-command-dock--docked .cmd-btn {
    display: none;
  }
  .action-command-dock--docked .core-grid {
    display: contents;
  }
  .action-command-dock--docked .cmd-btn {
    pointer-events: auto;
  }

  .action-command-dock--docked :is([data-dock-category='resource'], [data-dock-category='draw']).cmd-btn--active:not(:disabled) {
    display: block;
    position: absolute;
    top: calc((var(--foot-row) - 40px) / 2);
    width: 40px;
    height: 40px;
    min-height: 0;
    padding: 0;
    border: 0;
    border-radius: 8px;
    background: rgba(10, 12, 18, 0.92);
    /* Offered: the usable ring, as on a HUD tile (it wore the hovered colour). */
    box-shadow: 0 0 0 var(--ring) var(--usable), var(--usable-glow);
  }
  .action-command-dock--docked [data-dock-category='resource'] {
    right: calc(var(--hud-seats-w, 0px) + 66px);
  }
  .action-command-dock--docked [data-dock-category='draw'] {
    right: calc(var(--hud-seats-w, 0px) + 14px);
  }
  .action-command-dock--docked :is([data-dock-category='resource'], [data-dock-category='draw']) :is(.cmd-btn__label, .cmd-btn__count) {
    display: none;
  }
  .cmd-btn__pile {
    display: block;
    position: relative;
    width: 100%;
    height: 100%;
  }
  .cmd-btn__pile--resource img {
    width: 36px;
    height: 36px;
    margin: 2px;
    object-fit: contain;
    display: block;
  }
  .cmd-btn__pile--draw img,
  .cmd-btn__back {
    position: absolute;
    top: 3px;
    width: 24px;
    height: 34px;
    border-radius: 3px;
  }
  .cmd-btn__pile--draw img {
    left: 7px;
    object-fit: cover;
  }
  .cmd-btn__back {
    background: #2a2f3b;
    border: 1px solid rgba(214, 184, 122, 0.4);
  }
  .cmd-btn__back:nth-child(1) {
    left: 13px;
    transform: rotate(8deg);
  }
  .cmd-btn__back:nth-child(2) {
    left: 10px;
    transform: rotate(4deg);
  }
  .cmd-btn__pile-count {
    position: absolute;
    right: -3px;
    bottom: -3px;
    min-width: 18px;
    height: 18px;
    padding: 0 4px;
    box-sizing: border-box;
    border-radius: 9px;
    background: #0b0e15;
    border: 1px solid var(--gothic-brass);
    color: #fff2cc;
    /* the row's figures (.hud-num): the investigator card's Arkham */
    font: 400 12px/16px Arkham, Georgia, serif;
    text-align: center;
    font-variant-numeric: tabular-nums;
  }
  .cmd-btn__plus {
    position: absolute;
    right: -5px;
    top: -5px;
    width: 17px;
    height: 17px;
    border-radius: 50%;
    background: var(--usable);
    color: #1d1608;
    font-size: 13px;
    font-style: normal;
    font-weight: 900;
    line-height: 17px;
    text-align: center;
  }

  /* End turn: in the two piles' place once neither is offered. */
  .action-command-dock--docked .cmd-btn--end-turn:not(:disabled) {
    display: inline-flex;
    position: absolute;
    top: calc((var(--foot-row) - 40px) / 2);
    right: calc(var(--hud-seats-w, 0px) + 14px);
    width: 92px;
    height: 40px;
    min-height: 0;
    justify-content: center;
    padding: 0 6px;
    border-radius: 8px;
    border: 1px solid #f7e3b4;
    background: linear-gradient(180deg, #8a7a52, #5e5236);
    color: #fff2cc;
    font-size: 14px;
    font-weight: 800;
    box-shadow: 0 0 16px rgba(243, 217, 153, 0.35);
  }
  .action-command-dock--docked:has(:is([data-dock-category='resource'], [data-dock-category='draw']).cmd-btn--active) .cmd-btn--end-turn {
    display: none;
  }
  /* Where the end turn stands in the row, the row's resource pile under it goes too: its badge
     showed below the button, a resource button that seemed to stay. */
  :global(.left-hud-column:not(:has(.hud--phone-open)):has(.action-command-dock--docked .cmd-btn--end-turn:not(:disabled)):not(:has(.action-command-dock--docked :is([data-dock-category='resource'], [data-dock-category='draw']).cmd-btn--active)) .hud-foot__item--resource) {
    visibility: hidden;
  }
  /* ...and at the open sheet's foot, beside the piles, whatever else is offered. */
  .left-hud-column:has(.hud--phone-open) .action-command-dock--docked .cmd-btn--end-turn:not(:disabled) {
    display: inline-flex;
    top: auto;
    bottom: calc(100% + 10px);
    /* The sheet is at the left and at most --layout-foot-max wide: sit at its right edge. */
    right: calc(max(0px, 100% - var(--layout-foot-max)) + 12px);
    width: 136px;
    height: 40px;
  }
  .cmd-btn__end-full {
    display: none;
  }
  .cmd-btn__end-short {
    display: inline;
  }

  /* Engage, parley, resign, explore: a row of pills just above the investigator row, at its
     left: the map's scenario tray (a scenario deck, say) floats in the view's bottom-right. */
  .action-command-dock--docked .contextual-stack {
    position: absolute;
    left: 8px;
    bottom: calc(100% + 6px);
    display: flex;
    gap: 6px;
  }
  .action-command-dock--docked .contextual-stack [data-dock-category='playCard'] {
    display: none;
  }
  .action-command-dock--docked .contextual-stack .cmd-btn:not([data-dock-category='playCard']) {
    display: inline-flex;
    width: auto;
    min-height: 34px;
    padding: 0 12px;
    border-radius: 17px;
  }
  .left-hud-column:has(.hud--phone-open) .action-command-dock--docked .contextual-stack {
    display: none;
  }
}
</style>
