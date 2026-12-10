import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

test('every seat reads the same choices the interpreter does, whatever wraps the question', async t => {
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const { choices } = await server.ssrLoadModule('/src/arkham/types/Game.ts')
  const { interpretGameChoices } = await server.ssrLoadModule('/src/arkham/interpreter/index.ts')

  const label = (l) => ({ tag: 'Label', label: l, messages: [] })
  // ActiveCost.hs asks a cost-paying seat through PayCostQuestion.
  const payCost = { tag: 'PayCostQuestion', cost: { tag: 'ResourceCost', contents: 1 }, question: { tag: 'ChooseOne', choices: [label('a'), label('b')] } }
  // ChooseOneFromEach is decoded with its groups flattened into `choices`.
  const fromEach = { tag: 'ChooseOneFromEach', choices: [label('a'), label('b'), label('c')] }

  for (const [question, n] of [[payCost, 2], [fromEach, 3]]) {
    const game = { question: { p1: question }, investigators: {} }
    assert.equal(choices(game, 'p1').length, n, question.tag)
    assert.equal(interpretGameChoices(game, 'p1').allChoices.length, n, question.tag)
  }
})
