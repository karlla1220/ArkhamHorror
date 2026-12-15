/* Muting (🔇) from the screen: turning a card's "don't ask me" on and off. The setting is the
 * backend's own (PerCardSettings.cardSilenced, written over /raw), so it is game state; what a
 * muted card does to a window is the interpreter's (mutedSkip) and Game.vue's. */
import * as Api from '@/arkham/api'
import { muteCardCode, type InterpretedChoice } from '@/arkham/interpreter'
import type { Game } from '@/arkham/types/Game'

/** A card worth a mute toggle, by its English text: a reaction, a fast ability, or played fast. */
export const mutableText = (text: string | null | undefined): boolean =>
  !!text && (/\[(reaction|free)\]/.test(text) || /(^|\n)Fast\./.test(text))

export const isMuted = (game: Game, investigatorId: string, cardCode: string): boolean =>
  game.investigators[investigatorId]?.settings?.perCardSettings?.[cardCode]?.cardSilenced === true

export const mutedCodesOf = (game: Game, investigatorId: string): string[] => {
  const settings = game.investigators[investigatorId]?.settings?.perCardSettings ?? {}
  return Object.keys(settings).filter((code) => settings[code]?.cardSilenced)
}

export const setMuted = (game: Game, investigatorId: string, cardCode: string, muted: boolean): Promise<void> =>
  Api.setCardSilenced(game.id, investigatorId, cardCode, muted)

/** The cards a window's optional triggers come from, each once. */
export const muteCodesOf = (choices: InterpretedChoice[]): string[] => [
  ...new Set(choices.map(muteCardCode).filter((code): code is string => code !== null)),
]
