import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

test('ability limits and per-ability use counts survive the decoders', async t => {
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const { abilityDecoder } = await server.ssrLoadModule('/src/arkham/types/Ability.ts')
  const { abilityUseKey } = await server.ssrLoadModule('/src/arkham/types/Investigator.ts')

  const base = {
    type: { tag: "FastAbility'", cost: { tag: 'ResourceCost', contents: 1 } },
    source: { tag: 'AssetSource', contents: 'axe-1' },
    cardCode: 'c02032', tooltip: null, displayAs: null, index: 2, target: null,
  }
  // Fire Axe: "Spend 1 resource: +2 combat. Limit 3 per test."
  const axe = await abilityDecoder.decodeToPromise({ ...base, limit: { tag: 'PlayerLimit', contents: [{ tag: 'PerTest' }, 3] } })
  assert.deepEqual(axe.limit, { scope: 'PlayerLimit', per: 'PerTest', count: 3 })
  assert.equal((await abilityDecoder.decodeToPromise({ ...base, limit: { tag: 'NoLimit' } })).limit, null)
  // An unknown limit shape must not break the ability.
  assert.equal((await abilityDecoder.decodeToPromise({ ...base, limit: { tag: 'Weird' } })).limit, null)
  // The key a used ability is counted under is the one its offer is looked up by.
  assert.equal(abilityUseKey(axe.source, axe.index), abilityUseKey(axe.source, 2))
})
