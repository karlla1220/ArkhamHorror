import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

test("the target enemy's keywords that answer a skill test", async t => {
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const { skillTestKeywords } = await server.ssrLoadModule('/src/arkham/interpreter/skillTestKeywords.ts')
  const { modifierDecoder } = await server.ssrLoadModule('/src/arkham/types/Modifier.ts')
  const { cardDefDecoder } = await server.ssrLoadModule('/src/arkham/types/CardDef.ts')
  const mod = (type) => modifierDecoder.decodeToPromise({ type, source: { tag: 'GameSource' }, card: null })
  const on = (rows) => rows.map(({ keyword, when, off }) => `${keyword}:${when}:${off ?? 'on'}`)

  // The card endpoint sends keywords as constructors, as the Ghoul Priest's are.
  const def = await cardDefDecoder.decodeToPromise({
    art: '01116', cardType: 'EnemyType', cardCode: '01116', name: { title: 'Ghoul Priest', subtitle: null },
    keywords: [{ tag: 'Hunter' }, { tag: 'Retaliate' }, { tag: 'Swarming', contents: { tag: 'Static', contents: 2 } }],
  })
  assert.deepEqual(def.keywords, ['Hunter', 'Retaliate', 'Swarming'])

  assert.deepEqual(on(skillTestKeywords('Fight', ['Hunter', 'Retaliate', 'Elusive'], false, [])), ['Retaliate:fail:on', 'Elusive:any:on'])
  assert.deepEqual(on(skillTestKeywords('Evade', ['Retaliate', 'Alert'], false, [])), ['Alert:fail:on'])
  assert.deepEqual(skillTestKeywords('Investigate', ['Retaliate'], false, []), [])

  // Retaliate and Elusive need a ready enemy; Alert attacks exhausted too.
  assert.deepEqual(on(skillTestKeywords('Fight', ['Retaliate', 'Elusive'], true, [])), ['Retaliate:fail:exhausted', 'Elusive:any:exhausted'])
  assert.deepEqual(on(skillTestKeywords('Evade', ['Alert'], true, [])), ['Alert:fail:on'])
  assert.deepEqual(on(skillTestKeywords('Fight', ['Retaliate'], true, [await mod({ tag: 'CanRetaliateWhileExhausted' })])), ['Retaliate:fail:on'])

  // Granted, removed and ignored, as the modifiers arrive from the backend.
  assert.deepEqual(on(skillTestKeywords('Evade', [], false, [await mod({ tag: 'AddKeyword', contents: { tag: 'Alert' } })])), ['Alert:fail:on'])
  assert.deepEqual(on(skillTestKeywords('Fight', ['Retaliate'], false, [await mod({ tag: 'RemoveKeyword', contents: { tag: 'Retaliate' } })])), ['Retaliate:fail:removed'])
  assert.deepEqual(on(skillTestKeywords('Fight', ['Retaliate'], false, [await mod({ tag: 'IgnoreRetaliate' })])), ['Retaliate:fail:ignored'])
})
