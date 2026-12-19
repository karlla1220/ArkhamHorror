import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

/* The advice prefetch on the campaign's continue screen and the upgrade screen
 * build their advisor request with the same functions (deckUpgrade/adviceRequest.ts);
 * for the advisor's answer cache to serve the second, the two bodies must be equal. */

const publicFile = (name) => JSON.parse(readFileSync(new URL(`../public/${name}`, import.meta.url), 'utf8'))

const ROLAND = ['01006', '01007', '01097', '01016', '01016', '01017', '01017', '01018', '01018', '01088', '01088', '01023', '01023']
const nextScenario = { tag: 'ScenarioStep', contents: 'c01120' }

/* The game as each screen sees it: only the campaign step differs. */
const game = (step) => ({
  id: 'g1',
  investigators: {
    c01001: { id: 'c01001', cardCode: 'c01001', name: { title: 'Roland Banks' }, playerId: 'p1', xp: 5, spentXp: 1, physicalTrauma: 1, mentalTrauma: 0, deckUrl: undefined, taboo: undefined },
    c01002: { id: 'c01002', cardCode: 'c01002', name: { title: 'Daisy Walker' }, playerId: 'p2', xp: 5, spentXp: 1, physicalTrauma: 0, mentalTrauma: 0 },
  },
  campaign: {
    id: '01',
    name: 'The Night of the Zealot',
    step,
    completedSteps: [{ tag: 'PrologueStep' }, { tag: 'ScenarioStep', contents: 'c01104' }],
    decks: { c01001: ROLAND.map((code) => ({ cardCode: `c${code}` })) },
  },
})

test('the prefetch and the upgrade screen send the same advice request', async (t) => {
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const a = await server.ssrLoadModule('/src/arkham/deckUpgrade/adviceRequest.ts')
  const { arkhamDbCardSource } = await server.ssrLoadModule('/src/arkham/deckUpgrade/arkhamDbSource.ts')
  const cards = publicFile('cards_en.json')
  const source = arkhamDbCardSource(cards, publicFile('taboos.json'))
  const implemented = cards.map((c) => ({ cardCode: `c${c.code}` }))
  const name = (step) => `name of ${step.tag}:${JSON.stringify(step.contents ?? null)}`

  // The continue screen holds the next step itself; the lead's "Upgrade Decks" wraps it.
  const atContinue = game({ tag: 'ContinueCampaignStep', contents: { nextStep: nextScenario, canUpgradeDecks: true } })
  const atUpgrade = game({ tag: 'UpgradeDeckStep', contents: { tag: 'ContinueCampaignStep', contents: { nextStep: nextScenario, canUpgradeDecks: true } } })
  assert.deepEqual(a.nextStepAfterUpgrade(atUpgrade.campaign.step), nextScenario)

  const body = (g, next) => {
    const inv = g.investigators.c01001
    const session = a.upgradeSession(g, inv, null, source, implemented)
    return a.adviceRequest(g, inv, null, session, { lang: 'ko', guide: 'A guide.', campaign: a.campaignInfo(g, next, name) })
  }
  const prefetched = body(atContinue, nextScenario) // ContinueCampaign.vue passes its own step
  const asked = body(atUpgrade, a.nextStepAfterUpgrade(atUpgrade.campaign.step)) // InAppUpgrade.vue
  assert.deepEqual(prefetched, asked)
  assert.equal(JSON.stringify(prefetched), JSON.stringify(asked))

  assert.equal(prefetched.xpAvailable, 4)
  assert.deepEqual(prefetched.campaign, { name: 'The Night of the Zealot', played: `name of ScenarioStep:"c01104"`, next: `name of ScenarioStep:"c01120"` })
  assert.deepEqual(prefetched.team, [{ code: '01002', name: 'Daisy Walker' }])
  // The Night of the Zealot draws on the core sets and Return to the Night of the Zealot only.
  assert.ok(prefetched.candidates.length > 0 && prefetched.candidates.every((c) => Number(c) < 2000 || (Number(c) >= 50001 && Number(c) <= 50046)))
  assert.ok(prefetched.candidates.some((c) => Number(c) >= 50001))
})

/* A deck loaded from ArkhamDB comes back from our server with the game's card ids
 * ("c01001"), not ArkhamDB codes: read as is, the investigator resolved to nothing,
 * every candidate failed deck access, and the advisor answered without asking. */
test('a saved deck from ArkhamDB keeps its candidates', async (t) => {
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const a = await server.ssrLoadModule('/src/arkham/deckUpgrade/adviceRequest.ts')
  const { arkhamDbCardSource } = await server.ssrLoadModule('/src/arkham/deckUpgrade/arkhamDbSource.ts')
  const cards = publicFile('cards_en.json')
  const source = arkhamDbCardSource(cards, publicFile('taboos.json'))
  const implemented = cards.map((c) => ({ cardCode: `c${c.code}` }))

  const g = game({ tag: 'ContinueCampaignStep', contents: { nextStep: nextScenario, canUpgradeDecks: true } })
  const inv = { ...g.investigators.c01001, deckUrl: 'https://arkhamdb.com/api/public/deck/1' }
  // As GET /decks returns it (Arkham.Decklist.Type's ToJSON).
  const saved = { id: 'd1', name: 'Roland', url: inv.deckUrl, list: { investigator_code: 'c01001', investigator_name: 'Roland Banks', slots: Object.fromEntries(ROLAND.map((c) => [`c${c}`, 1])), sideSlots: { c01088: 1 }, meta: '{}', taboo_id: null, url: inv.deckUrl } }

  const session = a.upgradeSession(g, inv, saved, source, implemented)
  assert.equal(session.prev.investigator_code, '01001')
  assert.deepEqual(session.prev.sideSlots, { '01088': 1 })
  assert.ok(session.pool.length > 0)
  const body = a.adviceRequest(g, inv, saved, session, { lang: 'ko' })
  assert.equal(body.deck.investigator_code, '01001')
  assert.deepEqual(body.deck.sideSlots, { '01088': 1 })
  assert.deepEqual(body.candidates, session.pool)
})

test('a Researched card is offered once the campaign log records its research', async (t) => {
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const a = await server.ssrLoadModule('/src/arkham/deckUpgrade/adviceRequest.ts')
  const { cardDefDecoder } = await server.ssrLoadModule('/src/arkham/types/CardDef.ts')
  const { arkhamDbCardSource } = await server.ssrLoadModule('/src/arkham/deckUpgrade/arkhamDbSource.ts')
  const source = arkhamDbCardSource(publicFile('cards_en.json'), publicFile('taboos.json'))
  // As GET /arkham/cards sends it.
  const def = { cardCode: 'c02262', name: { title: 'Strange Solution', subtitle: 'Restorative Concoction' }, level: 4, cardType: 'AssetType', classSymbols: ['Seeker'], keywords: [{ tag: 'Researched', contents: { tag: 'YouHaveIdentifiedTheSolution' } }], art: '02262' }
  const card = cardDefDecoder.decode(def).value
  assert.deepEqual([card.keywords, card.researched], [['Researched'], 'YouHaveIdentifiedTheSolution'])

  const g = game({ tag: 'ContinueCampaignStep', contents: { nextStep: nextScenario } })
  const inv = g.investigators.c01002
  g.campaign.id = '02'
  g.campaign.decks.c01002 = [{ cardCode: 'c02021' }, { cardCode: 'c01088' }]
  const pool = (log) => a.upgradeSession({ ...g, campaign: { ...g.campaign, log } }, inv, null, source, [card]).pool
  const key = { tag: 'YouHaveIdentifiedTheSolution' }
  assert.deepEqual(pool({ recorded: [], recordedCounts: [] }), [])
  assert.deepEqual(pool({ recorded: [key], recordedCounts: [] }), ['02262'])
  assert.deepEqual(pool({ recorded: [], recordedCounts: [[key, 2]] }), ['02262'])
})
