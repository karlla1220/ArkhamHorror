import assert from 'node:assert/strict'
import test from 'node:test'
import { shareUnchanged } from '../src/arkham/shareUnchanged.ts'

const state = () => ({
  investigators: { a: { id: 'a', tokens: { Resource: 3 }, hand: ['x', 'y'] }, b: { id: 'b', tokens: {}, hand: [] } },
  locations: { l1: { id: 'l1', clues: 2 } },
  question: { p1: { tag: 'ChooseOne', contents: [] } },
  log: ['one'],
})

test('an unchanged state is the previous object, all the way down', () => {
  const prev = state()
  assert.equal(shareUnchanged(prev, state()), prev)
})

test('a change makes new objects only on its path', () => {
  const prev = state()
  const next = state()
  next.investigators.a.tokens.Resource = 4
  const out = shareUnchanged(prev, next)
  assert.notEqual(out, prev)
  assert.notEqual(out.investigators, prev.investigators)
  assert.notEqual(out.investigators.a, prev.investigators.a)
  assert.equal(out.investigators.a.tokens.Resource, 4)
  assert.equal(out.investigators.a.hand, prev.investigators.a.hand)
  assert.equal(out.investigators.b, prev.investigators.b)
  assert.equal(out.locations, prev.locations)
  assert.equal(out.question, prev.question)
  assert.deepEqual(out, next)
})

test('added, removed and reordered keys and items are changes', () => {
  const prev = state()
  const added = state()
  added.locations.l2 = { id: 'l2', clues: 0 }
  assert.notEqual(shareUnchanged(prev, added).locations, prev.locations)
  const removed = state()
  delete removed.investigators.b
  assert.deepEqual(Object.keys(shareUnchanged(prev, removed).investigators), ['a'])
  const reordered = state()
  reordered.investigators = { b: reordered.investigators.b, a: reordered.investigators.a }
  const out = shareUnchanged(prev, reordered)
  assert.deepEqual(Object.keys(out.investigators), ['b', 'a'])
  assert.equal(out.investigators.a, prev.investigators.a)
  const shorter = state()
  shorter.investigators.a.hand.pop()
  assert.deepEqual(shareUnchanged(prev, shorter).investigators.a.hand, ['x'])
  const undef = state()
  undef.locations.l1.extra = undefined
  assert.notEqual(shareUnchanged(prev, undef).locations.l1, prev.locations.l1)
})

test('a value changing type is taken from next', () => {
  const prev = state()
  const next = state()
  next.question = null
  assert.equal(shareUnchanged(prev, next).question, null)
  const arr = state()
  arr.log = { 0: 'one' }
  assert.deepEqual(shareUnchanged(prev, arr).log, { 0: 'one' })
  assert.equal(shareUnchanged(null, next), next)
})
