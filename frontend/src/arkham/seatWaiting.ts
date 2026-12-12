import { interpretSeatOf, pointsAtHidden, type SeatQuestionSummary } from '@/arkham/interpreter'
import { formatChoiceTitle, resolveEntityOverlayImageId, resolveEntityThumbnailUrl } from '@/arkham/interpreter/choiceDisplay'
import type { CardLookup } from '@/arkham/interpreter/choiceDisplay'
import type { Game } from '@/arkham/types/Game'

type T = (key: string, ...args: any[]) => string

/* What another seat is doing while the table waits on it, and a read-only copy of
 * the options in front of them. Shared by the turn indicator and the skill test
 * screen, which shows the same wait inside itself. */

/** The seat is on the test's own step (commit, draw, apply), not a trigger within it. */
export const onTestStep = (seat: SeatQuestionSummary) =>
  seat.surface === 'skillTest' && !(seat.hasForced || seat.hasReaction || seat.hasFast)

export function seatDoing(seat: SeatQuestionSummary, t: T): string {
  if (seat.hasForced) return t('hud.turn.doing.forced')
  if (seat.hasReaction) return t('hud.turn.doing.reaction')
  if (seat.surface === 'damageAssignment') return t('hud.turn.doing.damage')
  if (onTestStep(seat)) return t('hud.turn.doing.skillTest')
  if (seat.surface === 'actions') return t('hud.turn.doing.action')
  if (seat.hasFast || seat.surface === 'triggers') return t('hud.turn.doing.fast')
  return t('hud.turn.doing.choosing')
}

export interface MirrorRow {
  key: number
  title: string
  image: string | null
  /** Art id for the card overlay on hover. */
  art: string | undefined
  /** The board entities it is about, to mark the one the chooser is looking at. */
  ids: string[]
}

/** The seat's options, or [] when any of them points at something hidden. A skip or a
 *  done says nothing about what is being decided, so it is left out. */
/*  `px`: the long side its row images are drawn at (resolveEntityThumbnailUrl). */
export function seatMirrorRows(game: Game, playerId: string, t: T, dbCards: CardLookup | null, px: number): MirrorRow[] {
  const choices = interpretSeatOf(game, playerId).allChoices
  if (pointsAtHidden(choices)) return []
  return choices.filter((c) => !c.isSkipOrDone).map((c) => ({
    key: c.index,
    title: formatChoiceTitle(c, game, dbCards, t),
    image: resolveEntityThumbnailUrl(game, c.sourceRef ?? c.targetRef, px),
    art: resolveEntityOverlayImageId(game, c.sourceRef ?? c.targetRef),
    ids: [...c.highlightIds, c.sourceRef?.id, c.targetRef?.id].filter((id): id is string => !!id),
  }))
}
