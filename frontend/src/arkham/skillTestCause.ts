import { agendaCode, cardArt, cardImage } from '@/arkham/cardImages'
import { lookupCardName } from '@/arkham/interpreter/choiceDisplay'
import type { CardLookup } from '@/arkham/interpreter/choiceDisplay'
import { asCardCode } from '@/arkham/types/Card'
import type { Game } from '@/arkham/types/Game'
import type { SkillTest } from '@/arkham/types/SkillTest'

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

type RawSource = { tag?: string; contents?: unknown }

const WRAPPERS = new Set(['ProxySource', 'AbilitySource', 'UseAbilitySource', 'IndexedSource', 'BothSource'])

// The skill test carries its source undecoded: unwrap proxies and abilities down
// to the thing that actually caused it.
export function innermostSource(source: RawSource): RawSource {
  if (!source?.tag || !WRAPPERS.has(source.tag)) return source
  const parts = Array.isArray(source.contents) ? source.contents : [source.contents]
  const inner = parts.find((p): p is RawSource => typeof p === 'object' && p !== null && 'tag' in p)
  return inner ? innermostSource(inner) : source
}

function kindOf(source: RawSource, game: Game, test: SkillTest): CauseKind {
  // A basic investigate is the location's ability and a basic fight the enemy's,
  // but the player took the action: say it as one.
  if (test.action) return 'action'
  switch (source.tag) {
    case 'LocationSource':
      return 'location'
    case 'AgendaSource':
      return 'agenda'
    case 'ActSource':
      return 'act'
    case 'EnemySource':
      return test.action ? 'action' : 'enemy'
    case 'TreacherySource': {
      const placement = game.treacheries[source.contents as string]?.placement
      return placement?.tag === 'InThreatArea' || placement?.tag === 'FacedownInThreatArea' ? 'threat' : 'revelation'
    }
    case 'AssetSource':
    case 'EventSource':
    case 'SkillSource':
    case 'InvestigatorSource':
    case 'CardIdSource':
      return test.action ? 'action' : 'card'
    default:
      return test.action ? 'action' : 'other'
  }
}

function artOf(source: RawSource, game: Game, test: SkillTest): string | null {
  const id = typeof source.contents === 'string' ? source.contents : null
  switch (source.tag) {
    case 'LocationSource': {
      const l = id ? game.locations[id] : undefined
      return l ? cardArt(l.cardCode, l.revealed ? '' : 'b') : null
    }
    case 'AgendaSource': {
      const a = id ? game.agendas[id] : undefined
      return a ? agendaCode(a) : null
    }
    case 'EnemySource': {
      const e = id ? game.enemies[id] : undefined
      return e ? cardArt(e.cardCode) : null
    }
    case 'TreacherySource': {
      const tr = id ? game.treacheries[id] : undefined
      return tr ? cardArt(tr.cardCode) : null
    }
    case 'AssetSource': {
      const a = id ? game.assets[id] : undefined
      return a ? cardArt(a.cardCode) : null
    }
    case 'EventSource': {
      const ev = id ? game.events[id] : undefined
      return ev ? cardArt(ev.cardCode) : null
    }
    default: {
      const card = test.sourceCard ? game.cards[test.sourceCard] : undefined
      return card ? cardArt(asCardCode(card)) : null
    }
  }
}

export function skillTestCause(game: Game, test: SkillTest, dbCards: CardLookup | null | undefined): SkillTestCause {
  const source = innermostSource(test.source as RawSource)
  const kind = kindOf(source, game, test)
  const art = artOf(source, game, test)
  return {
    kind,
    art,
    image: art ? cardImage(art) : null,
    name: art ? lookupCardName(dbCards, art) : '',
    sideways: kind === 'agenda' || kind === 'act',
    investigatorId: test.investigator,
    entityId: typeof source.contents === 'string' ? source.contents : null,
  }
}
