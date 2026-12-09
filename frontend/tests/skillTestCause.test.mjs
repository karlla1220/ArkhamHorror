import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

test('a skill test names its cause from its own source', async t => {
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  // The image URL helper reads site settings, which keep a value in localStorage.
  const store = new Map()
  globalThis.localStorage ??= { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) }
  const { createPinia, setActivePinia } = await server.ssrLoadModule('pinia')
  setActivePinia(createPinia())
  const { innermostSource, skillTestCause } = await server.ssrLoadModule('/src/arkham/skillTestCause.ts')

  // Abilities and proxies are unwrapped to what caused the test.
  const loc = { tag: 'LocationSource', contents: 'loc-1' }
  assert.deepEqual(innermostSource({ tag: 'AbilitySource', contents: [loc, 1] }), loc)
  assert.deepEqual(innermostSource({ tag: 'ProxySource', contents: [{ tag: 'AbilitySource', contents: [loc, 2] }, { tag: 'GameSource' }] }), loc)

  const game = {
    locations: { 'loc-1': { cardCode: '01125', revealed: true } },
    treacheries: {
      t1: { cardCode: '01164', placement: { tag: 'InThreatArea', contents: 'inv-1' } },
      t2: { cardCode: '01163', placement: { tag: 'Limbo' } },
    },
    assets: { a1: { cardCode: '01016' } },
    enemies: {}, events: {}, agendas: {}, cards: {},
  }
  const base = { investigator: 'inv-1', action: null, sourceCard: null }
  const kind = (source, extra = {}) => skillTestCause(game, { ...base, ...extra, source }, null).kind
  assert.equal(kind({ tag: 'AbilitySource', contents: [loc, 1] }), 'location')
  assert.equal(kind({ tag: 'TreacherySource', contents: 't1' }), 'threat')
  assert.equal(kind({ tag: 'TreacherySource', contents: 't2' }), 'revelation')
  assert.equal(kind({ tag: 'AbilitySource', contents: [{ tag: 'AssetSource', contents: 'a1' }, 1] }, { action: 'Fight' }), 'action')
  assert.equal(skillTestCause(game, { ...base, source: { tag: 'AssetSource', contents: 'a1' } }, null).art, '01016')
  // Found on screen by the entity it came from, through an ability wrapper too.
  assert.equal(skillTestCause(game, { ...base, source: { tag: 'AbilitySource', contents: [{ tag: 'AssetSource', contents: 'a1' }, 1] } }, null).entityId, 'a1')
})
