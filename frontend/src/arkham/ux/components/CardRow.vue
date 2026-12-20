<script lang="ts" setup>
import type { Game } from '@/arkham/types/Game';
import type { Card as ArkhamCard, CardContents } from '@/arkham/types/Card';
import type { Source } from '@/arkham/types/Source';
import * as CardT from '@/arkham/types/Card';
import Card from '@/arkham/ux/components/Card.vue';
import FocusStage from '@/arkham/ux/components/FocusStage.vue';
import CardSheet from '@/arkham/ux/components/CardSheet.vue';
import { useActionHub } from '@/arkham/composables/useActionHub';
import { useCardPages } from '@/arkham/composables/useCardPages';
import { useFinePointer } from '@/arkham/composables/useLayout';
import { useDebug } from '@/arkham/debug'
import * as DebugMove from '@/arkham/debugCardMove';
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import * as ArkhamGame from '@/arkham/types/Game';

const debug = useDebug()
const { t } = useI18n()

const props = withDefaults(defineProps<{
  game: Game
  cards: (ArkhamCard | CardContents)[]
  playerId: string
  isDiscards?: boolean
  title: string
  revealed?: boolean
  readOnly?: boolean
  /** A card pinned at the head of the list, interactive even when the rest is read-only: the
   *  deck's revealed top card, whose order the sorted list would hide. */
  pinned?: ArkhamCard | CardContents | null
  pinnedLabel?: string
}>(), { isDiscards: false, revealed: false, readOnly: false, pinned: null, pinnedLabel: '' })

const choices = computed(() => ArkhamGame.choices(props.game, props.playerId))
function sourceMatchesCard(source: Source, cardId: string): boolean {
  switch (source.sourceTag) {
    case 'ProxySource':
      return sourceMatchesCard(source.source, cardId) || sourceMatchesCard(source.originalSource, cardId)
    case 'IndexedSource':
      return source.contents ? sourceMatchesCard(source.contents[1], cardId) : false
    case 'AbilitySource':
      return sourceMatchesCard(source.contents[0], cardId)
    case 'UseAbilitySource':
      return sourceMatchesCard(source.contents[1], cardId)
    case 'PaymentSource':
      return sourceMatchesCard(source.contents, cardId)
    case 'BothSource':
      return sourceMatchesCard(source.contents[0], cardId) || sourceMatchesCard(source.contents[1], cardId)
    case 'OtherSource':
      return source.contents === cardId || (source.tag === 'AssetSource' && props.game.assets[source.contents ?? '']?.cardId === cardId)
    default:
      return false
  }
}

function isCardInChoices(card: ArkhamCard | CardContents): boolean {
  const cardId = CardT.toCardContents(card).id
  return choices.value.some(choice => {
    if (choice.tag === 'TargetLabel') return cardId === choice.target.contents
    if (choice.tag === 'AbilityLabel') return sourceMatchesCard(choice.ability.source, cardId)
    return false
  })
}

const emit = defineEmits<{
  choose: [value: number]
  close: []
}>()

// A click chooses a card; a tap opens its view (AGENTS.md, Screen rules: one press), paged through
// the others the question lets be chosen. A card that answers nothing (Card emits -1) opens alone,
// to read, for a finger only: a mouse reads it by hovering. Never one face down here.
const finePointer = useFinePointer()
const { hub } = useActionHub(() => props.game, () => props.playerId)
const viewing = ref<CardContents | null>(null)
const canRead = (card: ArkhamCard | CardContents) => props.revealed || card === props.pinned || !CardT.cardFacedown(card)
const choosable = computed(() =>
  (props.pinned ? [props.pinned, ...props.cards] : props.cards).flatMap((card) => {
    const { id, cardCode } = CardT.toCardContents(card)
    const choice = hub.value.allChoices.find((c) => !c.ability && (c.targetRef?.cardId === id || c.targetRef?.id === id))
    return choice && canRead(card) ? [{ code: cardCode, choice }] : []
  }))
const cardPages = useCardPages(() => choosable.value, (p) => p.code, (p) => emit('choose', p.choice.index))
function onChoose(card: ArkhamCard | CardContents, idx: number) {
  if (idx === -1) {
    if (!finePointer.value && canRead(card)) viewing.value = CardT.toCardContents(card)
    return
  }
  const at = choosable.value.findIndex((p) => p.choice.index === idx)
  if (at === -1) emit('choose', idx)
  else cardPages.press(at)
}

function startDrag(event: DragEvent, card: (CardContents | CardT.Card)) {
  if (!debug.active) {
    event.preventDefault()
    return
  }
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'copy'
    const cardId = CardT.toCardContents(card).id
    event.dataTransfer.setData('text/plain', JSON.stringify({ "tag": "CardTarget", "contents": cardId }))
    DebugMove.beginCardDrag(cardId)
  }
}
</script>

<template>
  <!-- A pile to look through (a deck, a discard, the cards under something): the 전체 선택 화면,
       its cards as a grid; it closes with 닫기 or a press beside the panel. A caller may put
       what the pile offers beside 닫기 (#actions: the deck's draw). -->
  <FocusStage
    variant="full"
    class="card-row"
    :label="title"
    :title="title"
    :eyebrow="t('cardRow.count', { count: cards.length })"
    :z="960"
    @click.self="emit('close')"
  >
    <div class="card-row-container">
      <div v-if="pinned" class="card-row-pinned">
        <span class="card-row-pinned__label">{{ pinnedLabel }}</span>
        <div class="card-row-card">
          <Card :game="game" :card="pinned" :playerId="playerId" :revealed="true" @choose="onChoose(pinned, $event)" />
        </div>
      </div>
      <div class="card-row-cards">
        <div v-for="card in cards" :key="CardT.toCardContents(card).id" class="card-row-card" :class="{ discard: isDiscards && !isCardInChoices(card)}">
          <Card
            :draggable="debug.active && !readOnly"
            @dragstart="startDrag($event, card)"
            :game="game" :card="card" :playerId="playerId" :revealed="revealed" :allowInteractions="!readOnly" :allowAbilityButtons="!readOnly" @choose="onChoose(card, $event)" />
        </div>
      </div>
    </div>
    <template #actions>
      <slot name="actions" />
      <button type="button" class="card-row-close" @click="emit('close')">{{ $t('close') }}</button>
    </template>
  </FocusStage>
  <CardSheet v-if="viewing" :game="game" :code="viewing.cardCode" @close="viewing = null" />
  <CardSheet
    v-if="cardPages.sheet.value && cardPages.current.value"
    :game="game"
    :code="cardPages.sheet.value.code"
    :choices="[cardPages.current.value.choice]"
    :pos="cardPages.sheet.value.pos"
    :prev-code="cardPages.sheet.value.prevCode"
    :next-code="cardPages.sheet.value.nextCode"
    @prev="cardPages.page(-1)"
    @next="cardPages.page(1)"
    @choose="emit('choose', $event)"
    @close="cardPages.close()"
  />
</template>

<style scoped>
/* The pinned card stands alone above the grid, at a grid card's width, its label over it. */
.card-row-pinned {
  display: grid;
  grid-template-columns: minmax(104px, 160px);
  gap: 4px;
  margin-bottom: 14px;
}
.card-row-pinned__label {
  color: var(--gothic-brass-strong);
  font-weight: 700;
  font-size: 14px;
}

/* The cards as cards (AGENTS.md, Screen rules), as many to a row as fit. */
.card-row-cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(104px, 1fr));
  gap: 10px;
}

.card-row-card {
  position: relative;
  --card-width: 100%;
}

.card-row-card :deep(.card) {
  width: 100%;
  border-radius: 6px;
}

.discard {
  filter: grayscale(0.85);
}

.card-row-close {
  min-width: 120px;
  min-height: 44px;
  padding: 0 18px;
  border: 1px solid var(--fs-panel-rule, rgba(201, 164, 92, 0.4));
  border-radius: 8px;
  background: rgba(10, 12, 18, 0.72);
  color: var(--gothic-gold-bright);
  font-weight: 700;
  cursor: pointer;
}
.card-row-close:hover {
  border-color: var(--usable);
}
</style>
