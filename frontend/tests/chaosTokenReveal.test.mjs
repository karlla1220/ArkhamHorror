import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

test("a test's own reveal is one batch; each later token is its own", async t => {
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const { revealedTogether, revealBatch } = await server.ssrLoadModule('/src/arkham/interpreter/chaosTokenReveal.ts')
  const one = { tag: 'Reveal', contents: 1 }

  assert.equal(revealedTogether(undefined), 1)
  assert.equal(revealedTogether(one), 1)
  assert.equal(revealedTogether({ tag: 'MultiReveal', contents: [one, one] }), 2)
  assert.equal(revealedTogether({ tag: 'RevealAndChoose', contents: [3, 2] }), 2)

  // Hard Cultist then skull (Reveal 1): two batches. Glimpse the Void (MultiReveal 1 1): one.
  assert.deepEqual([0, 1].map((p) => revealBatch(p, 1)), [0, 1])
  assert.deepEqual([0, 1].map((p) => revealBatch(p, 2)), [0, 0])
  assert.deepEqual([0, 1, 2, 3].map((p) => revealBatch(p, 2)), [0, 0, 1, 2])
})
