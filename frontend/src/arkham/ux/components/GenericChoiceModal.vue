<script lang="ts" setup>
import FocusStage from '@/arkham/ux/components/FocusStage.vue'
import HybridCard from '@/arkham/ux/components/HybridCard.vue'
import CardSheet from '@/arkham/ux/components/CardSheet.vue'
import { useCardPages } from '@/arkham/composables/useCardPages'
import { useCardFilter } from '@/arkham/composables/useCardFilter'
import CardFilterBar from '@/arkham/ux/components/CardFilterBar.vue'
import { computed, inject, onBeforeUnmount, onMounted, ref, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import WideCardTile from '@/arkham/ux/components/WideCardTile.vue'
import FormattedEntry from '@/arkham/ux/components/FormattedEntry.vue'
import { cardArt, cardImage, investigatorPortrait } from '@/arkham/cardImages'
import { useActionHub } from '@/arkham/composables/useActionHub'
import { useBoardHighlight } from '@/arkham/composables/useBoardHighlight'
import { connectionImage, costSkill, formatCost, labelSkill } from '@/arkham/cost'
import { formatContent, imgsrc, isTypingTarget } from '@/arkham/helpers'
import { handleEmbeddedI18n } from '@/arkham/i18n'
import { sharedLeadChoice } from '@/arkham/leadChoice'
import {
  choicesOf,
  interpretGameChoices,
  questionScreen,
  resolvePromptHeader,
  resolveTargetEntity,
  resultSource,
  resultsLeft,
  type InterpretedChoice,
} from '@/arkham/interpreter'
import {
  choiceForm,
  choiceOwnerName,
  choiceRowTitle,
  formatChoiceDescriptionHtml,
  formatChoiceTitle,
  lookupCardName,
  resolveEntityDisplayName,
  resolveEntityOverlayImageId,
  resolveEntityThumbnailUrl,
  type ChoiceForm,
} from '@/arkham/interpreter/choiceDisplay'
import { localizedInvestigatorName } from '@/arkham/investigatorName'
import { chaosTokenImage, chaosTokenImageName } from '@/arkham/types/ChaosToken'
import type { Game } from '@/arkham/types/Game'
import { tarotCardImage } from '@/arkham/types/TarotCard'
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
const highlight = useBoardHighlight()
const minimized = ref(false)
const uiLock = inject<Ref<boolean>>('uiLock', ref(false))
const { hub: ownHub } = useActionHub(() => props.game, () => props.playerId)
// The lead's choice, shown read-only to the rest of the party (see sharedLeadChoice).
const sharedLead = computed(() => (uiLock.value ? null : sharedLeadChoice(props.game, props.playerId)))
const readOnly = computed(() => sharedLead.value !== null)
const hub = computed(() => (sharedLead.value ? interpretGameChoices(props.game, sharedLead.value) : ownHub.value))
const leadName = computed(() => {
  const inv = props.game.investigators[props.game.leadInvestigatorId]
  return inv ? localizedInvestigatorName(inv.name.title) : ''
})

// An agenda's or act's own choice is on its spotlight: the hub's surface is then 'agendaAct'.
const visible = computed(() =>
  !uiLock.value &&
  (readOnly.value || questionScreen(props.game, props.playerId, hub.value) === 'genericChoice'),
)

// The question's own buttons, with any targets or fallbacks asked beside them.
const allModalChoices = computed<InterpretedChoice[]>(() =>
  visible.value ? choicesOf(hub.value, 'option', 'target', 'fallback') : [],
)

// Each choice drawn by its message's form (choiceForm: one exhaustive switch), grouped in
// backend order under the form's own grid, the option list or the footer.
type ShownChoice = InterpretedChoice & ChoiceForm
const shownChoices = computed(() =>
  allModalChoices.value.map((c) => ({ ...c, ...choiceForm(c.message) }) as ShownChoice),
)
function inForm<F extends ChoiceForm['form']>(...forms: F[]) {
  return shownChoices.value.filter((c): c is Extract<ShownChoice, { form: F }> => (forms as string[]).includes(c.form))
}
const infoChoices = computed(() => inForm('info'))
const cardChoices = computed(() => inForm('card'))
const portraitChoices = computed(() => inForm('portrait'))
const chaosTokenChoices = computed(() => inForm('chaosToken'))
const tarotChoices = computed(() => inForm('tarot'))
const connectionChoices = computed(() => inForm('connection'))
const doneChoices = computed(() => inForm('done'))
const buttonChoices = computed(() =>
  inForm('label', 'tooltip', 'cost', 'invalid', 'skill', 'skillWithLabel', 'ability', 'entity'),
)

function formatRichLabel(body: string): string {
  return formatContent(handleEmbeddedI18n(body, t))
}

const rawPromptLabel = computed<string | null>(() => {
  const first = hub.value.envelope?.labels[0]
  if (first && first !== '@none') return first
  return null
})

const siblingTitleKey = computed<string | null>(() => {
  const body = rawPromptLabel.value
  if (!body?.startsWith('$')) return null
  const titleKey = body.replace('.label.', '.title.')
  const bareKey = titleKey.slice(1).split(' ')[0]
  if (titleKey !== body && te(bareKey)) return titleKey
  return null
})

const resolvedBodyText = computed<string | null>(() => {
  const body = rawPromptLabel.value
  if (!body) return null
  return handleEmbeddedI18n(body, t)
})

const promotePromptToTitle = computed<boolean>(() => {
  if (siblingTitleKey.value) return false
  if (hub.value.promptSourceRef) return false
  const text = resolvedBodyText.value
  if (!text) return false
  return text.length <= 90 && !text.includes('\n')
})

// A test's results to put in order (resultsLeft): the test and its outcome above, what is
// chosen as the title, and how many results are left beside it.
const leftToResolve = computed(() => resultsLeft(props.game, allModalChoices.value))
const resultOrderEyebrow = computed(() => {
  const st = props.game.skillTest
  if (leftToResolve.value === null || !st) return undefined
  const skills = st.skills.map((s) => t(`log.icon.${s.replace(/^Skill/, '').toLowerCase()}`)).join(' / ')
  const outcome = props.game.skillTestResults?.skillTestResultsSuccess ? t('hud.skillTest.success') : t('hud.skillTest.failure')
  // What the test was made on and for: "서재 조사", "구울 전투".
  const on = [resolveEntityDisplayName(props.game, dbCards, resolveTargetEntity(props.game, st.target), t), st.action && t(`hud.skillTest.actionName.${st.action}`, st.action)]
    .filter(Boolean).join(' ')
  return [`${skills ? t('hud.skillTest.testTitle', { skills }) : t('skillTestTitle')} ${outcome}`, on].filter(Boolean).join(' · ')
})

const modalTitle = computed(() => {
  if (leftToResolve.value !== null) return t('hud.skillTest.resultOrder.title')
  if (siblingTitleKey.value) {
    return handleEmbeddedI18n(siblingTitleKey.value, t)
  }
  if (hub.value.promptSourceRef) {
    const name = resolveEntityDisplayName(props.game, dbCards, hub.value.promptSourceRef, t)
    if (name) return name
  }
  if (promotePromptToTitle.value && resolvedBodyText.value) {
    return resolvedBodyText.value
  }
  return resolvePromptHeader(hub.value, props.game, dbCards, t, {
    choices: allModalChoices.value,
    defaultStyle: 'choice',
  })
})

const modalBodyHtml = computed<string | null>(() => {
  if (promotePromptToTitle.value) return null
  const body = rawPromptLabel.value
  if (!body) return null
  return formatRichLabel(body)
})

const selectionAmount = computed<number | null>(() => {
  const amt = hub.value.envelope?.selectionAmount
  return typeof amt === 'number' && amt > 0 ? amt : null
})

// Left card spotlight pane (source card or envelope prompt card)
const spotlightCardCode = computed<string | null>(() => {
  const promptCard = hub.value.envelope?.promptCards?.[0]
  if (promptCard) return promptCard
  if (hub.value.promptSourceRef?.cardCode) return hub.value.promptSourceRef.cardCode
  return null
})

const spotlightImage = computed<string | null>(() => {
  if (spotlightCardCode.value) return cardImage(spotlightCardCode.value)
  if (hub.value.promptSourceRef) {
    return resolveEntityThumbnailUrl(props.game, hub.value.promptSourceRef)
  }
  return null
})

const spotlightOverlayId = computed<string | undefined>(() => {
  if (spotlightCardCode.value) return cardArt(spotlightCardCode.value)
  if (hub.value.promptSourceRef) {
    return resolveEntityOverlayImageId(props.game, hub.value.promptSourceRef)
  }
  return undefined
})

function skillCostClass(cost: Parameters<typeof formatCost>[0]): string[] {
  const skill = costSkill(cost)
  return skill ? ['gc-skill-tint', `gc-skill-tint--${skill}`] : []
}

function skillLabelClass(body: string): string[] {
  const skill = labelSkill(body)
  return skill ? ['gc-skill-tint', `gc-skill-tint--${skill}`] : []
}

function portraitSrc(investigatorId: string): string {
  return investigatorPortrait(props.game, investigatorId, '', 70)
}

function cardChoiceName(cardCode: string): string {
  return lookupCardName(dbCards, cardCode, cardCode)
}

function entityThumb(item: InterpretedChoice): string | null {
  return (
    resolveEntityThumbnailUrl(props.game, item.targetRef, 54) ??
    resolveEntityThumbnailUrl(props.game, item.sourceRef, 54)
  )
}

function entityOverlayId(item: InterpretedChoice): string | undefined {
  return (
    resolveEntityOverlayImageId(props.game, item.targetRef) ??
    resolveEntityOverlayImageId(props.game, item.sourceRef)
  )
}

// Each text choice as one row (WideCardTile): its words as rich text where the label carries
// icons, a glyph in the art slot where there is no card.
type Row = { title: string; meta?: string | null; kind?: string | null; titleHtml: string | null; icon: string | null; image: string | null; overlayId?: string; desc: string | null; dashed: boolean; disabled: boolean; note: string | null; tooltip?: string; highlight: boolean }
const TOKEN_LABELS: Record<string, string> = { 'Choose {skull}': 'iconSkull', 'Choose {cultist}': 'iconCultist', 'Choose {tablet}': 'iconTablet', 'Choose {elderThing}': 'iconElderThing' }
function rowOf(item: ShownChoice): Row {
  const base = { image: null, desc: null, dashed: false, disabled: false, note: null, highlight: false, icon: null, titleHtml: null } as const
  switch (item.form) {
    case 'label':
    case 'tooltip': {
      // A test's result to order: what it comes from in the art slot (resultSource); a committed
      // card by its name, who committed it on the line under it.
      const from = leftToResolve.value !== null ? resultSource(props.game, item) : null
      if (from?.kind === 'card') {
        const who = from.committedBy && props.game.investigators[from.committedBy]
        return who
          ? { ...base, title: lookupCardName(dbCards, from.code, from.code), meta: t('hud.skillTest.resultOrder.committed', { name: localizedInvestigatorName(who.name.title) }), image: cardImage(from.code), overlayId: cardArt(from.code) }
          : { ...base, title: handleEmbeddedI18n(item.message.label, t), image: cardImage(from.code), overlayId: cardArt(from.code) }
      }
      if (from?.kind === 'token') {
        return { ...base, title: t(`log.token.${chaosTokenImageName(from.face)}`), image: chaosTokenImage(from.face) }
      }
      if (from?.kind === 'target') {
        const ref = resolveTargetEntity(props.game, from.target)
        return { ...base, title: handleEmbeddedI18n(item.message.label, t), kind: ref?.kind, image: resolveEntityThumbnailUrl(props.game, ref), overlayId: resolveEntityOverlayImageId(props.game, ref) }
      }
      const token = TOKEN_LABELS[item.message.label]
      const html = token ? `${t('gameUi.choose')} <i class="${token}"></i>` : formatRichLabel(item.message.label)
      return { ...base, title: item.message.label, titleHtml: html, tooltip: item.form === 'tooltip' ? item.message.tooltip : undefined }
    }
    case 'cost':
      return { ...base, title: formatCost(item.message.cost, t), titleHtml: formatRichLabel(formatCost(item.message.cost, t)) }
    case 'invalid':
      return { ...base, title: item.message.label, titleHtml: formatRichLabel(item.message.label), dashed: true, disabled: true }
    case 'skill':
      return { ...base, title: item.message.skillType, titleHtml: `<i class="icon${item.message.skillType}"></i> ${formatChoiceTitle(item, props.game, dbCards, t)}` }
    case 'skillWithLabel':
      return { ...base, title: item.message.label, titleHtml: `<i class="icon${item.message.skillType}"></i> ${formatRichLabel(item.message.label)}` }
    default:
      // An ability or a target (an entity, a fallback): named `동사 · 대상`, with its card.
      return {
        ...base,
        title: choiceRowTitle(item, props.game, dbCards, t, te),
        meta: choiceOwnerName(item, hub.value.allChoices, props.game, hub.value.investigatorId, t),
        // The art's crop goes by the card's kind (an enemy's picture sits elsewhere), as every list's rows.
        kind: (item.targetRef ?? item.sourceRef)?.kind,
        image: entityThumb(item),
        overlayId: entityOverlayId(item),
        desc: formatChoiceDescriptionHtml(item, t, dbCards),
        dashed: item.isFallback,
        note: item.isFallback ? t('hud.genericChoice.fallbackBadge') : null,
        highlight: true,
      }
  }
}

function selectIndex(index: number) {
  if (readOnly.value) return
  highlight.clearHover()
  emit('choose', index)
}

/* A click chooses a card, a tap opens its card view, paged through the other cards to choose
 * (AGENTS.md, Screen rules: one press). */
const cardFilter = useCardFilter(() => cardChoices.value.map((c) => c.message.cardCode))
const shownCardChoices = computed(() => cardChoices.value.filter((c) => cardFilter.matches(c.message.cardCode)))
const cardPages = useCardPages(() => shownCardChoices.value, (c) => c.message.cardCode, (c) => selectIndex(c.index))
function chooseFromSheet(index: number) {
  cardPages.close()
  selectIndex(index)
}

function onKeydown(e: KeyboardEvent) {
  if (isTypingTarget(e.target)) return
  if (!visible.value || minimized.value) return
  if (e.key === ' ' || e.code === 'Space') {
    e.preventDefault()
    e.stopPropagation()
  }
}

onMounted(() => window.addEventListener('keydown', onKeydown, true))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown, true))
</script>

<template>
  <FocusStage
    v-if="visible"
    v-model:minimized="minimized"
    class="gc-backdrop"
    :class="{ 'gc-backdrop--readonly': readOnly }"
    variant="full"
    :style="{ '--fs-full-width': cardChoices.length || tarotChoices.length ? '980px' : '760px' }"
    :label="t('hud.genericChoice.ariaLabel')"
    :card-code="spotlightCardCode ?? hub.promptSourceRef?.cardCode ?? null"
    :game="game"
    :title="modalTitle"
    :eyebrow="resultOrderEyebrow ?? (selectionAmount ? t('hud.genericChoice.selectCount', { count: selectionAmount }) : undefined)"
    :question="hub.envelope?.rawQuestion"
  >
    <template v-if="leftToResolve !== null" #title-after>
      <span class="gc-results-left">{{ t('hud.skillTest.resultOrder.left', { count: leftToResolve }) }}</span>
    </template>
    <template v-if="spotlightImage" #card>
      <img
        :src="spotlightImage"
        :data-image-id="spotlightOverlayId"
        data-card-overlay-above="true"
        alt=""
        class="gc-card-pane__img"
        draggable="false"
      />
    </template>

    <p v-if="modalBodyHtml" class="gc-prompt-body" v-html="modalBodyHtml" />
    <p v-if="readOnly" class="gc-waiting">{{ t('hud.advanceSpotlight.waitingFor', { name: leadName }) }}</p>

    <!-- Non-interactive Info blocks -->
    <div v-if="infoChoices.length > 0" class="gc-info-list">
      <div
        v-for="item in infoChoices"
        :key="item.index"
        class="gc-info-block"
      >
        <FormattedEntry
          v-for="(entry, entryIdx) in item.message.flavor.body"
          :key="entryIdx"
          :entry="entry"
        />
      </div>
    </div>

    <!-- CardLabel grid (non-flippable cards, however many) -->
    <CardFilterBar v-if="cardFilter.active && !readOnly" :filter="cardFilter" />
    <p v-if="cardChoices.length > 0 && shownCardChoices.length === 0" class="gc-no-match">{{ t('questionFilter.noResults') }}</p>
    <div v-if="shownCardChoices.length > 0" class="gc-card-grid">
      <HybridCard
        v-for="(item, i) in shownCardChoices"
        :key="item.index"
        :code="item.message.cardCode"
        :name="cardChoiceName(item.message.cardCode)"
        @click="cardPages.press(i)"
      />
      <CardSheet
        v-if="cardPages.sheet.value && cardPages.current.value"
        :game="game"
        :code="cardPages.sheet.value.code"
        :choices="readOnly ? [] : [cardPages.current.value]"
        :pos="cardPages.sheet.value.pos"
        :prev-code="cardPages.sheet.value.prevCode"
        :next-code="cardPages.sheet.value.nextCode"
        @prev="cardPages.page(-1)"
        @next="cardPages.page(1)"
        @choose="chooseFromSheet"
        @close="cardPages.close()"
      />
    </div>

    <!-- Investigators to choose: rows like every text choice, the portrait in the art slot. -->
    <div v-if="portraitChoices.length > 0" class="gc-option-list">
      <WideCardTile
        v-for="item in portraitChoices"
        :key="item.index"
        class="gc-portrait-tile"
        kind="investigator"
        :title="formatChoiceTitle(item, game, dbCards, t)"
        :image="portraitSrc(item.message.investigatorId)"
        @mouseenter="highlight.setHoverIds(item.highlightIds)"
        @mouseleave="highlight.clearHover()"
        @click="selectIndex(item.index)"
      />
    </div>

    <!-- ChaosTokenLabel grid -->
    <div v-if="chaosTokenChoices.length > 0" class="gc-token-grid">
      <button
        v-for="item in chaosTokenChoices"
        :key="item.index"
        type="button"
        class="gc-token-btn"
        @click="selectIndex(item.index)"
      >
        <img
          :src="chaosTokenImage(item.message.face)"
          :alt="item.message.face"
          class="gc-token-btn__img"
          draggable="false"
        />
      </button>
    </div>

    <!-- TarotLabel grid -->
    <div v-if="tarotChoices.length > 0" class="gc-card-grid">
      <button
        v-for="item in tarotChoices"
        :key="item.index"
        type="button"
        class="gc-card-tile"
        @click="selectIndex(item.index)"
      >
        <img
          :src="imgsrc(`tarot/${tarotCardImage(item.message.tarotCard)}`)"
          alt=""
          class="gc-card-tile__img"
          :class="item.message.tarotCard.facing"
          draggable="false"
        />
        <span class="gc-card-tile__name">{{ item.message.tarotCard.arcana }}</span>
      </button>
    </div>

    <!-- ConnectionLabel row -->
    <div v-if="connectionChoices.length > 0" class="gc-connection-row">
      <button
        v-for="item in connectionChoices"
        :key="item.index"
        type="button"
        class="gc-connection-btn"
        :aria-label="item.message.connection"
        @click="selectIndex(item.index)"
      >
        <img :src="connectionImage(item.message.connection)" alt="" />
      </button>
    </div>

    <!-- Every text choice (a label, a cost, a skill, an ability, a target, a fallback): one row each. -->
    <div v-if="buttonChoices.length > 0" class="gc-option-list">
      <template v-for="item in buttonChoices" :key="item.index">
        <WideCardTile
          v-for="row in [rowOf(item)]"
          :key="item.index"
          class="gc-option-row"
          :class="[...skillLabelClass(item.form === 'label' || item.form === 'tooltip' ? item.message.label : ''), ...(item.form === 'cost' ? skillCostClass(item.message.cost) : [])]"
          :title="row.title"
          :title-html="row.titleHtml"
          :image="row.image"
          :icon="row.icon"
          :overlay-id="row.overlayId"
          :kind="row.kind"
          :meta="row.meta"
          :desc-html="row.desc"
          :note="row.note"
          :dashed="row.dashed"
          :disabled="row.disabled || undefined"
          v-tooltip="row.tooltip"
          @mouseenter="row.highlight && highlight.setHoverIds(item.highlightIds)"
          @mouseleave="row.highlight && highlight.clearHover()"
          @click="!row.disabled && selectIndex(item.index)"
        />
      </template>
    </div>

    <template v-if="doneChoices.length > 0" #actions>
      <div class="gc-footer">
        <button
          v-for="item in doneChoices"
          :key="item.index"
          type="button"
          class="fs-primary"
          @click="selectIndex(item.index)"
        >
          <span v-html="formatRichLabel(item.message.label)" />
        </button>
      </div>
    </template>
  </FocusStage>
</template>

<style scoped>
.gc-waiting {
  margin: 0;
  padding: 6px 12px;
  border-radius: 6px;
  border: 1px dashed color-mix(in oklch, var(--usable) 55%, transparent);
  font-size: 0.85rem;
  text-align: center;
}
/* The lead's to choose: everyone else sees the same options, not as buttons to press. */
.gc-backdrop--readonly .gc-option-list,
.gc-backdrop--readonly .gc-card-grid,
.gc-backdrop--readonly .gc-token-grid,
.gc-backdrop--readonly .gc-connection-row {
  pointer-events: none;
}
.gc-backdrop--readonly .gc-option-list :deep(button),
.gc-backdrop--readonly .gc-option-list > *,
.gc-backdrop--readonly .gc-card-grid > *,
.gc-backdrop--readonly .gc-token-grid > *,
.gc-backdrop--readonly .gc-connection-row > * {
  filter: grayscale(0.7) brightness(0.8);
  border-style: dashed !important;
  box-shadow: none !important;
}

.gc-card-pane__img {
  display: block;
  width: 224px;
  height: auto;
  border-radius: 10px;
}

@media (max-width: 1100px) {
  .gc-card-pane__img { width: 140px; }
}

.gc-prompt-body {
  margin: 0;
  font-size: 0.92rem;
  line-height: 1.5;
}

.gc-info-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.gc-info-block {
  padding: 10px 12px;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(196, 169, 118, 0.22);
  font-size: 0.88rem;
  line-height: 1.45;
}

.gc-no-match {
  margin: 0;
  color: rgba(234, 223, 198, 0.65);
}

.gc-card-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(110px, 1fr));
  gap: 10px;
}

.gc-card-tile {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  padding: 6px;
  border-radius: 8px;
  border: 1px solid rgba(196, 169, 118, 0.42);
  background: rgba(20, 25, 36, 0.92);
  color: #f4ebd6;
  cursor: pointer;
  transition: transform 0.12s ease, border-color 0.12s ease;
}

:where(html:not(.finger-input)) .gc-card-tile:hover {
  transform: translateY(-2px);
  border-color: var(--usable);
  box-shadow: 0 4px 14px color-mix(in oklch, var(--usable) 25%, transparent);
}

.gc-card-tile__img {
  width: 100%;
  border-radius: 5px;
  display: block;
}

.gc-card-tile__name {
  font-size: 0.74rem;
  font-weight: 700;
  text-align: center;
}

.gc-token-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.gc-token-btn {
  padding: 6px;
  border-radius: 50%;
  border: 2px solid rgba(196, 169, 118, 0.5);
  background: rgba(16, 20, 28, 0.9);
  cursor: pointer;
}

:where(html:not(.finger-input)) .gc-token-btn:hover {
  border-color: #ffe28a;
  transform: scale(1.06);
}

.gc-token-btn__img {
  width: 48px;
  height: 48px;
  display: block;
}

.gc-connection-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.gc-connection-btn {
  padding: 8px;
  border-radius: 8px;
  border: 1px solid rgba(196, 169, 118, 0.45);
  background: rgba(24, 30, 42, 0.92);
  cursor: pointer;
}

.gc-connection-btn img {
  width: 32px;
  height: 32px;
  display: block;
}

.gc-option-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.gc-results-left {
  margin-left: 0.5em;
  font-size: 0.7em;
  font-weight: 400;
  opacity: 0.72;
}

.gc-option-row:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

/* A skill's label or cost: its colour down the row's left edge. */
.gc-skill-tint--willpower { border-left: 4px solid #7aa6f0; }
.gc-skill-tint--intellect { border-left: 4px solid #e6a944; }
.gc-skill-tint--combat { border-left: 4px solid #d95b54; }
.gc-skill-tint--agility { border-left: 4px solid #4ebd84; }

.gc-footer {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

</style>
