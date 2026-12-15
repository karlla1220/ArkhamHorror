// The 진행 장면's back-side choice shows the cards it is about. A QuestionLabel with labelCards
// (the card to add to a deck: Dr. Henry Armitage in Spreading Flames, Lita Chantler here) put to
// the lead while an act is on its back side is the act's choice (hub.agendaAct), and the
// spotlight carried only its choices: the card and the question's words never showed.
// The fixture is a real state from a random walk (harness/corpus), Lita's choice after The
// Gathering; the test turns its act to the back side.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

test("an act's back-side choice carries the cards and words its question names", async (t) => {
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const store = new Map()
  globalThis.localStorage ??= { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) }
  const { createPinia, setActivePinia } = await import(new URL('../node_modules/pinia/dist/pinia.js', import.meta.url).href)
  setActivePinia(createPinia())
  const { gameDecoder } = await server.ssrLoadModule('/src/arkham/types/Game.ts')
  const { interpretGameChoices } = await server.ssrLoadModule('/src/arkham/interpreter/index.ts')

  const raw = JSON.parse(readFileSync(new URL('./fixtures/agendaAct/add-card-to-deck.json', import.meta.url), 'utf8'))
  const lead = Object.keys(raw.question)[0]
  for (const act of Object.values(raw.acts)) act.sequence = [act.sequence[0], 'B']
  const game = await gameDecoder.decodePromise(raw)

  const spotlight = interpretGameChoices(game, lead).agendaAct
  assert.ok(spotlight, 'the act on its back side owns the lead\'s question')
  assert.equal(spotlight.card.kind, 'act')
  assert.deepEqual(spotlight.cards, ['c01117'])
  assert.match(spotlight.prompt ?? '', /^\$label\.addCardToDeck/)
  assert.equal(spotlight.choices.length, 2)
})
