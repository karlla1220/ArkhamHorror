import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

test("an asset target names its controller when the pick holds assets of more than one investigator", async t => {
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
  const mixed = [pick('asset', 'a1'), pick('asset', 'a2'), pick('enemy', 'a2')]
  // Mixed owners: every asset row is named, the asker's own as 내 카드.
  assert.equal(choiceOwnerName(mixed[0], mixed, game, 'roland', tr), 'hud.target.controlledByYou:undefined')
  assert.equal(choiceOwnerName(mixed[1], mixed, game, 'roland', tr), 'hud.target.controlledBy:Daisy Walker')
  assert.equal(choiceOwnerName(mixed[2], mixed, game, 'roland', tr), null)
  // One owner only: nothing to tell apart.
  const own = [pick('asset', 'a1'), pick('asset', 'a1')]
  assert.equal(choiceOwnerName(own[0], own, game, 'roland', tr), null)
})
