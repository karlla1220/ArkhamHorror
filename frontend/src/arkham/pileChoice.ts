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
  return ownsChoices(choices, (c) => isDiscardChoice(game, investigator, c))
}

/** Every choice that does something (a skip aside) is about one place, and there is one. */
function ownsChoices(choices: readonly Message[], isAbout: (c: Message) => boolean): boolean {
  const actionable = choices.filter((c) => c.tag !== MessageType.SKIP_TRIGGERS_BUTTON)
  return actionable.length > 0 && actionable.every(isAbout)
}

/** The investigator's deck shows its top card (Norman Withers, Montmartre 209): only then is that
 *  card on screen, pinned at the head of the deck list (Draw.vue). */
export function deckTopRevealed(investigator: Investigator): boolean {
  return (investigator.modifiers ?? []).some((m) => m.type.tag === 'OtherModifier' && m.type.contents === 'TopCardOfDeckIsRevealed')
}

/** A choice about the revealed top card of this investigator's deck: playing it, or an ability it
 *  has there. */
export function isDeckTopChoice(investigator: Investigator, c: Message): boolean {
  const top = deckTopRevealed(investigator) ? investigator.deck[0] : undefined
  if (!top) return false
  if (c.tag === MessageType.TARGET_LABEL) return c.target.contents === top.id
  if (c.tag === MessageType.ABILITY_LABEL) {
    const source = c.ability.source
    if (source.sourceTag === 'ProxySource') return 'contents' in source.source && source.source.contents === top.id
    return 'contents' in source && source.contents === top.id
  }
  return false
}

/** The deck's revealed top card owns the question, as a discard pile can (discardOwnsChoices). */
export function deckTopOwnsChoices(investigator: Investigator, choices: readonly Message[]): boolean {
  return ownsChoices(choices, (c) => isDeckTopChoice(investigator, c))
}
