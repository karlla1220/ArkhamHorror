import type { Game } from '@/arkham/types/Game'
import { toCardContents, type Card, type CardContents } from '@/arkham/types/Card'
import type { EntityRef } from './types'

export type CardPlace =
  | { zone: 'hand' | 'discard'; owner: string }
  | { zone: 'inPlay' }
  | { zone: 'other' } // a card out of play that is in no hand or discard pile (under another, set aside)

/** Where the card a choice points at is now, looked up by its id: a choice carries no more than that.
 *  Null for what is not a card to draw (an investigator, a token, a deck). */
export function cardPlace(game: Game, ref: EntityRef): CardPlace | null {
  switch (ref.kind) {
    case 'investigator':
    case 'concealed':
    case 'chaosToken':
    case 'tarot':
    case 'scenario':
    case 'unknown':
      return null
    case 'enemy':
    case 'location':
    case 'asset':
    case 'event':
    case 'skill':
    case 'treachery':
    case 'act':
    case 'agenda':
    case 'story':
    case 'scarletKey':
    case 'card': {
      // A card's own id first: an asset can be an entity while it still lies in a hand.
      const id = ref.cardId ?? ref.id
      const has = (cards: readonly (Card | CardContents)[] | undefined) => (cards ?? []).some((c) => toCardContents(c).id === id)
      for (const inv of [...Object.values(game.investigators ?? {}), ...Object.values(game.otherInvestigators ?? {})]) {
        if (has(inv.hand)) return { zone: 'hand', owner: inv.id }
        if (has(inv.discard)) return { zone: 'discard', owner: inv.id }
      }
      if (ref.kind !== 'card') return ref.inPlay ? { zone: 'inPlay' } : null
      return game.cards?.[id] ? { zone: 'other' } : null
    }
    default: {
      const unhandled: never = ref.kind
      return unhandled
    }
  }
}
