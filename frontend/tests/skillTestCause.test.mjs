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
  const { skillTestCause } = await server.ssrLoadModule('/src/arkham/skillTestCause.ts')

  // The test's source is the backend's raw JSON: abilities and proxies unwrap to what caused it.
  const other = (tag, contents) => ({ tag, contents })
  const ability = (source, n = 1) => ({ tag: 'AbilitySource', contents: [source, n] })
  const loc = other('LocationSource', 'loc-1')

  const game = {
    locations: { 'loc-1': { cardCode: '01125', revealed: true } },
    treacheries: {
      t1: { cardCode: '01164', placement: { tag: 'InThreatArea', contents: 'inv-1' } },
      t2: { cardCode: '01163', placement: { tag: 'Limbo' } },
    },
    assets: { a1: { cardCode: '01016' } },
    enemies: { e1: { cardCode: 'c02000a', flipped: true } },
    events: {},
    agendas: { ag1: { id: 'c03275a', flipped: false, sequence: { step: 1, side: 'D' } } },
    cards: {},
  }
  const base = { investigator: 'inv-1', action: null, sourceCard: null }
  const cause = (source, extra = {}) => skillTestCause(game, { ...base, ...extra, source }, null, [], '')
  const kind = (source, extra) => cause(source, extra).kind
  assert.equal(kind(ability(loc)), 'location')
  assert.equal(kind({ tag: 'ProxySource', source: ability(loc, 2), originalSource: { tag: 'GameSource' } }), 'location')
  assert.equal(kind(other('TreacherySource', 't1')), 'threat')
  assert.equal(kind(other('TreacherySource', 't2')), 'revelation')
  assert.equal(kind(ability(other('AssetSource', 'a1')), { action: 'Fight' }), 'action')
  assert.equal(cause(other('AssetSource', 'a1')).art, '01016')
  // Found on screen by the entity it came from, through an ability wrapper too.
  assert.equal(cause(ability(other('AssetSource', 'a1'))).entityId, 'a1')
  // The same face the choice thumbnails show: a flipped enemy and an agenda on side D show their backs.
  assert.equal(cause(other('EnemySource', 'e1')).art, '02000b')
  assert.equal(cause(other('AgendaSource', 'ag1')).art, '03275b')
})
