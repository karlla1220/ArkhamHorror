import type { Game } from '@/arkham/types/Game'
import type { Investigator } from '@/arkham/types/Investigator'
import { MessageType, type Message } from '@/arkham/types/Message'

/** A choice about a card lying in this investigator's discard pile: picking it, or an ability it
 *  has there (Moonstone's reaction after it is discarded from the hand). */
export function isDiscardChoice(game: Game, investigator: Investigator, c: Message): boolean {
  if (c.tag === MessageType.TARGET_LABEL) {
    if (c.target.tag !== 'CardIdTarget') return false
    return investigator.discard.some((card) => card.id === c.target.contents)
  }
  if (c.tag === MessageType.ABILITY_LABEL) {
    const sourceId = c.ability.source.sourceTag === 'OtherSource' ? c.ability.source.contents : undefined
    if (!sourceId) return false
    if (investigator.discard.some((card) => card.id === sourceId)) return true
    const asset = game.assets[sourceId]
    return !!asset && investigator.discard.some((card) => asset.cardId == card.id)
  }
  return false
}

/** The pile owns the question: every choice that does something is about a card in it, a skip
 *  aside. Its list opens by itself and carries that skip (Draw.vue); the reaction dock, which
 *  would mirror the same rows, steps aside (PhaseAndReactionDock.vue). */
export function discardOwnsChoices(game: Game, investigator: Investigator, choices: readonly Message[]): boolean {
  const actionable = choices.filter((c) => c.tag !== MessageType.SKIP_TRIGGERS_BUTTON)
  return actionable.length > 0 && actionable.every((c) => isDiscardChoice(game, investigator, c))
}
