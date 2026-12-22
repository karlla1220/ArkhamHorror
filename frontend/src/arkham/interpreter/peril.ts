import type { Game } from '@/arkham/types/Game'
import type { Treachery } from '@/arkham/types/Treachery'

/* Peril: whoever drew the card resolves it without conferring, so the other seats are shown
 * neither the card nor what it asks until it has resolved (the engine's log tells them only
 * that a Peril card was drawn). Read off state, so a reload or an undo hides the same.
 * A treachery is in Limbo from its draw until it resolves; then it is in a threat area, a
 * discard pile or a hand, and open to all (a Hidden one stays its holder's: isDrawersOnly). */

/** The Peril cards being resolved that `viewerId` may not see. Solo, one player holds every seat. */
export function hiddenPerils(game: Game, viewerId: string, solo = false): Treachery[] {
  if (solo) return []
  return Object.values(game.treacheries ?? {}).filter(
    (t) => t.placement?.tag === 'Limbo' && isPeril(game, t) && game.investigators[t.drawnBy]?.playerId !== viewerId,
  )
}

// `peril` is the printed keyword; one given to this draw (Arkham Woods: Place of Power) is a
// modifier on the card.
const isPeril = (game: Game, t: Treachery) =>
  t.peril ||
  (game.modifiers ?? []).some(([target, mods]) =>
    target.tag === 'CardIdTarget' && target.contents === t.cardId &&
    mods.some((m) => m.type.tag === 'AddKeyword' && m.type.contents === 'Peril'))

/** Is `seatId` resolving one of them: what it is asked, and what it looks at, is then hidden too. */
export const resolvesHiddenPeril = (perils: Treachery[], game: Game, seatId: string) =>
  perils.some((t) => game.investigators[t.drawnBy]?.playerId === seatId)
