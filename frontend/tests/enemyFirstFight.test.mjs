import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

test('enemy-first fight reads target questions the way the engine asks them', async t => {
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const { questionChoices, fightTargetOf, reachedTargets } = await server.ssrLoadModule('/src/arkham/composables/useEnemyFirstFight.ts')

  // Investigator/Runner.hs ChooseFightEnemy: chooseOne of FightLabel per enemy.
  const target = { tag: 'ChooseOne', choices: [
    { tag: 'FightLabel', enemyId: 'e1', messages: [] },
    { tag: 'FightLabelWithSkill', enemyId: 'e2', skillType: 'SkillWillpower', messages: [] },
  ] }
  assert.deepEqual(questionChoices(target).map(fightTargetOf), ['e1', 'e2'])

  // Wrapped questions are looked through.
  const labelled = { tag: 'QuestionLabel', label: 'x', card: null, question: target }
  assert.deepEqual(questionChoices(labelled).map(fightTargetOf), ['e1', 'e2'])

  // A mode question before the target one (Cookie's Custom .32) has no fight targets.
  const mode = { tag: 'ChooseOne', choices: [{ tag: 'Label', label: '$cookiesCustom32.a', messages: [] }, { tag: 'Label', label: '$cookiesCustom32.b', messages: [] }] }
  assert.deepEqual(questionChoices(mode).map(fightTargetOf), [null, null])

  // Evading goes the same way: the evade target question names the enemy too.
  assert.equal(fightTargetOf({ tag: 'EvadeLabel', enemyId: 'e3', messages: [] }), 'e3')

  // Investigating goes the same way: Local Map asks between locations (TargetLabel).
  assert.equal(fightTargetOf({ tag: 'TargetLabel', target: { tag: 'LocationTarget', contents: 'l1' }, messages: [] }), 'l1')
  // No question, a test started at once (Flashlight, a weapon with one enemy in reach): its target.
  assert.deepEqual(reachedTargets({ status: 'ok', question: null, skillTest: { target: { tag: 'LocationTarget', contents: 'l2' } } }), new Set(['l2']))
  assert.deepEqual(reachedTargets({ status: 'ok', question: null, skillTest: { target: { tag: 'EnemyTarget', contents: 'e4' } } }), new Set(['e4']))
  assert.equal(reachedTargets({ status: 'unknown', reason: 'x', question: null, skillTest: null }), null)

  // Something that is not a question at all.
  assert.equal(questionChoices(null), null)
  assert.equal(questionChoices({ tag: 'ChooseAmounts' }), null)
})
