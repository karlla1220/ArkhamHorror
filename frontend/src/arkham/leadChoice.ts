import {
  findAgendaActAdvance,
  findResolvingAgendaAct,
  interpretGameChoices,
  isGenericChoiceModalQuestion,
  type AgendaActAdvanceInfo,
  type EntityRef,
} from '@/arkham/interpreter'
import * as ArkhamGame from '@/arkham/types/Game'
import { MessageType } from '@/arkham/types/Message'
import type { Game } from '@/arkham/types/Game'

/* A choice the lead investigator makes as the lead -- whatever card asked it, turn
 * order included -- is the party's to watch, the way an agenda or act being resolved
 * is. Known by the question's own header (see leadOnlyQuestions). Returns the lead's player id when `viewerId`, with nothing of their
 * own to answer, should see it read-only, else null. A hand or a deck being searched
 * stays the lead's to see. */
export function sharedLeadChoice(game: Game, viewerId: string): string | null {
  const lead = game.investigators[game.leadInvestigatorId]?.playerId
  if (!lead || lead === viewerId) return null
  if (ArkhamGame.choices(game, viewerId).length > 0) return null
  const hub = interpretGameChoices(game, lead)
  if (!hub.envelope?.isLeadChoice) return null
  if (!isGenericChoiceModalQuestion(game, lead, hub)) return null
  if (hub.allChoices.some((c) => hiddenRef(c.sourceRef) || hiddenRef(c.targetRef))) return null
  return lead
}

const hiddenRef = (r: EntityRef | null) => r !== null && (r.inHand || (r.kind === 'card' && !r.inPlay))

export interface AgendaActChoice {
  card: AgendaActAdvanceInfo
  lead: string
}

/* The choice an agenda's or act's back side puts to the lead (What Have You Done?,
 * What's Going On?!: the lead takes 2 horror, or each investigator discards). Read off the state at
 * hand: a card on its back side is one being resolved (see findResolvingAgendaAct),
 * and the lead's plain choice prompt meanwhile is its choice. A skill test the card
 * calls for is its own screen -- isGenericChoiceModalQuestion is false during one --
 * so a card played inside that test never lands here. Shown on the card's spotlight:
 * the lead presses, everyone else reads. Null for a viewer with a question of their
 * own, or while the read-and-resolve prompt itself is up. */
export function agendaActChoice(game: Game, viewerId: string): AgendaActChoice | null {
  const lead = game.investigators[game.leadInvestigatorId]?.playerId
  if (!lead) return null
  if (Object.keys(game.question ?? {}).some((pid) => findAgendaActAdvance(game, pid))) return null
  const card = findResolvingAgendaAct(game)
  if (!card) return null
  if (viewerId !== lead && ArkhamGame.choices(game, viewerId).length > 0) return null
  const hub = interpretGameChoices(game, lead)
  // A test can be what advanced the card (defeating the Ghoul Priest in one): the test is
  // still open when the card's choice is asked. The test's own steps are buttons of their
  // own kinds (commit, draw, apply, skip), so a question of plain labels is the card's.
  const plainLabels = ArkhamGame.choices(game, lead).every((c) => LABEL_TAGS.has(c.tag))
  if (!isGenericChoiceModalQuestion(game, lead, hub) && !(game.skillTest && plainLabels)) return null
  if (hub.allChoices.some((c) => hiddenRef(c.sourceRef) || hiddenRef(c.targetRef))) return null
  return { card, lead }
}

const LABEL_TAGS = new Set<string>([MessageType.LABEL, MessageType.TOOLTIP_LABEL])
