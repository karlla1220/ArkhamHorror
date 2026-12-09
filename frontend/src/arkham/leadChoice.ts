import { interpretGameChoices, isGenericChoiceModalQuestion, type EntityRef } from '@/arkham/interpreter'
import * as ArkhamGame from '@/arkham/types/Game'
import type { Game } from '@/arkham/types/Game'

/* A choice put to the lead investigator alone -- whatever asked it, turn order
 * included -- is the party's to watch, the way an agenda or act being resolved is.
 * Read from the question in hand only: the lead is the only seat asked, and it is a
 * plain choice prompt. Returns the lead's player id when `viewerId` should see it
 * read-only, else null. A hand or a deck being searched stays the lead's to see. */
export function sharedLeadChoice(game: Game, viewerId: string): string | null {
  const lead = game.investigators[game.leadInvestigatorId]?.playerId
  if (!lead || lead === viewerId) return null
  const asked = Object.keys(game.question ?? {}).filter((pid) => ArkhamGame.choices(game, pid).length > 0)
  if (asked.length !== 1 || asked[0] !== lead) return null
  const hub = interpretGameChoices(game, lead)
  if (!isGenericChoiceModalQuestion(game, lead, hub)) return null
  const hidden = (r: EntityRef | null) => r !== null && (r.inHand || (r.kind === 'card' && !r.inPlay))
  if (hub.allChoices.some((c) => hidden(c.sourceRef) || hidden(c.targetRef))) return null
  return lead
}
