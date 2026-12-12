// public/img/arkham/web/ (scripts/web-assets.mjs) must keep up with its sources: a portrait
// added upstream without a web copy would show broken in the turn indicator and the map.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync } from 'node:fs'
import { execSync } from 'node:child_process'

const img = new URL('../public/img/arkham/', import.meta.url)

test('every portrait has a web-sized copy at each height portraitThumb picks', () => {
  const missing = readdirSync(new URL('portraits/', img)).filter((f) => f.endsWith('.jpg'))
    .flatMap((f) => [60, 120, 240].map((h) => `${h}/${f}`)).filter((f) => !existsSync(new URL(`web/portraits/${f}`, img)))
  assert.deepEqual(missing, [], 'run node scripts/web-assets.mjs')
})

test('every web/ path the source names exists', () => {
  const src = execSync("grep -rhoE \"web/(icons|slots|backs|paper)/[a-z_-]+\\.(webp|jpg)\" src", { cwd: new URL('..', import.meta.url) }).toString()
  const missing = [...new Set(src.trim().split('\n'))].filter((p) => !existsSync(new URL(p, img)))
  assert.deepEqual(missing, [])
})
