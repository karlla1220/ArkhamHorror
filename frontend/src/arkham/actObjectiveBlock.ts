import { cardArt, sourceCardCode } from '@/arkham/cardImages'
import type { Act } from '@/arkham/types/Act'
import { toCardContents } from '@/arkham/types/Card'
import type { Game } from '@/arkham/types/Game'
import * as ArkhamGame from '@/arkham/types/Game'

/* An act whose objective could be paid now but cannot be triggered: the viewing seat's
 * investigator has CannotTriggerFastAbilities in a player window, so the advance button the
 * seat would expect is missing. Outside a player window there is no button to miss. Returns the
 * card that blocks it (for the hover overlay), or null when the act is not blocked. Shared by
 * Act.vue and the top bar's act banner. */
export function actObjectiveBlock(
  game: Game,
  playerId: string,
  act: Act,
  objectiveOffered: boolean,
): { cardCode: string | null } | null {
  if (objectiveOffered || act.advanceCost == null) return null
  if (!ArkhamGame.activeQuestionIsPlayerWindow(game, playerId)) return null
  const investigator = Object.values(game.investigators).find((i) => i.playerId === playerId)
  const m = (investigator?.modifiers ?? []).find(
    (mod) => mod.type.tag === 'OtherModifier' && mod.type.contents === 'CannotTriggerFastAbilities',
  )
  if (!m) return null
  const cardCode = m.card ? cardArt(toCardContents(m.card).cardCode) : sourceCardCode(m.source, game)
  return { cardCode }
}
