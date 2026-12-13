import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

/* The in-app upgrade's swap session on our card data (cards_en.json + taboos.json),
 * with Roland Banks' core-set deck as the campaign deck. */

const publicFile = (name) => JSON.parse(readFileSync(new URL(`../public/${name}`, import.meta.url), 'utf8'))

const ROLAND = {
  '01006': 1, '01007': 1, '01097': 1, // signature, weakness, random basic weakness
  '01016': 2, '01017': 2, '01018': 2, '01019': 2, '01020': 2, '01021': 2,
  '01030': 2, '01031': 2, '01033': 1, '01022': 2, '01023': 2, '01024': 2,
  '01037': 2, '01088': 2, '01025': 2, '01039': 1,
}

test('in-app upgrade swaps', async (t) => {
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const s = await server.ssrLoadModule('/src/arkham/deckUpgrade/swapSession.ts')
  const { arkhamDbCardSource } = await server.ssrLoadModule('/src/arkham/deckUpgrade/arkhamDbSource.ts')
  const cards = publicFile('cards_en.json')
  const source = arkhamDbCardSource(cards, publicFile('taboos.json'))
  const session = s.createSession({ investigator_code: '01001', slots: ROLAND, meta: '{}' }, 4, source, cards.map((c) => c.code))

  await t.test("a campaign's card pool is its cycle and the earlier ones", async () => {
    const { campaignCardPool } = await server.ssrLoadModule('/src/arkham/deckUpgrade/cardPool.ts')
    // Core, Revised Core, Dunwich, Carcosa, Forgotten Age, Return to the Night of the Zealot,
    // Return to the Dunwich Legacy, a starter deck.
    const codes = ['01029', '01510', '02230', '03026', '04212', '50005', '51005', '60103']
    // Each Return to box counts with the cycle it returns to.
    assert.deepEqual(campaignCardPool(codes, '01'), ['01029', '01510', '50005'])
    assert.deepEqual(campaignCardPool(codes, '02'), ['01029', '01510', '02230', '50005', '51005'])
    assert.deepEqual(campaignCardPool(codes, '03'), ['01029', '01510', '02230', '03026', '50005', '51005'])
    // A campaign outside the main cycles keeps every card.
    assert.deepEqual(campaignCardPool(codes, undefined), codes)
    assert.deepEqual(campaignCardPool(codes, 'dark-matter'), codes)
  })

  await t.test('campaign card codes are counted without their prefix', () => {
    assert.deepEqual(s.slotsOf(['c01016', 'c01016', '01006']), { '01016': 2, '01006': 1 })
  })

  await t.test('the core deck has no rule errors of its own to blame on a swap', () => {
    assert.deepEqual(s.newErrors(session, []), [])
  })

  await t.test('swaps are priced together', () => {
    const swaps = [{ out: '01018', in: '01028' }, { out: '01088', in: '01026' }]
    assert.equal(s.xpSpent(session, swaps), 3)
    assert.deepEqual(s.newErrors(session, swaps), [])
  })

  await t.test('a level-0 card for another level-0 card costs 1', () => {
    assert.equal(s.xpSpent(session, [{ out: '01088', in: '01087' }]), 1)
  })

  await t.test('incomplete swaps change nothing', () => {
    assert.equal(s.xpSpent(session, [{ out: '01088', in: null }]), 0)
  })

  await t.test('in options: recommended first, upgrades marked, over-budget and illegal cards blocked', () => {
    const swaps = [{ out: '01018', in: '01028' }, { out: '01088', in: '01026' }]
    const options = s.inOptions(session, swaps, 1, ['01027', '01029'])
    assert.deepEqual(options.slice(0, 2).map((o) => o.code), ['01027', '01029'])
    const by = Object.fromEntries(options.map((o) => [o.code, o]))
    assert.equal(by['01026'].blocked, 'current')
    assert.equal(by['01029'].blocked, 'xp') // Shotgun (4) with 2 XP already spent
    assert.equal(by['01027'].blocked, null) // Police Badge (2): 2 + 2 = 4
    assert.equal(by['01040'].blocked, 'rules') // a third Magnifying Glass
    assert.equal(by['01060'], undefined) // Shrivelling: mystic, not Roland's
  })

  await t.test('out options: signature and weaknesses locked, copies already taken out counted', () => {
    const swaps = [{ out: '01088', in: '01026' }, { out: null, in: '01087' }]
    const by = Object.fromEntries(s.outOptions(session, swaps, 1).map((o) => [o.code, o]))
    assert.equal(by['01006'].blocked, 'locked')
    assert.equal(by['01007'].blocked, 'locked')
    assert.equal(by['01097'].blocked, 'locked')
    assert.equal(by['01088'].left, 1)
    assert.equal(by['01023'].blocked, null)
  })

  await t.test('upgrade pairs list higher levels of the deck\'s own cards', () => {
    const pairs = s.upgradePairs(session)
    assert.ok(pairs.some((p) => p.out === '01018' && p.in === '01028' && p.cost === 2))
    assert.ok(pairs.some((p) => p.out === '01030' && p.in === '01040' && p.cost === 1))
    assert.ok(pairs.every((p) => p.out !== '01006'))
  })

  await t.test('a reason belongs to its exact pair', () => {
    const recs = [{ in: '01026', outs: [{ out: '01088', reason: 'A' }, { out: '01037', reason: 'B' }, { out: '01023', reason: '', note: 'C' }] }]
    assert.equal(s.reasonFor(recs, { out: '01037', in: '01026' }), 'B')
    // An alternative has only a note.
    assert.equal(s.reasonFor(recs, { out: '01023', in: '01026' }), 'C')
    assert.equal(s.reasonFor(recs, { out: '01016', in: '01026' }), null)
  })

  await t.test('listing every option stays quick', () => {
    const t0 = performance.now()
    s.inOptions(session, [{ out: '01088', in: '01026' }], 0, [])
    const ms = performance.now() - t0
    assert.ok(ms < 1500, `${ms}ms for ${session.pool.length} cards`)
  })
})
