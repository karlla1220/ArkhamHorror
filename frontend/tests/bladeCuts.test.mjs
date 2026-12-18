import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const projectRoot = fileURLToPath(new URL('..', import.meta.url))

test('blade cuts: two halves a side each, plates ride the side they sit on', async (t) => {
  const server = await createServer({ root: projectRoot, appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const { bladeCut, cutHalf, cutSide, cutShift, cutStroke } = await server.ssrLoadModule('/src/arkham/ux/components/fx/bladeCuts.ts')

  // The first strike is the mockup's diagonal: the top-left half keeps the top-left corner.
  const diag = bladeCut(0)
  assert.equal(cutHalf(diag, 1), 'polygon(0% 0%, 100% 0%, 0% 100%)')
  assert.equal(cutHalf(diag, -1), 'polygon(100% 0%, 100% 100%, 0% 100%)')
  // Plates (in % of the card; the diamonds rise above its top): on the diagonal all three
  // diamonds ride the top-left half, the bottom-right disc the other.
  const diamonds = [[24, -5], [53, -3], [82, -5]]
  assert.deepEqual(diamonds.map((p) => cutSide(diag, p)), [1, 1, 1])
  assert.equal(cutSide(diag, [92, 100]), -1)
  // Cut down the middle, the fight and evade diamonds part opposite ways.
  const down = bladeCut(3)
  assert.notEqual(cutSide(down, diamonds[0]), cutSide(down, diamonds[2]))
  // Across, the diamonds go together and the discs the other way.
  const across = bladeCut(1)
  assert.deepEqual(diamonds.map((p) => cutSide(across, p)), [1, 1, 1].map((s) => s * cutSide(across, diamonds[0])))
  assert.notEqual(cutSide(across, diamonds[0]), cutSide(across, [8, 100]))

  // Every cut has two halves, its strikes cycle, and side 1's shift is off the cut toward its side.
  for (let i = 0; i < 5; i++) {
    const c = bladeCut(i)
    assert.match(cutHalf(c, 1), /^polygon\(/)
    assert.notEqual(cutHalf(c, 1), cutHalf(c, -1))
    const [x, y] = cutShift(c, 100, 140, 0, 4)
    const mid = [(c.from[0] + c.to[0]) / 2, (c.from[1] + c.to[1]) / 2]
    assert.equal(cutSide(c, [mid[0] + x, mid[1] + (y * 100) / 140]), 1)
    assert.match(cutStroke(c).outer, /^M[-\d.]+,[-\d.]+ Q/)
  }
  assert.deepEqual(bladeCut(5), bladeCut(0))
})
