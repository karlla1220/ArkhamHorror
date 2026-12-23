import assert from 'node:assert/strict'
import test from 'node:test'
import { usePointerSwipe } from '../src/arkham/composables/usePointerSwipe.ts'

const at = (clientX, isPrimary = true) => ({ clientX, isPrimary, pointerType: 'touch', button: 0 })

test('one finger drags; a second one makes it a pinch, which moves nothing', () => {
  const moves = []
  const ends = []
  const { handlers: h } = usePointerSwipe({ onMove: (d) => moves.push(d), onEnd: (d) => ends.push(d) })

  h.pointerdown(at(100))
  h.pointermove(at(40))
  h.pointerup(at(40))
  assert.deepEqual([moves, ends], [[-60], [-60]])

  h.pointerdown(at(100))
  h.pointerdown(at(180, false))
  h.pointermove(at(20))
  h.pointermove(at(260, false))
  h.pointerup(at(20))
  assert.deepEqual([moves, ends], [[-60], [-60, 0]])
})
