// Which screen asks the lead while an act is on its back side.
//  - A card to add to a campaign deck (Lita Chantler after The Gathering; Dr. Henry Armitage in
//    Spreading Flames) is the scenario's resolution asking after its story: the act that pushed
//    the resolution stays on its back side in the state, but the question is not the act's. It is
//    the generic choice screen's, which shows the card.
//  - A choice the act's back side itself asks, about a card it names (labelCards), is the 진행
//    장면's, and the spotlight carries that card and the question's words.
// The fixture is a real state from a random walk (harness/corpus): Lita's choice after The
// Gathering. The test turns its act to the back side.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const setup = async (t) => {
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const store = new Map()
  globalThis.localStorage ??= { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) }
  const { createPinia, setActivePinia } = await import(new URL('../node_modules/pinia/dist/pinia.js', import.meta.url).href)
  setActivePinia(createPinia())
  const { gameDecoder } = await server.ssrLoadModule('/src/arkham/types/Game.ts')
  const { interpretGameChoices } = await server.ssrLoadModule('/src/arkham/interpreter/index.ts')
  const raw = JSON.parse(readFileSync(new URL('./fixtures/agendaAct/add-card-to-deck.json', import.meta.url), 'utf8'))
  for (const act of Object.values(raw.acts)) act.sequence = [act.sequence[0], 'B']
  return { raw, lead: Object.keys(raw.question)[0], decode: (r) => gameDecoder.decodePromise(r), interpretGameChoices }
}

test('a card to add to a campaign deck is the resolution asking, not the act on its back side', async (t) => {
  const { raw, lead, decode, interpretGameChoices } = await setup(t)
  const hub = interpretGameChoices(await decode(raw), lead)
  assert.equal(hub.agendaAct, null, "the act's spotlight leaves it alone")
  assert.equal(hub.surface, 'genericChoice')
  assert.deepEqual(hub.envelope.promptCards, ['c01117'], 'the generic screen has the card to show')
})

test("an act's back-side choice carries the cards and words its question names", async (t) => {
  const { raw, lead, decode, interpretGameChoices } = await setup(t)
  // The same question as one the act's back side asks itself: no campaign deck in its messages.
  for (const choice of raw.question[lead].question.choices) choice.messages = []
  const spotlight = interpretGameChoices(await decode(raw), lead).agendaAct
  assert.ok(spotlight, "the act on its back side owns the lead's question")
  assert.equal(spotlight.card.kind, 'act')
  assert.deepEqual(spotlight.cards, ['c01117'])
  assert.match(spotlight.prompt ?? '', /^\$label\.addCardToDeck/)
  assert.equal(spotlight.choices.length, 2)
})
