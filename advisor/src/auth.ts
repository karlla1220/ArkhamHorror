/* Who may ask, and what the deck really is, from the backend's own game read.
 * The advisor touches no backend code: it passes the caller's Authorization to
 * GET /api/v1/arkham/games/:id, which answers only to a player of that game. */

import { slotsOf } from '../../frontend/src/arkham/deckUpgrade/swapSession'
import type { Slots } from '../../frontend/src/arkham/deckUpgrade/types'

export type Seat = {
  slots: Slots
  xp: number
  investigator: { code: string; name: string }
  /** Changes once an upgrade is spent or new XP is earned: the rate-limit window. */
  window: string
}

export type Refusal = { status: number; errorMsg: string }

type RawQuestion = { tag?: string; question?: RawQuestion } | null | undefined
const isUpgradeAsk = (q: RawQuestion): boolean =>
  q?.tag === 'ChooseUpgradeDeck' || (q?.tag === 'QuestionLabel' && isUpgradeAsk(q.question))

export async function seatFor(backendUrl: string, authorization: string, gameId: string, investigatorId: string): Promise<Seat | Refusal> {
  const res = await fetch(`${backendUrl}/api/v1/arkham/games/${encodeURIComponent(gameId)}?_=${Date.now()}`, { headers: { Authorization: authorization } })
  if (!res.ok) return { status: res.status, errorMsg: `The game could not be read (${res.status})` }
  const data = await res.json()
  const game = data.game ?? {}
  const inv = game.investigators?.[investigatorId]
  if (!inv) return { status: 404, errorMsg: 'That investigator is not in this game' }
  // A solo game is one player at every seat; otherwise the caller's own seat only.
  if (data.multiplayerMode !== 'Solo' && data.playerId !== inv.playerId) return { status: 403, errorMsg: 'That investigator is not yours' }
  if (!isUpgradeAsk(game.question?.[inv.playerId])) return { status: 409, errorMsg: 'That investigator is not upgrading their deck now' }
  const cards: { cardCode: string }[] = game.campaign?.decks?.[investigatorId] ?? []
  const spent = inv.spentXp ?? 0
  return {
    slots: slotsOf(cards.map((c) => c.cardCode)),
    xp: inv.xp - spent,
    investigator: { code: String(inv.cardCode ?? investigatorId).replace(/^c/, ''), name: inv.name?.title ?? String(inv.cardCode) },
    window: `${inv.xp}:${spent}`,
  }
}
