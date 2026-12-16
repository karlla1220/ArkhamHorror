import { reactive } from 'vue'
import { useActionHub } from '@/arkham/composables/useActionHub'
import { useFinePointer } from '@/arkham/composables/useLayout'
import { isBoardSurface } from '@/arkham/interpreter/interpretGameChoices'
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

/* A press on a card that has abilities of its own opens its choices (AGENTS.md, Screen rules:
 * one press): a mouse gets the board's action list beside it, a finger the card view, each
 * ability a row there (never a button on the card). A question that asks for the card itself
 * (`asked`, its index) is still answered by the press, except in an action window, where the
 * card's own list holds that choice too. Returns false when the press is left to the caller. */
export function useOpenChoices(game: () => Game, playerId: () => string) {
  const { hub, openEntityPicker } = useActionHub(game, playerId)
  const view = useCardView()
  const finePointer = useFinePointer()
  return (entityId: string, code: string | null, hasAbilities: boolean, asked: number): boolean => {
    if (!hasAbilities || (asked !== -1 && !isBoardSurface(hub.value.surface))) return false
    if (finePointer.value || !code) openEntityPicker(entityId)
    else view.open({ entityId, code })
    return true
  }
}
