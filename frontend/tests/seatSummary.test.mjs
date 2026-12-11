import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

test('a seat summary is that seat\'s own interpretation', async t => {
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const { interpretGameChoices, interpretSeatOf } = await server.ssrLoadModule('/src/arkham/interpreter/index.ts')

  const ability = (type, windowTag) => ({
    tag: 'AbilityLabel', investigatorId: 'inv-2',
    windows: [{ windowType: { tag: windowTag, contents: null } }],
    ability: { type, source: { tag: 'ActSource', contents: 'c01110' }, index: 1 },
  })
  const skip = { tag: 'SkipTriggersButton', investigatorId: 'inv-2' }
  const game = (question, skillTest = null) => ({
    phase: 'InvestigationPhase',
    skillTest,
    investigators: { 'inv-1': { id: 'inv-1', playerId: 'p1' }, 'inv-2': { id: 'inv-2', playerId: 'p2' } },
    question: { p1: { tag: 'ChooseOne', choices: [] }, p2: question },
  })
  const cases = {
    // An objective that is forced: the seat's own reading files it under objectives.
    objectiveForced: game({ tag: 'ChooseOne', isWindow: true, choices: [ability({ tag: 'Objective', abilityType: { tag: 'ForcedAbility' } }, 'EnemyDefeated'), skip] }),
    // A reaction to the revealed token during a test.
    skillTestReaction: game(
      { tag: 'ChooseOne', isWindow: true, choices: [ability({ tag: 'ReactionAbility' }, 'RevealChaosToken'), skip] },
      { id: 'st', investigator: 'inv-1', step: 'ResolveChaosSymbolEffectsStep' },
    ),
  }
  for (const [name, g] of Object.entries(cases)) {
    const summary = interpretGameChoices(g, 'p1').seatQuestions.find((s) => s.playerId === 'p2')
    const own = interpretGameChoices(g, 'p2')
    assert.equal(summary.surface, own.surface, name)
    assert.equal(summary.hasForced, own.allChoices.some((c) => c.kind === 'trigger' && c.triggerKind === 'forced'), name)
    // Read once per game state: every caller gets the same seat, a new state a new reading.
    assert.equal(interpretSeatOf(g, 'p2'), interpretSeatOf(g, 'p2'), name)
    assert.equal(interpretGameChoices(g, 'p1').allChoices, interpretSeatOf(g, 'p1').allChoices, name)
    assert.notEqual(interpretSeatOf({ ...g }, 'p2'), interpretSeatOf(g, 'p2'), name)
  }
})
