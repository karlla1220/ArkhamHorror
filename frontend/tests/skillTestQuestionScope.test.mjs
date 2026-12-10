import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { readFileSync } from 'node:fs'

test('a question asked during a skill test is the test\'s only when it is about the test', async t => {
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const { questionConcernsSkillTest, unwrapQuestion } = await server.ssrLoadModule('/src/arkham/interpreter/index.ts')

  const game = { skillTest: { id: 'st', investigator: 'inv-1' } }
  const ability = (windowTag) => ({
    tag: 'AbilityLabel', investigatorId: 'inv-1',
    windows: [{ windowType: { tag: windowTag, contents: null } }],
    ability: { type: { tag: 'ReactionAbility' }, source: { tag: 'ActSource', contents: 'c01110' }, index: 1 },
  })
  const concerns = (question) => questionConcernsSkillTest(game, unwrapQuestion(question))

  // The act's objective, offered because an enemy was defeated: not the test's.
  assert.equal(concerns({ tag: 'ChooseOne', isWindow: true, choices: [ability('EnemyDefeated'), { tag: 'SkipTriggersButton', investigatorId: 'inv-1' }] }), false)
  // A card's (or an act's) own labels: not the test's.
  assert.equal(concerns({ tag: 'ChooseOne', choices: [{ tag: 'Label', label: 'r1', messages: [] }, { tag: 'Label', label: 'r2', messages: [] }] }), false)
  // A reaction to the revealed token: the test's.
  assert.equal(concerns({ tag: 'ChooseOne', isWindow: true, choices: [ability('RevealChaosToken'), { tag: 'SkipTriggersButton', investigatorId: 'inv-1' }] }), true)
  // The test's own fast window, a fast card played into it: the test's.
  assert.equal(concerns({ tag: 'ChooseOne', isWindow: true, choices: [{ tag: 'TargetLabel', target: { tag: 'CardIdTarget', contents: 'c' }, messages: [{ tag: 'InitiatePlayCardWithWindows' }] }] }), true)
  // Another seat's commit window at the commit step (Investigator/Runner.hs: targetLabel card [SkillTestCommitCard iid card, …]): the test's.
  const commitGame = { skillTest: { id: 'st', investigator: 'inv-1', step: 'CommitCardsFromHandToSkillTestStep' } }
  assert.equal(
    questionConcernsSkillTest(commitGame, unwrapQuestion({ tag: 'ChooseOne', choices: [
      { tag: 'TargetLabel', target: { tag: 'CardIdTarget', contents: 'deduction' }, messages: [{ tag: 'SkillTestMessage', contents: { tag: 'SkillTestCommitCard_', contents: ['inv-2', {}] } }] },
      { tag: 'Label', label: 'Done', messages: [] },
    ] })),
    true,
  )
  // Drawing the token: the test's.
  assert.equal(concerns({ tag: 'ChooseOne', choices: [{ tag: 'StartSkillTestButton', investigatorId: 'inv-1' }] }), true)
  // No test open: nothing is.
  assert.equal(questionConcernsSkillTest({ skillTest: null }, unwrapQuestion({ tag: 'ChooseOne', choices: [{ tag: 'StartSkillTestButton', investigatorId: 'inv-1' }] })), false)

  // Audit, as with leadOnlyQuestions: every timing point named here is still one the engine has.
  // Re-run after pulling backend changes from official/main.
  const { SKILL_TEST_WINDOWS } = await server.ssrLoadModule('/src/arkham/interpreter/index.ts')
  const windowHs = readFileSync(fileURLToPath(new URL('../../backend/arkham-api/library/Arkham/Window.hs', import.meta.url)), 'utf8')
  const missing = [...SKILL_TEST_WINDOWS].filter((name) => !new RegExp(`[|=]\\s*${name}\\b`).test(windowHs))
  assert.deepEqual(missing, [], 'timing points no longer in Arkham/Window.hs: review SKILL_TEST_WINDOWS')
})
