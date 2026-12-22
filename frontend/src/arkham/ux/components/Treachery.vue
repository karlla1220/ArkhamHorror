<script lang="ts" setup>
import { useCardView } from '@/arkham/composables/useCardView'
import { computed, ref, useTemplateRef } from 'vue';
import MissingCardBadge from '@/arkham/components/MissingCardBadge.vue';
import { CARD_FLIGHT_ATTR, useCardFlight } from '@/arkham/cardFlight'
import { useDebug } from '@/arkham/debug';
import { cardDropHandlers, treacheryTarget } from '@/arkham/debugCardDrop';
import { cardImage } from '@/arkham/cardImages';
import { formatContent, replaceArkhamDbText } from '@/arkham/helpers';
import { toCardContents } from '@/arkham/types/Card';
import type { Game } from '@/arkham/types/Game';
import * as ArkhamGame from '@/arkham/types/Game';
import type { AbilityLabel, AbilityMessage, Message } from '@/arkham/types/Message';
import TokenPool from '@/arkham/ux/components/TokenPool.vue';
import ModifierPip from '@/arkham/ux/components/ModifierPip.vue'
import { presentableModifiers, toWireModifiers, wireModifierRows } from '@/arkham/modifierDisplay'
import { useFinePointer } from '@/arkham/composables/useLayout'
import { useActionHub } from '@/arkham/composables/useActionHub'
import { isBoardSurface } from '@/arkham/interpreter/interpretGameChoices'
import Token from '@/arkham/ux/components/Token.vue';
import CardDebugWindow from '@/arkham/components/debug/CardDebugWindow.vue';
import * as Arkham from '@/arkham/types/Treachery';
import { useBoardHighlight } from '@/arkham/composables/useBoardHighlight';
import { useFitLine } from '@/arkham/composables/useFitLine';
import { lookupCardName } from '@/arkham/interpreter/choiceDisplay';
import { useDbCardStore } from '@/stores/dbCards';

export interface Props {
  game: Game
  treachery: Arkham.Treachery
  playerId: string
  attached?: boolean
  overlayDelay?: number
  isInHand?: boolean
  /* Can be dragged into the hidden-cards stack beside the play area. */
  tuckable?: boolean
}

const props = withDefaults(defineProps<Props>(), { attached: false })

// Where a revealed treachery lands when the revelation overlay hands it over.
const cardFlightStyle = useCardFlight(() => props.treachery.cardId)

const emits = defineEmits<{ choose: [value: number] }>()

function startDrag(event: DragEvent) {
  if (!props.tuckable || !event.dataTransfer) return
  event.dataTransfer.effectAllowed = 'copyMove'
  event.dataTransfer.setData(
    'text/plain',
    JSON.stringify({ tag: 'TreacheryTarget', contents: props.treachery.id }),
  )
}

const choose = (idx: number) => emits('choose', idx)

const debug = useDebug()
const finePointer = useFinePointer()

const image = computed(() => cardImage(props.treachery.cardCode))
const id = computed(() => props.treachery.id)
// Attached: a strip of its art with its name on it (the style below). A long name shrinks, then wraps.
const dbCards = useDbCardStore()
// (a few names carry an icon of the card text: "[tdc_rune_g]")
const name = computed(() => formatContent(replaceArkhamDbText(lookupCardName(dbCards, props.treachery.cardCode, ''))))
useFitLine(useTemplateRef<HTMLElement>('nameLine'), () => name.value, () => 5)
const debugging = ref(false)
const cardDrop = cardDropHandlers(props.game.id, () => treacheryTarget(props.treachery.id))
const choices = computed(() => ArkhamGame.choices(props.game, props.playerId))
const isExhausted = computed(() => props.treachery.exhausted)
/* The board's highlight store, as on an enemy: a drawn card's log row names its cardId,
 * the treachery in play its own id, so both are checked. */
const boardHighlight = useBoardHighlight()
const isPlayingThreat = computed(() => boardHighlight.isPlayingThreat(id.value, props.treachery.cardId))
const isHovered = computed(() => !isPlayingThreat.value && boardHighlight.isHighlighted(id.value, props.treachery.cardId))

function canInteract(c: Message): boolean {
  if (c.tag === "TargetLabel") {
    return c.target.contents === id.value || `c${id.value}` === c.target.contents || c.target.contents == props.treachery.cardId
  }

  return false
}

function isAbility(v: Message): v is AbilityLabel {
  if (v.tag !== 'AbilityLabel') {
    return false
  }

  const { source } = v.ability;

  if (source.sourceTag === 'ProxySource') {
    if ("contents" in source.source) {
      return source.source.contents === id.value
    }
  } else if (source.tag === 'TreacherySource') {
    return source.contents === id.value
  }

  return false
}

const abilities = computed(() => {
  return choices
    .value
    .reduce<AbilityMessage[]>((acc, v, i) => {
      if (isAbility(v)) {
        return [...acc, { contents: v, displayAsAction: false, index: i }];
      }

      return acc;
    }, []);
})

const cardAction = computed(() => choices.value.findIndex(canInteract))
// Its own abilities light it too, as an enemy's or an asset's do (in hand or on the board).
const canHighlight = computed(() => cardAction.value !== -1 || abilities.value.length > 0)

// A finger has no hover overlay to read a card by: a tap that answers nothing opens its card
// view (its text and this seat's choices on it), as a place's tap does (Location.vue).
const { hub, choicesForEntity, openEntityPicker } = useActionHub(() => props.game, () => props.playerId)
// The board's one card view (CardViewHost) shows this card when asked.
const cardView = useCardView()
const openView = () => cardView.open({ entityId: id.value, code: props.treachery.cardCode })

function handleCardClick() {
  /* In hand, as a hand card is pressed (HandCard.vue): a finger gets its card view, a mouse
   * the action list beside it when it has an ability. A question that asks for this card
   * itself is answered with one press. */
  if (props.isInHand) {
    const board = isBoardSurface(hub.value.surface)
    if (!finePointer.value && (board || cardAction.value === -1)) openView()
    else if (finePointer.value && abilities.value.length > 0 && (board || cardAction.value === -1)) openEntityPicker(id.value)
    else if (cardAction.value !== -1) emits('choose', cardAction.value)
    return
  }
  if (cardAction.value !== -1) {
    emits('choose', cardAction.value)
    return
  }
  /* Its abilities are rows of the board's action list beside it on a mouse, as a place's or
   * an enemy's are; a finger gets its card view, which lists them too. */
  if (abilities.value.length > 0 && finePointer.value && isBoardSurface(hub.value.surface)) openEntityPicker(id.value)
  else if (abilities.value.length > 0 || !finePointer.value) openView()
}

/* A card whose identity has been retargeted is really something else underneath
 * -- Unleashed Chaos (Proliferation) becomes an exact copy of the card drawn
 * after it, keeping its own CardId and its real code in `originalCardCode`.
 * Without this the two copies are indistinguishable on the board. */
const impersonating = computed(() => {
  const card = props.game.cards?.[props.treachery.cardId]
  const original = card && toCardContents(card).originalCardCode
  return original && original !== props.treachery.cardCode ? original : null
})

/* Filtered rather than mapped straight off the id list: the ids and the entity
 * map arrive in the same payload, but a treachery that left play between them
 * would otherwise render as `undefined`. */
const attachedTreacheries = computed(() =>
  (props.treachery.treacheries ?? [])
    .map((tid) => props.game.treacheries[tid])
    .filter((t) => !!t),
)

/* Every modifier on this treachery, for the corner pip, and the same list in the
 * compact form the global magnifier reads off `data-modifiers`. */
const modifierWire = computed(() =>
  toWireModifiers(presentableModifiers(props.treachery.modifiers), props.game)
)
const modifierDisplayRows = computed(() => wireModifierRows(modifierWire.value))
const wireModifiers = computed(() =>
  modifierWire.value.length ? JSON.stringify(modifierWire.value) : undefined
)

</script>
<template>
  <div
    class="treachery"
    :class="{ attached, exhausted: isExhausted }"
    :[CARD_FLIGHT_ATTR]="treachery.cardId"
    :style="cardFlightStyle"
    v-bind="cardDrop"
  >
    <MissingCardBadge :card-code="treachery.cardCode" />
    <img
      v-if="impersonating"
      class="impersonating-badge"
      :src="cardImage(impersonating)"
      :title="$t('treachery.copyOf')"
      aria-hidden="true"
    />
    <!-- .self: a press on the margin round an attached strip, which a finger gets (the style below) -->
    <div class="treachery-face" @click.self="handleCardClick">
      <ModifierPip :rows="modifierDisplayRows" />
      <img
        :src="image"
        class="card"
        :data-modifiers="wireModifiers"
        :data-id="id"
        :class="{ 'treachery--can-interact': canHighlight, attached, 'treachery-strip': attached, 'in-hand': isInHand, 'treachery--highlighted': isHovered, 'treachery--playing-threat': isPlayingThreat, 'playback-anchor': boardHighlight.isPlayingPrimary(id, treachery.cardId) }"
        :draggable="tuckable || undefined"
        @dragstart="startDrag"
        @click="handleCardClick"
        :data-delay="overlayDelay"
      />
      <span v-if="attached" class="treachery-name"><span ref="nameLine" v-html="name" /></span>
      <div class="pool">
        <TokenPool
          :tokens="treachery.tokens"
          :target="{ tag: 'TreacheryTarget', contents: treachery.id }"
        />
        <Token v-for="(sealedToken, index) in treachery.sealedChaosTokens" :key="index" :token="sealedToken" :playerId="playerId" :game="game" @choose="choose" />
      </div>
    </div>

    <!-- A treachery attached to this one, drawn as a strip under the host card
         the way an enemy's attachments are. Recursive by implicit self-reference. -->
    <Treachery
      v-for="attached in attachedTreacheries"
      :key="attached.id"
      :treachery="attached"
      :game="game"
      :playerId="playerId"
      :attached="true"
      @choose="$emit('choose', $event)"
    />

    <template v-if="debug.active">
      <button @click="debug.send(game.id, {tag: 'Discard', contents: [null, { tag: 'GameSource' }, { tag: 'TreacheryTarget', contents: id}]})">{{ $t('treachery.discard') }}</button>
      <button class="debug-open" @click="debugging = true">{{ $t('enemy.debug') }}</button>
    </template>
    <CardDebugWindow
      v-if="debugging"
      :game="game"
      :title="$t('debug.card.treacheryTitle')"
      :image="image"
      :sealedTokens="treachery.sealedChaosTokens"
      :target="{ tag: 'TreacheryTarget', contents: id }"
      @close="debugging = false"
    />
  </div>
</template>


<style scoped>
.card {
  width: var(--card-width);
  max-width: var(--card-width);
  border-radius: 5px;
}

/* A treachery is the scenario acting on you, so its usable ring is --threat, not --select. */
.treachery--can-interact {
  border: var(--ring) solid var(--threat);
  box-shadow: var(--threat-glow);
  cursor:pointer;
}

/* An encounter card in hand: the scenario's card, so its usable mark is the threat colour,
   not the gold of the investigator's own cards. */
.treachery--can-interact.in-hand {
  border-color: var(--threat);
  box-shadow: var(--threat-glow);
}

.card.treachery--playing-threat {
  box-shadow: var(--threat-glow-strong), var(--card-shadow);
}

.card.treachery--highlighted {
  box-shadow: var(--hovered-glow), var(--card-shadow);
}

.treachery {
  display: flex;
  flex-direction: column;
  position: relative;
  width: fit-content;
}

.treachery-face {
  position: relative;
}

.treachery-face > .card {
  display: block;
}

/* Attached to a place, an enemy or an asset: a strip as wide as what it is on (it takes that width,
   never gives it one), its art with its name over the foot, one height wherever it hangs. The discs
   on its host's bottom corners stay over the strip's top corners, so the name keeps to the foot. */
.treachery.attached {
  align-self: stretch;
  width: auto;
  contain: inline-size;
}

.treachery-face > .treachery-strip {
  width: 100%;
  min-width: 0;
  max-width: none;
  height: var(--attachment-strip-height);
  object-fit: cover;
  object-position: 50% 17%;
  border-radius: 0 0 4px 4px;
}

/* On a phone the map is drawn at about half size: a finger's press lands a little round the strip too,
   beside and below it (above it is its host). */
@media (pointer: coarse) {
  .attached > .treachery-face::before {
    content: '';
    position: absolute;
    inset: 0 -8px -8px;
  }
}

.treachery-name {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  padding: 0 4px 3px;
  overflow: hidden;
  border-radius: 0 0 4px 4px;
  background: linear-gradient(transparent 45%, rgba(8, 6, 5, 0.9) 74%);
  box-shadow: inset 0 0 0 1px var(--gothic-brass);
  color: #f3e6c6;
  /* the size a location's name has on its tile (SceneLocationTile, 5.6% of its width) */
  font: 700 7px / 1.1 'GyeonggiBatang', var(--gothic-serif);
  text-align: center;
  text-shadow: 0 0 2px #000, 0 1px 1px #000;
  pointer-events: none;
}

.pool {
  position: absolute;
  top: 10%;
  align-items: center;
  display: flex;
  align-self: flex-start;
  align-items: flex-end;
  flex-wrap: wrap;
  :deep(.token-container) {
    width: unset;
  }
  :deep(img) {
    width: var(--card-token-width);
    height: auto;
  }


  pointer-events: none;
}

/* Its tokens on the strip's art, clear of its name and of the host's left disc. */
.attached > .treachery-face > .pool {
  top: 1px;
  left: 24%;
  --card-token-width: 16px;
}

/* The real card, shown small in the corner of the copy it is impersonating, so
   two identical-looking cards on the board can be told apart. */
.impersonating-badge {
  position: absolute;
  top: 2px;
  right: 2px;
  width: calc(var(--card-width) * 0.28);
  border-radius: 3px;
  box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.5);
  pointer-events: none;
  z-index: 2;
}

/* A strip has no room to turn: grey, as an exhausted enemy's scene card. */
.treachery.attached.exhausted > .treachery-face > .card {
  filter: grayscale(1) brightness(0.85);
}

.exhausted:not(.attached) {
  :deep(img) {
    transition: transform 0.2s linear;
    transform: rotate(90deg) translateX(-10px);
  }
}
</style>
