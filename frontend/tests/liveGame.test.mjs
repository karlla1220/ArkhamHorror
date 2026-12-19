import assert from 'node:assert/strict'
import test from 'node:test'
import { computed, shallowRef, watchEffect } from 'vue'
import { gameState, liveGame } from '../src/arkham/liveGame.ts'

test('a live game keeps its object and tells only the readers of what changed', () => {
  const a = { id: 'a' }, question = { p1: { tag: 'ChooseOne' } }
  const first = { investigators: { a }, question, skillTest: null, extra: 1 }
  const source = shallowRef(first)
  const live = liveGame(() => source.value)
  const runs = { investigators: 0, question: 0, state: 0 }
  watchEffect(() => { live.investigators; runs.investigators++ }, { flush: 'sync' })
  watchEffect(() => { live.question; runs.question++ }, { flush: 'sync' })
  const state = computed(() => gameState(live))
  watchEffect(() => { state.value; runs.state++ }, { flush: 'sync' })
  assert.equal(gameState(live), first)

  const second = { investigators: { a, b: { id: 'b' } }, question, skillTest: null }
  source.value = second
  assert.deepEqual({ ...live }, second)
  assert.equal(gameState(live), second)
  assert.deepEqual(runs, { investigators: 2, question: 1, state: 2 })
})

test('any other game is its own state', () => {
  const game = { question: {} }
  assert.equal(gameState(game), game)
})
