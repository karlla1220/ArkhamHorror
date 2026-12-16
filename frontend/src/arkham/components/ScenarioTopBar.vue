<script lang="ts" setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useActionHub } from '@/arkham/composables/useActionHub'
import { useBoardHighlight } from '@/arkham/composables/useBoardHighlight'
import { useI18n } from 'vue-i18n'
import BannerHangers from '@/arkham/components/BannerHangers.vue'
import CardSheet from '@/arkham/components/CardSheet.vue'
import { useCompactLayout, useFinePointer } from '@/arkham/composables/useLayout'
import { choicesForEntity } from '@/arkham/interpreter/interpretGameChoices'
import Enemy from '@/arkham/components/Enemy.vue'
import ModifierPip from '@/arkham/components/ModifierPip.vue'
import StackIndicator from '@/arkham/components/StackIndicator.vue'
import { deckStack } from '@/arkham/agendaActStack'
import { actObjectiveBlock } from '@/arkham/actObjectiveBlock'
import { agendaBackErrataKey } from '@/arkham/agendaBackErrata'
import { LockClosedIcon } from '@heroicons/vue/20/solid'
import { useCardStore } from '@/stores/cards'
import { actHangers, agendaHangers } from '@/arkham/agendaActHangers'
import { agendaDoomMessage, useDebug } from '@/arkham/debug'
import { actCode, agendaCode, cardArt, cardImage, thumbOf } from '@/arkham/cardImages'
import { localizeEngineText } from '@/arkham/engineText'
import { imgsrc, replaceIcons } from '@/arkham/helpers'
import { handleI18n } from '@/arkham/i18n'
import { actIsBack, agendaIsBack, stepLabel, type TriggerKind } from '@/arkham/interpreter'
import { lookupCardName } from '@/arkham/interpreter/choiceDisplay'
import {
  agendaThresholdReading,
  presentableModifiers,
  toWireModifiers,
  wireModifierRows,
} from '@/arkham/modifierDisplay'
import { localizedScenarioName } from '@/arkham/scenarioNames'
import { scenarioSetIconPath } from '@/arkham/scenarioSetIcon'
import type { Game } from '@/arkham/types/Game'
import { usesHardExpertReference, type Scenario } from '@/arkham/types/Scenario'
import { TokenType } from '@/arkham/types/Token'
import { useDbCardStore } from '@/stores/dbCards'
import { useEventStore } from '@/arkham/stores/event'
import { actContribution, actSpend } from '@/arkham/types/EpicEvent'

interface CardActionBadge {
  index: number
  kind: 'action' | 'advance' | 'forced' | 'fast' | 'reaction' | 'target'
  iconClass: string | null
  label: string
  tooltipHtml: string | null
}

const props = defineProps<{
  game: Game
  scenario: Scenario
  playerId: string
  /** Something in the scenario reference panel (a scenario ability, a key, a sealed token, a card
   *  under or next to the reference) is offered: the chip rings. */
  referenceHasChoice?: boolean
  /** Every choice left is in the panel: it opens by itself. */
  referenceAutoOpen?: boolean
  /** Debug drop handlers of the reference card (tokens dropped on the chip land on the reference). */
  referenceDrop?: Record<string, (event: DragEvent) => void>
}>()

const emit = defineEmits<{
  choose: [index: number]
  /** The panel and the off-map area are Teleport targets Scenario.vue fills; it re-targets on each mount. */
  slotsReady: []
  /** The bar is going away (layout change, or its error boundary took it down). */
  slotsGone: []
}>()

/* The scenario reference panel (the old drawer's reference card with its counters, abilities, keys,
 * sealed tokens, debug select and Debug button) opens from the scenario chip. Scenario.vue teleports
 * that block in here, so its contents keep living where their state is. */
const referenceOpen = ref(false)
// Opened by itself for a question, so it closes by itself once that question is answered.
let referenceAutoOpened = false
watch(
  () => props.referenceAutoOpen,
  (auto) => {
    if (auto) {
      referenceAutoOpened = !referenceOpen.value
      referenceOpen.value = true
    } else if (referenceAutoOpened) {
      referenceAutoOpened = false
      referenceOpen.value = false
    }
  },
  { immediate: true },
)
function toggleReference() {
  referenceAutoOpened = false
  referenceOpen.value = !referenceOpen.value
}
function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && referenceOpen.value) referenceOpen.value = false
}
onMounted(() => {
  window.addEventListener('keydown', onKeydown)
  emit('slotsReady')
})
onBeforeUnmount(() => {
  restoreReferenceSlot()
  window.removeEventListener('keydown', onKeydown)
  emit('slotsGone')
})

/* On a phone the reference opens as the card view (CardSheet, full screen), not the panel. The
 * block Scenario.vue teleports into #scenario-reference-slot (the card with its counters,
 * abilities, keys, sealed tokens, debug) moves into the view's art while it is open and back into
 * the panel before it closes: the teleport's target stays the same element, so the block keeps its
 * state and the teleport never re-targets (see Scenario.vue on switching teleports in place). */
const compact = useCompactLayout()
const phoneReference = computed(() => referenceOpen.value && compact.value)
const referencePanel = ref<HTMLElement | null>(null)
const referenceSheetArt = ref<HTMLElement | null>(null)
function restoreReferenceSlot() {
  const slot = document.getElementById('scenario-reference-slot')
  if (slot && referencePanel.value && slot.parentElement !== referencePanel.value) referencePanel.value.appendChild(slot)
}
watch(referenceSheetArt, (art) => {
  const slot = document.getElementById('scenario-reference-slot')
  if (art && slot) art.appendChild(slot)
})
// 'pre': back in the panel before the view's DOM is taken down with the block inside it.
watch(phoneReference, (open) => { if (!open) restoreReferenceSlot() }, { flush: 'pre' })

// An agenda's or act's action (a resign, say) opens its list first; see confirmAction.
const actionHub = useActionHub(() => props.game, () => props.playerId)
// A log row playing back (재생) that names this agenda or act rings it, as a hovered choice would.
const highlight = useBoardHighlight()
const debug = useDebug()
function sendAgendaDoom(agendaId: string, amount: number) {
  debug.send(props.game.id, agendaDoomMessage(agendaId, amount))
}
function pick(index: number) {
  if (index === -1) return
  if (actionHub.confirmAction(index)) return
  emit('choose', index)
}
// A finger has no hover overlay to read an agenda or act by: a tap opens its card view, whose
// buttons are this seat's choices on it (as a hand card's). A mouse answers on click, as before.
const finePointer = useFinePointer()
const sheet = ref<{ id: string; code: string } | null>(null)
const sheetChoices = computed(() => (sheet.value ? choicesForEntity(actionHub.hub.value, sheet.value.id) : []))
function tapBanner(id: string, code: string, index: number) {
  if (finePointer.value) pick(index)
  else sheet.value = { id, code }
}

const { t, te } = useI18n()
const dbCards = useDbCardStore()
const cardStore = useCardStore()

const scenarioTitle = computed(() =>
  localizedScenarioName(props.scenario.id, props.scenario.name.title, t, te),
)

const referenceCode = computed(() => props.scenario.reference || props.scenario.id)

// The campaign this scenario is played in, under its name; a standalone game shows none.
const campaignName = computed(() => {
  const id = props.game.campaign?.id
  return id && te(`campaignNames.${id}`) ? t(`campaignNames.${id}`) : null
})

const setIconUrl = computed(() => {
  const path = scenarioSetIconPath(dbCards.getDbCard(referenceCode.value.replace(/^c/, ''))?.encounter_code)
  return path ? imgsrc(path) : null
})
const setIconMissing = ref(false)
watch(setIconUrl, () => { setIconMissing.value = false })
const referenceBack = computed(() =>
  usesHardExpertReference(props.scenario) ? 'b' : '',
)
const referenceImageUrl = computed(() =>
  cardImage(referenceCode.value, referenceBack.value),
)

// Chaos bag special token totals (Bless / Curse / Frost / Blood)
const bagTokens = computed(() => props.scenario.chaosBag?.chaosTokens ?? [])
/* The scenario's own numbers, which Scenario.vue draws beside the reference card (a player has
 * to open it to see them): in the totals as well, each under the scenario's set icon -- this
 * scenario's number -- and a short name, which tells two apart (Written in Rock has scrap and
 * switches at once). The same conditions as there: strength of the abyss shows at 0, the rest
 * once they count something; Laid to Rest's horror on the card is its spiritual disturbance. */
const counters = computed(() => {
  const { counts, tokens } = props.scenario
  const rows: [string, number | undefined, boolean][] = [
    ['CurrentDepth', counts.CurrentDepth, false],
    ['CiviliansSlain', counts.CiviliansSlain, false],
    ['StrengthOfTheAbyss', counts.StrengthOfTheAbyss, true],
    ['SignOfTheGods', counts.SignOfTheGods, false],
    ['CthulhuRage', counts.CthulhuRage, false],
    ['Distortion', counts.Distortion, false],
    ['Target', tokens[TokenType.Target], false],
    ['Scrap', tokens[TokenType.Scrap], false],
    ['Switch', tokens[TokenType.Switch], false],
    ['DarknessLevel', tokens[TokenType.DarknessLevel], false],
    ['SpiritualDisturbance', props.scenario.id === 'c90054' ? tokens[TokenType.Horror] : undefined, false],
  ]
  return rows
    .filter(([, n, atZero]) => (atZero ? n !== undefined : Boolean(n)))
    .map(([key, n]) => ({ key, n: n ?? 0, label: t(`hud.scenarioBar.counter.${key}`) }))
})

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

function formatAbilityTooltip(raw: string | null | undefined): string | null {
  if (!raw) return null
  const localized = raw.startsWith('$') ? handleI18n(raw, t) : localizeEngineText(raw)
  return replaceIcons(localized).replace(/_([^_]*)_/g, '<b>$1</b>')
}

const TRIGGER_BADGES: Partial<Record<TriggerKind, Omit<CardActionBadge, 'index' | 'tooltipHtml'>>> = {
  forced: { kind: 'forced', iconClass: null, label: 'hud.dock.forcedBadge' },
  fast: { kind: 'fast', iconClass: 'free-icon', label: 'hud.dock.fastBadge' },
  reaction: { kind: 'reaction', iconClass: 'reaction-icon', label: 'hud.dock.reactionBadge' },
}

function extractCardActions(entityId: string, hasAdvanceCost: boolean): CardActionBadge[] {
  return actionHub.choicesForEntity(entityId).map((c): CardActionBadge => {
    const { index } = c
    if (!c.ability) {
      return hasAdvanceCost
        ? { index, kind: 'advance', iconClass: null, label: t('hud.scenarioBar.advanceReady'), tooltipHtml: null }
        : { index, kind: 'target', iconClass: null, label: t('gameUi.choose'), tooltipHtml: null }
    }
    const tooltipHtml = formatAbilityTooltip(c.ability.tooltip)
    if (c.triggerKind === 'objective') {
      return { index, kind: 'advance', iconClass: null, label: t('hud.scenarioBar.advanceReady'), tooltipHtml }
    }
    const trigger = c.triggerKind ? TRIGGER_BADGES[c.triggerKind] : undefined
    if (trigger) return { ...trigger, index, label: t(trigger.label), tooltipHtml }
    if (c.actionCategory && c.actions.length > 0) {
      const primary = c.actions.find((a) => a !== 'Activate') ?? c.actions[0]
      const label = te(primary) ? t(primary) : t('hud.investigatorHud.act')
      return { index, kind: 'action', iconClass: 'action-icon', label, tooltipHtml }
    }
    return { index, kind: 'action', iconClass: null, label: t('gameUi.choose'), tooltipHtml }
  })
}

const agendaEntries = computed(() =>
  Object.values(props.game.agendas ?? {}).map((agenda, idx) => {
    const wire = toWireModifiers(presentableModifiers(agenda.modifiers), props.game)
    const threshold = agenda.modifiedDoomThreshold ?? agenda.printedDoomThreshold
    const currentDoom = agenda.doom ?? agenda.tokens?.[TokenType.Doom] ?? 0
    const effectiveDoom = Math.max(currentDoom, props.game.totalDoom ?? 0)
    const thresholdDrift =
      agenda.modifiedDoomThreshold !== null &&
      agenda.printedDoomThreshold !== null
        ? agenda.modifiedDoomThreshold - agenda.printedDoomThreshold
        : 0
    const thresholdReading = agendaThresholdReading(agenda)
    const stack = deckStack(
      'Agenda',
      { id: agenda.id, step: agenda.sequence.step, image: cardImage(agendaCode(agenda)) },
      props.scenario.completedAgendaStack?.[agenda.deckId] ?? [],
      props.scenario.agendaStack?.[agenda.deckId] ?? [],
      cardStore.cards,
    )
    const remaining = stack.remaining.length
    const completed = stack.completed.length
    const extraTokens = Object.entries(agenda.tokens ?? {})
      .filter(([k, v]) => k !== TokenType.Doom && typeof v === 'number' && v > 0)
      .map(([k, v]) => ({ key: k, count: v as number }))
    const actions = extractCardActions(agenda.id, false)
    const primaryChoiceIndex = actions.length === 1 ? actions[0].index : -1
    const name = lookupCardName(dbCards, agenda.id, agenda.id)
    const step = stepLabel(agenda)

    // 잠식: how far the doom in play has come towards this agenda's threshold (0 with no threshold).
    const rot = threshold && threshold > 0 ? Math.min(1, effectiveDoom / threshold) : 0
    const doomNear = threshold !== null && threshold > 0 && effectiveDoom >= threshold - 1

    return {
      agenda,
      name,
      rot,
      doomNear,
      hangers: agendaHangers(props.game, agenda, idx === 0, debug.active),
      doomText: threshold !== null ? `${effectiveDoom} / ${threshold}` : `${effectiveDoom}`,
      stepLabel: step,
      ariaLabel: `${t('gameUi.agenda')} ${step} — ${name}`,
      artId: agendaCode(agenda),
      imageUrl: cardImage(agendaCode(agenda)),
      artCrop: agendaIsBack(agenda) ? 'full' : 'left',
      currentDoom,
      effectiveDoom,
      threshold,
      thresholdDrift,
      actions,
      primaryChoiceIndex,
      remaining,
      completed,
      stack,
      extraTokens,
      errataKey: agendaBackErrataKey(agenda),
      modifierRows: wireModifierRows(wire),
      wireModifiers: wire.length ? JSON.stringify(wire) : undefined,
      wireStats: thresholdReading ? JSON.stringify([thresholdReading]) : undefined,
    }
  }),
)

/* Epic Multiplayer (The Blob): act 1 holds no clue tokens of its own; the groups' contributions
 * minus what this group spent sit on it, read from the event store as Act.vue did. Only this
 * group's pool is shown. */
const eventStore = useEventStore()
function epicSharedClues(stage: number | undefined): number {
  const ev = eventStore.event
  if (!ev || stage !== 1) return 0
  const group = ev.groups.find((g) => g.gameId === props.game.id)
  if (!group) return 0
  return Math.max(0, actContribution(eventStore.sharedState, stage, group.ordinal) - actSpend(eventStore.sharedState, stage, group.ordinal))
}

// Acts
const actEntries = computed(() =>
  Object.values(props.game.acts ?? {}).map((act, idx) => {
    const wire = toWireModifiers(presentableModifiers(act.modifiers), props.game)
    const code = actCode(act)
    const hasAdvanceCost = act.advanceCost !== undefined && act.advanceCost !== null
    const actions = extractCardActions(act.id, hasAdvanceCost)
    const primaryChoiceIndex = actions.length === 1 ? actions[0].index : -1
    const clues = act.tokens?.[TokenType.Clue] ?? 0
    const resources = act.tokens?.[TokenType.Resource] ?? 0
    const sharedClues = epicSharedClues(act.sequence?.number)
    const stack = deckStack(
      'Act',
      { id: act.id, step: act.sequence.number, image: cardImage(code) },
      props.scenario.completedActStack?.[act.deckId] ?? [],
      props.scenario.actStack?.[act.deckId] ?? [],
      cardStore.cards,
    )
    const remaining = stack.remaining.length
    const completed = stack.completed.length
    const name = lookupCardName(dbCards, act.id, act.id)
    const step = stepLabel(act)

    return {
      act,
      name,
      stepLabel: step,
      ariaLabel: `${t('gameUi.act')} ${step} — ${name}`,
      artId: cardArt(code),
      imageUrl: cardImage(code),
      artCrop: actIsBack(act) ? 'full' : 'right',
      hangers: actHangers(props.game, act, idx === 0),
      clues,
      sharedClues,
      // The objective could be paid but CannotTriggerFastAbilities hides its button (Act.vue's lock).
      objectiveBlock: actObjectiveBlock(props.game, props.playerId, act, actions.some((a) => a.kind === 'advance')),
      resources,
      breaches: act.breaches ?? 0,
      remaining,
      completed,
      stack,
      hasAdvanceCost,
      hasAdvanceAction: actions.some((a) => a.kind === 'advance'),
      actions,
      primaryChoiceIndex,
      modifierRows: wireModifierRows(wire),
      wireModifiers: wire.length ? JSON.stringify(wire) : undefined,
    }
  }),
)

</script>

<template>
  <header class="scenario-top-bar" :aria-label="t('hud.scenarioBar.ariaLabel')">
    <!-- Left: Scenario Reference + Global Totals -->
    <div class="stb-left">
      <button
        type="button"
        class="stb-scenario-chip"
        :class="{ 'stb-scenario-chip--can-interact': referenceHasChoice, 'stb-scenario-chip--open': referenceOpen }"
        :data-image="referenceImageUrl"
        data-sideways="false"
        :title="t('hud.scenarioBar.referenceCard')"
        :aria-expanded="referenceOpen"
        v-bind="referenceDrop ?? {}"
        @click="toggleReference"
      >
        <!-- The scenario's encounter-set icon in gold; a set without one shows the reference card.
             The hidden <img> only tells whether the icon loads (a mask can't). -->
        <span
          v-if="setIconUrl && !setIconMissing"
          class="stb-emblem"
          :style="{ maskImage: `url(${setIconUrl})`, WebkitMaskImage: `url(${setIconUrl})` }"
          aria-hidden="true"
        >
          <img :src="setIconUrl" alt="" hidden @error="setIconMissing = true" />
        </span>
        <img
          v-else
          :src="thumbOf(referenceImageUrl, 42)"
          alt=""
          class="stb-ref-thumb"
          draggable="false"
        />
        <span class="stb-scenario-text">
          <span class="stb-scenario-name">
            {{ scenarioTitle }}<span class="stb-scenario-caret" aria-hidden="true">{{ referenceOpen ? '▴' : '▾' }}</span>
          </span>
          <span class="stb-scenario-rule" aria-hidden="true" />
          <span v-if="campaignName" class="stb-scenario-campaign">{{ campaignName }}</span>
        </span>
      </button>
      <div ref="referencePanel" v-show="referenceOpen" class="stb-reference-panel" role="dialog" :aria-label="t('hud.scenarioBar.referenceCard')">
        <button type="button" class="stb-reference-panel__close" :aria-label="t('hud.scenarioBar.closeReference')" @click="referenceOpen = false">×</button>
        <div id="scenario-reference-slot" class="stb-reference-slot"></div>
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
        <span v-for="c in counters" :key="c.key" class="stb-total-pill stb-total-pill--counter" :title="c.label">
          <span
            v-if="setIconUrl && !setIconMissing"
            class="stb-counter-icon"
            :style="{ maskImage: `url(${setIconUrl})`, WebkitMaskImage: `url(${setIconUrl})` }"
            aria-hidden="true"
          />
          <small class="stb-counter-name">{{ c.label }}</small><b class="stb-counter-num">{{ c.n }}</b>
        </span>
      </div>
    </div>

    <!-- Center: agenda and act as slim scene banners. The art is a crop of the card (the card
         can't be read at this size anyway); the name runs from the top-left across the whole
         banner, the doom or clue seal sits bottom-left and the deck's progress bottom-right. The
         agenda's art reddens from its edges as total doom nears the threshold (잠식). -->
    <div class="stb-center" :class="{ 'stb-center--narrow': agendaEntries.length + actEntries.length > 2 }">
      <div v-for="item in agendaEntries" :key="item.agenda.id" class="stb-banner-unit">
      <div class="stb-banner-col">
      <div
        :role="item.primaryChoiceIndex !== -1 ? 'button' : undefined"
        :tabindex="item.primaryChoiceIndex !== -1 ? 0 : undefined"
        :aria-label="item.ariaLabel"
        class="stb-card-pill stb-card-pill--agenda"
        :data-anchor-id="item.agenda.id"
        :class="{ 'stb-card-pill--actionable': item.actions.length > 0, 'stb-card-pill--doom-near': item.doomNear, 'stb-card-pill--highlighted': highlight.isHighlighted(item.agenda.id) && !highlight.isPlayingThreat(item.agenda.id), 'stb-card-pill--playing-threat': highlight.isPlayingThreat(item.agenda.id), 'playback-anchor': highlight.isPlayingPrimary(item.agenda.id) }"
        :style="{ '--stb-rot': item.rot }"
        :data-image-id="item.artId"
        :data-errata="item.errataKey ? t(item.errataKey) : undefined"
        data-sideways="true"
        :data-modifiers="item.wireModifiers"
        :data-stats="item.wireStats"
        @click="tapBanner(item.agenda.id, item.artId, item.primaryChoiceIndex)"
        @keydown.enter.prevent="pick(item.primaryChoiceIndex)"
      >
        <span
          class="stb-card-pill__thumb"
          :class="`stb-card-pill__thumb--${item.artCrop}`"
          :style="{ backgroundImage: `url(${item.imageUrl})` }"
        />
        <span class="stb-banner__shade" aria-hidden="true" />
        <span class="stb-banner__rot" aria-hidden="true" />
        <span class="stb-banner__veins" aria-hidden="true" />
        <span class="stb-banner__cap">
          <span class="stb-banner__kind">{{ t('hud.scenarioBar.agendaShort') }} <b>{{ item.stepLabel }}</b></span>
          <span class="stb-card-pill__title">{{ item.name }}</span>
        </span>
        <span class="stb-banner__foot">
          <span
            class="stb-doom-meter"
            :class="{
              'stb-doom-meter--open': item.threshold === null,
              'stb-doom-meter--raised': item.thresholdDrift > 0,
              'stb-doom-meter--lowered': item.thresholdDrift < 0,
            }"
            :title="t('token.Doom')"
          >
            <!-- Debug: doom off / on this agenda (shift-click adds 5), as Agenda.vue's pool had. -->
            <button v-if="debug.active" type="button" class="stb-doom-debug" @click.stop="sendAgendaDoom(item.agenda.id, -1)">−</button>
            <img :src="imgsrc('doom.png')" alt="" class="stb-doom-icon" draggable="false" />
            <span class="stb-doom-meter__text">{{ item.doomText }}</span>
            <button v-if="debug.active" type="button" class="stb-doom-debug" @click.stop="sendAgendaDoom(item.agenda.id, $event.shiftKey ? 5 : 1)">+</button>
          </span>
          <!-- Other tokens on the agenda (eclipse, ward …). -->
          <span v-for="tk in item.extraTokens" :key="tk.key" class="stb-meta-badge">
            {{ te(`token.${tk.key}`) ? t(`token.${tk.key}`) : tk.key }} {{ tk.count }}
          </span>
          <span v-if="item.actions.length > 0" class="stb-card-pill__actions">
            <button
              v-for="act in item.actions"
              :key="act.index"
              type="button"
              class="stb-action-btn"
              :class="`stb-action-btn--${act.kind}`"
              v-tooltip="act.tooltipHtml ? { content: act.tooltipHtml, html: true } : undefined"
              @click.stop="pick(act.index)"
            >
              <i v-if="act.iconClass" :class="act.iconClass" class="stb-action-btn__icon" aria-hidden="true" />
              <span v-else class="stb-action-btn__glyph" aria-hidden="true">✦</span>
              <span>{{ act.label }}</span>
            </button>
          </span>
          <!-- The deck's progress; a click opens the stack indicator's popover of completed, current and
               remaining cards (as Agenda.vue / Act.vue's pips did). The click stays off the banner. -->
          <span class="stb-banner__track-wrap" @click.stop>
            <StackIndicator
              :label="t('gameUi.agenda')"
              :groups="item.stack.groups"
            >
              <template #trigger="{ expandable, tooltip }">
                <span class="stb-banner__track" :class="{ 'stb-banner__track--expandable': expandable }" v-tooltip="tooltip">
                  <i v-for="n in Math.min(item.completed, 6)" :key="`done-${n}`" class="stb-banner__mark" />
                  <i class="stb-banner__mark stb-banner__mark--now" />
                  <span v-if="item.remaining > 0" class="stb-banner__pile" :style="{ width: `${9 + Math.min(item.remaining, 6) * 3}px` }">
                    <b v-for="n in Math.min(item.remaining, 6)" :key="`left-${n}`" :style="{ left: `${(n - 1) * 3}px`, bottom: `${(n - 1) * 2}px` }" />
                  </span>
                  <i v-else class="stb-banner__end" />
                </span>
              </template>
            </StackIndicator>
          </span>
        </span>
        <ModifierPip
          v-if="item.modifierRows.length > 0"
          :rows="item.modifierRows"
          class="stb-mod-pip"
        />
      </div>
      <!-- Cards attached to, next to or under this card hang below it as name strips, in the
           banner's own column so an enemy's height beside it never pushes them down. -->
      <BannerHangers :game="game" :playerId="playerId" :groups="item.hangers.groups" class="stb-banner-hangers" @choose="emit('choose', $event)" />
      </div>
      <!-- An enemy attached to or next to this card stands beside it as the scene enemy the map
           draws (Enemy.vue with atLocation), so its rings, discs and debug window come with it. -->
      <div v-if="item.hangers.besideEnemies.length > 0" class="stb-banner-enemies">
        <Enemy
          v-for="enemyId in item.hangers.besideEnemies"
          :key="enemyId"
          :enemy="game.enemies[enemyId]"
          :game="game"
          :playerId="playerId"
          :atLocation="true"
          @choose="emit('choose', $event)"
        />
      </div>
      </div>

      <div v-for="item in actEntries" :key="item.act.id" class="stb-banner-unit">
      <div class="stb-banner-col">
      <div
        :role="item.primaryChoiceIndex !== -1 ? 'button' : undefined"
        :tabindex="item.primaryChoiceIndex !== -1 ? 0 : undefined"
        :aria-label="item.ariaLabel"
        class="stb-card-pill stb-card-pill--act"
        :data-anchor-id="item.act.id"
        :class="{
          'stb-card-pill--actionable': item.actions.length > 0,
          'stb-card-pill--advance': item.hasAdvanceAction,
          'stb-card-pill--highlighted': highlight.isHighlighted(item.act.id) && !highlight.isPlayingThreat(item.act.id),
          'stb-card-pill--playing-threat': highlight.isPlayingThreat(item.act.id),
          'playback-anchor': highlight.isPlayingPrimary(item.act.id),
        }"
        :data-image-id="item.artId"
        data-sideways="true"
        :data-modifiers="item.wireModifiers"
        @click="tapBanner(item.act.id, item.artId, item.primaryChoiceIndex)"
        @keydown.enter.prevent="pick(item.primaryChoiceIndex)"
      >
        <span
          class="stb-card-pill__thumb"
          :class="`stb-card-pill__thumb--${item.artCrop}`"
          :style="{ backgroundImage: `url(${item.imageUrl})` }"
        />
        <span class="stb-banner__shade" aria-hidden="true" />
        <span class="stb-banner__cap">
          <span class="stb-banner__kind">{{ t('hud.scenarioBar.actShort') }} <b>{{ item.stepLabel }}</b></span>
          <span class="stb-card-pill__title">{{ item.name }}</span>
        </span>
        <span class="stb-banner__foot">
          <span v-if="item.clues > 0" class="stb-meta-badge stb-meta-badge--clue" :title="t('token.Clue')">
            <img :src="imgsrc('clue.png')" alt="" class="stb-meta-icon" draggable="false" />
            {{ item.clues }}
          </span>
          <span v-if="item.sharedClues > 0" class="stb-meta-badge stb-meta-badge--clue" :title="t('event.sharedClues')">
            <img :src="imgsrc('clue.png')" alt="" class="stb-meta-icon" draggable="false" />
            {{ item.sharedClues }}
          </span>
          <span v-if="item.resources > 0" class="stb-meta-badge">
            {{ t('token.Resource') }} {{ item.resources }}
          </span>
          <span
            v-if="item.objectiveBlock"
            class="stb-meta-badge stb-objective-blocked"
            :data-image-id="item.objectiveBlock.cardCode ?? undefined"
            v-tooltip="t('objectiveBlockedByFast')"
          >
            <LockClosedIcon class="stb-objective-blocked__icon" />
          </span>
          <span v-if="item.breaches > 0" class="stb-meta-badge stb-meta-badge--warn">
            {{ t('hud.scenarioBar.breachesCount', { count: item.breaches }) }}
          </span>
          <span v-if="item.actions.length > 0" class="stb-card-pill__actions">
            <button
              v-for="act in item.actions"
              :key="act.index"
              type="button"
              class="stb-action-btn"
              :class="`stb-action-btn--${act.kind}`"
              v-tooltip="act.tooltipHtml ? { content: act.tooltipHtml, html: true } : undefined"
              @click.stop="pick(act.index)"
            >
              <i v-if="act.iconClass" :class="act.iconClass" class="stb-action-btn__icon" aria-hidden="true" />
              <span v-else class="stb-action-btn__glyph" aria-hidden="true">✦</span>
              <span>{{ act.label }}</span>
            </button>
          </span>
          <!-- The deck's progress; a click opens the stack indicator's popover of completed, current and
               remaining cards (as Agenda.vue / Act.vue's pips did). The click stays off the banner. -->
          <span class="stb-banner__track-wrap" @click.stop>
            <StackIndicator
              :label="t('gameUi.act')"
              :groups="item.stack.groups"
            >
              <template #trigger="{ expandable, tooltip }">
                <span class="stb-banner__track" :class="{ 'stb-banner__track--expandable': expandable }" v-tooltip="tooltip">
                  <i v-for="n in Math.min(item.completed, 6)" :key="`done-${n}`" class="stb-banner__mark" />
                  <i class="stb-banner__mark stb-banner__mark--now" />
                  <span v-if="item.remaining > 0" class="stb-banner__pile" :style="{ width: `${9 + Math.min(item.remaining, 6) * 3}px` }">
                    <b v-for="n in Math.min(item.remaining, 6)" :key="`left-${n}`" :style="{ left: `${(n - 1) * 3}px`, bottom: `${(n - 1) * 2}px` }" />
                  </span>
                  <i v-else class="stb-banner__end" />
                </span>
              </template>
            </StackIndicator>
          </span>
        </span>
        <ModifierPip
          v-if="item.modifierRows.length > 0"
          :rows="item.modifierRows"
          class="stb-mod-pip"
        />
      </div>
      <!-- Cards attached to, next to or under this card hang below it as name strips, in the
           banner's own column so an enemy's height beside it never pushes them down. -->
      <BannerHangers :game="game" :playerId="playerId" :groups="item.hangers.groups" class="stb-banner-hangers" @choose="emit('choose', $event)" />
      </div>
      <!-- An enemy attached to or next to this card stands beside it as the scene enemy the map
           draws (Enemy.vue with atLocation), so its rings, discs and debug window come with it. -->
      <div v-if="item.hangers.besideEnemies.length > 0" class="stb-banner-enemies">
        <Enemy
          v-for="enemyId in item.hangers.besideEnemies"
          :key="enemyId"
          :enemy="game.enemies[enemyId]"
          :game="game"
          :playerId="playerId"
          :atLocation="true"
          @choose="emit('choose', $event)"
        />
      </div>
      </div>
    </div>

    <!-- Right: what is in play but on no location and on no agenda or act — global, pursuit and
         Void enemies, In the Shadows, the Cthulhu board, global stories and assets, the hollowed pile,
         the scenario's rule reminders. Scenario.vue teleports those blocks in; the bar grows by them.
         (The encounter piles, chaos symbols and victory display are in the hand's deck dock.) -->
    <div id="scenario-offmap-slot" class="stb-right stb-offmap"></div>
    <CardSheet v-if="phoneReference" :game="game" :code="referenceCode" @close="referenceOpen = false">
      <template #art><div ref="referenceSheetArt" class="stb-reference-sheet-art" /></template>
    </CardSheet>
    <CardSheet
      v-if="sheet"
      :game="game"
      :code="sheet.code"
      sideways
      :choices="sheetChoices"
      @choose="(idx) => { sheet = null; pick(idx) }"
      @close="sheet = null"
    />
  </header>
</template>

<style scoped>
/* Three columns with equal sides, so the banners sit in the middle of the whole bar rather than of
   whatever the sides leave; a side gives up its share only when its content needs more. Top-aligned:
   the bar grows downward by whatever hangs under the banners. */
.scenario-top-bar {
  display: grid;
  /* The left (scenario chip, totals) never truncates; the off-map side on the right may wrap. */
  grid-template-columns: minmax(max-content, 1fr) auto minmax(min-content, 1fr);
  align-items: start;
  column-gap: 12px;
  padding: 6px 12px;
  min-height: 66px;
  background: linear-gradient(180deg, rgba(16, 21, 30, 0.97), rgba(10, 14, 21, 0.95));
  border-bottom: 1px solid rgba(196, 169, 118, 0.36);
  color: #f3ead6;
}

.stb-left,
.stb-center,
.stb-right {
  display: flex;
  align-items: center;
  min-height: 64px;
  gap: 8px;
  min-width: 0;
}

.stb-left {
  position: relative;
}

.stb-right {
  align-items: flex-start;
  justify-content: flex-end;
  flex-wrap: wrap;
}

/* Off-map entities at a glance size; hovering a card still shows it whole. */
.stb-offmap {
  --card-width: 52px;
  --scene-enemy-width: 60px;
  padding-top: 8px;
}

.stb-offmap:empty {
  min-width: 0;
}

/* Banners shrink (down to a floor) rather than wrap: a wrapped act would jump to a second row
   whenever anything beside it changes width by a pixel. */
.stb-center {
  align-items: flex-start;
  justify-content: center;
  gap: 10px;
}

/* The scenario as an emblem and a title, no box: the left end reads as part of the bar. It is
   still the button that opens the reference panel, and rings when something in there is asked. */
.stb-scenario-chip {
  display: inline-flex;
  align-items: center;
  gap: 9px;
  padding: 4px 8px 4px 4px;
  border: 0;
  border-radius: 8px;
  background: none;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.stb-scenario-chip:hover .stb-scenario-rule,
.stb-scenario-chip--open .stb-scenario-rule {
  background: linear-gradient(90deg, color-mix(in oklch, var(--usable) 95%, transparent), transparent);
}

.stb-scenario-chip--can-interact {
  box-shadow: 0 0 0 1px var(--usable), var(--usable-glow);
}

.stb-scenario-chip:focus-visible {
  outline: 2px solid var(--usable);
  outline-offset: 2px;
}

.stb-emblem {
  flex: none;
  width: 24px;
  height: 30px;
  background: linear-gradient(180deg, #f1d79a, #b08a48);
  -webkit-mask: center / contain no-repeat;
  mask: center / contain no-repeat;
}

.stb-scenario-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.stb-scenario-rule {
  display: block;
  height: 1px;
  margin: 4px 0 3px;
  background: linear-gradient(90deg, rgba(201, 167, 100, 0.75), transparent);
}

.stb-scenario-campaign {
  font-size: 0.68rem;
  letter-spacing: 0.1em;
  color: #9f8c64;
  white-space: nowrap;
}

.stb-doom-debug {
  width: 16px;
  height: 16px;
  padding: 0;
  border: 1px solid rgba(255, 255, 255, 0.35);
  border-radius: 3px;
  background: rgba(0, 0, 0, 0.55);
  color: #f4ebd6;
  font-size: 0.7rem;
  line-height: 1;
  cursor: pointer;
}

.stb-scenario-caret {
  display: inline-block;
  width: 0.9em;
  margin-left: 3px;
  font-size: 0.55rem;
  text-align: center;
  color: #9f8c64;
  vertical-align: middle;
}

/* The reference panel drops from the chip over the board's top-left. */
.stb-reference-panel {
  --card-width: 110px;
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  z-index: var(--z-index-9999);
  max-width: min(560px, 90vw);
  max-height: 70vh;
  overflow: auto;
  padding: 10px 12px;
  border-radius: 8px;
  border: 1px solid rgba(196, 169, 118, 0.4);
  background: rgba(14, 18, 27, 0.97);
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.6);
}

.stb-reference-panel__close {
  position: absolute;
  top: 4px;
  right: 6px;
  border: 0;
  background: none;
  color: #c9bfa8;
  font-size: 1.1rem;
  line-height: 1;
  cursor: pointer;
}

.stb-reference-sheet-art {
  --card-width: min(72vw, 320px);
}

.stb-ref-thumb {
  width: 30px;
  height: 42px;
  border-radius: 3px;
  object-fit: cover;
  border: 1px solid rgba(255, 255, 255, 0.22);
}

.stb-scenario-name {
  font-family: "BonMyeongjo", serif;
  font-size: 1.12rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  line-height: 1.1;
  color: #f3ead6;
  text-shadow: 0 2px 6px rgba(0, 0, 0, 0.9);
  max-width: 200px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* Doom over clues; bless, curse and the like add columns to the right. */
.stb-totals {
  display: grid;
  grid-auto-flow: column;
  grid-template-rows: auto auto;
  gap: 2px 12px;
}

/* A scenario counter: the set icon in gold (as the emblem), its short name, its number. */
.stb-total-pill.stb-total-pill--counter {
  gap: 4px;
  /* The name in the app's body face; the number keeps the totals' (.stb-counter-num). */
  font-family: inherit;
}
.stb-counter-num {
  font-family: "BonMyeongjo", serif;
}
.stb-counter-icon {
  flex: none;
  width: 18px;
  height: 20px;
  background: linear-gradient(180deg, #f1d79a, #b08a48);
  -webkit-mask: center / contain no-repeat;
  mask: center / contain no-repeat;
}
.stb-counter-name {
  font-size: 0.72rem;
  font-weight: 600;
  color: rgba(246, 234, 208, 0.72);
}

/* The token's own art and its number, no pill. */
.stb-total-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-family: "BonMyeongjo", serif;
  font-size: 1rem;
  font-weight: 700;
  color: #f6ead0;
  text-shadow: 0 1px 3px #000;
}

.stb-token-icon {
  width: 24px;
  height: 24px;
  object-fit: contain;
  filter: drop-shadow(0 2px 3px rgba(0, 0, 0, 0.8));
}

.stb-banner-unit {
  display: flex;
  flex: 0 1 auto;
  align-items: flex-start;
  gap: 8px;
  min-width: 0;
}

.stb-banner-col {
  display: flex;
  flex: 0 1 auto;
  flex-direction: column;
  /* An explicit width, not a flex-basis: the unit sizes itself from it. */
  width: var(--stb-banner-width, 270px);
  min-width: 170px;
}

.stb-banner-enemies {
  --scene-enemy-width: 60px;
  display: flex;
  flex: none;
  gap: 8px;
  padding-top: 10px;
}

.stb-banner-hangers {
  width: calc(100% - 20px);
}

.stb-center--narrow {
  --stb-banner-width: 185px;
}

/* Slim scene banner: the agenda or act art cropped to the bar's height, a dark band top and
   bottom to carry the name and the seals. */
.stb-card-pill {
  --stb-rot: 0;
  position: relative;
  display: block;
  width: 100%;
  height: 64px;
  flex: none;
  border-radius: 3px;
  overflow: hidden;
  color: #f4ebd6;
  text-align: left;
  cursor: default;
  box-shadow:
    0 0 0 1px rgba(0, 0, 0, 0.9),
    0 0 0 2px color-mix(in oklch, var(--usable) 35%, transparent),
    0 6px 16px rgba(0, 0, 0, 0.55);
  transition: box-shadow 0.14s ease, --stb-rot 0.8s ease;
}

@property --stb-rot {
  syntax: '<number>';
  inherits: true;
  initial-value: 0;
}

.stb-card-pill::before {
  content: '';
  position: absolute;
  inset: 4px;
  z-index: 3;
  border: 1px solid color-mix(in oklch, var(--usable) 25%, transparent);
  border-radius: 2px;
  pointer-events: none;
}

.stb-card-pill__thumb {
  position: absolute;
  inset: 0;
  background-repeat: no-repeat;
  background-size: 240% auto;
}

/* An agenda's art is on the left of its front, an act's on the right; a back is all art. */
.stb-card-pill__thumb--left {
  background-position: 0% 32%;
}

.stb-card-pill__thumb--right {
  background-position: 100% 32%;
}

.stb-card-pill__thumb--full {
  background-size: cover;
  background-position: center 30%;
}

.stb-banner__shade {
  position: absolute;
  inset: 0;
  z-index: 1;
  background: linear-gradient(180deg, rgba(8, 10, 16, 0.9) 0%, rgba(8, 10, 16, 0.55) 34%, rgba(8, 10, 16, 0.08) 52%, rgba(8, 10, 16, 0.15) 62%, rgba(8, 10, 16, 0.8) 100%);
  pointer-events: none;
}

/* 잠식: the threat colour closes in from the edges as --stb-rot (doom / threshold) grows. */
.stb-banner__rot,
.stb-banner__veins {
  position: absolute;
  inset: 0;
  z-index: 2;
  pointer-events: none;
}

.stb-banner__rot {
  mix-blend-mode: multiply;
  background: radial-gradient(
    ellipse 75% 140% at 45% 45%,
    transparent calc(75% - var(--stb-rot) * 65%),
    color-mix(in oklch, var(--threat) 55%, black) calc(100% - var(--stb-rot) * 35%)
  );
}

.stb-banner__veins {
  mix-blend-mode: screen;
  opacity: calc(var(--stb-rot) * 0.9);
  background: radial-gradient(
    ellipse 75% 140% at 45% 45%,
    transparent calc(80% - var(--stb-rot) * 50%),
    color-mix(in oklch, var(--threat) 55%, transparent) calc(95% - var(--stb-rot) * 35%),
    transparent 100%
  );
}

.stb-card-pill--doom-near {
  box-shadow:
    0 0 0 1px rgba(0, 0, 0, 0.9),
    0 0 0 2px color-mix(in oklch, var(--threat) 80%, transparent),
    0 0 14px color-mix(in oklch, var(--threat) 45%, transparent),
    0 6px 16px rgba(0, 0, 0, 0.55);
}

.stb-card-pill--doom-near .stb-banner__veins {
  animation: stb-veins 1.4s ease-in-out infinite;
}

@keyframes stb-veins {
  50% {
    opacity: 1;
  }
}

.stb-card-pill--actionable {
  cursor: pointer;
  box-shadow:
    0 0 0 1px rgba(0, 0, 0, 0.9),
    0 0 0 2px var(--usable),
    var(--usable-glow);
}

.stb-card-pill--advance {
  box-shadow:
    0 0 0 1px rgba(0, 0, 0, 0.9),
    0 0 0 2px var(--hovered),
    0 0 16px color-mix(in oklch, var(--hovered) 65%, transparent);
}

.stb-card-pill--highlighted {
  box-shadow: var(--hovered-glow);
}

/* A threat row playing back on this card (재생): doom placed, the agenda advancing. */
.stb-card-pill--playing-threat {
  box-shadow: var(--threat-glow-strong);
}

.stb-banner__cap {
  position: absolute;
  left: 10px;
  right: 10px;
  top: 7px;
  z-index: 4;
  display: flex;
  align-items: baseline;
  gap: 7px;
  min-width: 0;
}

.stb-banner__kind {
  flex: none;
  font-size: 0.66rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  color: color-mix(in oklch, var(--usable) 85%, transparent);
  white-space: nowrap;
}

.stb-banner__kind b {
  color: var(--usable);
}

.stb-card-pill__title {
  min-width: 0;
  font-size: 1rem;
  line-height: 1.15;
  font-weight: 700;
  color: #f6ecd4;
  text-shadow: 0 1px 2px #000, 0 0 6px #000;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.stb-center--narrow .stb-card-pill__title {
  font-size: 0.86rem;
}

.stb-banner__foot {
  position: absolute;
  left: 7px;
  right: 10px;
  bottom: 6px;
  z-index: 4;
  display: flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
}

.stb-mod-pip {
  position: absolute;
  top: 2px;
  right: 2px;
  z-index: 5;
}

/* Doom seal: total doom in play / this agenda's threshold. */
.stb-doom-meter {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  flex: none;
  padding: 1px 7px 1px 1px;
  border-radius: 999px;
  background: rgba(20, 7, 8, 0.9);
  box-shadow: 0 0 0 1px color-mix(in oklch, var(--threat) 70%, transparent);
  color: #fbe9e2;
  font-weight: 800;
  font-size: 0.86rem;
  line-height: 1;
}

.stb-doom-meter--raised {
  box-shadow: 0 0 0 1px var(--stat-modified);
}

.stb-doom-meter--lowered {
  box-shadow: 0 0 0 1px var(--threat), 0 0 6px var(--threat);
}

.stb-doom-icon {
  width: 20px;
  height: 20px;
  object-fit: contain;
}

.stb-doom-meter__text {
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.stb-meta-badge {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  flex: none;
  padding: 1px 6px;
  border-radius: 999px;
  background: rgba(10, 13, 20, 0.88);
  box-shadow: 0 0 0 1px rgba(196, 169, 118, 0.4);
  font-size: 0.66rem;
  font-weight: 700;
  white-space: nowrap;
}

.stb-meta-icon {
  width: 16px;
  height: 16px;
  object-fit: contain;
}

.stb-meta-badge--clue {
  padding-left: 1px;
  background: rgba(8, 20, 14, 0.9);
  box-shadow: 0 0 0 1px rgba(47, 107, 75, 0.9);
  color: #e2f4e8;
  font-size: 0.8rem;
  font-weight: 800;
}

.stb-meta-badge--warn {
  box-shadow: 0 0 0 1px color-mix(in oklch, var(--threat) 70%, transparent);
}

/* Deck progress: a mark per resolved card, a bright one for this card, the cards left as a pile. */
.stb-objective-blocked {
  cursor: help;
}

.stb-objective-blocked__icon {
  width: 11px;
  height: 11px;
}

.stb-banner__track-wrap {
  display: flex;
  margin-left: auto;
  flex: none;
}

.stb-banner__track {
  display: flex;
  align-items: center;
  gap: 4px;
  height: 12px;
  padding: 2px 3px;
  border-radius: 3px;
}

.stb-banner__track--expandable {
  cursor: pointer;
}

.stb-banner__track--expandable:hover {
  background: rgba(0, 0, 0, 0.45);
}

.stb-banner__mark {
  width: 14px;
  height: 2px;
  background: color-mix(in oklch, var(--usable) 60%, transparent);
}

.stb-banner__mark--now {
  width: 30px;
  height: 3px;
  background: var(--usable);
  box-shadow: 0 0 7px color-mix(in oklch, var(--usable) 60%, transparent);
}

.stb-center--narrow .stb-banner__mark {
  width: 8px;
}

.stb-center--narrow .stb-banner__mark--now {
  width: 18px;
}

.stb-banner__pile {
  position: relative;
  height: 12px;
  margin-left: 4px;
}

.stb-banner__pile b {
  position: absolute;
  bottom: 0;
  width: 9px;
  height: 7px;
  border: 1px solid color-mix(in oklch, var(--usable) 65%, transparent);
  background: #111723;
}

.stb-banner__end {
  width: 9px;
  height: 7px;
  margin-left: 4px;
  border: 1px dashed color-mix(in oklch, var(--usable) 35%, transparent);
}

.stb-card-pill__actions {
  display: inline-flex;
  gap: 4px;
  min-width: 0;
}

.stb-action-btn {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  height: 20px;
  padding: 0 7px;
  border-radius: 999px;
  border: 1px solid var(--usable);
  background: rgba(10, 13, 20, 0.9);
  color: var(--usable);
  font-size: 0.66rem;
  font-weight: 800;
  white-space: nowrap;
  cursor: pointer;
}

.stb-action-btn:hover {
  border-color: var(--hovered);
  color: var(--hovered);
  box-shadow: var(--usable-glow);
}

.stb-action-btn--advance {
  border-color: var(--hovered);
  background: color-mix(in oklch, var(--hovered) 22%, rgba(10, 13, 20, 0.9));
  color: var(--hovered);
}

.stb-action-btn--reaction {
  border-style: dashed;
}

.stb-action-btn__icon {
  font-style: normal;
  font-size: 0.8rem;
  line-height: 1;
}

.stb-action-btn__icon::before {
  margin-right: 1px;
}

.stb-action-btn__glyph {
  font-size: 0.6rem;
}


/* Phone (--layout-compact-max): the scenario chip and totals on the first row, the off-map
   side beside them; the agenda and act banners share the second row's whole width. */
@media (max-width: 1100px) {
  /* The reference opens as the card view instead (phoneReference). */
  .stb-reference-panel {
    display: none !important;
  }
  .scenario-top-bar {
    grid-template-columns: minmax(0, 1fr) auto;
    /* Off-map cards (a global enemy, a pursuit pile …) stand right of the act on the banners'
       row, not on the chip's row above, where they made the bar twice as tall. */
    grid-template-areas: 'left left' 'center right';
    row-gap: 2px;
    min-height: 0;
    padding: 2px 6px 4px;
  }
  .stb-left {
    grid-area: left;
  }
  .stb-right {
    grid-area: right;
  }
  .stb-center {
    grid-area: center;
    min-height: 0;
    justify-content: stretch;
    gap: 6px;
  }
  /* The agenda and act banners take equal shares of the row; an enemy beside one keeps its
     own width outside those shares (as one unit, the agenda's banner got what its enemy left). */
  .stb-banner-unit {
    display: contents;
  }
  .stb-banner-col {
    width: auto;
    min-width: 0;
    flex: 1 1 0;
  }
  .stb-banner-enemies {
    flex: none;
  }
  /* The mockup's slim rows: the scenario chip smaller, the totals in one line, the
     banners as low strips. */
  .stb-left {
    min-height: 0;
    gap: 10px;
    zoom: 0.68;
  }
  .stb-totals {
    grid-template-rows: auto;
  }
  .stb-right {
    min-height: 0;
  }
  .stb-card-pill {
    height: 44px;
  }
  .stb-banner__cap,
  .stb-banner__foot {
    zoom: 0.72;
  }
}
</style>
