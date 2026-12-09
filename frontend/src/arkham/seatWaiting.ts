import { interpretGameChoices, type EntityRef, type SeatQuestionSummary } from '@/arkham/interpreter'
import { formatChoiceTitle, resolveEntityOverlayImageId, resolveEntityThumbnailUrl } from '@/arkham/interpreter/choiceDisplay'
import type { CardLookup } from '@/arkham/interpreter/choiceDisplay'
import type { Game } from '@/arkham/types/Game'

type T = (key: string, ...args: any[]) => string

/* What another seat is doing while the table waits on it, and a read-only copy of
 * the options in front of them. Shared by the turn indicator and the skill test
 * screen, which shows the same wait inside itself. */

export function seatDoing(seat: SeatQuestionSummary, t: T): string {
  if (seat.hasForced) return t('hud.turn.doing.forced')
  if (seat.hasReaction) return t('hud.turn.doing.reaction')
  switch (seat.windowKind) {
    case 'damageAssignment': return t('hud.turn.doing.damage')
    case 'skillTest': return t('hud.turn.doing.skillTest')
    case 'action': return t('hud.turn.doing.action')
    case 'fast': return t('hud.turn.doing.fast')
    default: return t('hud.turn.doing.choosing')
  }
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

// A hand (a mulligan), a deck being searched: theirs to see, not the table's.
const hiddenRef = (r: EntityRef | null) => r !== null && (r.inHand || (r.kind === 'card' && !r.inPlay))

/** The seat's options, or [] when any of them points at something hidden. A skip or a
 *  done says nothing about what is being decided, so it is left out. */
export function seatMirrorRows(game: Game, playerId: string, t: T, dbCards: CardLookup | null): MirrorRow[] {
  const choices = interpretGameChoices(game, playerId).allChoices
  if (choices.some((c) => hiddenRef(c.sourceRef) || hiddenRef(c.targetRef))) return []
  return choices.filter((c) => !c.isSkipOrDone).map((c) => ({
    key: c.index,
    title: formatChoiceTitle(c, game, dbCards, t),
    image: resolveEntityThumbnailUrl(game, c.sourceRef ?? c.targetRef),
    art: resolveEntityOverlayImageId(game, c.sourceRef ?? c.targetRef),
    ids: [...c.highlightIds, c.sourceRef?.id, c.targetRef?.id].filter((id): id is string => !!id),
  }))
}
