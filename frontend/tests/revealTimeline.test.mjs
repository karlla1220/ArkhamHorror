import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const root = fileURLToPath(new URL('..', import.meta.url))
const viteServer = (t) => {
  const server = createServer({ root, appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(async () => (await server).close())
  return server
}

test('an update that went back to an earlier step of the scenario is an undo', async t => {
  const server = await viteServer(t)
  const { updateStep, wentBack } = await server.ssrLoadModule('/src/arkham/types/Game.ts')
  // The wire payload, before decoding: the step counter and the scenario it counts in.
  const at = (steps, scenario = 'c01104') => updateStep({ scenarioSteps: steps, mode: { That: { id: scenario } } })

  assert.deepEqual(at(86), { scenario: 'c01104', steps: 86 })
  // An undo from round 7 back to before the agenda advanced.
  assert.equal(wentBack(at(86), at(80)), true)
  // Play moving on, or a redo.
  assert.equal(wentBack(at(80), at(81)), false)
  assert.equal(wentBack(at(86), at(86)), false)
  // StartScenario sets the counter back to 0 for the next scenario: not an undo.
  assert.equal(wentBack(at(120, 'c01104'), at(1, 'c01120')), false)
  // Nothing known yet, or a payload without a counter.
  assert.equal(wentBack(null, at(1)), false)
  assert.equal(updateStep({}), null)
})
