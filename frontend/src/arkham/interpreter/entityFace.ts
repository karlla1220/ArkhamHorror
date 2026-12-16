import { cardArt, resolvedSideArt } from '@/arkham/cardImages'
import { toCardContents, type Card } from '@/arkham/types/Card'
import type { Game } from '@/arkham/types/Game'
import { usesHardExpertReference } from '@/arkham/types/Scenario'
import { actIsBack, agendaIsBack } from './agendaActAdvance'
import type { EntityKind } from './types'

export type Face = 'front' | 'back'

/* Which face of a card the backend's state shows: the one rule its name, text and art follow
 * (EntityRef.face; resolveEntityDisplayName, resolveEntityArtId, formatChoiceDescriptionHtml).
 * An ability, effect or source names its card, never a face -- c03047b is one of The Stranger's
 * three printings, not its side b -- so the face is read from where the card is in the state:
 *
 *   location                         revealed? front : back
 *   act / agenda in play             its sequence's side (actIsBack / agendaIsBack)
 *   act / agenda in a completed stack  back: it acts from the side it was resolved on
 *   enemy / asset / story            flipped? back : front
 *   scenario reference               hard/expert side? back : front
 *   anything else                    front
 *
 * Which ability is meant (a forced one, an action) never picks the face: it picks a paragraph
 * of the face this gives (forcedParagraphsHtml). */
export function entityFace(game: Game, kind: EntityKind, id: string, cardCode: string | null): Face {
  const back = (b: boolean | undefined): Face => (b ? 'back' : 'front')
  switch (kind) {
    case 'location':
      return back(game.locations?.[id]?.revealed === false)
    case 'act': {
      const act = game.acts?.[id]
      return back(act ? actIsBack(act) : inCompletedStack(game, (c) => c.cardCode === cardCode))
    }
    case 'agenda': {
      const agenda = game.agendas?.[id]
      return back(agenda ? agendaIsBack(agenda) : inCompletedStack(game, (c) => c.cardCode === cardCode))
    }
    case 'enemy':
      return back(game.enemies?.[id]?.flipped)
    case 'asset':
      return back(game.assets?.[id]?.flipped)
    case 'story':
      return back(game.stories?.[id]?.flipped)
    case 'scenario':
      return back(Boolean(game.scenario && cardCode === game.scenario.id && usesHardExpertReference(game.scenario)))
    case 'investigator':
    case 'event':
    case 'skill':
    case 'treachery':
    case 'scarletKey':
    case 'concealed':
    case 'card':
    case 'chaosToken':
    case 'tarot':
    case 'unknown':
      return 'front'
    default: {
      const never: never = kind
      return never
    }
  }
}

/** The art of a card's back, as the board draws that kind: a location adds `b`, a flipped
 *  enemy or asset swaps its trailing `a`, a resolved act or agenda takes its resolved side
 *  (which knows the printings whose letter is no side: 03047b's back is 03047bb). */
export function backArt(kind: 'location' | 'enemy' | 'asset' | 'act' | 'agenda', cardCode: string): string {
  switch (kind) {
    case 'location':
      return cardArt(cardCode, 'b')
    case 'enemy':
    case 'asset':
      return cardArt(cardCode.replace(/a$/, ''), 'b')
    case 'act':
    case 'agenda':
      return resolvedSideArt(cardCode)
  }
}

/** The same rule for a physical card (game.cards), as the skill test draws its source and
 *  target: the location it is, or the completed act or agenda it was, on the face the state shows. */
export function cardOnFace(game: Game, card: Card): Card {
  const contents = toCardContents(card)
  const location = Object.values(game.locations ?? {}).find((l) => l.cardId === contents.id)
  const art =
    location?.revealed === false ? backArt('location', contents.cardCode)
    : !location && inCompletedStack(game, (c) => c.id === contents.id) ? backArt('act', contents.cardCode)
    : null
  return art ? { tag: 'EncounterCard', contents: { ...contents, cardCode: `c${art}` } } : card
}

function inCompletedStack(game: Game, match: (c: ReturnType<typeof toCardContents>) => boolean): boolean {
  const scenario = game.scenario
  if (!scenario) return false
  return [...Object.values(scenario.completedActStack ?? {}), ...Object.values(scenario.completedAgendaStack ?? {})]
    .flat()
    .some((c) => match(toCardContents(c)))
}
