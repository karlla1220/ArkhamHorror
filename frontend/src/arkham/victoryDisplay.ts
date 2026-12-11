import { type Card, type EncounterCard, type PlayerCard, toCardContents } from '@/arkham/types/Card'
import type { Game } from '@/arkham/types/Game'
import type { Message } from '@/arkham/types/Message'
import { MessageType } from '@/arkham/types/Message'

/* Unfinished Business enters the victory display on its back; the backend keeps the card's
 * front code, so show it flipped there. */
const unfinishedBusinessCodes = new Set(['c05178b', 'c05178d', 'c05178f', 'c05178h', 'c05178j', 'c05178l', 'c54038b', 'c54039b'])

function regularVictoryCard(card: EncounterCard | PlayerCard): EncounterCard | PlayerCard {
  const contents = toCardContents(card)
  if (!unfinishedBusinessCodes.has(contents.cardCode)) return card
  return { ...card, contents: { ...contents, isFlipped: true } }
}

export function victoryDisplayCard(card: Card): Card {
  if (card.tag === 'VengeanceCard') return { ...card, contents: regularVictoryCard(card.contents) }
  return regularVictoryCard(card)
}

/* A question that names a card in the victory display: a card target, or a card pile listing one. */
export function victoryDisplayHasChoice(cards: readonly Card[], choices: readonly Message[]): boolean {
  if (cards.length === 0) return false
  const ids = new Set(cards.map((c) => toCardContents(c).id))
  return choices.some((c) => {
    if (c.tag === MessageType.TARGET_LABEL && typeof c.target.contents === 'string') return ids.has(c.target.contents)
    if (c.tag === MessageType.CARD_PILE) return c.pile.some((entry) => ids.has(entry.cardId))
    return false
  })
}

export function enemiesInVictoryDisplay(game: Game) {
  return Object.values(game.enemies).filter(
    (e) => e.placement.tag === 'OutOfPlay' && e.placement.contents === 'VictoryDisplayZone',
  )
}
