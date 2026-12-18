import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'

const source = readFileSync(new URL('../src/arkham/enemyHealth.ts', import.meta.url), 'utf8')
const js = ts.transpile(source, { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 })
const h = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`)

const enemy = (max, damage = 0, assigned = 0) => ({ modifiedHealth: max, tokens: { Damage: damage }, assignedDamage: assigned })

test('health left is the engine max less the damage tokens; assigned damage is pending, not yet gone', () => {
  assert.deepEqual(h.enemyHealthReading(enemy(4, 1, 2)), { max: 4, dealt: 1, pending: 2, left: 3 })
  assert.deepEqual(h.enemyHealthReading(enemy(null, 2)), { max: null, dealt: 2, pending: 0, left: null })
  assert.equal(h.enemyHealthReading(enemy(2, 5)).left, 0)
})

test('the bar is a quarter per health up to the reference, then full width', () => {
  assert.equal(h.healthBarLayout(h.enemyHealthReading(enemy(1))).length, 0.25)
  assert.equal(h.healthBarLayout(h.enemyHealthReading(enemy(3))).length, 0.75)
  assert.equal(h.healthBarLayout(h.enemyHealthReading(enemy(4))).length, 1)
  assert.equal(h.healthBarLayout(h.enemyHealthReading(enemy(7))).length, 1)
})

test('cells empty from the right; the pending ones are the last of what is left', () => {
  assert.deepEqual(h.healthBarLayout(h.enemyHealthReading(enemy(5, 1, 2))).cells, ['full', 'full', 'pending', 'pending', 'empty'])
  assert.equal(h.healthBarLayout(h.enemyHealthReading(enemy(5, 1, 2))).label, 4)
})

test('past eight health it is one bar, not a barcode', () => {
  const l = h.healthBarLayout(h.enemyHealthReading(enemy(12, 3, 3)))
  assert.equal(l.cells, null)
  assert.equal(l.fullShare, 6 / 12)
  assert.equal(l.pendingShare, 3 / 12)
  assert.ok(h.healthBarLayout(h.enemyHealthReading(enemy(8))).cells)
})

test('no health value: no bar', () => {
  assert.equal(h.healthBarLayout(h.enemyHealthReading(enemy(null, 3))), null)
})

test('held damage comes back off the tokens, never above what the enemy had', () => {
  // 5 health, 3 dealt by a row still to play: shown whole until its blows land
  assert.deepEqual(h.withHeld(h.enemyHealthReading(enemy(5, 3)), 3), { max: 5, dealt: 0, pending: 0, left: 5 })
  assert.equal(h.withHeld(h.enemyHealthReading(enemy(5, 3)), 1).left, 3)
  // not defeated past its health: 3 health, 2 dealt, then 4 more -> it had 1, not 3
  assert.equal(h.withHeld(h.enemyHealthReading(enemy(3, 6)), 4).left, 1)
  // a delayed hit: its row's damage is still pending, not yet tokens
  assert.deepEqual(h.withHeld(h.enemyHealthReading(enemy(5, 1, 3)), 3), { max: 5, dealt: 1, pending: 0, left: 4 })
  assert.equal(h.withHeld(h.enemyHealthReading(enemy(5, 3)), 0).left, 2)
})
