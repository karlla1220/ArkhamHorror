import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

test('a window held when its card was muted is let go once answered, though the next one reads the same', async (t) => {
  globalThis.localStorage ??= { getItem: () => null, setItem: () => {}, removeItem: () => {} }
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const { answerHeld, isHeld, releaseHeld, setMuted } = await server.ssrLoadModule('/src/arkham/muteCard.ts')
  const MIND = { tag: 'WindowChooseOne', choices: ['c01036', 'skip'] }
  const at = (scenarioSteps, question) => ({ id: 'g', scenarioSteps, question, investigators: { c02002: { playerId: 'p' } } })
  // The request itself has no server here; the hold is set before it goes out.
  const mute = () => setMuted(at(43, { p: MIND }), 'c02002', 'c01036', true).catch(() => {})

  await mute()
  releaseHeld(at(43, { p: { ...MIND } }))
  assert.equal(isHeld('p'), true, 'the window on screen stays')
  releaseHeld(at(44, { p: { ...MIND } }))
  assert.equal(isHeld('p'), true, "another seat's answer does not take it away")
  answerHeld(44)
  releaseHeld(at(44, { p: { ...MIND } }))
  assert.equal(isHeld('p'), true, 'not passed again while the answer is in flight')
  releaseHeld(at(45, { p: { ...MIND } }))
  assert.equal(isHeld('p'), false, 'the next window, word for word the same, is passed')

  await mute()
  releaseHeld(at(44, { p: { tag: 'ChooseOne', choices: ['commit'] } }))
  releaseHeld(at(45, { p: { ...MIND } }))
  assert.equal(isHeld('p'), false, 'and so is one after another question')
})

test('a card is passed in the situations it is muted in: a skill test, outside one, or both', async (t) => {
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const { mutedCardCodes, passedCardCodes, muteScopes } = await server.ssrLoadModule('/src/arkham/interpreter/index.ts')
  const perCardSettings = {
    c01080: { cardOptions: { uiMuted: true, uiMuteScope: 'test' } },
    c02020: { cardOptions: { uiMuted: true, uiMuteScope: 'outside' } },
    c01036: { cardOptions: { uiMuted: true } }, // muted before there was a choice: both
    c01030: { cardOptions: { uiMuted: true, uiMuteScope: '', uiMutedInTestsOnly: true } }, // both, written after the old switch
    c01021: { cardOptions: { uiMuted: true, uiMutedInTestsOnly: true } }, // the old switch alone: in tests
    c01088: { cardOptions: { uiMuteScope: 'test' } }, // unmuted: a scope left behind means nothing
  }
  const game = (skillTest) => ({ skillTest, investigators: { c01001: { playerId: 'p', settings: { perCardSettings } } } })
  const sorted = (set) => [...set].sort()
  assert.deepEqual(sorted(mutedCardCodes(game(null), 'p')), ['c01021', 'c01030', 'c01036', 'c01080', 'c02020'])
  assert.deepEqual(sorted(passedCardCodes(game({ id: 'st' }), 'p')), ['c01021', 'c01030', 'c01036', 'c01080'], 'in a test')
  assert.deepEqual(sorted(passedCardCodes(game(null), 'p')), ['c01030', 'c01036', 'c02020'], 'outside one')
  assert.deepEqual(muteScopes(game(null), 'p', 'c02020'), { test: false, outside: true })
  assert.deepEqual(muteScopes(game(null), 'p', 'c01088'), { test: false, outside: false })
})
