import { computed, ref, type Ref } from 'vue'
import { cardDropInFlight } from '@/arkham/debugCardDrop'
import * as DebugMove from '@/arkham/debugCardMove'
import * as DebugInPlay from '@/arkham/debugInPlay'
import { useDebug } from '@/arkham/debug'
import type { CardContents } from '@/arkham/types/Card'
import type { Game } from '@/arkham/types/Game'
import type { Message } from '@/arkham/types/Message'
import { useCardStore } from '@/stores/cards'

/* The encounter piles the scenario keeps beside its encounter deck: the regular discard
 * (`scenario.discard`) and, in scenarios with a second encounter deck, that deck's own discard
 * (`scenario.encounterDecks[key][1]`, e.g. the spectral deck of The Wages of Sin). One place for
 * both so the hand's deck dock and the mobile drawer read them the same way. */
export const SPECTRAL_DECK_KEY = 'SpectralEncounterDeck'

export function encounterDiscardCards(game: Game, key?: string): CardContents[] {
  const scenario = game.scenario
  if (!scenario) return []
  if (!key) return scenario.discard
  return scenario.encounterDecks?.[key]?.[1] ?? []
}

/* A question that picks a card lying in this discard: a card target by id, or an enemy whose
 * card is there (an enemy returned from the discard is asked about as the enemy). */
export function isDiscardChoice(game: Game, pile: CardContents[], c: Message): boolean {
  if (c.tag !== 'TargetLabel') return false
  if (c.target.tag === 'EnemyTarget') {
    const enemy = game.enemies[c.target.contents as string]
    if (!enemy) return false
    return pile.some((card) => card.id === enemy.cardId)
  }
  if (c.target.tag !== 'CardIdTarget') return false
  return pile.some((card) => card.id === c.target.contents)
}

/* The regular encounter discard as a debug drop target: a card dragged onto it is moved to the
 * discard (`DebugCardDiscard`). Seal drags and in-play drags are refused outright, since this
 * zone only moves cards and the engine picks the pile for an in-play discard itself. */
export function useEncounterDiscardDrop(game: Ref<Game>) {
  const debug = useDebug()
  const cardStore = useCardStore()
  const draggedOver = ref(false)
  // null while nothing is in flight, false when the dragged card has the wrong back.
  const accepts = computed(() => DebugMove.draggedCardAccepted(game.value, cardStore.cards, 'encounterDiscard'))

  function onDragOver(event: DragEvent) {
    if (!debug.active) return
    if (cardDropInFlight() || DebugInPlay.draggedInPlay.value) {
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'none'
      return
    }
    event.preventDefault()
    draggedOver.value = true
    if (event.dataTransfer) event.dataTransfer.dropEffect = accepts.value === false ? 'none' : 'copy'
  }

  function onDragLeave(event: DragEvent) {
    const target = event.currentTarget
    const related = event.relatedTarget
    if (target instanceof Node && related instanceof Node && target.contains(related)) return
    draggedOver.value = false
  }

  function onDrop(event: DragEvent) {
    event.preventDefault()
    draggedOver.value = false
    if (!debug.active || !event.dataTransfer) return
    const data = event.dataTransfer.getData('text/plain')
    if (!data) return
    const json = JSON.parse(data)
    if (json.tag !== 'CardTarget') return
    const card = DebugMove.resolveCard(game.value, json.contents)
    if (!card) return
    if (!DebugMove.canMoveCardTo(DebugMove.cardDefFor(cardStore.cards, card), 'encounterDiscard')) return
    DebugMove.debugMoveCard(game.value.id, json.contents, DebugMove.discarded)
  }

  const dropClasses = computed(() => ({
    'discard--drop-target': draggedOver.value && accepts.value === true,
    'discard--drop-refused': draggedOver.value && accepts.value === false,
  }))

  return { draggedOver, accepts, dropClasses, onDragOver, onDragLeave, onDrop }
}
