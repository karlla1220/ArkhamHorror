import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

test("a card's errata: the locale's own wording, else the engine's; nothing where the print is already corrected or there is none", async (t) => {
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const { cardErrataHtml } = await server.ssrLoadModule('/src/arkham/cardErrata.ts')
  const ko = JSON.parse(readFileSync(new URL('../src/locales/ko/gameBoard/hud.json', import.meta.url))).errata.text
  const at = (key) => ko[key.replace('hud.errata.text.', '')]
  const read = (def) => cardErrataHtml(def, at, (k) => at(k) !== undefined)
  assert.match(read({ cardCode: 'c12017', errata: 'This card should have a wild skill icon.' }), /만능 아이콘/)
  assert.match(read({ cardCode: 'c99999', errata: 'Reads {fast}.' }), /^Reads <span class=".*fast/)
  assert.equal(read({ cardCode: 'c12074', errata: 'Should read …' }), null, 'the Korean print already reads so')
  assert.equal(read({ cardCode: 'c12017', errata: null }), null)
  assert.equal(read(undefined), null)
})
