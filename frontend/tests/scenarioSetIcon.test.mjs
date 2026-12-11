import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

test('a scenario finds its encounter-set icon from the reference card', async t => {
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const { scenarioSetIconPath } = await server.ssrLoadModule('/src/arkham/scenarioSetIcon.ts')
  // Most sets: the code with hyphens.
  assert.equal(scenarioSetIconPath('the_house_always_wins'), 'encounter-sets/the-house-always-wins.png')
  // A few are filed under another name (The Gathering's code is "torch").
  assert.equal(scenarioSetIconPath('torch'), 'encounter-sets/the-gathering.png')
  assert.equal(scenarioSetIconPath('the_pit_of_despair'), 'encounter-sets/grotto-of-despair.png')
  // No set named: no icon (the caller shows the reference card).
  assert.equal(scenarioSetIconPath(undefined), null)
  assert.equal(scenarioSetIconPath(''), null)
})
