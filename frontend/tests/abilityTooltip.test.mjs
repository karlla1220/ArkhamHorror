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

test("an investigator's end turn button is not described by their card text", async t => {
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const { formatChoiceDescriptionHtml } = await server.ssrLoadModule('/src/arkham/interpreter/choiceDisplay.ts')
  const dbCards = { getDbCard: (code) => (code === '01001' ? { text: '[reaction] 당신이 적을 하나 쓰러뜨린 후…' } : null) }
  const roland = { kind: 'investigator', id: 'c01001', cardCode: 'c01001' }
  const tr = (key) => key

  // Round 41: Roland's portrait picker described "차례 마치기" with Roland's reaction.
  const endTurn = { message: { tag: 'EndTurnButton', investigatorId: 'c01001' }, ability: null, sourceRef: roland, isFallback: false }
  assert.equal(formatChoiceDescriptionHtml(endTurn, tr, dbCards), null)

  // His own ability without an engine tooltip still reads his card.
  const ability = { message: { tag: 'AbilityLabel' }, ability: { tooltip: null }, sourceRef: roland, isFallback: false }
  assert.match(formatChoiceDescriptionHtml(ability, tr, dbCards), /쓰러뜨린 후/)
})
