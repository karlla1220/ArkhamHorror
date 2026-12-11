// Shared helpers for fight-preview-check.mjs: game setup over HTTP, debug
// injection, and reading the caller's question.
import { randomUUID } from 'node:crypto'
import { api } from '../lib/api.mjs'
import { createGame } from '../flows/newGame.mjs'
import { loadRandomDeck } from '../flows/randomDeck.mjs'
import { getState } from '../lib/state.mjs'
import { API_BASE } from '../lib/config.mjs'

export async function newGame(scenarioId, playerCount = 1) {
  const game = await createGame({ scenarioId, playerCount, campaignName: `fight preview ${scenarioId}` })
  for (let attempt = 0; attempt < playerCount * 6 + 4; attempt++) {
    const { game: g } = await api.fetchGame(game.id)
    const asks = Object.entries(g.question ?? {})
    const deckSeat = asks.find(([, q]) => q.tag === 'ChooseDeck')
    if (deckSeat) {
      const deck = await loadRandomDeck({ attempts: 10 })
      await api.update(game.id, { tag: 'DeckAnswer', deckId: deck.id, playerId: deckSeat[0], overlay: null }).catch(() => {})
    } else if (asks.some(([, q]) => q.tag === 'PickScenarioSettings')) {
      await api.update(game.id, { tag: 'StandaloneSettingsAnswer', contents: [] })
    } else break
  }
  return game.id
}

export async function fetch(gameId) {
  return (await api.fetchGame(gameId)).game
}

/** Flat choice list of a question, whatever wrapper it sits in. */
export function choicesOf(q) {
  for (let node = q; node; node = node.question) {
    if (Array.isArray(node.choices)) return node.choices
    if (node.readChoices) return node.readChoices.contents ?? []
    if (node.tag === 'ChooseOne' || node.tag === 'ChooseN') return node.contents ?? []
  }
  return []
}

export const isActionWindow = (q) => choicesOf(q).some((c) => c.tag === 'EndTurnButton')

function actionNames(node, out = []) {
  if (typeof node === 'string') out.push(node)
  else if (Array.isArray(node)) for (const x of node) actionNames(x, out)
  else if (node && typeof node === 'object') actionNames(node.contents, out)
  return out
}

function abilityActions(ability) {
  const acts = []
  for (let t = ability?.type; t; t = t.abilityType) actionNames(t.actions, acts)
  return acts
}

/** A fight ability that does not already name its enemy (the basic fight on an enemy does). */
export const isFightAbility = (c) =>
  c.tag === 'AbilityLabel' && abilityActions(c.ability).includes('Fight') && c.ability.source?.tag !== 'EnemySource'

export const enemiesOf = (q) =>
  choicesOf(q).filter((c) => /^FightLabel/.test(c.tag) || c.tag === 'TargetLabel' && c.target?.tag === 'EnemyTarget')
    .map((c) => c.enemyId ?? c.target?.contents).filter(Boolean).sort()

/** Every way to answer q, as { label, body(playerId, questionVersion?) }. Amount
 * questions vary the first amount over its bounds and leave the rest at their minimum. */
export function followUps(q) {
  for (let node = q; node; node = node.question) {
    const amounts = node.paymentAmountChoices ?? node.amountChoices
    if (amounts?.length) {
      const tag = node.paymentAmountChoices ? 'PaymentAmountsAnswer' : 'AmountsAnswer'
      const [first, ...rest] = amounts
      const out = []
      for (let n = first.minBound; n <= first.maxBound; n++) {
        const picked = Object.fromEntries([[first.choiceId, n], ...rest.map((c) => [c.choiceId, c.minBound])])
        out.push({ label: `${tag} ${n}`, body: (playerId, questionVersion) => ({ tag, contents: { amounts: picked, playerId, ...(questionVersion === undefined ? {} : { questionVersion }) } }) })
      }
      return out
    }
  }
  return choicesOf(q).map((c, j) => ({ label: c.label ?? c.tag, body: (playerId, questionVersion) => answerBody(j, playerId, questionVersion) }))
}

export async function raw(gameId, gameMessage) {
  return api.raw(gameId, gameMessage)
}

export async function putIntoPlay(gameId, iid, cardCode) {
  const cardId = randomUUID()
  await raw(gameId, { tag: 'CreateCard', contents: [cardId, cardCode] })
  await raw(gameId, { tag: 'PutCardIntoPlayById', contents: [iid, cardId, null, { tag: 'NoPayment' }, []] })
}

export async function placeCard(gameId, iid, cardCode) {
  const cardId = randomUUID()
  await raw(gameId, { tag: 'CreateCard', contents: [cardId, cardCode] })
  await raw(gameId, { tag: 'DebugPlaceCard', contents: [iid, cardId] })
}

export const answerBody = (choice, playerId, questionVersion) =>
  ({ tag: 'Answer', contents: { choice, playerId, ...(questionVersion === undefined ? {} : { questionVersion }) } })

async function authed(method, path, body) {
  const res = await globalThis.fetch(`${API_BASE}/${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Token ${await getState('token')}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await res.text()
  if (!res.ok) throw Object.assign(new Error(`${method} ${path} -> ${res.status}: ${text.slice(0, 300)}`), { status: res.status })
  return text ? JSON.parse(text) : null
}

export const preview = (gameId, runs, step) => authed('POST', `arkham/games/${gameId}/preview`, { runs, ...(step === undefined ? {} : { step }) })
export const undo = (gameId) => authed('PUT', `arkham/games/${gameId}/undo`)
