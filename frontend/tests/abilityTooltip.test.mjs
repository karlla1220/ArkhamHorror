import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

test('an ability tooltip whose key has no message is not printed as the key', async t => {
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const { formatAbilityTooltipHtml } = await server.ssrLoadModule('/src/arkham/interpreter/choiceDisplay.ts')
  const messages = { 'scenario.tooltip.known': 'Resign.' }
  const tr = (key) => messages[key] ?? key

  assert.equal(formatAbilityTooltipHtml('$scenario.tooltip.parlor.resign', tr), null)
  assert.equal(formatAbilityTooltipHtml('$scenario.tooltip.known', tr), 'Resign.')
  assert.equal(formatAbilityTooltipHtml(null, tr), null)
})
