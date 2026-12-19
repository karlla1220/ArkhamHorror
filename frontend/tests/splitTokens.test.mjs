import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const projectRoot = fileURLToPath(new URL('..', import.meta.url))

test("an assignment's tokens on a card: the same place every time, inside the card, none on top of another of its kind", async (t) => {
  const server = await createServer({ root: projectRoot, appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const { pileSpot } = await server.ssrLoadModule('/src/arkham/ux/components/fx/splitTokens.ts')

  let close = 0
  for (let c = 0; c < 300; c++) {
    for (const kind of ['damage', 'horror']) {
      const [a, b, d] = [0, 1, 2].map((k) => pileSpot(`card-${c}`, c % 4, kind, k))
      // An undo or a reload asks again and gets the same.
      assert.deepEqual(b, pileSpot(`card-${c}`, c % 4, kind, 1))
      for (const { x, y } of [a, b, d]) assert.ok(Math.abs(x) <= 32 && Math.abs(y) <= 33, `${x}, ${y}`)
      const gap = (p, q) => Math.hypot(p.x - q.x, p.y - q.y)
      if (Math.min(gap(a, b), gap(a, d), gap(b, d)) <= 12) close++
    }
  }
  // Six tries each, so a crowded one may still land close now and then.
  assert.ok(close < 600 * 0.03, `${close} of 600 piles have two on one spot`)
  // What the card already held moves the next assignment's elsewhere.
  assert.notDeepEqual(pileSpot('card', 0, 'damage', 0), pileSpot('card', 1, 'damage', 0))
})
