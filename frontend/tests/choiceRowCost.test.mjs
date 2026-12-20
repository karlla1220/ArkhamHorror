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

  // Every unrevealed place's move carries CostToEnterUnrevealed: said only when entering costs something.
  const enter = (cost) => choiceCostHtml({ tag: 'NonBlankedCost', contents: { tag: 'CostToEnterUnrevealed', contents: cost } }, tr)
  assert.equal(enter({ tag: 'Free' }), null)
  assert.match(enter({ tag: 'ClueCost', contents: { tag: 'Static', contents: 1 } }), /costToEnterUnrevealed/)

  // A limit is said only for the periods this locale names.
  assert.equal(choiceLimitText({ scope: 'PlayerLimit', per: 'PerTurn', count: 1 }, tr, te), 'per turn 1')
  assert.equal(choiceLimitText({ scope: 'PlayerLimit', per: 'PerWindow', count: 1 }, tr, te), null)

  // An act's ability on a location names the act; a card's own ability names nothing.
  const dbCards = { dbCardsIndex: new Map([['03048', { name: '커튼콜' }]]) }
  const lobby = { kind: 'location', id: 'l1', cardCode: 'c03049' }
  assert.equal(choiceGrantedBy({ ability: { cardCode: '03048' }, sourceRef: lobby, isBasic: false }, dbCards), '커튼콜')
  assert.equal(choiceGrantedBy({ ability: { cardCode: '03049' }, sourceRef: lobby, isBasic: false }, dbCards), null)
})

test('a basic test row reads its numbers from state; an asset row its limit and uses', async t => {
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const { basicTestHint, choiceRowTagsHtml } = await server.ssrLoadModule('/src/arkham/interpreter/choiceDisplay.ts')
  const tr = (key, p) => `${key}${p ? JSON.stringify(p) : ''}`
  const game = {
    investigators: { i1: { location: 'l1', combat: 4, intellect: 3, agility: 2 } },
    locations: { l1: { shroud: 2, tokens: { Clue: 1 } } },
    enemies: { e1: { modifiedFight: 2, modifiedEvade: 2 } },
    assets: { a1: { tokens: { Ammo: 4 } } },
  }
  const inv = { isBasic: true, actionCategory: 'investigate', sourceRef: { kind: 'location', id: 'l1' } }
  assert.match(basicTestHint(inv, game, 'i1', tr), /investigateHint.*"skillValue":3.*"shroud":2.*"clues":1/)
  const fight = { isBasic: true, actionCategory: 'fight', sourceRef: { kind: 'enemy', id: 'e1' } }
  assert.match(basicTestHint(fight, game, 'i1', tr), /combatVsEnemy.*"skillValue":4.*"fight":2/)
  assert.equal(basicTestHint({ ...fight, isBasic: false }, game, 'i1', tr), null)

  const gun = { ability: { limit: null }, sourceRef: { kind: 'asset', id: 'a1' } }
  const tags = choiceRowTagsHtml(gun, game, tr, () => false)
  assert.equal(tags.length, 1)
  assert.match(tags[0], /<svg class="use-icon".*<\/svg>4$/)
})
