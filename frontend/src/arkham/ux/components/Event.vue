<script lang="ts" setup>
import { useCardView, useOpenChoices } from '@/arkham/composables/useCardView'
import { computed, ComputedRef, ref } from 'vue';
import { useFinePointer } from '@/arkham/composables/useLayout'
import { useActionHub } from '@/arkham/composables/useActionHub'
import { useDebug } from '@/arkham/debug';
import * as DebugInPlay from '@/arkham/debugInPlay';
import CardDebugWindow from '@/arkham/components/debug/CardDebugWindow.vue';
import MissingCardBadge from '@/arkham/components/MissingCardBadge.vue';
import { Game } from '@/arkham/types/Game';
import { Card } from '@/arkham/types/Card';
import * as ArkhamGame from '@/arkham/types/Game';
import { AbilityLabel, AbilityMessage, Message, MessageType } from '@/arkham/types/Message';
import { cardImage } from '@/arkham/cardImages';
import AttachmentName from '@/arkham/ux/components/AttachmentName.vue';
import TokenPool from '@/arkham/ux/components/TokenPool.vue';
import Token from '@/arkham/ux/components/Token.vue';
import * as Arkham from '@/arkham/types/Event';

export interface Props {
  game: Game
  event: Arkham.Event
  playerId: string
  attached?: boolean
}

const props = withDefaults(defineProps<Props>(), { attached: false })

const emits = defineEmits<{
  choose: [value: number]
  showCards: [e: Event, cards: ComputedRef<Card[]>, title: string, isDiscards: boolean]
}>()

const id = computed(() => props.event.id)
const debug = useDebug()
const debugging = ref(false)
const hasPool = computed(() => {
  const { sealedChaosTokens, tokens } = props.event
  return sealedChaosTokens.length > 0 || Object.values(tokens).some((amount) => (amount ?? 0) > 0)
})

const cardCode = computed(() => props.event.cardCode)
// A finger has no hover overlay to read a card by: a tap that answers nothing opens its card
// view (its text and this seat's choices on it), as a place's tap does (Location.vue).
const finePointer = useFinePointer()
const { choicesForEntity } = useActionHub(() => props.game, () => props.playerId)
// The board's one card view (CardViewHost) shows this card when asked.
const cardView = useCardView()
const openView = () => cardView.open({ entityId: id.value, code: cardCode.value })
// Its abilities are rows of its choices (useOpenChoices), not buttons under it.
const openChoices = useOpenChoices(() => props.game, () => props.playerId)
function onCardClick() {
  if (openChoices(id.value, cardCode.value, abilities.value.length > 0, cardAction.value)) return
  if (cardAction.value === -1 && !finePointer.value) openView()
  else emits('choose', cardAction.value)
}
const image = computed(() => {
  const mutated = props.event.mutated ? `_${props.event.mutated}` : ''
  return cardImage(cardCode.value, mutated)
})
const choices = computed(() => ArkhamGame.choices(props.game, props.playerId))

function canInteract(c: Message): boolean {
  if (c.tag === MessageType.TARGET_LABEL) {
    return c.target.contents === id.value || c.target.contents === props.event.cardId
  }
  return false
}

const cardAction = computed(() => choices.value.findIndex(canInteract))

const exhausted = computed(() => props.event.exhausted)

function isAbility(v: Message): v is AbilityLabel {
  if (v.tag !== MessageType.ABILITY_LABEL) {
    return false
  }

  const { source } = v.ability;

  if (source.sourceTag === 'ProxySource') {
    if("contents" in source.source) {
      return source.source.contents === id.value
    }
  }

  if (source.tag === 'EventSource') {
    return source.contents === id.value
  }

  if (source.tag === 'CardIdSource') {
    return source.contents === props.event.cardId
  }

  return false
}

const abilities = computed(() => {
  return choices.value
    .reduce<AbilityMessage[]>((acc, v, i) => {
      if (isAbility(v)) {
        return [...acc, { contents: v, displayAsAction: false, index: i }];
      }

      return acc;
    }, []);
})

const target = computed(() => DebugInPlay.eventTarget(id.value))

/* Whose hand the debug button returns it to: the investigator whose play area it
 * sits in, falling back to the one the debugging player controls. A drag says
 * where it is going by where it is dropped, so it does not go through this. */
const returnToHandInvestigator = computed(() => {
  const { placement } = props.event
  if (placement.tag === 'InPlayArea') return placement.contents
  return Object.values(props.game.investigators).find((i) => i.playerId === props.playerId)?.id
})

function returnToHand() {
  const iid = returnToHandInvestigator.value
  if (iid) debug.send(props.game.id, DebugInPlay.returnToHandMessage(iid, target.value))
}

function startDrag(event: DragEvent) {
  if (!debug.active) {
    event.preventDefault()
    return
  }
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'copyMove'
    event.dataTransfer.setData('text/plain', JSON.stringify(target.value))
    DebugInPlay.beginInPlayDrag(target.value)
  }
}

const cardsUnderneath = computed(() => props.event.cardsUnderneath)
const cardsUnderneathLabel = computed(() => `Underneath (${cardsUnderneath.value.length})`)

const showCardsUnderneath = (e: Event) => emits('showCards', e, cardsUnderneath, "Cards Underneath", false)

const choose = (index: number) => emits('choose', index)
</script>

<template>
  <!-- .self: a press on the margin round an attached strip, which a finger gets (AttachmentName.vue) -->
  <div class="event" :class="{ attachment: attached, 'attachment-face': attached }" @click.self="attached && onCardClick()">
    <MissingCardBadge :card-code="cardCode" />
    <img
      :src="image"
      :data-id="event.id"
      :class="{ 'event--can-interact': cardAction !== -1, exhausted, 'attachment-strip': attached }"
      class="card event"
      :draggable="debug.active"
      @dragstart="startDrag"
      @click="onCardClick"
      :data-customizations="JSON.stringify(event.customizations)"
    />
    <AttachmentName v-if="attached" :card-code="cardCode" />
    <div v-if="hasPool" class="pool" :class="{ 'attachment-pool': attached }">
      <TokenPool :tokens="event.tokens" :target="{ tag: 'EventTarget', contents: event.id }" />
      <Token
        v-for="(sealedToken, index) in event.sealedChaosTokens"
        :key="index"
        :token="sealedToken"
        :playerId="playerId"
        :game="game"
        @choose="choose"
      />
    </div>

    <button v-if="cardsUnderneath.length > 0" class="view-discard-button" @click="showCardsUnderneath">{{cardsUnderneathLabel}}</button>
    <template v-if="debug.active">
      <button class="debug-open" @click="debugging = true">{{ $t('enemy.debug') }}</button>
    </template>
    <CardDebugWindow
      v-if="debugging"
      :game="game"
      :title="$t('debug.card.eventTitle')"
      :image="image"
      :sealedTokens="event.sealedChaosTokens"
      :target="target"
      @close="debugging = false"
    >
      <div class="debug-actions">
        <button type="button" :disabled="!returnToHandInvestigator" @click="returnToHand">
          {{ $t('debug.common.returnToHand') }}
        </button>
      </div>
    </CardDebugWindow>
  </div>
</template>

<style scoped>
.card {
  width: var(--card-width);
  max-width: var(--card-width);
  border-radius: 5px;
}

.event {
  display: flex;
  flex-direction: column;
  position: relative;
}

.event--can-interact {
  border: var(--ring) solid var(--select);
  box-shadow: var(--select-glow);
  cursor:pointer;
}

.button{
  margin-top: 2px;
  border: 0;
  color: #fff;
  border-radius: 4px;
  border: 1px solid var(--select);
}

:deep(.token) {
  width: 40px;
}

.pool {
  position: absolute;
  top: 50%;
  align-items: center;
  display: flex;
  align-self: flex-start;
  align-items: flex-end;
  :deep(.token-container) {
    width: unset;
  }
  :deep(img) {
    width: var(--card-token-width);
    height: auto;
  }
  z-index: var(--z-index-1);
  pointer-events: none;
}

.exhausted {
  transition: transform 0.2s linear;
  transform: rotate(90deg);
  padding: 0 30px;
}
</style>
