import { cardArt, cardImage } from '@/arkham/cardImages'
import type { Act } from '@/arkham/types/Act'
import type { Agenda } from '@/arkham/types/Agenda'
import * as ArkhamGame from '@/arkham/types/Game'
import type { Game } from '@/arkham/types/Game'
import { MessageType } from '@/arkham/types/Message'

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
  if (!Array.isArray(messages) || messages.length === 0) return false
  const walk = (node: unknown, depth: number): boolean => {
    if (depth > 4 || node === null || node === undefined) return false
    if (Array.isArray(node)) return node.some((item) => walk(item, depth + 1))
    if (typeof node === 'object') {
      const obj = node as Record<string, unknown>
      if (typeof obj.tag === 'string' && targetTags.includes(obj.tag)) return true
      if ('contents' in obj && walk(obj.contents, depth + 1)) return true
      if ('message' in obj && walk(obj.message, depth + 1)) return true
    }
    return false
  }
  return walk(messages, 0)
}

function agendaBackCode(agenda: Agenda): string {
  if (['c03276a', 'c03279a'].includes(agenda.id)) {
    return `${agenda.id.replace(/^c/, '')}b`
  }
  return `${agenda.id.replace(/^c/, '').replace(/a$/, '')}b`
}

function actSideCode(act: Act): string {
  const side = act.sequence.side.toLowerCase().replace('a', '')
  const sidePart = act.id.endsWith(side) ? '' : side
  let newId = side === 'b' && act.id === 'c10607a' ? '10607' : act.id.replace(/^c/, '')
  if (sidePart === 'd') newId = newId.replace(/c$/, '')
  if (sidePart === 'f') newId = newId.replace(/e$/, '')
  if (sidePart === 'h') newId = newId.replace(/g$/, '')
  const numeric = parseInt(newId, 10)
  if (numeric >= 4117 && numeric <= 4140) {
    const adjusted = sidePart.replace(/[ace]/, '').replace(/[df]/, 'b')
    return `${newId}${adjusted}`
  }
  if (numeric >= 53029 && numeric <= 53036) {
    const adjusted = sidePart.replace(/[g]/, '').replace(/[h]/, 'b')
    return `${newId}${adjusted}`
  }
  return `${newId}${sidePart}`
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
    const backCode = isBack ? agendaBackCode(agenda) : agenda.id.replace(/^c/, '')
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
    const code = actSideCode(act)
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
