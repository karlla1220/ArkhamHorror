// Which screen asks the lead while an act is on its back side.
//  - While a resolution runs (scenario.inResolution), every question it asks is the scenario's:
//    the act that pushed the resolution (The Gathering's act 3, Spreading Flames' Blaze of Glory)
//    stays on its back side in the state, but a card to add to a deck (Lita Chantler, Dr. Henry
//    Armitage) or a plain choice (Spreading Flames' r2/r3) is not the act's. The card one goes
//    to the generic choice screen, which shows the card.
//  - Outside a resolution, a choice the act's back side asks about a card it names (labelCards:
//    Huntress of the Eztli 1b asks who takes control of Alejandro Vela) is the 진행 장면's, and the
//    spotlight carries that card and the question's words.
// The fixture is a real state from a random walk (harness/corpus): Lita's choice after The
// Gathering, inResolution set. The tests turn its act to the back side.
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
  const lead = Object.keys(raw.question)[0]
  return { raw, lead, hub: async (r) => interpretGameChoices(await gameDecoder.decodePromise(r), lead) }
}

test('a card to add to a deck during a resolution is the scenario asking, not the act on its back side', async (t) => {
  const { raw, hub } = await setup(t)
  assert.equal(raw.mode.That.inResolution, true)
  const h = await hub(raw)
  assert.equal(h.agendaAct, null, "the act's spotlight leaves it alone")
  assert.equal(h.surface, 'genericChoice')
  assert.deepEqual(h.envelope.promptCards, ['c01117'], 'the generic screen has the card to show')
})

test("a resolution's plain choice (Spreading Flames' r2/r3) is not the act's either", async (t) => {
  const { raw, lead, hub } = await setup(t)
  raw.question[lead] = {
    tag: 'ChooseOne',
    choices: [
      { tag: 'Label', label: 'r2', messages: [] },
      { tag: 'Label', label: 'r3', messages: [] },
    ],
  }
  const h = await hub(raw)
  assert.equal(h.agendaAct, null)
  assert.equal(h.surface, 'genericChoice')
})

test("outside a resolution, an act's back-side choice carries the cards and words its question names", async (t) => {
  const { raw, hub } = await setup(t)
  raw.mode.That.inResolution = false
  const spotlight = (await hub(raw)).agendaAct
  assert.ok(spotlight, "the act on its back side owns the lead's question")
  assert.equal(spotlight.card.kind, 'act')
  assert.deepEqual(spotlight.cards, ['c01117'])
  assert.match(spotlight.prompt ?? '', /^\$label\.addCardToDeck/)
  assert.equal(spotlight.choices.length, 2)
})
