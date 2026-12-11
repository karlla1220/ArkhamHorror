import { test } from 'node:test'
import assert from 'node:assert/strict'
import { wentBack } from '../harness/e2e/recorder.mjs'

const at = (t, code, text) => ({ t, s: { turn: { code, text }, busyTabs: [code], surfaces: [] } })

test('a turn indicator that flicks back to the previous seat is caught', () => {
  const trace = [at(0, 'a', '행동 3'), at(200, 'b', '고르는 중'), at(400, 'a', '행동 3')]
  assert.equal(wentBack(trace).length, 1)
})

test('moving on, repeated samples and a slow revisit are not', () => {
  assert.deepEqual(wentBack([at(0, 'a', 'x'), at(200, 'a', 'x'), at(400, 'b', 'y'), at(600, 'c', 'z')]), [])
  assert.deepEqual(wentBack([at(0, 'a', 'x'), at(200, 'b', 'y'), at(5000, 'a', 'x')]), [])
})
