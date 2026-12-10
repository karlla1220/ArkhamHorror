import { actCode, agendaCode, cardArt, cardImage } from '@/arkham/cardImages'
import * as ArkhamGame from '@/arkham/types/Game'
import type { Game } from '@/arkham/types/Game'
import { MessageType } from '@/arkham/types/Message'
import { collectMessageTags } from './protocolEnvelope'

export interface AgendaActAdvanceInfo {
  kind: 'agenda' | 'act'
  entityId: string
  cardCode: string
  stepLabel: string
  artId: string
  frontImageUrl: string
  backImageUrl: string
  flipped: boolean
  choiceIndex: number
}

function hasAdvanceTag(messages: unknown[] | undefined, targetTags: string[]): boolean {
  return collectMessageTags(messages, 4).some((tag) => targetTags.includes(tag))
}

/**
 * Detects the single-option prompt emitted by `Agenda/Runner.hs` (`AdvanceAgendaBy`)
 * and `Act/Runner.hs` (`AdvanceAct`) when an Agenda or Act flips to its back side
 * and asks the lead investigator to read and resolve it.
 */
export function findAgendaActAdvance(
  game: Game,
  playerId: string,
): AgendaActAdvanceInfo | null {
  const choices = ArkhamGame.choices(game, playerId)
  if (choices.length !== 1) return null

  const choice = choices[0]
  if (choice.tag !== MessageType.TARGET_LABEL) return null
  if (typeof choice.target.contents !== 'string') return null

  if (
    choice.target.tag === 'AgendaTarget' &&
    hasAdvanceTag(choice.messages, ['AdvanceAgendaBy', 'AdvanceAgenda'])
  ) {
    const agenda = game.agendas?.[choice.target.contents]
    return agenda ? agendaInfo(agenda, 0) : null
  }

  if (
    choice.target.tag === 'ActTarget' &&
    hasAdvanceTag(choice.messages, ['AdvanceAct'])
  ) {
    const act = game.acts?.[choice.target.contents]
    return act ? actInfo(act, 0) : null
  }

  return null
}

type AgendaLike = NonNullable<Game['agendas']>[string]
type ActLike = NonNullable<Game['acts']>[string]

// The one rule for which face an agenda or act shows; every view reads it from here.
export const agendaIsBack = (agenda: Pick<AgendaLike, 'flipped' | 'sequence'>) =>
  agenda.flipped || ['b', 'd'].includes(agenda.sequence.side.toLowerCase())
export const actIsBack = (act: Pick<ActLike, 'sequence'>) =>
  ['b', 'd', 'f', 'h'].includes(act.sequence.side.toLowerCase())
export const stepLabel = ({ sequence }: Pick<AgendaLike, 'sequence'> | Pick<ActLike, 'sequence'>) =>
  `${'step' in sequence ? sequence.step : sequence.number}${sequence.side.toLowerCase()}`

function agendaInfo(agenda: AgendaLike, choiceIndex: number): AgendaActAdvanceInfo {
  const isBack = agendaIsBack(agenda)
  const backCode = agendaCode(agenda)
  return {
    kind: 'agenda',
    entityId: agenda.id,
    cardCode: agenda.id,
    stepLabel: stepLabel(agenda),
    artId: cardArt(backCode),
    frontImageUrl: cardImage(agenda.id),
    backImageUrl: cardImage(backCode),
    flipped: isBack,
    choiceIndex,
  }
}

function actInfo(act: ActLike, choiceIndex: number): AgendaActAdvanceInfo {
  const code = actCode(act)
  return {
    kind: 'act',
    entityId: act.id,
    cardCode: act.id,
    stepLabel: stepLabel(act),
    artId: cardArt(code),
    frontImageUrl: cardImage(act.id),
    backImageUrl: cardImage(code),
    flipped: actIsBack(act),
    choiceIndex,
  }
}

/**
 * The agenda or act being resolved right now. The engine turns the card to its back
 * side when it asks for the read-and-resolve, and only replaces it with the next one
 * once that back side is done (`advanceAgendaDeck` / `advanceActDeck`), so a card on
 * its back side in the state at hand is one mid-resolution. `choiceIndex` is -1: the
 * card is not itself a choice.
 */
export function findResolvingAgendaAct(game: Game): AgendaActAdvanceInfo | null {
  const agenda = Object.values(game.agendas ?? {}).find(agendaIsBack)
  if (agenda) return agendaInfo(agenda, -1)
  const act = Object.values(game.acts ?? {}).find(actIsBack)
  return act ? actInfo(act, -1) : null
}
