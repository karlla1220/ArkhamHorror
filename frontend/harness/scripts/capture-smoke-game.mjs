// Capture the real game the HUD smoke test starts from (tests/fixtures/game/the-gathering-2p.json).
//
//   ARKHAM_REPO=<checkout the API runs from> node harness/scripts/capture-smoke-game.mjs
//   (backend on HARNESS_API_BASE, default :3002; ARKHAM_REPO names its commit in `source`)
//
// The Gathering (01104), Standard, two seats: Roland Banks (deck 20344) and Daisy Walker (20817),
// both Core Set structure decks from harness/fixtures/decks. Each step below is an ordinary answer
// or a debug message the harness `raw` command sends; nothing is edited by hand. The game is
// stored as the API returns it (GET arkham/games/:id, `.game`), so the test decodes it with the
// app's own gameDecoder. The ids the tests name are renamed to readable ones (player-1, loc-study,
// enemy-ghoul, ...; investigators keep the backend's own ids, c01001 and c01002); the map is kept
// in the fixture's `source.ids`.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { execSync } from 'node:child_process'
import { api } from '../lib/api.mjs'
import { HARNESS_ROOT } from '../lib/config.mjs'
import { ensureLogin } from '../flows/login.mjs'

const OUT = resolve(HARNESS_ROOT, '../tests/fixtures/game/the-gathering-2p.json')
const DECKS = ['20344', '20817'] // Roland, Daisy: seat order

await ensureLogin()
const created = await api.createGame({
  scenarioId: '01104', difficulty: 'Standard', playerCount: 2, deckIds: [null, null],
  campaignName: 'smoke fixture', multiplayerVariant: 'Solo', includeTarotReadings: false, options: [],
})
const id = created.id
const fetchGame = async () => (await api.fetchGame(id)).game
const answer = (playerId, choice) => api.update(id, { tag: 'Answer', contents: { choice, playerId } })
const labelOf = (c) => c?.label ?? c?.tag

// Settings, then a deck per seat in order.
for (let guard = 0; guard < 10; guard++) {
  const g = await fetchGame()
  const asks = Object.entries(g.question ?? {})
  if (asks.some(([, q]) => q.tag === 'PickScenarioSettings')) {
    await api.update(id, { tag: 'StandaloneSettingsAnswer', contents: [] })
    continue
  }
  const seat = asks.find(([, q]) => q.tag === 'ChooseDeck')
  if (!seat) break
  const list = JSON.parse(readFileSync(resolve(HARNESS_ROOT, `fixtures/decks/${DECKS[Object.keys(g.investigators).length]}.json`)))
  const deck = await api.newDeck({ deckId: String(list.id), deckName: list.name, deckUrl: null, deckList: list })
  await api.update(id, { tag: 'DeckAnswer', deckId: deck.id, playerId: seat[0], overlay: null })
}

// Answer whatever is asked until `done(game)`: continue each read, keep every opening hand, pick
// the first investigator (Roland) where one is picked, end a turn where `pick` names nothing else.
const KEEP = /^\$?(continue|label.doneWithMulligan)$/
const choicesOf = (q) => (q.tag === 'Read' ? q.readChoices.contents : q.choices ?? q.question?.choices ?? [])
async function playUntil(done, pick = () => -1) {
  for (let guard = 0; guard < 40; guard++) {
    const g = await fetchGame()
    if (done(g)) return g
    const [pid, q] = Object.entries(g.question ?? {})[0] ?? []
    if (!pid) throw new Error('nothing asked')
    const choices = choicesOf(q)
    let i = pick(choices)
    if (i < 0) i = choices.length === 1 || choices[0]?.tag === 'PortraitLabel' ? 0 : choices.findIndex((c) => KEEP.test(String(labelOf(c))) || c.tag === 'EndTurnButton')
    if (i < 0) throw new Error(`no choice to take in ${JSON.stringify(q).slice(0, 600)}`)
    await answer(pid, i)
  }
  throw new Error('gave up after 40 answers')
}
const rolandAsked = (g) => JSON.stringify(g.question?.[g.investigators.c01001?.playerId] ?? null).includes('EndTurnButton')

// Setup up to Roland's first action window.
let g = await playUntil(rolandAsked)

// Round 1: Roland's .38 into his hand, then played as an action. A Ghoul Minion on top of the
// encounter deck, Obscuring Fog under it, for the round 2 Mythos phase to draw: the Ghoul spawns
// engaged with Roland (the lead draws first), the Fog attaches to the Study.
// Guts and Mind over Matter go to Roland's and Daisy's hands for the commit tests.
const playerCard = (inv, code) => [...g.investigators[inv].hand, ...g.investigators[inv].deck].map((c) => c.contents ?? c).find((c) => c.cardCode === code)
const pistol = playerCard('c01001', 'c01006')
const guts = playerCard('c01001', 'c01089')
const mindOverMatter = playerCard('c01002', 'c01036')
const encounterCard = (code) => g.mode.That.encounterDeck.find((c) => c.cardCode === code)
for (const [card, inv] of [[pistol, 'c01001'], [guts, 'c01001'], [mindOverMatter, 'c01002']]) {
  await api.raw(id, { tag: 'DebugMoveCard', contents: [card.id, { tag: 'DebugCardHand', contents: inv }] })
}
for (const code of ['c01168', 'c01160']) {
  await api.raw(id, { tag: 'DebugMoveCard', contents: [encounterCard(code).id, { tag: 'DebugCardDeck', contents: [{ tag: 'EncounterDeck' }, 'DebugDeckTop'] }] })
}
const playsPistol = (choices) => choices.findIndex((c) => JSON.stringify(c).includes(pistol.id))
g = await playUntil((x) => Object.values(x.assets).some((a) => a.cardCode === 'c01006'), playsPistol)

// Both turns end; round 2 runs Mythos, then stops at Roland's action window with the Ghoul engaged.
g = await playUntil((x) => x.investigators.c01001.engagedEnemies?.length > 0 && rolandAsked(x))

// Readable names for the ids the tests name; every other id stays as the backend made it.
const one = (group, code) => Object.values(g[group]).find((e) => e.cardCode === code)
const ids = {
  [g.investigators.c01001.playerId]: 'player-1',
  [g.investigators.c01002.playerId]: 'player-2',
  [one('locations', 'c01111').id]: 'loc-study',
  [one('enemies', 'c01160').id]: 'enemy-ghoul',
  [one('assets', 'c01006').id]: 'asset-pistol',
  [one('treacheries', 'c01168').id]: 'treachery-fog',
  [one('enemies', 'c01160').cardId]: 'card-ghoul',
  [pistol.id]: 'card-pistol',
  [guts.id]: 'card-guts',
  [mindOverMatter.id]: 'card-mind-over-matter',
}
const rename = (v) =>
  typeof v === 'string' ? ids[v] ?? v
  : Array.isArray(v) ? v.map(rename)
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [ids[k] ?? k, rename(x)]))
  : v
const game = rename(g)
mkdirSync(dirname(OUT), { recursive: true })
writeFileSync(OUT, JSON.stringify({
  source: {
    how: 'harness/scripts/capture-smoke-game.mjs',
    capturedOn: new Date().toISOString().slice(0, 10),
    backendCommit: execSync('git rev-parse --short HEAD', { cwd: process.env.ARKHAM_REPO ?? HARNESS_ROOT }).toString().trim(),
    gameId: id,
    ids: Object.fromEntries(Object.entries(ids).map(([real, name]) => [name, real])),
  },
  game,
}, null, 2) + '\n')
console.log(`wrote ${OUT} (game ${id}, phase ${game.phase})`)
for (const [pid, q] of Object.entries(game.question ?? {})) console.log(pid, JSON.stringify(q).slice(0, 300))
