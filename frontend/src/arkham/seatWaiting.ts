import { interpretSeatOf, pointsAtHidden, resolvesHiddenPeril, type SeatQuestionSummary } from '@/arkham/interpreter'
import { resolveEntityByTagAndId } from '@/arkham/interpreter/protocolEnvelope'
import { localizeEngineText } from '@/arkham/engineText'
import { localizedInvestigatorName } from '@/arkham/investigatorName'
import { QuestionType, type Question } from '@/arkham/types/Question'
import { formatChoiceTitle, resolveEntityOverlayImageId, resolveEntityThumbnailUrl } from '@/arkham/interpreter/choiceDisplay'
import type { CardLookup } from '@/arkham/interpreter/choiceDisplay'
import type { Game } from '@/arkham/types/Game'
import type { Treachery } from '@/arkham/types/Treachery'

type T = (key: string, ...args: any[]) => string

/* What another seat is doing while the table waits on it, and a read-only copy of
 * the options in front of them. Shared by the turn indicator and the skill test
 * screen, which shows the same wait inside itself. */

/** The seat is on the test's own step (commit, draw, apply), not a trigger within it. */
export const onTestStep = (seat: SeatQuestionSummary) =>
  seat.surface === 'skillTest' && !(seat.hasForced || seat.hasReaction || seat.hasFast)

/** `perils`: the Peril cards hidden from this viewer (hiddenPerils); of a seat resolving one, only that is said. */
export function seatDoing(game: Game, seat: SeatQuestionSummary, perils: Treachery[], t: T): string {
  if (resolvesHiddenPeril(perils, game, seat.playerId)) return t('hud.turn.doing.peril')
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

/** The seat's options, or [] when it resolves a Peril card hidden from this viewer or any of them points at something hidden. A skip or a
 *  done says nothing about what is being decided, so it is left out. */
/*  `px`: the long side its row images are drawn at (resolveEntityThumbnailUrl). */
export function seatMirrorRows(game: Game, playerId: string, perils: Treachery[], t: T, dbCards: CardLookup | null, px: number): MirrorRow[] {
  if (resolvesHiddenPeril(perils, game, playerId)) return []
  const seat = interpretSeatOf(game, playerId)
  const choices = seat.allChoices
  if (choices.length === 0 && seat.envelope) return amountRows(game, seat.envelope.leaf, px)
  if (pointsAtHidden(choices)) return []
  return choices.filter((c) => !c.isSkipOrDone).map((c) => ({
    key: c.index,
    title: formatChoiceTitle(c, game, dbCards, t),
    image: resolveEntityThumbnailUrl(game, c.sourceRef ?? c.targetRef, px),
    art: resolveEntityOverlayImageId(game, c.sourceRef ?? c.targetRef),
    ids: [...c.highlightIds, c.sourceRef?.id, c.targetRef?.id].filter((id): id is string => !!id),
  }))
}

/* An amounts question (the lead splitting a group clue cost among the investigators) has
 * no indexed choices: one row per amount, as its own form lists them (Question.vue), with
 * the range it may take. What the chooser has typed so far is not in state, so not shown. */
function amountRows(game: Game, leaf: Question, px: number): MirrorRow[] {
  const what = leaf.tag === QuestionType.CHOOSE_PAYMENT_AMOUNTS || leaf.tag === QuestionType.CHOOSE_AMOUNTS ? localizeEngineText(leaf.label) : ''
  const picks =
    leaf.tag === QuestionType.CHOOSE_PAYMENT_AMOUNTS
      ? leaf.paymentAmountChoices.map((c) => ({ ...c, investigator: c.investigatorId as string | null }))
      : leaf.tag === QuestionType.CHOOSE_AMOUNTS
        ? leaf.amountChoices.map((c) => ({ ...c, title: c.label, investigator: null }))
        : []
  return picks.filter((p) => p.maxBound !== 0).map((p, i) => {
    const ref = p.investigator ? resolveEntityByTagAndId(game, 'Investigator', p.investigator) : null
    const who = p.investigator ? localizedInvestigatorName(p.title) : localizeEngineText(p.title)
    return {
      key: i,
      title: [who, what, `${p.minBound}–${p.maxBound}`].filter(Boolean).join(' · '),
      image: resolveEntityThumbnailUrl(game, ref, px),
      art: resolveEntityOverlayImageId(game, ref),
      ids: p.investigator ? [p.investigator] : [],
    }
  })
}
