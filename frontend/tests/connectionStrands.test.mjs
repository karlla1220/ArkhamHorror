import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'

const source = readFileSync(new URL('../src/arkham/connectionStrands.ts', import.meta.url), 'utf8')
const js = ts.transpile(source, { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 })
const strands = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`)

// Two cards 300px apart centre to centre, each 140px wide: 160px of line shows between them.
const route = (over = {}) => ({
  key: 'a:b', x1: 0, y1: 100, x2: 300, y2: 100, bend: 0,
  exitStart: 70, exitEnd: 70, oneWay: false, near: false, open: false, flow: 0,
  ...over,
})
const WAVE = { amp: 8.5, k: 1.25, w: -1.1, phi: 2.1 }
const points = (d) => d.replace(/^M/, '').split(' L').map((p) => p.split(' ').map(Number))

test('a thread is the same for the same route and moment', () => {
  assert.equal(strands.strandPath(route(), WAVE, 1.7, 1), strands.strandPath(route(), WAVE, 1.7, 1))
  assert.notEqual(strands.strandPath(route(), WAVE, 1.7, 1), strands.strandPath(route(), WAVE, 2.4, 1))
})

test('threads meet at the card edges and part between them', () => {
  for (const t of [0, 0.8, 3.1]) {
    const pts = points(strands.strandPath(route(), WAVE, t, 1))
    const [first, last] = [pts[0], pts[pts.length - 1]]
    // Tucked a little under each card, on the line itself.
    assert.ok(Math.abs(first[1] - 100) < 1e-6 && first[0] < 70)
    assert.ok(Math.abs(last[1] - 100) < 1e-6 && last[0] > 230)
    assert.ok(pts.some(([, y]) => Math.abs(y - 100) > 2), `no sway at t=${t}`)
  }
})

test('cards that touch leave no thread to draw', () => {
  assert.equal(strands.visibleSpan(route({ exitStart: 150, exitEnd: 150 })), null)
  assert.equal(strands.strandPath(route({ exitStart: 150, exitEnd: 150 }), WAVE, 0, 1), '')
})

test('neighbouring lines do not sway in step', () => {
  const a = strands.strandPath(route({ key: 'a:b' }), WAVE, 1, 1)
  const b = strands.strandPath(route({ key: 'b:c' }), WAVE, 1, 1)
  assert.notEqual(a, b)
})

test('dust drifts the way the route says', () => {
  const xs = (flow) => {
    const r = route({ flow })
    const m = strands.motesOf(r.key)[0]
    // Two moments in the same life of the mote.
    const t0 = (1 - m.delay) * 4.5 + 0.5
    return [strands.motePlacement(r, m, 0, t0, 1).x, strands.motePlacement(r, m, 0, t0 + 1, 1).x]
  }
  const [a0, a1] = xs(1)
  assert.ok(a1 > a0, 'flow 1 drifts away from (x1, y1)')
  const [b0, b1] = xs(-1)
  assert.ok(b1 < b0, 'flow -1 drifts toward (x1, y1)')
})

test('a line without a direction carries dust both ways', () => {
  const r = route({ flow: 0 })
  const ms = strands.motesOf(r.key)
  const drift = (i) => {
    const m = ms[i]
    const t0 = (1 - m.delay) * 4.5 + 0.5
    return strands.motePlacement(r, m, i, t0 + 1, 1).x - strands.motePlacement(r, m, i, t0, 1).x
  }
  assert.ok(drift(0) > 0)
  assert.ok(drift(1) < 0)
})
