import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

test('a question only ever put to the lead is known by its header', async t => {
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const { unwrapQuestion } = await server.ssrLoadModule('/src/arkham/interpreter/protocolEnvelope.ts')

  const choose = { tag: 'ChooseOne', choices: [{ tag: 'Label', label: 'r1', messages: [] }] }

  // The turn-order questions are the lead's by their own header, no mark needed.
  const roundTurn = unwrapQuestion({ tag: 'QuestionLabel', label: '$label.choosePlayerToTakeTurn', cards: [], question: choose })
  assert.equal(roundTurn.isLeadChoice, true)
  assert.deepEqual(roundTurn.labels, ['$label.choosePlayerToTakeTurn'])
  const plain = unwrapQuestion({ tag: 'QuestionLabel', label: '$label.chooseCard', cards: [], question: choose })
  assert.equal(plain.isLeadChoice, false)
  assert.equal(unwrapQuestion(choose).isLeadChoice, false)
})
