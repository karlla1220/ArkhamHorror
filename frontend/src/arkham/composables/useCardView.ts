import { reactive } from 'vue'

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
