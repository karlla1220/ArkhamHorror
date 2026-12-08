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
    if (!agenda) return null
    const isBack = agenda.flipped || agenda.sequence.side.toLowerCase() === 'b' || agenda.sequence.side.toLowerCase() === 'd'
    const backCode = agendaCode(agenda, isBack)
    return {
      kind: 'agenda',
      entityId: agenda.id,
      cardCode: agenda.id,
      stepLabel: `${agenda.sequence.step}${agenda.sequence.side.toLowerCase()}`,
      artId: cardArt(backCode),
      frontImageUrl: cardImage(agenda.id),
      backImageUrl: cardImage(backCode),
      flipped: isBack,
      choiceIndex: 0,
    }
  }

  if (
    choice.target.tag === 'ActTarget' &&
    hasAdvanceTag(choice.messages, ['AdvanceAct'])
  ) {
    const act = game.acts?.[choice.target.contents]
    if (!act) return null
    const code = actCode(act)
    const sideLower = act.sequence.side.toLowerCase()
    const isBack = sideLower === 'b' || sideLower === 'd' || sideLower === 'f' || sideLower === 'h'
    return {
      kind: 'act',
      entityId: act.id,
      cardCode: act.id,
      stepLabel: `${act.sequence.number}${sideLower}`,
      artId: cardArt(code),
      frontImageUrl: cardImage(act.id),
      backImageUrl: cardImage(code),
      flipped: isBack,
      choiceIndex: 0,
    }
  }

  return null
}
