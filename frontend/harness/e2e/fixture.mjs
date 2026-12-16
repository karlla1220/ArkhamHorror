// A fixture is a game export (GET /games/:id/export) frozen at a known moment.
// Importing it gives the same engine state every time, including `gameSeed`:
// the engine seeds every answer's RNG from the stored seed and stores the next
// one, so the same answers in the same order draw the same chaos tokens and
// encounter cards. That is what makes a run repeatable.
import { readFileSync, writeFileSync } from 'node:fs'
import { request } from '../lib/api.mjs'
import { API_BASE } from '../lib/config.mjs'
import { loginSeat, SEATS } from './seats.mjs'

const game = (id, token) => request('GET', `arkham/games/${id}`, { token }).then((r) => r.game)
const answer = (id, token, investigatorId, choice) =>
  request('PUT', `arkham/games/${id}`, { token, body: { tag: 'Answer', contents: { choice, investigatorId } } })

const innerQuestion = (q) => (q?.tag === 'QuestionLabel' ? innerQuestion(q.question) : q)

// Builds a fixture from scratch: one user holds all three seats (Solo variant),
// answers setup with fixed choices, and stops at the first investigator's turn.
// Rebuild after a backend change breaks the import.
export const FIXTURES = {
  'gathering-3p': { scenarioId: '01104', campaignName: 'e2e gathering-3p' },
  'curtain-call-3p': { scenarioId: '03043', campaignName: 'e2e curtain-call-3p' },
  // The Gathering with Boon of Athena: an ability of the scenario reference card itself.
  'gathering-athena-3p': { scenarioId: '01104', campaignName: 'e2e gathering-athena-3p', ultimatumsAndBoons: ['BoonOfAthena'] },
}

export async function buildFixture(outFile, { scenarioId, campaignName, ultimatumsAndBoons = [] }) {
  const token = await loginSeat(SEATS[0].name)
  const deckIds = []
  for (const s of SEATS) {
    const deckList = JSON.parse(readFileSync(new URL(`../fixtures/decks/${s.deck}`, import.meta.url)))
    const d = await request('POST', 'arkham/decks', {
      token,
      body: { deckId: String(deckList.id), deckName: deckList.name, deckUrl: null, deckList },
    })
    deckIds.push(d.id)
  }
  const { id } = await request('POST', 'arkham/games', {
    token,
    body: {
      deckIds, playerCount: SEATS.length, campaignId: null, scenarioId, difficulty: 'Easy',
      campaignName, multiplayerVariant: 'Solo', includeTarotReadings: false,
      options: [], ultimatumsAndBoons, achievementsEnabled: false, allowSpectators: false,
    },
  })
  await request('PUT', `arkham/games/${id}`, { token, body: { tag: 'StandaloneSettingsAnswer', contents: [] } })
  // Seats are dealt decks in question order; the deck picks the investigator.
  let g = await game(id, token)
  for (const [n, pid] of Object.keys(g.question).entries()) {
    await request('PUT', `arkham/games/${id}`, { token, body: { tag: 'DeckAnswer', deckId: deckIds[n], playerId: pid, overlay: null } })
  }
  // Setup questions, always the first choice: lead = Roland, turn order as
  // offered, story text "continue", keep every opening hand, the first place
  // offered (the Gathering: Study), Roland takes the first turn. Stops at Roland's first action window.
  for (let i = 0; i < 40; i++) {
    g = await game(id, token)
    const pidToIid = Object.fromEntries(Object.values(g.investigators).map((v) => [v.playerId, v.id]))
    const [pid, q] = Object.entries(g.question)[0] ?? []
    if (!pid) throw new Error('setup: no question')
    if (innerQuestion(q).tag === 'PlayerWindowChooseOne') break
    await answer(id, token, pidToIid[pid], 0)
  }
  const exp = await request('GET', `arkham/games/${id}/export`, { token })
  // The latest step holds the engine's message queue; older steps are only undo
  // history from before the fixture and are dropped.
  exp.campaignData.steps = exp.campaignData.steps.slice(0, 1)
  writeFileSync(outFile, JSON.stringify(exp))
  return id
}

// Imports a fixture as a WithFriends game: the first seat imports and takes
// its investigator, the others claim theirs, so each seat is its own user.
export async function importFixture(file) {
  const tokens = {}
  for (const s of SEATS) tokens[s.name] = await loginSeat(s.name)
  const form = new FormData()
  form.append('investigatorId', SEATS[0].investigator)
  form.append('exportFile', new Blob([readFileSync(file)], { type: 'application/json' }), 'fixture.json')
  const res = await fetch(`${API_BASE}/arkham/games/import?multiplayerVariant=WithFriends`, {
    method: 'POST',
    headers: { Authorization: `Token ${tokens[SEATS[0].name]}` },
    body: form,
  })
  if (!res.ok) throw new Error(`import ${res.status}: ${await res.text()} (rebuild the fixture?)`)
  const { id } = await res.json()
  for (const s of SEATS.slice(1)) {
    await request('POST', `arkham/games/${id}/claim-seat`, { token: tokens[s.name], body: { investigatorId: s.investigator } })
  }
  return { gameId: id, tokens }
}
