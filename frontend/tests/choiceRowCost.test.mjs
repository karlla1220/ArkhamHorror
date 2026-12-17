import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

test('a choice row reads its cost, limit and granting card from the backend', async t => {
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const { choiceCostHtml, choiceLimitText, choiceGrantedBy, useTokenTagHtml } = await server.ssrLoadModule('/src/arkham/interpreter/choiceDisplay.ts')
  const words = { 'label.cost.separator': ', ', 'label.cost.useIconCount': '{count} 소비', 'hud.picker.limitPer.PerTurn': 'per turn {count}' }
  const tr = (key, params) => (words[key] ?? key).replace('{count}', String(params?.count ?? ''))
  const te = (key) => key in words

  // Actions as icons, one per action; the rest in words.
  const two = choiceCostHtml({ tag: 'Costs', contents: [{ tag: 'ActionCost', contents: 2 }, { tag: 'ExhaustCost', contents: null }] }, tr)
  assert.equal((two.match(/<span/g) ?? []).length, 2)
  assert.match(two, /label\.cost\.exhaust/)
  assert.equal(choiceCostHtml({ tag: 'ActionCost', contents: 0 }, tr), null)
  assert.equal(choiceCostHtml(null, tr), null)

  // A use with an icon (Ammo) reads as icon and count; one without (Offering) stays in words.
  const ammo = choiceCostHtml({ tag: 'UseCost', contents: [null, 'Ammo', 1] }, tr)
  assert.match(ammo, /<svg class="use-icon"[^>]*aria-label="token\.Ammo"/)
  assert.match(ammo, /<\/svg>1 소비$/)
  assert.doesNotMatch(useTokenTagHtml('Offering', 2, tr), /<svg/)
  assert.match(useTokenTagHtml('Supply', 3, tr), /<\/svg>3$/)

  // A limit is said only for the periods this locale names.
  assert.equal(choiceLimitText({ scope: 'PlayerLimit', per: 'PerTurn', count: 1 }, tr, te), 'per turn 1')
  assert.equal(choiceLimitText({ scope: 'PlayerLimit', per: 'PerWindow', count: 1 }, tr, te), null)

  // An act's ability on a location names the act; a card's own ability names nothing.
  const dbCards = { dbCardsIndex: new Map([['03048', { name: '커튼콜' }]]) }
  const lobby = { kind: 'location', id: 'l1', cardCode: 'c03049' }
  assert.equal(choiceGrantedBy({ ability: { cardCode: '03048' }, sourceRef: lobby, isBasic: false }, dbCards), '커튼콜')
  assert.equal(choiceGrantedBy({ ability: { cardCode: '03049' }, sourceRef: lobby, isBasic: false }, dbCards), null)
})
