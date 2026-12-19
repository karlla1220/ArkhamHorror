import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const projectRoot = fileURLToPath(new URL('..', import.meta.url))

async function load(t, path = '/src/arkham/skillTestPlayback.ts') {
  const server = await createServer({ root: projectRoot, appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  return server.ssrLoadModule(path)
}

// A fixed sequence stands in for Math.random.
const seq = (...xs) => { let i = 0; return () => xs[i++ % xs.length] }

test('reel: ends on the revealed token, never repeats a neighbour, never shows the target just before it', async (t) => {
  const { reelFaces } = await load(t)
  const bag = [
    { face: 'Zero', count: 2 },
    { face: 'MinusOne', count: 3 },
    { face: 'Skull', count: 2 },
    { face: 'AutoFail', count: 1 },
  ]
  for (let trial = 0; trial < 200; trial++) {
    const cells = reelFaces(bag, 21, 'MinusOne')
    assert.equal(cells.length, 22)
    assert.equal(cells.at(-1), 'MinusOne')
    assert.notEqual(cells.at(-2), 'MinusOne')
    for (let i = 1; i < cells.length - 1; i++) assert.notEqual(cells[i], cells[i - 1], `repeat at ${i}`)
  }
})

test('reel: draws faces in proportion to the bag, and copes with a bag of one face', async (t) => {
  const { reelFaces } = await load(t)
  assert.deepEqual(reelFaces([{ face: 'Zero', count: 1 }, { face: 'Skull', count: 3 }], 1, 'Zero', seq(0)), ['Skull', 'Zero'])
  const lone = reelFaces([{ face: 'Zero', count: 4 }], 3, 'Zero', seq(0.5))
  assert.deepEqual(lone, ['Zero', 'Zero', 'Zero', 'Zero'])
  assert.deepEqual(reelFaces([], 2, 'ElderSign', seq(0)), ['ElderSign', 'ElderSign', 'ElderSign'])
})

test('new tokens: only ids not seen yet, in reveal order', async (t) => {
  const { newlyRevealed } = await load(t)
  assert.deepEqual(newlyRevealed(new Set(['a']), ['a', 'c', 'b']), ['c', 'b'])
  assert.deepEqual(newlyRevealed(new Set(['a', 'b']), ['a', 'b']), [])
})

test('count steps: every value after the start, ending on the target', async (t) => {
  const { countSteps } = await load(t)
  assert.deepEqual(countSteps(3, 6), [4, 5, 6])
  assert.deepEqual(countSteps(6, 2), [5, 4, 3, 2])
  assert.deepEqual(countSteps(4, 4), [])
})

test('total: the three backend parts, floored at 0', async (t) => {
  const { duelTotal, signedValue } = await load(t)
  assert.equal(duelTotal(3, 2, -4), 1)
  assert.equal(duelTotal(1, 0, -4), 0)
  assert.equal(signedValue(-4), '−4')
  assert.equal(signedValue(0), '+0')
})

test('motion images: every standard face has both strengths baked; homebrew has none', async (t) => {
  const { motionTokenImage } = await load(t)
  for (const face of ['PlusOne', 'Zero', 'MinusEight', 'Skull', 'Cultist', 'Tablet', 'ElderThing', 'AutoFail', 'ElderSign', 'BlessToken', 'CurseToken', 'FrostToken', 'BloodToken']) {
    assert.ok(motionTokenImage(face, 'v'), `${face} v`)
    assert.ok(motionTokenImage(face, 'vl'), `${face} vl`)
  }
  assert.equal(motionTokenImage('homebrew:camp:key', 'v'), null)
})

test('beam: each tuft lights when the head passes its distance on the easing curve', async (t) => {
  const { reachTime, TRAVEL } = await load(t, '/src/arkham/skillTestBeam.ts')
  // Sample the CSS cubic-bezier(.45, .05, .25, 1) directly, including its slow ends.
  for (let i = 0; i <= 100; i++) {
    const u = i / 100
    const a = 3 * u * (1 - u) ** 2
    const b = 3 * u ** 2 * (1 - u)
    const time = a * 0.45 + b * 0.25 + u ** 3
    const distance = a * 0.05 + b + u ** 3
    assert.ok(Math.abs(reachTime(distance) - time) * TRAVEL < 0.01, `late or early at ${distance}`)
  }
})

test('the reel slows down to its last face, then holds through the bounce', async (t) => {
  const { reelPosition, REEL_TRAVEL } = await load(t)
  for (const cells of [8, 21, 24]) {
    const position = fraction => reelPosition(fraction * REEL_TRAVEL, cells)
    assert.equal(position(0), 0)
    assert.ok(position(0.5) > cells / 2)
    assert.equal(position(1), cells)
    assert.equal(reelPosition(1, cells), cells)
  }
})
