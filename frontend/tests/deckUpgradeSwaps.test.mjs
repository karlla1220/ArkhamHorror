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

  /* Charisma (3), Versatile (2, +5 deck size), Lucky! (a survivor's level 0). */
  await t.test('a Permanent goes in with no card out', () => {
    const add = { out: null, in: '02158' }
    assert.equal(s.xpSpent(session, [add]), 3)
    assert.deepEqual(s.newErrors(session, [add]), [])
    assert.equal(s.blockedBy(session, [add]), null)
    assert.equal(s.nextDecklist(session, [add]).slots['02158'], 1)
    assert.equal(s.nextDecklist(session, [add]).slots['01088'], 2)
    // Picked after a card to go out, that card stays.
    assert.deepEqual(s.fitSwap(session, { out: '01088', in: '02158' }), add)
    const by = Object.fromEntries(s.inOptions(session, [{ out: '01088', in: null }], 0, []).map((o) => [o.code, o]))
    assert.deepEqual([by['02158'].cost, by['02158'].blocked], [3, null])
    assert.ok(s.outOptions(session, [add], 0).every((o) => o.blocked === 'unneeded' || o.blocked === 'locked'))
    // Two copies at most, and only with the XP for them.
    const rich = { ...session, xp: 20 }
    assert.equal(s.blockedBy(session, [add, { ...add }]), 'xp')
    assert.equal(s.blockedBy(rich, [add, { ...add }]), null)
    assert.equal(s.blockedBy(rich, [add, { ...add }, { ...add }]), 'rules')
  })

  await t.test('any other card still needs one out', () => {
    const half = { out: null, in: '01026' }
    assert.deepEqual(s.finished(session, [half]), [])
    assert.equal(s.xpSpent(session, [half]), 0)
    const by = Object.fromEntries(s.inOptions(session, [{ out: null, in: null }], 0, []).map((o) => [o.code, o]))
    assert.deepEqual([by['01026'].cost, by['01026'].blocked], [null, null])
    assert.deepEqual([by['02158'].cost, by['02158'].blocked], [3, null])
  })

  await t.test('Versatile makes room for five more cards, free at level 0 and one of them of any class', () => {
    const versatile = { out: null, in: '06167' }
    const fillers = ['01080', '01086', '01086', '01087', '01087'].map((code) => ({ out: null, in: code }))
    assert.equal(s.blockedBy(session, [versatile]), null)
    assert.deepEqual(s.newErrors(session, [versatile]).map((e) => e.type), ['TOO_FEW_CARDS'])
    const all = [fillers[0], versatile, ...fillers.slice(1)]
    assert.equal(s.finished(session, all).length, 6)
    assert.deepEqual(s.newErrors(session, all), [])
    assert.equal(s.xpSpent(session, all), 2)
    assert.deepEqual(s.rowCosts(session, all), [0, 2, 0, 0, 0, 0])
    assert.equal(s.finished(session, [...all, { out: null, in: '01093' }]).length, 6)
    const offered = (rows) => s.inOptions(session, rows, rows.length - 1, []).some((o) => o.code === '01080')
    assert.equal(offered([{ out: null, in: null }]), false)
    assert.equal(offered([versatile, { out: null, in: null }]), true)
  })

  await t.test('an upgrade into a Permanent leaves a slot to fill, free at level 0', () => {
    const rich = s.createSession({ investigator_code: '01001', slots: { ...ROLAND, '01088': 1, '02234': 1 }, meta: '{}' }, 9, source, cards.map((c) => c.code))
    const up = { out: '02234', in: '10127' } // Dark Horse (0) -> (5), if Roland could take it
    assert.deepEqual(s.fitSwap(rich, up), up)
    assert.ok(s.newErrors(rich, [up]).some((e) => e.type === 'TOO_FEW_CARDS'))
    assert.equal(s.xpSpent(rich, [up, { out: null, in: '01086' }]), 5)
    assert.equal(s.blockedBy({ ...rich, xp: 99 }, [up, { ...up }]), 'rules') // the deck has one
  })

  await t.test('cards an upgrade cannot buy are not offered', () => {
    const codes = cards.map((c) => c.code)
    const daisy = (slots) => s.createSession({ investigator_code: '01002', slots, meta: '{}' }, 9, source, codes).pool
    assert.ok(!session.pool.includes('08046')) // Underworld Support: at deck creation
    assert.ok(!daisy({ '01088': 2 }).includes('02262')) // Strange Solution (4), Researched
    assert.ok(daisy({ '01088': 2, '02021': 1 }).includes('02262'))
    assert.ok(daisy({ '01088': 2 }).includes('02187')) // Higher Education
  })

  await t.test("a swap that makes the deck's own errors no worse is fine", () => {
    // 28 of 30 cards, as an ArkhamDB deck with two cards exiled: one in, then the other.
    const short = { ...session, prev: { ...session.prev, slots: { ...ROLAND, '01088': 0 } } }
    delete short.prev.slots['01088']
    assert.deepEqual(s.newErrors(short, [{ out: null, in: '01086' }]), [])
    assert.equal(s.finished(short, [{ out: null, in: '01086' }, { out: null, in: '01087' }, { out: null, in: '01087' }]).length, 2)
    // Two cards Roland may not have: taking one out leaves the other, which is no new error.
    const odd = { ...session, prev: { ...session.prev, slots: { ...ROLAND, '01088': 0, '01060': 1, '01062': 1 } } }
    delete odd.prev.slots['01088']
    assert.deepEqual(s.newErrors(odd, [{ out: '01060', in: '01086' }]), [])
  })

  await t.test('listing every option stays quick', () => {
    for (const row of [{ out: '01088', in: '01026' }, { out: null, in: null }]) {
      const t0 = performance.now()
      s.inOptions(session, [{ out: '01018', in: '01028' }, row], 1, [])
      const ms = performance.now() - t0
      t.diagnostic(`${Math.round(ms)}ms for ${session.pool.length} cards`)
      assert.ok(ms < 1500, `${ms}ms for ${session.pool.length} cards`)
    }
  })
})
