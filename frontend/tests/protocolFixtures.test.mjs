// Backend protocol coverage, from samples the backend's real Aeson encoders
// wrote (`make ui-fixtures` -> tests/fixtures/protocol/samples.json).
// A constructor added on the backend lands here as a sample, and fails these
// tests until the frontend decodes and routes it.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'
import { createServer } from 'vite'

const samples = JSON.parse(readFileSync(resolve('tests/fixtures/protocol/samples.json'), 'utf8'))
const PLAYER = 'player-1'

// The real game the HUD smoke test also starts from (see harness/scripts/capture-smoke-game.mjs
// and the fixture's `source`), decoded with the app's gameDecoder before the tests run.
const SMOKE_GAME = JSON.parse(readFileSync(resolve('tests/fixtures/game/the-gathering-2p.json'), 'utf8'))
let realGame = null
const baseGame = (question) => ({ ...structuredClone(realGame), question: question ? { [PLAYER]: question } : {} })

test('backend protocol fixtures', async (t) => {
  const server = await createServer({ root: resolve('.'), server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' })
  t.after(() => server.close())
  const load = (p) => server.ssrLoadModule(p)
  realGame = await (await load('/src/arkham/types/Game.ts')).gameDecoder.decodePromise(SMOKE_GAME.game)
  const { QuestionType, questionDecoder } = await load('/src/arkham/types/Question.ts')
  const { MessageType, messageDecoder } = await load('/src/arkham/types/Message.ts')
  const { abilityTypeDecoder } = await load('/src/arkham/types/Ability.ts')
  const { targetDecoder } = await load('/src/arkham/types/Target.ts')
  const { interpretGameChoices } = await load('/src/arkham/interpreter/index.ts')
  const { surfaceDrawsAbilities } = await load('/src/arkham/interpreter/interpretGameChoices.ts')
  const { fixtureEntries, rebindFixture } = await load('/src/arkham/ux/components/debug/hudFixtures.ts')

  await t.test('frontend enums list exactly the backend wire tags', () => {
    assert.deepEqual(new Set(Object.values(QuestionType)), new Set(samples.question.tags), 'QuestionType vs Haskell Question')
    assert.deepEqual(new Set(Object.values(MessageType)), new Set(samples.ui.tags), 'MessageType vs Haskell UI')
  })

  const decodeAll = async (kind, decoder) => {
    const failures = []
    for (const [i, sample] of samples[kind].samples.entries()) {
      try { await decoder.decodePromise(sample) } catch (e) { failures.push(`${samples[kind].tags[i]}: ${String(e).slice(0, 300)}`) }
    }
    assert.deepEqual(failures, [], `${kind} samples the frontend cannot decode`)
  }
  await t.test('every Question sample decodes', () => decodeAll('question', questionDecoder))
  await t.test('every UI sample decodes', () => decodeAll('ui', messageDecoder))
  await t.test('every AbilityType sample decodes', () => decodeAll('abilityType', abilityTypeDecoder))
  await t.test('every Target sample decodes', () => decodeAll('target', targetDecoder))

  await t.test('every fixture is interpreted without losing a choice', async () => {
    const failures = []
    const abilityFallbacks = []
    const unowned = []
    for (const entry of fixtureEntries(samples)) {
      let hub
      try {
        const question = await questionDecoder.decodePromise(rebindFixture(entry.question, baseGame(null), PLAYER))
        hub = interpretGameChoices(baseGame(question), PLAYER)
      } catch (e) {
        failures.push(`${entry.name}: ${e?.stack ?? e}`.slice(0, 400))
        continue
      }
      if (hub.conservation.missingIndices.length > 0) failures.push(`${entry.name}: lost ${hub.conservation.missingIndices}`)
      if (entry.name.startsWith('AbilityType/') && hub.allChoices.some((c) => c.isFallback)) abilityFallbacks.push(entry.name)
      for (const c of hub.allChoices) {
        if ((c.kind === 'action' || c.kind === 'trigger') && !surfaceDrawsAbilities(hub.surface, c.kind)) unowned.push(`${entry.name}: ${c.kind} on ${hub.surface}`)
      }
    }
    assert.deepEqual(failures, [])
    // Every ability kind must reach a real HUD slot, not the fallback list.
    assert.deepEqual(abilityFallbacks, [])
    // Every ability goes to a screen that draws it (the docks, the forced modal, the test screen,
    // a choice screen): a card's own ability button is never its only way in.
    assert.deepEqual(unowned, [])
  })
})
