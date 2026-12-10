import { interpretGameChoices, isGenericChoiceModalQuestion, pointsAtHidden } from '@/arkham/interpreter'
import * as ArkhamGame from '@/arkham/types/Game'
import type { Game } from '@/arkham/types/Game'

/* A choice the lead investigator makes as the lead -- whatever card asked it, turn
 * order included -- is the party's to watch, the way an agenda or act being resolved
 * is (that one is on its spotlight: hub.agendaAct). Known by the question's own header
 * (see leadOnlyQuestions). Returns the lead's player id when `viewerId`, with nothing of
 * their own to answer, should see it read-only, else null. A hand or a deck being
 * searched stays the lead's to see. */
export function sharedLeadChoice(game: Game, viewerId: string): string | null {
  const lead = game.investigators[game.leadInvestigatorId]?.playerId
  if (!lead || lead === viewerId) return null
  if (ArkhamGame.choices(game, viewerId).length > 0) return null
  const hub = interpretGameChoices(game, lead)
  if (!hub.envelope?.isLeadChoice) return null
  if (!isGenericChoiceModalQuestion(game, lead, hub)) return null
  if (pointsAtHidden(hub.allChoices)) return null
  return lead
}
