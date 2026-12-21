/* Muting (🔕) from the screen: turning a card's "don't ask me" on and off. The list is a card
 * option of the frontend's own in the backend's settings (MUTE_OPTION; see the interpreter's
 * mutedCardCodes for why not cardSilenced), so it is game state; what a muted card does to a
 * window is the interpreter's (mutedSkip) and Game.vue's. */
import { reactive } from 'vue'
import * as Api from '@/arkham/api'
import { MUTE_OPTION, MUTE_SCOPE_OPTION, muteCardCode, muteScopes, muteSituation, type MuteScopes, type MuteSituation, mutedCardCodes, type InterpretedChoice } from '@/arkham/interpreter'
import type { Game } from '@/arkham/types/Game'

const playerOf = (game: Game, investigatorId: string) => game.investigators[investigatorId]?.playerId ?? ''

export const isMuted = (game: Game, investigatorId: string, cardCode: string): boolean =>
  mutedCardCodes(game, playerOf(game, investigatorId)).has(cardCode)

/** Where a card is muted: in a skill test, outside one, or both. */
export const scopesOf = (game: Game, investigatorId: string, cardCode: string): MuteScopes =>
  muteScopes(game, playerOf(game, investigatorId), cardCode)

/** Whether a card is muted in the situation the game is in now (the window's 🔕▾ says only that). */
export const isMutedNow = (game: Game, investigatorId: string, cardCode: string): boolean =>
  scopesOf(game, investigatorId, cardCode)[muteSituation(game)]

/** Mute or unmute a card in one situation; the other keeps what it had. */
export async function setMutedIn(game: Game, investigatorId: string, cardCode: string, situation: MuteSituation, on: boolean): Promise<void> {
  const scopes = { ...scopesOf(game, investigatorId, cardCode), [situation]: on }
  const any = scopes.test || scopes.outside
  if (any) await Api.setCardOption(game.id, investigatorId, cardCode, MUTE_SCOPE_OPTION, scopes.test && scopes.outside ? '' : scopes.test ? 'test' : 'outside')
  await setMuted(game, investigatorId, cardCode, any)
}

export const mutedCodesOf = (game: Game, investigatorId: string): string[] => [
  ...mutedCardCodes(game, playerOf(game, investigatorId)),
]

/* The window on screen when a card is muted stays there: muting says "from the next one on",
 * and a window taken away by the click that set an option reads as a misclick. Held by the
 * seat's question as it stands, until that question changes (an answer, or a new window).
 * Screen state only, like a menu being open: a reload forgets it and the window then passes. */
const heldWindows = reactive(new Map<string, { question: string; answeredAt?: number }>())

/** An answer went out from here at this step: the held windows go once the game has moved past it. */
export function answerHeld(step: number): void {
  for (const held of heldWindows.values()) held.answeredAt = step
}

/** Lets go of the held windows that are over, on every update. A card's windows read the same each
 *  time (Mind over Matter's in every test), even back to back, so the question's text alone cannot
 *  tell the next window from the held one: the step an answer moved the game past does. */
export function releaseHeld(game: Pick<Game, 'question' | 'scenarioSteps'>): void {
  for (const [playerId, { question, answeredAt }] of heldWindows) {
    const answered = answeredAt !== undefined && answeredAt !== game.scenarioSteps
    if (answered || question !== JSON.stringify(game.question?.[playerId])) heldWindows.delete(playerId)
  }
}

/** Whether the passing waits on this seat's question (it was on screen when a mute was set). */
export const isHeld = (playerId: string): boolean => heldWindows.has(playerId)

export async function setMuted(game: Game, investigatorId: string, cardCode: string, muted: boolean): Promise<void> {
  const playerId = playerOf(game, investigatorId)
  if (muted && game.question?.[playerId]) heldWindows.set(playerId, { question: JSON.stringify(game.question[playerId]) })
  await Api.setCardOption(game.id, investigatorId, cardCode, MUTE_OPTION, muted)
  // A card muted the older way (the engine's cardSilenced) is let go of as well.
  if (!muted && game.investigators[investigatorId]?.settings?.perCardSettings?.[cardCode]?.cardSilenced) {
    await Api.setCardSilenced(game.id, investigatorId, cardCode, false)
  }
}

/* The engine's own "skip triggers that can't change this test" (ignoreUnrelatedSkillTestTriggers),
 * listed with the muted cards: both are "don't ask me", so one 🔕 list holds both. */
export const skipsUnrelated = (game: Game, investigatorId: string): boolean =>
  !!game.investigators[investigatorId]?.settings?.globalSettings?.ignoreUnrelatedSkillTestTriggers

export const setSkipsUnrelated = (game: Game, investigatorId: string, on: boolean) =>
  Api.updateGameRaw(game.id, {
    tag: 'UpdateGlobalSetting',
    contents: [investigatorId, { tag: 'SetIgnoreUnrelatedSkillTestTriggers', contents: on }],
  })

/* What the last passes in a row were, and the way back to them (Game.vue fills it; a toast
 * shows it outside a skill test, the skill-test screen inline above its draw inside one).
 * `undoable` holds while a pass is the last answer: the next answer of any kind -- the token
 * draw included -- ends it, so taking a passed card back never means having seen the token
 * first. Screen state, like the toast it stands for. */
export const passNotice = reactive({
  cards: [] as string[],
  undoable: false,
  inTest: false,
  undo: null as null | (() => void),
})

/** The cards a window's optional triggers come from, each once. */
export const muteCodesOf = (choices: InterpretedChoice[]): string[] => [
  ...new Set(choices.map(muteCardCode).filter((code): code is string => code !== null)),
]
