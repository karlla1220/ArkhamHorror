import { encounterBack } from '@/arkham/cardArt'
import { cardArt, cardImage } from '@/arkham/cardImages'
import { lookupCardName, resolveEntityArtId } from '@/arkham/interpreter/choiceDisplay'
import { resolveSourceEntity } from '@/arkham/interpreter/protocolEnvelope'
import type { EntityRef } from '@/arkham/interpreter/types'
import type { CardLookup } from '@/arkham/interpreter/choiceDisplay'
import { asCardCode } from '@/arkham/types/Card'
import { sourceDecoder } from '@/arkham/types/Source'
import type { Game } from '@/arkham/types/Game'
import type { SkillTest } from '@/arkham/types/SkillTest'
import type { Treachery } from '@/arkham/types/Treachery'

/* Why a skill test is happening, said before the test screen opens and kept as
 * its header: a test that just appears is the single biggest "what happened?"
 * moment on this board. Everything comes from the test's own `source`, so every
 * test has one, whoever started it. */

export type CauseKind =
  | 'action' // an investigator's action: fight / investigate / evade / an action ability
  | 'card' // an investigator's card or ability that is not an action
  | 'location'
  | 'agenda'
  | 'act'
  | 'threat' // a treachery or weakness sitting in a threat area
  | 'revelation' // an encounter card being drawn
  | 'enemy'
  | 'other'

export interface SkillTestCause {
  kind: CauseKind
  /** Card art code of the cause, for the card shown and the header slot. */
  art: string | null
  image: string | null
  name: string
  /** Agendas and acts are landscape. */
  sideways: boolean
  investigatorId: string
  /** The entity it came from (an asset, an enemy, a location...), to find it on screen. */
  entityId: string | null
}

function kindOf(ref: EntityRef | null, game: Game, test: SkillTest): CauseKind {
  // A basic investigate is the location's ability and a basic fight the enemy's,
  // but the player took the action: say it as one.
  if (test.action) return 'action'
  switch (ref?.kind) {
    case 'location':
    case 'agenda':
    case 'act':
    case 'enemy':
      return ref.kind
    case 'treachery': {
      const placement = game.treacheries[ref.id]?.placement
      return placement?.tag === 'InThreatArea' || placement?.tag === 'FacedownInThreatArea' ? 'threat' : 'revelation'
    }
    case 'asset':
    case 'event':
    case 'skill':
    case 'investigator':
    case 'card':
      return 'card'
    default:
      return 'other'
  }
}

/** `perils`: the Peril cards hidden from this viewer (hiddenPerils); a test one of them asks for
 *  is caused by an encounter back, named `perilName`. */
export function skillTestCause(game: Game, test: SkillTest, dbCards: CardLookup | null | undefined, perils: Treachery[], perilName: string): SkillTestCause {
  // The skill test keeps its source as raw JSON; decode it like every other source.
  const decoded = sourceDecoder.decode(test.source)
  const ref = 'value' in decoded ? resolveSourceEntity(game, decoded.value) : null
  const kind = kindOf(ref, game, test)
  const sourceCard = test.sourceCard ? game.cards[test.sourceCard] : undefined
  if (perils.some((t) => t.id === ref?.id || t.cardId === test.sourceCard)) {
    return { kind, art: null, image: encounterBack(), name: perilName, sideways: false, investigatorId: test.investigator, entityId: null }
  }
  const art = resolveEntityArtId(game, ref) ?? (sourceCard ? cardArt(asCardCode(sourceCard)) : null)
  return {
    kind,
    art,
    image: art ? cardImage(art) : null,
    name: art ? lookupCardName(dbCards, art) : '',
    sideways: kind === 'agenda' || kind === 'act',
    investigatorId: test.investigator,
    entityId: ref?.id ?? null,
  }
}
