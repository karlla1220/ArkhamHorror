import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { fileURLToPath } from 'node:url'

test('a log line whose source is its own target is told without it', async t => {
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const { logPartDecoder } = await server.ssrLoadModule('/src/arkham/types/GameLog.ts')
  const ref = (entityId, kind = 'RefEnemy') => ({ tag: 'LogRefPart', contents: { kind, name: 'x', cardCode: '01116', cardId: null, entityId, faceDown: false } })
  const decode = (key, vars) => logPartDecoder.decodeToPromise({ tag: 'LogI18n', contents: [key, vars] })

  const self = await decode('log.defeatedBy', { target: ref('e1'), source: ref('e1') })
  assert.deepEqual([self.contents[0], Object.keys(self.contents[1])], ['log.defeated', ['target']])
  const hurt = await decode('log.takesDamageFrom', { target: ref('e1'), source: ref('e1'), count: { tag: 'LogNumber', contents: 2 } })
  assert.deepEqual([hurt.contents[0], Object.keys(hurt.contents[1]).sort()], ['log.takesDamage', ['count', 'target']])
  // Someone else's source stays.
  const other = await decode('log.defeatedBy', { target: ref('e1'), source: ref('a1', 'RefAsset') })
  assert.equal(other.contents[0], 'log.defeatedBy')
})
