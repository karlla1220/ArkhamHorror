import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

test('massive enemies are read off the printed keyword line', async t => {
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const { isMassiveCard, isMassiveClosingIn } = await server.ssrLoadModule('/src/arkham/interpreter/massiveEnemy.ts')
  const cards = JSON.parse(readFileSync(new URL('../public/cards.json', import.meta.url)))
  const byCode = (c) => cards.find((x) => x.code === c)
  assert.equal(isMassiveCard(byCode('03060')), true) // Royal Emissary: "Massive. Hunter. Retaliate"
  assert.equal(isMassiveCard(byCode('03088')), true) // Beast of Aldebaran: "Massive."
  assert.equal(isMassiveCard(byCode('01161')), false)
  assert.equal(isMassiveCard({ real_text: 'Deal 1 damage to each non-Massive enemy.' }), false)
  const beast = byCode('03088')
  assert.equal(isMassiveClosingIn({ exhausted: false, engagedInvestigators: ['a'] }, beast), true)
  assert.equal(isMassiveClosingIn({ exhausted: false, engagedInvestigators: ['a'] }, byCode('01161')), false)
  assert.equal(isMassiveClosingIn({ exhausted: false, engagedInvestigators: [] }, beast), false)
})
