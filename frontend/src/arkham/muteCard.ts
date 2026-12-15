/* Muting (🔇) from the screen: turning a card's "don't ask me" on and off. The list is a card
 * option of the frontend's own in the backend's settings (MUTE_OPTION; see the interpreter's
 * mutedCardCodes for why not cardSilenced), so it is game state; what a muted card does to a
 * window is the interpreter's (mutedSkip) and Game.vue's. */
import * as Api from '@/arkham/api'
import { MUTE_OPTION, muteCardCode, mutedCardCodes, type InterpretedChoice } from '@/arkham/interpreter'
import type { Game } from '@/arkham/types/Game'

/** A card worth a mute toggle, by its English text: a reaction, a fast ability, or played fast. */
export const mutableText = (text: string | null | undefined): boolean =>
  !!text && (/\[(reaction|free)\]/.test(text) || /(^|\n)Fast\./.test(text))

const playerOf = (game: Game, investigatorId: string) => game.investigators[investigatorId]?.playerId ?? ''

export const isMuted = (game: Game, investigatorId: string, cardCode: string): boolean =>
  mutedCardCodes(game, playerOf(game, investigatorId)).has(cardCode)

export const mutedCodesOf = (game: Game, investigatorId: string): string[] => [
  ...mutedCardCodes(game, playerOf(game, investigatorId)),
]

export async function setMuted(game: Game, investigatorId: string, cardCode: string, muted: boolean): Promise<void> {
  await Api.setCardOption(game.id, investigatorId, cardCode, MUTE_OPTION, muted)
  // A card muted the older way (the engine's cardSilenced) is let go of as well.
  if (!muted && game.investigators[investigatorId]?.settings?.perCardSettings?.[cardCode]?.cardSilenced) {
    await Api.setCardSilenced(game.id, investigatorId, cardCode, false)
  }
}

/** The cards a window's optional triggers come from, each once. */
export const muteCodesOf = (choices: InterpretedChoice[]): string[] => [
  ...new Set(choices.map(muteCardCode).filter((code): code is string => code !== null)),
]
