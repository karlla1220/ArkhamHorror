import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const projectRoot = fileURLToPath(new URL('..', import.meta.url))

test('blade cuts: two halves a side each, plates ride the side they sit on', async (t) => {
  const server = await createServer({ root: projectRoot, appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const { bladeCut, cutThrough, cutHalf, cutSide, cutShift, cutStroke } = await server.ssrLoadModule('/src/arkham/ux/components/fx/bladeCuts.ts')

  // A cut corner to corner: the top-left half keeps the top-left corner.
  const diag = cutThrough([50, 50], (3 * Math.PI) / 4)
  assert.deepEqual([diag.from, diag.to], [[100, 0], [0, 100]])
  assert.equal(cutHalf(diag, 1), 'polygon(0% 0%, 100% 0%, 0% 100%)')
  assert.equal(cutHalf(diag, -1), 'polygon(100% 0%, 100% 100%, 0% 100%)')
  // Plates in % of the card: whether two part the same way or opposite ways follows the cut.
  const discs = [[8, 100], [92, 100]]
  assert.equal(cutSide(diag, discs[1]), -1) // the bottom-right disc rides the other half
  const down = cutThrough([50, 50], Math.PI / 2)
  assert.notEqual(cutSide(down, discs[0]), cutSide(down, discs[1]))
  const across = cutThrough([50, 50], 0)
  assert.equal(cutSide(across, discs[0]), cutSide(across, discs[1]))

  // Seeded: the same attack cuts the same way on every seat, its strikes differ, and every cut
  // runs edge to edge with two halves; side 1's shift is off the cut toward its side.
  assert.deepEqual(bladeCut(41, 0), bladeCut(41, 0))
  assert.notDeepEqual(bladeCut(41, 0), bladeCut(41, 1))
  assert.notDeepEqual(bladeCut(41, 0), bladeCut(42, 0))
  for (let i = 0; i < 20; i++) {
    const c = bladeCut(7, i)
    for (const p of [c.from, c.to]) assert.ok(p.some((v) => Math.abs(v) < 0.02 || Math.abs(v - 100) < 0.02), JSON.stringify(c))
    assert.notEqual(cutHalf(c, 1), cutHalf(c, -1))
    const [x, y] = cutShift(c, 100, 140, 0, 4)
    const mid = [(c.from[0] + c.to[0]) / 2, (c.from[1] + c.to[1]) / 2]
    assert.equal(cutSide(c, [mid[0] + x, mid[1] + (y * 100) / 140]), 1)
    assert.match(cutStroke(c).outer, /^M[-\d.]+,[-\d.]+ Q/)
  }
})
