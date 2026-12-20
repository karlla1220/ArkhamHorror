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
