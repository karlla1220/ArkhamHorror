import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

test('a held reveal and an enemy attack read the same in every seat', async t => {
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const { isEnemyAttacking, questionsBehindReveal } = await server.ssrLoadModule('/src/arkham/types/Game.ts')

  const choose = { tag: 'ChooseOne', choices: [] }
  const question = { roland: choose, daisy: choose, wendy: choose }

  // Behind Wendy's reveal only Wendy's question waits; the others still show whom the table waits on.
  assert.deepEqual(Object.keys(questionsBehindReveal(question, 'wendy', false)), ['roland', 'daisy'])
  // Solo answers every seat, so every question waits.
  assert.deepEqual(questionsBehindReveal(question, 'wendy', true), {})

  // Roland assigns the Ghoul Priest's damage: every seat sees the priest attacking.
  const assign = { tag: 'QuestionWithSource', source: { tag: 'EnemyAttackSource', contents: 'priest' }, tooltip: null, question: choose }
  const game = { enemyAttackTargets: [], question: { roland: assign, daisy: choose, wendy: choose } }
  assert.equal(isEnemyAttacking(game, 'priest'), true)
  assert.equal(isEnemyAttacking(game, 'minion'), false)
  assert.equal(isEnemyAttacking({ enemyAttackTargets: [{ enemy: 'minion', target: {} }], question: {} }, 'minion'), true)
})
