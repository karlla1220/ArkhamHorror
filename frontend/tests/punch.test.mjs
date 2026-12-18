import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const projectRoot = fileURLToPath(new URL('..', import.meta.url))

test('blows: the same row lands the same blows, alternating sides; the last one goes right', async (t) => {
  const server = await createServer({ root: projectRoot, appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const { punchAt } = await server.ssrLoadModule('/src/arkham/ux/components/fx/punch.ts')

  // Every seat seeds with the row's seq: the same spots and ways.
  assert.deepEqual(punchAt(4021, 2), punchAt(4021, 2))
  assert.notDeepEqual(punchAt(4021, 0), punchAt(4022, 0))
  for (let seed = 0; seed < 200; seed++) {
    const [a, b] = [punchAt(seed, 0), punchAt(seed, 1)]
    // a jab and a cross: the second comes from the other side
    assert.ok(a.dir[0] > 0 && b.dir[0] < 0, `seed ${seed}`)
    for (const p of [a, b]) {
      assert.ok(Math.abs(Math.hypot(...p.dir) - 1) < 1e-9)
      assert.ok(p.at.every((v) => v > 25 && v < 75), `spot ${p.at}`)
    }
    // the face-off's last blow never travels back toward the investigator (left)
    assert.ok(punchAt(seed, 1, true).dir[0] > 0)
  }
})
