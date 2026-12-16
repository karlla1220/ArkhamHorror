<script lang="ts" setup>
import { encounterBack } from '@/arkham/cardArt'
import { rememberEncounterDraw } from '@/arkham/cardFlight'
import { computed, inject, nextTick, onBeforeUnmount, ref, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import MinimizedPill from '@/arkham/components/MinimizedPill.vue'
import FocusStage from '@/arkham/components/FocusStage.vue'
import HybridCard from '@/arkham/components/HybridCard.vue'
import CardSheet from '@/arkham/components/CardSheet.vue'
import { useCardPages } from '@/arkham/composables/useCardPages'
import WideCardTile from '@/arkham/components/WideCardTile.vue'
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
  choicesOf,
  isTargetPromptHandledByHud,
  isTriggeredActionPrompt,
  resolvePromptHeader,
  targetsOnMap,
  type InterpretedChoice,
} from '@/arkham/interpreter'
import type { Game } from '@/arkham/types/Game'
import { useDbCardStore } from '@/stores/dbCards'
import { enemyHealthReading } from '@/arkham/enemyHealth'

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
  activePickerCategory,
  activePickerEnemyId,
  activePickerEntityId,
  choicesForCategory,
} = useActionHub(() => props.game, () => props.playerId)
const highlight = useBoardHighlight()

const isMoveFocusMode = computed(
  () => highlight.activeCategory.value === 'move' && choicesForCategory('move').length > 0,
)
const isFightFocusMode = computed(
  () => highlight.activeCategory.value === 'fight' && choicesForCategory('fight').length > 0,
)
const isEvadeFocusMode = computed(
  () => highlight.activeCategory.value === 'evade' && choicesForCategory('evade').length > 0,
)
const isInvestigateFocusMode = computed(
  () => highlight.activeCategory.value === 'investigate' && choicesForCategory('investigate').length > 0,
)
const pickerOpen = computed(
  () => activePickerCategory.value !== null || activePickerEnemyId.value !== null || activePickerEntityId.value !== null,
)
// Board-focus modes (A): no list, the lit targets are the choices, a tab on the board edge says what to do.
// A picked target's picker replaces the tab: one surface at a time.
const focusMode = computed<'move' | 'fight' | 'evade' | 'investigate' | null>(() => {
  if (pickerOpen.value) return null
  if (isMoveFocusMode.value) return 'move'
  if (isFightFocusMode.value) return 'fight'
  if (isEvadeFocusMode.value) return 'evade'
  return isInvestigateFocusMode.value ? 'investigate' : null
})

// Triggered / nested action prompt (e.g. Ursula Downs reaction "Take an investigate action"
// during or outside a skill test): not a regular turn PlayerWindow, so surface direct 1-click
// action chips with map hover highlights right above the hand fan.
const isTriggeredActionMode = computed(() => !isMoveFocusMode.value && isTriggeredActionPrompt(hub.value))

const triggeredActionChoices = computed(() => choicesOf(hub.value, 'action', 'target', 'fallback'))
const targetChoices = computed(() => choicesOf(hub.value, 'target'))

const displayChoices = computed<InterpretedChoice[]>(() => {
  if (isMoveFocusMode.value) return choicesForCategory('move')
  if (isTriggeredActionMode.value) return triggeredActionChoices.value
  return choicesOf(hub.value, 'target', 'fallback')
})

const doneChoice = computed(() => {
  if (isMoveFocusMode.value) return null
  if (hub.value.surface !== 'targetPrompt' && !isTriggeredActionMode.value) return null
  return hub.value.allChoices.find((c) => c.kind === 'option' && c.isSkipOrDone) ?? null
})

const isMulliganPrompt = computed(() => doneChoice.value?.finishesMulligan ?? false)

// Track initial mulligan target count per player so pre-existing setup discards
// (e.g. Daisy's discard pile before mulligan) are never miscounted as redraws.
const mulliganBaseline = ref<{ playerId: string; initialTargetCount: number } | null>(null)
watch(
  () => [isMulliganPrompt.value, props.playerId, targetChoices.value.length] as const,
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
  return Math.max(0, mulliganBaseline.value.initialTargetCount - targetChoices.value.length)
})

const uiLock = inject<Ref<boolean>>('uiLock', ref(false))

// Board-focus modes are this bar's own pickers; any question it shows is the one the
// interpreter gives it (ChoiceModal steps aside on the same predicate).
const visible = computed(
  () => !uiLock.value && (focusMode.value !== null || isTargetPromptHandledByHud(props.game, props.playerId, hub.value)),
)

/* Targets all drawn on the map (targetsOnMap): the map is where they are picked, so the
 * list stands aside in the board's top-right stack and the map's other cards dim (the
 * board-focus look, through the same focused-target set). Elsewhere the list stays in front. */
const onMap = computed(
  () => focusMode.value === null && !isTriggeredActionMode.value && targetsOnMap(props.game, hub.value),
)
const onMapIds = computed(() =>
  visible.value && onMap.value ? displayChoices.value.flatMap((c) => (c.targetRef ? [c.targetRef.id] : [])) : [],
)
// Only what this bar focused is cleared by it: a move or fight focus is the dock's.
let focusedHere = false
watch(
  () => onMapIds.value.join(','),
  () => {
    if (onMapIds.value.length > 0) {
      highlight.setFocusedTargets(null, onMapIds.value)
      focusedHere = true
    } else if (focusedHere) {
      highlight.clearFocusedTargets()
      focusedHere = false
    }
  },
  { immediate: true },
)
onBeforeUnmount(() => {
  if (focusedHere) highlight.clearFocusedTargets()
})

// Minimised to look at the board, as a focus stage is; a new question opens it again.
const minimized = ref(false)
watch(
  () => JSON.stringify(props.game.question?.[props.playerId] ?? null),
  () => {
    minimized.value = false
    drawing.value = false
  },
)

// "Draw from the encounter deck": the deck has no card of its own to show, so it read
// as an empty tile under "Choose a target". Say it plainly, with the encounter back.
const isEncounterDeckTarget = (item: InterpretedChoice) =>
  item.targetRef?.kind === 'scenario' && item.targetRef.id === 'EncounterDeck'
const encounterDraw = computed(
  () => displayChoices.value.length > 0 && displayChoices.value.every(isEncounterDeckTarget),
)
/* One deck to draw from (the mythos draw, Delve Too Deep): the scenario's own moment, a
 * scene with the back itself to press, which the reveal then turns over (cardFlight.ts).
 * Two decks to choose between stay a list. */
const encounterScene = computed(() => encounterDraw.value && displayChoices.value.length === 1 && !doneChoice.value)
// Pressed: the back lifts until the question moves on. A second press stays possible: Game.vue
// drops one while an answer is in flight, and a dropped first press must not leave it dead.
const drawing = ref(false)
function drawEncounter(event: MouseEvent) {
  drawing.value = true
  rememberEncounterDraw((event.currentTarget as HTMLElement).getBoundingClientRect())
  selectItem(displayChoices.value[0])
}

const headerText = computed(() => {
  if (encounterDraw.value) return t('hud.target.encounterDrawHeader')
  if (isMoveFocusMode.value) {
    return t('hud.target.moveHeader')
  }
  if (isMulliganPrompt.value) {
    return t('hud.target.mulliganHeader')
  }
  if (targetChoices.value.length === 0 && choicesOf(hub.value, 'fallback').length > 0 && !hub.value.promptTitle) {
    return t('hud.target.availableHeader')
  }
  return resolvePromptHeader(hub.value, props.game, dbCards, t, {
    choices: displayChoices.value,
    fallbackSourceRef: lastActionSourceRef.value,
    defaultStyle: 'target',
  })
})

function chipThumb(item: InterpretedChoice): string | null {
  if (isEncounterDeckTarget(item)) return encounterBack()
  return (
    resolveEntityThumbnailUrl(props.game, item.targetRef, 130) ??
    resolveEntityThumbnailUrl(props.game, item.sourceRef, 130)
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
  if (isEncounterDeckTarget(item)) return t('hud.target.encounterDraw')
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
  const health = enemyHealthReading(enemy)
  if (health.max !== null) {
    parts.push(t('hud.target.enemyHpStat', { current: health.left, max: health.max }))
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

/* Cards in a hand are chosen as cards (AGENTS.md, Screen rules): a mulligan, a discard from
 * hand. Their faces in a grid on the 전체 선택 화면, each keyed by its card so a pick patches
 * the grid in place. */
const handCardChoices = computed(
  () => displayChoices.value.length > 0 && displayChoices.value.every((c) => c.targetRef?.inHand && c.targetRef.cardCode),
)

function selectItem(item: InterpretedChoice) {
  highlight.clearHover()
  highlight.clearFocusedTargets()
  emit('choose', item.index)
}

/* A hand card asked for (the mulligan, a card to discard) is pressed twice, as every target
 * is (AGENTS.md, Screen rules: one press): the press opens its card view, read whole, and
 * the choice is the view's button. A pick here is not undone by pressing again -- the card
 * leaves the hand -- and the game has no clock to hurry it. Paged through the grid's cards. */
const cardPages = useCardPages(() => displayChoices.value, (c) => c.targetRef?.cardCode ?? null)
function openCard(i: number) {
  highlight.clearHover()
  cardPages.open(i)
}
function chooseFromSheet(index: number) {
  cardPages.close()
  emit('choose', index)
}

function cancelMoveMode() {
  highlight.clearFocusedTargets()
}

// Move mode has no list: the glowing locations are the choices. The tab sits on the board
// edge, on the first spot (top centre first) that does not cover a glowing destination.
const focusTab = ref<HTMLElement | null>(null)
const tabPos = ref<{ left: string; top?: string; bottom?: string }>({ left: '50%' })
const tabAtBottom = ref(false)

// Room kept between the tab and a lit target, so they never read as touching.
const TAB_MARGIN = 14

function placeFocusTab() {
  const tab = focusTab.value
  const board = tab?.closest('.location-cards-container')
  if (!tab || !board) return
  const b = board.getBoundingClientRect()
  const w = tab.offsetWidth
  const h = tab.offsetHeight
  const targets = Array.from(board.querySelectorAll('.card-frame-inner.focus-target, .enemy--outer.focus-target img.card')).map((e) => e.getBoundingClientRect())
  const xs = [(b.width - w) / 2, 12, b.width - w - 12]
  const spots = [false, true].flatMap((bottom) => xs.map((x) => ({ x, bottom })))
  const free = spots.find(({ x, bottom }) => {
    const top = bottom ? b.bottom - h : b.top
    const m = TAB_MARGIN
    return !targets.some((r) => r.left - m < b.left + x + w && r.right + m > b.left + x && r.top - m < top + h && r.bottom + m > top)
  }) ?? spots[0]
  tabAtBottom.value = free.bottom
  tabPos.value = free.bottom ? { left: `${free.x}px`, bottom: '0' } : { left: `${free.x}px`, top: '0' }
}

function onMoveKey(event: KeyboardEvent) {
  if (event.key === 'Escape') cancelMoveMode()
}

watch(focusMode, async (on) => {
  window.removeEventListener('keydown', onMoveKey)
  if (!on) return
  window.addEventListener('keydown', onMoveKey)
  tabPos.value = { left: '50%' }
  await nextTick()
  placeFocusTab()
}, { immediate: true })
onBeforeUnmount(() => window.removeEventListener('keydown', onMoveKey))
</script>

<template>
  <template v-if="visible && focusMode">
    <div
      ref="focusTab"
      class="target-focus-tab"
      :class="{ 'target-focus-tab--bottom': tabAtBottom }"
      :style="tabPos"
      data-game-actionable="true"
      role="status"
      @pointerdown.stop
    >
      <span class="target-focus-tab__title">{{ focusMode === 'move' ? headerText : t(`hud.target.${focusMode}Header`) }}</span>
      <span class="target-focus-tab__hint">{{ focusMode === 'move' ? t('hud.target.moveHint') : t(`hud.target.${focusMode}Hint`) }}</span>
      <button type="button" class="target-prompt-bar__cancel" @click="cancelMoveMode">{{ t('cancel') }}</button>
    </div>
  </template>
  <FocusStage
    v-else-if="visible && encounterScene"
    v-model:minimized="minimized"
    class="encounter-draw-stage"
    tone="threat"
    :label="headerText"
    :title="headerText"
    :question="game.question?.[playerId]"
  >
    <button
      type="button"
      class="encounter-draw-card"
      :class="{ 'encounter-draw-card--drawing': drawing }"
      :aria-label="t('hud.target.encounterDraw')"
      @click="drawEncounter"
    >
      <img :src="encounterBack()" alt="" class="card no-overlay" />
    </button>
    <p class="encounter-draw-hint">{{ t('hud.target.encounterDrawHint') }}</p>
  </FocusStage>
  <!-- Not on the map: the choices are the point, on the 전체 선택 화면 (Screen rules). -->
  <FocusStage
    v-else-if="visible && !onMap"
    v-model:minimized="minimized"
    class="target-prompt-stage"
    variant="full"
    :style="{ '--fs-full-width': handCardChoices ? '980px' : '760px' }"
    :label="headerText"
    :title="headerText"
    :eyebrow="isMulliganPrompt && mulliganRedrawCount > 0 ? t('hud.target.mulliganSelectedCount', { count: mulliganRedrawCount }) : undefined"
    :question="game.question?.[playerId]"
  >
    <div v-if="handCardChoices" class="target-card-grid">
      <HybridCard
        v-for="(item, i) in displayChoices"
        :key="item.targetRef!.cardId ?? item.targetRef!.id"
        :code="item.targetRef!.cardCode!"
        :name="chipTitle(item)"
        @mouseenter="highlight.setHoverIds(item.highlightIds)"
        @mouseleave="highlight.clearHover()"
        @click="openCard(i)"
      />
      <CardSheet
        v-if="cardPages.sheet.value && cardPages.current.value"
        :game="game"
        :code="cardPages.sheet.value.code"
        :choices="[cardPages.current.value]"
        :pos="cardPages.sheet.value.pos"
        :prev-code="cardPages.sheet.value.prevCode"
        :next-code="cardPages.sheet.value.nextCode"
        @prev="cardPages.page(-1)"
        @next="cardPages.page(1)"
        @choose="chooseFromSheet"
        @close="cardPages.close()"
      />
    </div>
    <div v-else class="target-prompt-stage__list">
      <WideCardTile
        v-for="item in displayChoices"
        :key="item.index"
        :title="chipTitle(item)"
        :meta="chipMeta(item)"
        :image="chipThumb(item)"
        :kind="(item.targetRef ?? item.sourceRef)?.kind"
        :overlay-id="chipOverlayId(item)"
        :sideways="chipIsSideways(item)"
        :dashed="item.isFallback"
        @mouseenter="highlight.setHoverIds(item.highlightIds)"
        @mouseleave="highlight.clearHover()"
        @click="selectItem(item)"
      />
    </div>
    <template v-if="doneChoice" #actions>
      <button type="button" class="fs-primary target-chip--done" @click="selectItem(doneChoice)">
        {{ doneLabel(doneChoice) }}
      </button>
    </template>
  </FocusStage>
  <template v-else-if="visible">
  <MinimizedPill
    v-if="minimized"
    :title="headerText"
    :expand-label="t('hud.genericChoice.expand')"
    :order="1000"
    @expand="minimized = false"
  />
  <Teleport v-else defer to="#focus-pill-stack" :disabled="!onMap">
  <div
    class="target-prompt-bar"
    :class="{ 'target-prompt-bar--stacked': onMap }"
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
      <button
        type="button"
        class="target-prompt-bar__minimize"
        :title="t('hud.genericChoice.minimize')"
        :aria-label="t('hud.genericChoice.minimize')"
        @click="minimized = true"
      >
        —
      </button>
    </div>

    <div class="target-prompt-bar__chips">
      <WideCardTile
        v-for="item in displayChoices"
        :key="item.index"
        :title="chipTitle(item)"
        :meta="chipMeta(item)"
        :image="chipThumb(item)"
        :kind="(item.targetRef ?? item.sourceRef)?.kind"
        :overlay-id="chipOverlayId(item)"
        :sideways="chipIsSideways(item)"
        :dashed="item.isFallback"
        @mouseenter="highlight.setHoverIds(item.highlightIds)"
        @mouseleave="highlight.clearHover()"
        @click="selectItem(item)"
      />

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
  </Teleport>
  </template>
</template>

<style scoped>
/* The encounter deck's back, large in the middle of the dark: a red glow flickers round it
 * unevenly, as a flame in a draught, and the card dims and flares with it until pressed;
 * pressed, it lifts and the flicker quickens. Sized as the reveal's card, which takes it over. */
/* Nothing here scrolls: the glow and the lift spill past the body's box instead of being cut.
 * :global, as the stage is teleported out of this component's scope. */
:global(.encounter-draw-stage .fs-body) {
  overflow: visible;
}
.encounter-draw-card {
  --glow: var(--threat);
  align-self: center;
  margin: 12px 0;
  width: 280px;
  aspect-ratio: var(--card-aspect, 0.705);
  padding: 0;
  border: 0;
  background: none;
  cursor: pointer;
  border-radius: 14px;
  animation: encounter-draw-flicker 3.2s linear infinite;
  transition: transform 0.25s ease;
}
.encounter-draw-card .card {
  display: block;
  width: 100%;
  height: 100%;
  border-radius: 14px;
  border: 2px solid var(--threat);
  animation: encounter-draw-dim 3.2s linear infinite;
}
.encounter-draw-card:hover,
.encounter-draw-card:focus-visible {
  transform: translateY(-6px) scale(1.02);
}
.encounter-draw-card--drawing {
  transform: translateY(-14px) scale(1.05);
}
.encounter-draw-card--drawing,
.encounter-draw-card--drawing .card {
  animation-duration: 0.9s;
}
.encounter-draw-hint {
  margin: 0;
  font-size: 0.9rem;
  opacity: 0.8;
}
/* Uneven on purpose: long smoulders, sudden flares, a gutter nearly out. */
@keyframes encounter-draw-flicker {
  0%, 100% { box-shadow: 0 10px 28px rgba(0, 0, 0, 0.7), 0 0 22px 2px color-mix(in oklch, var(--glow) 40%, transparent); }
  7% { box-shadow: 0 10px 28px rgba(0, 0, 0, 0.7), 0 0 52px 10px color-mix(in oklch, var(--glow) 85%, transparent); }
  9% { box-shadow: 0 10px 28px rgba(0, 0, 0, 0.7), 0 0 14px 0 color-mix(in oklch, var(--glow) 25%, transparent); }
  13% { box-shadow: 0 10px 28px rgba(0, 0, 0, 0.7), 0 0 44px 6px color-mix(in oklch, var(--glow) 70%, transparent); }
  38% { box-shadow: 0 10px 28px rgba(0, 0, 0, 0.7), 0 0 30px 4px color-mix(in oklch, var(--glow) 50%, transparent); }
  44% { box-shadow: 0 10px 28px rgba(0, 0, 0, 0.7), 0 0 70px 16px color-mix(in oklch, var(--glow) 95%, transparent); }
  46% { box-shadow: 0 10px 28px rgba(0, 0, 0, 0.7), 0 0 10px 0 color-mix(in oklch, var(--glow) 15%, transparent); }
  49% { box-shadow: 0 10px 28px rgba(0, 0, 0, 0.7), 0 0 40px 6px color-mix(in oklch, var(--glow) 65%, transparent); }
  71% { box-shadow: 0 10px 28px rgba(0, 0, 0, 0.7), 0 0 26px 3px color-mix(in oklch, var(--glow) 45%, transparent); }
  73% { box-shadow: 0 10px 28px rgba(0, 0, 0, 0.7), 0 0 6px 0 color-mix(in oklch, var(--glow) 10%, transparent); }
  76% { box-shadow: 0 10px 28px rgba(0, 0, 0, 0.7), 0 0 58px 12px color-mix(in oklch, var(--glow) 90%, transparent); }
}
@keyframes encounter-draw-dim {
  0%, 38%, 49%, 71%, 100% { filter: brightness(0.82) saturate(0.95); }
  7%, 44%, 76% { filter: brightness(1.08) saturate(1.1); }
  9%, 46%, 73% { filter: brightness(0.62) saturate(0.8); }
  13% { filter: brightness(0.95); }
}
@media (prefers-reduced-motion: reduce) {
  .encounter-draw-card,
  .encounter-draw-card .card { animation: none; transition: none; }
  .encounter-draw-card { box-shadow: 0 0 30px 4px color-mix(in oklch, var(--threat) 60%, transparent); }
}
@media (max-width: 1100px) {
  .encounter-draw-card { width: 200px; }
}

.target-card-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(124px, 1fr));
  gap: 10px;
}
@media (max-width: 1100px) {
  .target-card-grid {
    grid-template-columns: repeat(auto-fill, minmax(92px, 1fr));
  }
}
.target-prompt-stage__list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.target-focus-tab {
  position: absolute;
  z-index: 950;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 6px 12px 8px 16px;
  white-space: nowrap;
  border: 2.5px solid var(--gothic-gold-bright);
  border-top: 0;
  border-radius: 0 0 10px 10px;
  background: linear-gradient(180deg, #3b2f17, #211a0d);
  box-shadow: 0 8px 22px rgba(0, 0, 0, 0.55);
}

.target-focus-tab[style*='50%'] {
  transform: translateX(-50%);
}

.target-focus-tab--bottom {
  border-top: 2.5px solid var(--gothic-gold-bright);
  border-bottom: 0;
  border-radius: 10px 10px 0 0;
}

.target-focus-tab__title {
  font-family: var(--gothic-serif);
  font-size: 0.95rem;
  font-weight: 800;
  color: var(--gothic-gold-bright);
}

.target-focus-tab__hint {
  font-size: 0.78rem;
  color: #d8ccb0;
}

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
  border: 1.5px solid var(--gothic-brass-strong);
  background: linear-gradient(
    180deg,
    var(--gothic-obsidian-top),
    var(--gothic-obsidian-bottom)
  );
  box-shadow: var(--gothic-frame-shadow);
  backdrop-filter: blur(8px);
}

.target-prompt-bar--stacked {
  position: static;
  transform: none;
  order: 1000;
  width: 100%;
  max-width: none;
  max-height: min(60vh, 440px);
  box-sizing: border-box;
  overflow-y: auto;
  padding: 8px 10px;
  pointer-events: auto;
}

.target-prompt-bar--stacked .target-prompt-bar__chips {
  grid-template-columns: 1fr;
  gap: 5px;
}

/* One line a target: the list only names what the map shows. */
.target-prompt-bar--stacked :deep(.wide-tile) {
  grid-template-columns: 64px 1fr;
}

.target-prompt-bar--stacked :deep(.wide-tile__art) {
  min-height: 34px;
}

/* Phone: the narrow column keeps the names and drops the art (the map shows it). */
@media (max-width: 1100px) {
  .target-prompt-bar--stacked {
    max-height: 40vh;
    padding: 6px;
  }
  .target-prompt-bar--stacked :deep(.wide-tile) {
    grid-template-columns: 1fr;
  }
  .target-prompt-bar--stacked :deep(.wide-tile__art) {
    display: none;
  }
  /* A finger's size: the glyph alone was 25×16. */
  .target-prompt-bar__minimize {
    min-width: 40px;
    min-height: 36px;
  }
}

.target-prompt-bar__minimize {
  margin-left: auto;
  padding: 0 8px;
  border: 0;
  background: none;
  color: #e6dac2;
  font-size: 1rem;
  line-height: 1;
  cursor: pointer;
}

.target-prompt-bar__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.target-prompt-bar__title {
  font-family: var(--gothic-serif);
  font-size: 0.92rem;
  font-weight: 800;
  letter-spacing: 0.015em;
  color: var(--gothic-gold-bright);
}

.target-prompt-bar__badge {
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 0.72rem;
  font-weight: 700;
  background: color-mix(in oklch, var(--usable) 22%, transparent);
  border: 1px solid color-mix(in oklch, var(--usable) 55%, transparent);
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
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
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

.target-chip--done {
  border-color: rgba(142, 184, 224, 0.65);
  background: linear-gradient(180deg, #24384e, #182736);
}

</style>
