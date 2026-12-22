import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

test("an asset target names its controller only when it is another investigator's", async t => {
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  globalThis.localStorage = { getItem: () => 'en' }
  const { choiceOwnerName } = await server.ssrLoadModule('/src/arkham/interpreter/choiceDisplay.ts')
  const tr = (key, params) => `${key}:${params?.name}`
  const game = {
    assets: { a1: { controller: 'roland' }, a2: { controller: 'daisy' } },
    investigators: { roland: { name: { title: 'Roland Banks' } }, daisy: { name: { title: 'Daisy Walker' } } },
  }
  const pick = (kind, id) => ({ targetRef: { kind, id } })
  assert.equal(choiceOwnerName(pick('asset', 'a1'), game, 'roland', tr), null)
  assert.equal(choiceOwnerName(pick('asset', 'a2'), game, 'roland', tr), 'hud.target.controlledBy:Daisy Walker')
  assert.equal(choiceOwnerName(pick('enemy', 'a2'), game, 'roland', tr), null)
})
