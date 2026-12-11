// One-off board for checking enemy indicators (health bar, tokens, engaged cluster):
// imports the Gathering fixture and places enemies with debug messages.
// Usage: node harness/e2e/enemy-display-setup.mjs  -> prints {gameId, tokens}
import { randomUUID } from 'node:crypto'
import { request } from '../lib/api.mjs'
import { importFixture } from './fixture.mjs'

const file = new URL('./fixtures/gathering-3p.json', import.meta.url).pathname
const { gameId, tokens } = await importFixture(file)
const token = tokens.roland
const raw = (gameMessage) => request('PUT', `arkham/games/${gameId}/raw`, { token, body: { gameMessage } })
const game = () => request('GET', `arkham/games/${gameId}`, { token }).then((r) => r.game)

async function place(iid, code) {
  const before = new Set(Object.keys((await game()).enemies))
  const cardId = randomUUID()
  await raw({ tag: 'CreateCard', contents: [cardId, code] })
  await raw({ tag: 'DebugPlaceCard', contents: [iid, cardId] })
  const g = await game()
  return Object.keys(g.enemies).find((id) => !before.has(id))
}
const target = (eid) => ({ tag: 'EnemyTarget', contents: eid })
const tokensOn = (eid, token, n) => raw({ tag: 'PlaceTokens', contents: [{ tag: 'GameSource' }, target(eid), token, n] })

// Open the house first (act 1 advanced): several locations, so the engaged clusters sit beside neighbours.
{
  const g0 = await game()
  const actId = Object.keys(g0.acts)[0]
  await raw({ tag: 'AdvanceAct', contents: [actId, { tag: 'GameSource' }, 'AdvancedWithClues'] })
  const inner = (q) => (q?.tag === 'QuestionLabel' ? inner(q.question) : q)
  for (let i = 0; i < 20; i++) {
    const g = await game()
    const [pid, q] = Object.entries(g.question)[0] ?? []
    if (!pid || inner(q).tag === 'PlayerWindowChooseOne') break
    const iid = Object.values(g.investigators).find((v) => v.playerId === pid)?.id
    const tok = Object.values(tokens)[0]
    await request('PUT', `arkham/games/${gameId}`, { token: tok, body: { tag: 'Answer', contents: { choice: 0, investigatorId: iid } } }).catch((e) => console.error('answer', String(e).slice(0, 160)))
  }
  const g = await game()
  console.error('locations', Object.values(g.locations).map((l) => l.label ?? l.cardCode).join(','), 'act', Object.keys(g.acts))
  // spread the seats over the new rooms
  const locs = Object.values(g.locations)
  const byCode = (c) => locs.find((l) => l.cardCode === c)?.id
  for (const [iid, code] of [['c01002', 'c01112'], ['c01005', 'c01114']]) {
    const lid = byCode(code)
    if (lid) await raw({ tag: 'MoveTo', contents: { moveSource: { tag: 'GameSource' }, moveTarget: { tag: 'InvestigatorTarget', contents: iid }, moveDestination: { tag: 'ToLocation', contents: lid }, moveMeans: 'Place', moveCost: 'Free', moveAfter: false, movePayAdditionalCosts: true, moveCancelable: false, moveCheckLocation: false } }).catch((e) => console.error('move', String(e).slice(0, 200)))
  }
}
const out = {}
// Roland: three engaged (health 1 / 3 / 5×3 per investigator), damage, doom, exhausted
out.rats = await place('c01001', '01159')
out.ravenous = await place('c01001', '01161')
out.priest = await place('c01001', '01116')
// Daisy: two engaged
out.acolyte = await place('c01002', '01160')
out.icy = await place('c01002', '01161')
// Wendy: one engaged, then let go so it stands on the location
out.loose = await place('c01005', '01161')
out.loose2 = await place('c01005', '01160')
for (const [k, v] of Object.entries(out)) if (!v) console.error('no enemy for', k)
await tokensOn(out.ravenous, 'Damage', 1)
await tokensOn(out.priest, 'Damage', 4)
await tokensOn(out.acolyte, 'Doom', 1)
await tokensOn(out.icy, 'Damage', 2)
await tokensOn(out.icy, 'Clue', 1)
for (const id of [out.loose, out.loose2]) await raw({ tag: 'DisengageEnemy', contents: ['c01005', id] }).catch((e) => console.error('disengage', String(e).slice(0, 200)))
await tokensOn(out.loose, 'Damage', 1)
await tokensOn(out.loose, 'Doom', 2)
await raw({ tag: 'Exhaust', contents: target(out.icy) }).catch((e) => console.error('exhaust', String(e).slice(0, 200)))
const g = await game()
for (const [k, id] of Object.entries(out)) {
  const e = g.enemies[id]
  console.error(k, id, e?.placement?.tag, JSON.stringify(e?.placement?.contents), 'engaged', e?.engagedInvestigators, 'hp', e?.modifiedHealth, 'tokens', JSON.stringify(e?.tokens), 'exh', e?.exhausted)
}
console.log(JSON.stringify({ gameId, tokens }))
