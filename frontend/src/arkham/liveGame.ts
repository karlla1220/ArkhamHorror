import { shallowReactive, shallowRef, watch, type ShallowRef } from 'vue'
import type { Game } from '@/arkham/types/Game'

/* The game as the board's components take it: one object for the board's life, its keys
 * (investigators, locations, question…) set anew as each update comes in. A new game object
 * as a prop re-renders every component that takes it; this one re-renders only what read a
 * key that changed, and with shareUnchanged a key changes only when its contents did. */
const sources = new WeakMap<object, ShallowRef<Game>>()

export function liveGame(source: () => Game): Game {
  const latest = shallowRef(source())
  const live = shallowReactive({ ...latest.value }) as Game
  sources.set(live, latest)
  // Sync: the children's computeds must not see the old keys beside the new props.
  watch(source, (next) => {
    latest.value = next
    for (const key of Object.keys(live)) if (!(key in next)) delete (live as Record<string, unknown>)[key]
    Object.assign(live, next)
  }, { flush: 'sync' })
  return live
}

/** The update's own game object behind a live one (any other game as it is): what a cache
 *  kept per game state is keyed on. */
export const gameState = (game: Game): Game => sources.get(game)?.value ?? game
