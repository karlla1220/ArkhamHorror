<script lang="ts" setup>
/* The card view: a card's whole face and the buttons of the choices it is part of.
 * Touch has no hover, so a tap opens this where a mouse gets the hover overlay. It
 * looks like the reveal screen (CardRevealFocusModal): the card over a dark halo,
 * a thin gold rule, whose card it is, the name, type and traits, rules, flavour,
 * then the buttons and Close.
 *
 * Opening it is screen state only: it asks nothing and shows nothing the backend
 * has not said. Its buttons are the seat's own choices on this card
 * (choicesForEntity), so pressing one is the same answer as pressing the card. */
import { computed, ref, toRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { cardErrataHtml } from '@/arkham/cardErrata'
import { cardImage } from '@/arkham/cardImages'
import { formatContent } from '@/arkham/helpers'
import CardNote from '@/arkham/ux/components/CardNote.vue'
import { useCardText } from '@/arkham/composables/useCardText'
import { usePointerSwipe } from '@/arkham/composables/usePointerSwipe'
import { basicTestHint, choiceRowCostHtml, choiceRowTagsHtml, choiceRowTitle, formatChoiceDescriptionHtml } from '@/arkham/interpreter/choiceDisplay'
import type { InterpretedChoice } from '@/arkham/interpreter'
import { guidedKeywords } from '@/arkham/interpreter/enemyKeywords'
import KeywordGuide from '@/arkham/ux/components/KeywordGuide.vue'
import { useCardStore } from '@/stores/cards'
import { cardState } from '@/arkham/cardState'
import { modifierRows } from '@/arkham/modifierDisplay'
import CardBadges from '@/arkham/ux/components/CardBadges.vue'
import ModifierPanel from '@/arkham/ux/components/ModifierPanel.vue'
import type { Game } from '@/arkham/types/Game'
import { MessageType } from '@/arkham/types/Message'
import { useDbCardStore } from '@/stores/dbCards'

const props = withDefaults(
  defineProps<{
    // Only to name the choices' buttons: a card read with no choice (a modifier's source) needs none.
    game?: Game | null
    code: string
    /** The entity on the board this is the view of: what is on it (tokens, exhausted, modifiers) shows on the card. */
    entityId?: string | null
    eyebrow?: string
    choices?: InterpretedChoice[]
    flipped?: boolean
    /** A landscape card (an investigator): drawn on its side's shape. */
    sideways?: boolean
    /** Paging through a row of cards (the hand): where this one is, and its neighbours. */
    pos?: string
    prevCode?: string | null
    nextCode?: string | null
    /** Errata of the face shown, where it is not the card's own (an agenda's back). */
    errata?: string | null
  }>(),
  { game: null, entityId: null, eyebrow: '', choices: () => [], flipped: false, pos: '', prevCode: null, nextCode: null, errata: null },
)
const emit = defineEmits<{ choose: [index: number]; close: []; prev: []; next: [] }>()

const { t, te } = useI18n()
const dbCards = useDbCardStore()
const text = useCardText(toRef(props, 'code'), toRef(props, 'flipped'))
// The face the table shows: a flipped card (an unrevealed place) never shows the side it hides.
const image = computed(() => cardImage(text.cleanCode.value, props.flipped ? 'b' : ''))
const meta = computed(() => [text.typeLabel.value, text.traits.value].filter(Boolean).join(' · '))

const inPlay = computed(() => (props.game && props.entityId ? cardState(props.game, props.entityId) : null))
const inPlayModifiers = computed(() => (props.game && inPlay.value ? modifierRows(inPlay.value.modifiers, props.game) : []))

const cardStore = useCardStore()
const def = computed(() => cardStore.cards.find((d) => d.cardCode === `c${props.code.replace(/^c/, '')}`))
// The card's errata quotes its front, so a card seen from its other side keeps it back.
const errataHtml = computed(() => (props.errata ? formatContent(props.errata) : props.flipped ? null : cardErrataHtml(def.value, t, te)))

// What each of an enemy's keywords does, as the hover overlay tells a mouse.
const keywordGuide = computed(() => {
  const printed = def.value?.keywords ?? []
  const enemy = props.entityId ? props.game?.enemies?.[props.entityId] : null
  return guidedKeywords(printed, enemy?.modifiers ?? [])
})
// The same words as the action menu's rows (choiceRowTitle, `동사 · 대상`): a press on the card
// and a press on its menu row read alike (AGENTS.md, Screen rules).
// A pick of this very card has no verb, and its name alone would only repeat the heading: 선택.
const labelOf = (c: InterpretedChoice) => {
  const title = props.game ? choiceRowTitle(c, props.game, dbCards, t, te) : ''
  return c.message.tag === MessageType.CARD_LABEL || title === text.title.value ? t('Choose') : title
}
// Beside the title, as the action list's row: its cost and tags (limit, uses left).
// Under it, a basic test's numbers, else what the ability does (engine tooltip, else its line
// of the card text above): the line shows which line of the card this button is.
const buttons = computed(() => props.choices.map((c) => ({
  index: c.index,
  label: labelOf(c),
  basic: c.isBasic,
  cost: choiceRowCostHtml(c, t),
  tags: props.game ? choiceRowTagsHtml(c, props.game, t, te) : [],
  desc: (props.game && basicTestHint(c, props.game, props.game.activeInvestigatorId, t)) || formatChoiceDescriptionHtml(c, t, dbCards),
})))

/* Paging, like a swiped photo: the card follows the finger and tilts, the neighbour it
 * would bring waits underneath; past 70px it flies off that side and the neighbour takes
 * its place, short of that it springs back. The arrows fly it the same way. */
const hasNav = computed(() => Boolean(props.prevCode || props.nextCode))
const flyX = ref(0)
const animating = ref(false)
let flying = false
function fly(dir: 1 | -1) {
  if (flying || !hasNav.value) return
  flying = true
  animating.value = true
  flyX.value = dir > 0 ? -460 : 460
  window.setTimeout(() => {
    if (dir > 0) emit('next')
    else emit('prev')
    animating.value = false
    flyX.value = 0
    flying = false
  }, 240)
}
const swipe = usePointerSwipe({
  enabled: () => hasNav.value && !flying,
  onEnd: (dx) => {
    if (Math.abs(dx) > 70) fly(dx < 0 ? 1 : -1)
    else {
      animating.value = true
      window.setTimeout(() => (animating.value = false), 240)
    }
  },
})
const offset = computed(() => (swipe.dragging.value ? swipe.dx.value : flyX.value))
// Both neighbours stay mounted, the unused one transparent: a drag that changes direction
// shows an image already decoded instead of swapping a src mid-gesture.
const unders = computed(() =>
  [
    { code: props.prevCode, shown: offset.value > 0 },
    { code: props.nextCode, shown: offset.value <= 0 },
  ].flatMap((u) => (u.code ? [{ src: cardImage(u.code.replace(/^c/, '')), shown: u.shown }] : [])),
)
const reach = computed(() => Math.min(1, Math.abs(offset.value) / 160))
const topStyle = computed(() => ({
  transform: `translateX(${offset.value}px) rotate(${(offset.value / 14).toFixed(1)}deg)`,
  transition: animating.value ? 'transform 0.24s ease' : 'none',
}))
const underStyle = computed(() => ({
  transform: `scale(${(0.9 + 0.1 * reach.value).toFixed(3)})`,
  opacity: (0.35 + 0.65 * reach.value).toFixed(2),
  transition: animating.value ? 'transform 0.24s ease, opacity 0.24s ease' : 'none',
}))

function choose(index: number) {
  emit('choose', index)
  emit('close')
}
</script>

<template>
  <Teleport to="body">
    <div class="card-sheet" :class="{ 'card-sheet--sideways': sideways }" role="dialog" aria-modal="true" :aria-label="text.title.value" data-card-sheet>
      <button type="button" class="card-sheet__backdrop" :aria-label="t('hud.cardSheet.close')" @click="emit('close')" />
      <div class="card-sheet__body">
        <div class="card-sheet__art" :class="{ 'card-sheet__art--nav': hasNav, 'card-sheet__art--swipe': hasNav }" v-on="hasNav ? swipe.handlers : {}">
          <button v-if="hasNav" type="button" class="card-sheet__nav card-sheet__nav--prev" :aria-label="t('hud.cardSheet.prev')" :disabled="!prevCode" @click="fly(-1)">‹</button>
          <!-- The swipe is the art's, card and margins, not the card's alone: a finger need not hit the card. -->
          <div class="card-sheet__stack">
            <template v-if="hasNav">
              <img v-for="u in unders" :key="u.src" :src="u.src" alt="" class="card-sheet__img card-sheet__img--under" :style="u.shown ? underStyle : { opacity: 0 }" draggable="false" />
            </template>
            <slot name="art"><img :src="image" :alt="text.title.value" class="card-sheet__img card-sheet__img--top" :style="hasNav ? topStyle : undefined" draggable="false" /></slot>
            <CardBadges v-if="inPlay && entityId" :state="inPlay" :entityId="entityId" :sideways="sideways" class="card-sheet__badges" :style="hasNav ? topStyle : undefined" />
          </div>
          <button v-if="hasNav" type="button" class="card-sheet__nav card-sheet__nav--next" :aria-label="t('hud.cardSheet.next')" :disabled="!nextCode" @click="fly(1)">›</button>
          <span v-if="pos" class="card-sheet__pos">{{ pos }}</span>
        </div>
        <div class="card-sheet__text">
          <span v-if="eyebrow" class="card-sheet__eyebrow">{{ eyebrow }}</span>
          <h2 class="card-sheet__title">{{ text.title.value }}</h2>
          <span v-if="text.subname.value" class="card-sheet__subname">{{ text.subname.value }}</span>
          <span v-if="meta" class="card-sheet__meta">{{ meta }}</span>
          <div v-if="text.textHtml.value" class="card-sheet__rules" v-html="text.textHtml.value" />
          <CardNote v-if="errataHtml" :head="t('hud.errata.title')" :html="errataHtml" />
          <KeywordGuide v-if="keywordGuide.length > 0" :rows="keywordGuide" class="card-sheet__keywords" />
          <ModifierPanel v-if="inPlayModifiers.length > 0" :rows="inPlayModifiers" />
          <blockquote v-if="text.flavor.value" class="card-sheet__flavor" v-html="text.flavor.value" />
        </div>
        <div class="card-sheet__actions">
          <button
            v-for="b in buttons"
            :key="b.index"
            type="button"
            class="card-sheet__action"
            :data-basic="b.basic || undefined"
            :data-choice-index="b.index"
            @click="choose(b.index)"
          >
            <span class="card-sheet__action-head">
              <span class="card-sheet__action-label">{{ b.label }}</span>
              <span v-if="b.cost" class="card-sheet__action-cost">(<span v-html="b.cost" />)</span>
              <span v-for="tag in b.tags" :key="tag" class="card-sheet__action-tag" v-html="tag" />
            </span>
            <span v-if="b.desc" class="card-sheet__action-desc" v-html="b.desc" />
          </button>
          <slot name="actions" />
          <button type="button" class="card-sheet__close" @click="emit('close')">{{ t('hud.cardSheet.close') }}</button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.card-sheet {
  position: fixed;
  inset: 0;
  /* Over everything on the board, playback's raised marks included: it is what the player opened. */
  z-index: 3000;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--gothic-gold-bright);
}
.card-sheet__backdrop {
  position: absolute;
  inset: 0;
  border: 0;
  padding: 0;
  background: rgba(4, 6, 10, 0.88);
  cursor: default;
}
.card-sheet__body {
  position: relative;
  display: grid;
  grid-template-columns: auto minmax(0, 340px);
  grid-template-areas: 'art text' 'art actions';
  gap: 16px 28px;
  max-width: min(760px, 94vw);
  max-height: 92dvh;
  pointer-events: none;
  text-shadow: 0 2px 8px rgba(0, 0, 0, 0.9);
}
.card-sheet__art,
.card-sheet__actions {
  pointer-events: auto;
}
.card-sheet__art {
  grid-area: art;
  position: relative;
  isolation: isolate;
  align-self: center;
}
/* The reveal screen's static halo: a gradient, not a filter, so nothing re-rasterises. */
.card-sheet__art::before {
  content: '';
  position: absolute;
  inset: -24px -30px;
  z-index: -1;
  background: radial-gradient(closest-side, rgba(0, 0, 0, 0.78) 45%, transparent 100%);
}
/* The card takes the art's whole width; paging arrows stand in a narrow margin either side,
   not in columns of their own, so they never make the card smaller than it needs to be. */
.card-sheet__art {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
}
.card-sheet__art--nav {
  padding: 0 46px;
}
.card-sheet__stack {
  position: relative;
}
.card-sheet__art--swipe {
  /* One finger pages; two still zoom the page. */
  touch-action: pinch-zoom;
}
/* Own compositor layers: a drag only moves them, instead of repainting the sheet's
   shadows, halo and a rotated full-size card on every pointermove. */
.card-sheet__art--swipe .card-sheet__img {
  will-change: transform, opacity;
}
.card-sheet__img--under {
  position: absolute;
  inset: 0;
  pointer-events: none;
}
.card-sheet__img--top {
  position: relative;
}
.card-sheet__nav {
  position: absolute;
  top: 50%;
  translate: 0 -50%;
  z-index: 1;
  width: 38px;
  height: 64px;
  border-radius: 8px;
  border: 1px solid color-mix(in srgb, var(--usable) 45%, transparent);
  background: rgba(10, 12, 18, 0.8);
  color: var(--gothic-gold-bright);
  font-size: 22px;
  cursor: pointer;
}
.card-sheet__nav:disabled {
  opacity: 0.3;
  cursor: default;
}
.card-sheet__nav--prev {
  left: 0;
}
.card-sheet__nav--next {
  right: 0;
}
.card-sheet__pos {
  font-size: 0.72rem;
  opacity: 0.65;
}
.card-sheet__img {
  display: block;
  width: 280px;
  aspect-ratio: var(--card-aspect, 0.705);
  object-fit: cover;
  border-radius: 10px;
  box-shadow: 0 14px 36px rgba(0, 0, 0, 0.75);
}
.card-sheet--sideways .card-sheet__img {
  --card-aspect: 1.4;
  width: 400px;
}
.card-sheet__text {
  grid-area: text;
  align-self: end;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding-left: 14px;
  border-left: 1px solid color-mix(in srgb, var(--usable) 45%, transparent);
  overflow-y: auto;
  pointer-events: auto;
}
.card-sheet__eyebrow {
  font-size: 0.78rem;
  font-weight: 700;
  color: #e7c6a0;
}
.card-sheet__title {
  margin: 0;
  font-family: var(--gothic-serif);
  font-size: 1.5rem;
  line-height: 1.15;
}
.card-sheet__subname,
.card-sheet__meta {
  font-size: 0.78rem;
  opacity: 0.8;
}
.card-sheet__rules {
  font-size: 0.85rem;
  line-height: 1.55;
}
.card-sheet__keywords {
  --keyword-guide-name: var(--usable);
  font-size: 0.8rem;
}
.card-sheet__flavor {
  margin: 0;
  font-size: 0.78rem;
  font-style: italic;
  opacity: 0.7;
}
.card-sheet__actions {
  grid-area: actions;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.card-sheet__action,
.card-sheet__close {
  min-height: 44px;
  padding: 0 16px;
  border-radius: 8px;
  font-size: 1rem;
  font-weight: 800;
  color: var(--gothic-gold-bright);
  cursor: pointer;
}
.card-sheet__action {
  border: 1px solid color-mix(in oklch, var(--usable) 80%, white);
  background: linear-gradient(180deg, color-mix(in oklch, var(--usable) 55%, black), color-mix(in oklch, var(--usable) 38%, black));
  box-shadow: inset 0 1px 0 color-mix(in oklch, white 25%, transparent), 0 8px 24px rgba(0, 0, 0, 0.55);
}
.card-sheet__action {
  display: flex;
  flex-direction: column;
  justify-content: center;
  /* Both lines from the left, as the action list's rows (AGENTS.md, Screen rules: Type). */
  align-items: stretch;
  text-align: left;
  gap: 2px;
  padding: 6px 16px;
}
.card-sheet__action-head {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 6px;
  min-width: 0;
  overflow: hidden;
}
/* The name stays whole; the cost and tags after it give way at the button's edge. */
.card-sheet__action-label {
  flex: 0 0 auto;
  max-width: 100%;
}
.card-sheet__action-cost {
  flex: none;
  font-size: 0.82rem;
  font-weight: 500;
  white-space: nowrap;
}
.card-sheet__action-cost :deep(.action-icon::before) {
  margin-right: 0;
}
.card-sheet__action-tag {
  flex: none;
  padding: 0 7px;
  border-radius: 999px;
  border: 1px solid var(--gothic-gold);
  font-size: 0.72rem;
  font-weight: 500;
  line-height: 1.5;
  white-space: nowrap;
}
.card-sheet__action-head :deep(.use-icon) {
  vertical-align: -0.2em;
  margin-right: 1px;
}
.card-sheet__action-desc {
  font-size: 0.8rem;
  font-weight: 500;
  line-height: 1.3;
  color: var(--gothic-gold);
  text-align: left;
  word-break: keep-all;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.card-sheet__close {
  border: 1px solid var(--gothic-brass);
  background: var(--gothic-btn-bg);
}

/* Phone: stacked, the card on top and the buttons at the foot of the screen. */
@media (max-width: 1100px) {
  .card-sheet {
    align-items: stretch;
  }
  .card-sheet__body {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto minmax(0, 1fr) auto;
    grid-template-areas: 'art' 'text' 'actions';
    gap: 14px;
    width: 100%;
    max-width: none;
    max-height: none;
    padding: 56px 22px 18px;
    box-sizing: border-box;
  }
  /* The whole width: the swipe reaches across the screen, the card centred in it. */
  .card-sheet__art {
    justify-self: stretch;
  }
  /* As large as the screen lets it: its width less the arrows' margins, and under half the
     height, the text and buttons below it. */
  .card-sheet__img {
    width: min(300px, calc(100vw - 44px - 92px), calc(44dvh * 0.705));
  }
  .card-sheet__art:not(.card-sheet__art--nav) .card-sheet__img {
    width: min(300px, calc(100vw - 44px), calc(44dvh * 0.705));
  }
  .card-sheet--sideways .card-sheet__img {
    width: min(360px, calc(100vw - 44px - 92px));
  }
  /* Stretched, not start: held to its row, so long text scrolls instead of running under the buttons. */
  .card-sheet__text {
    align-self: stretch;
  }
}
</style>
