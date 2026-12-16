import { reactive } from 'vue'
import type { EntityRef } from '@/arkham/interpreter/types'
import type { Game } from '@/arkham/types/Game'

/* The one card view of the board (CardViewHost, mounted once by Scenario.vue): a card on the
 * board asks for its view here instead of drawing one of its own. The host pages it
 * (AGENTS.md, Screen rules: one press): through the board's other cards the question lets be
 * chosen when this one can be, otherwise not at all. */
export type CardViewPage = {
  /** The entity whose choices the view's buttons are (choicesForEntity). */
  entityId: string
  /** The art to show: the asking card's own (an enemy's variant art, a story's flipped side). */
  code: string
  flipped?: boolean
}

const state = reactive<{ page: CardViewPage | null }>({ page: null })

export function useCardView() {
  return {
    state,
    open: (page: CardViewPage) => {
      state.page = page
    },
    close: () => {
      state.page = null
    },
  }
}

/* The view of a card a choice names, read from its reference: an unrevealed place or a
 * flipped enemy or asset shows the side the board shows. */
export function pageOfRef(game: Game, ref: EntityRef): CardViewPage | null {
  if (!ref.cardCode) return null
  const flipped =
    ref.kind === 'enemy' ? Boolean(game.enemies?.[ref.id]?.flipped)
    : ref.kind === 'location' ? game.locations?.[ref.id] ? !game.locations[ref.id].revealed : false
    : ref.kind === 'asset' ? Boolean(game.assets?.[ref.id]?.flipped)
    : false
  return { entityId: ref.id, code: ref.cardCode, flipped }
}
