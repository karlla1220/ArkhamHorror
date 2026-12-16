// The API half: read what the engine holds and send debug messages. Moves go
// through the browser; this is for setup and for checking the engine's side.
import { request } from '../lib/api.mjs'

export function engine(gameId, tokens) {
  const token = Object.values(tokens)[0]
  const get = () => request('GET', `arkham/games/${gameId}`, { token }).then((r) => r.game)
  return {
    get,
    raw: (gameMessage) => request('PUT', `arkham/games/${gameId}/raw`, { token, body: { gameMessage } }),
    // Which investigators the engine is waiting on, by investigator id.
    async deciders() {
      const g = await get()
      const byPlayer = Object.fromEntries(Object.values(g.investigators).map((i) => [i.playerId, i.id]))
      return Object.keys(g.question ?? {}).map((pid) => byPlayer[pid]).sort()
    },
  }
}

// Debug messages, in the JSON the in-game debug tools send.
export const debug = {
  createCard: (cardId, cardCode) => ({ tag: 'CreateCard', contents: [cardId, cardCode] }),
  placeCard: (investigatorId, cardId) => ({ tag: 'DebugPlaceCard', contents: [investigatorId, cardId] }),
  toEncounterTop: (cardId) => ({
    tag: 'DebugMoveCard',
    contents: [cardId, { tag: 'DebugCardDeck', contents: [{ tag: 'EncounterDeck' }, 'DebugDeckTop'] }],
  }),
  toHand: (cardId, investigatorId) => ({ tag: 'DebugMoveCard', contents: [cardId, { tag: 'DebugCardHand', contents: investigatorId }] }),
  doom: (agendaId, n) => ({
    tag: 'TokenMessage',
    contents: { tag: 'PlaceTokens_', contents: [{ tag: 'GameSource' }, { tag: 'AgendaTarget', contents: agendaId }, 'Doom', n] },
  }),
  // Tokens on an investigator (Clue, Damage, Horror, Resource), placed as tokens:
  // no damage is dealt, so nothing checks for defeat until the next real damage.
  investigatorTokens: (investigatorId, token, n) => ({
    tag: 'TokenMessage',
    contents: { tag: 'PlaceTokens_', contents: [{ tag: 'GameSource' }, { tag: 'InvestigatorTarget', contents: investigatorId }, token, n] },
  }),
  // The investigator draws the encounter deck's top card, as the encounter deck's debug draw does.
  drawEncounter: (investigatorId) => ({
    tag: 'DrawCards',
    contents: [investigatorId, {
      cardDrawSource: { tag: 'GameSource' }, cardDrawDeck: { tag: 'EncounterDeckByKey', contents: 'RegularEncounterDeck' },
      cardDrawAmount: 1, cardDrawState: { tag: 'UnresolvedCardDraw' }, cardDrawTarget: null, cardDrawAction: false,
      cardDrawKind: 'StandardCardDraw', cardDrawRules: [], cardDrawAndThen: null, cardDrawAlreadyDrawn: [], cardDrawDiscard: null,
    }],
  }),
  // A queue: each chaos bag draw takes the next face.
  forceTokens: (faces) => ({ tag: 'ChaosBagMessage', contents: { tag: 'DebugSetForcedChaosTokenDraws_', contents: faces } }),
}
