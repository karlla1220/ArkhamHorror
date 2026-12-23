import assert from 'node:assert/strict'
import test from 'node:test'
import { useFinePointer } from '../src/arkham/composables/useLayout.ts'

// A window whose device says it has a mouse, as a touch laptop's does (read at the first call).
const classes = new Set()
globalThis.window = Object.assign(new EventTarget(), { matchMedia: () => ({ matches: true }) })
globalThis.document = { documentElement: { classList: { toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)) } } }
const send = (type, props) => window.dispatchEvent(Object.assign(new Event(type), { movementX: 0, movementY: 0, ...props }))

test('the way in is what was used last, not what the device has', () => {
  const fine = useFinePointer()
  assert.equal(fine.value, true)

  send('pointerdown', { pointerType: 'touch' })
  assert.deepEqual([fine.value, classes.has('finger-input')], [false, true])

  send('pointermove', { pointerType: 'mouse' })
  assert.equal(fine.value, false, 'the page moved under a mouse at rest')

  send('pointermove', { pointerType: 'mouse', movementX: 3 })
  assert.deepEqual([fine.value, classes.has('finger-input')], [true, false])

  send('pointerdown', { pointerType: 'pen' })
  assert.equal(fine.value, false)
  assert.equal(useFinePointer().value, false, 'one answer for every caller')
})
