import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

/* Upgrade XP cases ported from arkham.build (AGPL-3.0):
 * frontend/src/store/lib/deck-upgrades.spec.ts and test/fixtures/decks/upgrades
 * at 2eb000fcb7e07c45cb1f5e48996e2fe8a116e3ca. Each case is a deck before and
 * after an upgrade; the `xp` of the second deck is what the upgrade must cost.
 * The card data in fixtures/deckUpgrade/cards.json is cut from arkham.build's
 * card stub at the same commit, to the cards these decks name. */

const fixtures = new URL('./fixtures/deckUpgrade/', import.meta.url)
const deck = (name) => JSON.parse(readFileSync(new URL(`decks/${name}.json`, fixtures), 'utf8'))

const rows = JSON.parse(readFileSync(new URL('cards.json', fixtures), 'utf8'))
const baseCards = new Map(rows.filter((c) => !c.taboo_set_id).map((c) => [c.code, c]))
const tabooRows = new Map(rows.filter((c) => c.taboo_set_id).map((c) => [`${c.code}-${c.taboo_set_id}`, c]))

/* arkham.build lays only these fields of a taboo row over the card. */
const source = {
  card: (code) => baseCards.get(code),
  taboo: (code, tabooId) => {
    const t = tabooRows.get(`${code}-${tabooId}`)
    if (!t) return undefined
    const { customization_options, deck_requirements, exceptional, taboo_xp } = t
    return { customization_options, deck_requirements, exceptional, taboo_xp }
  },
}

const SPECIAL = { ARCANE_RESEARCH: '04109', DOWN_THE_RABBIT_HOLE: '08059' }

const cases = [
  // Base cases
  ['Add lvl 0 cards', 'add0'],
  ['Add story assets', 'story'],
  ['Add myriad cards', 'myriad'],
  ['Add exceptional card', 'exceptional'],
  ['Add second copy of Versatile', 'second_versatile'],
  ['Upgrade a lvl 0 card to lvl 1-5', '0_to_upgrade'],
  ['Upgrade a lvl 1-5 card to higher lvl 1-5 card', 'from_to_upgrade'],
  ['Upgrade exceptional card', 'exceptional_upgrade'],
  ['Increased deck size grants free lvl. 0 cards', 'deck_size_adjust'],
  ['Upgrade into a permanent card', 'permanent'],
  ['Upgrade two copies into a lower deck limit', 'limit_change'],
  ['Upgrade two cards into one', 'many_to_one'],
  // Arcane Research
  ['Arcane Research: Apply one discount', 'arcane_research'],
  ['Arcane Research: Apply two discounts', 'arcane_research_second_copy'],
  ['Arcane Research: Swap & Add', 'arcane_research_swap'],
  // Down the Rabbit Hole
  ['Down the Rabbit Hole: Apply discounts', 'dtrh'],
  ['Down the Rabbit Hole: with Arcane Research, DtRH first is cheaper', 'arcane_research_dtrh'],
  ['Down the Rabbit Hole: with Arcane Research, Arcane Research first is cheaper', 'arcane_research_dtrh_alt'],
  ['Down the Rabbit Hole: Apply penalty when adding lvl. 0 cards', 'dtrh_penalty_level_0'],
  ['Down the Rabbit Hole: Apply penalty when adding lvl. 0 customizable', 'dtrh_penalty_level_0_customizable'],
  ['Down the Rabbit Hole: Apply penalty to Myriad cards', 'dtrh_penalty_myriad'],
  ['Down the Rabbit Hole: Apply penalty to exiled cards', 'dtrh_penalty_exile'],
  // Adaptable
  ['Adaptable: Apply swap', 'adaptable'],
  ['Adaptable: Apply swap to Myriad cards', 'adaptable_myriad'],
  ['Adaptable: Apply swap to Myriad cards with Down the Rabbit Hole present', 'adaptable_myriad_dtrh'],
  ['Adaptable: Apply swap to chained / unchained cards', 'adaptable_taboo'],
  // Customizable
  ['Customizable: Purchase new cards with and without checks', 'customizable_purchase'],
  ['Customizable: Purchase additional copies of cards', 'customizable_additional_copies'],
  ['Customizable: Upgrade cards', 'customizable_upgrade'],
  ['Customizable: Apply Down the Rabbit Hole discount to upgrades', 'customizable_dtrh_upgrade'],
  ['Customizable: Apply Down the Rabbit Hole penalty to purchases', 'customizable_dtrh_purchase'],
  ['Customizable: Checkbox removals', 'customizable_xp_removed'],
  // Duplicates
  ['Duplicates: Add duplicate upgrade', 'duplicate_add'],
  ['Duplicates: Swap in duplicate', 'duplicate_swap'],
  // Exile
  ['Exile: Repurchase without discounts', 'exile_repurchase'],
  ['Exile: Replace with lvl. 0 cards', 'exile_level_0'],
  ['Exile: Repurchase cards exiled by Burn After Reading', 'exile_burn_after_reading'],
  ['Exile: Apply Deja Vu discount', 'exile_deja_vu'],
  ['Exile: Apply Deja Vu discount to singles', 'exile_deja_vu_singles'],
  ['Exile: Apply 2x copies of Deja Vu discount', 'exile_deja_vu_multiple'],
  ["Exile: Don't apply Deja Vu discount to different levels of same card", 'exile_deja_vu_level_diff'],
  ['Exile: Repurchase level 0 customizable', 'exile_customizable_level_0'],
  ['Exile: Repurchase customizable upgrades', 'exile_customizable_upgrades'],
  ['Exile: Apply Adaptable discounts after repurchasing exiled cards', 'exile_adaptable'],
  // Parallel Jim
  ['Extra Deck: Upgrade cards', 'extra_deck_upgrade'],
  ['Extra Deck: Swapping cards in extra deck when adding Versatile in the same upgrade', 'extra_deck_versatile'],
  ['Extra deck: Repurchasing exiled card', 'extra_deck_exile'],
  // Parallel Agnes / Skids
  ["Add cards that 'ignore deck limit'", 'ignore_deck_limit'],
  ["Add cards that 'ignore deck limit' with Arcane Research & Down the Rabbit Hole present", 'ignore_deck_limit_discounts'],
  // Other special cases
  ["Add campaign card that 'ignore deck limit'", 'ignore_deck_limit_campaign'],
  ['Does not error with negative quantity of cards in deck', 'negative_quantity'],
  ['Upgrade a card with subname x to two cards with subnames y and z', 'one_to_many_subnames'],
]

test('deck upgrade XP', async (t) => {
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const { upgradeStats } = await server.ssrLoadModule('/src/arkham/deckUpgrade/xpCost.ts')
  const { resolveUpgradeDeck } = await server.ssrLoadModule('/src/arkham/deckUpgrade/resolve.ts')

  const resolved = (name) => resolveUpgradeDeck(deck(name), source)
  const pair = (name) => [resolved(`${name}_1`), resolved(`${name}_2`)]

  for (const [label, name] of cases) {
    await t.test(label, () => {
      const [prev, next] = pair(name)
      assert.equal(upgradeStats(prev, next).xpSpent, next.xp)
    })
  }

  // The same cases on the card data the app ships: cards_en.json + taboos.json.
  const { arkhamDbCardSource } = await server.ssrLoadModule('/src/arkham/deckUpgrade/arkhamDbSource.ts')
  const publicFile = (name) => JSON.parse(readFileSync(new URL(`../public/${name}`, import.meta.url), 'utf8'))
  const ourSource = arkhamDbCardSource(publicFile('cards_en.json'), publicFile('taboos.json'))
  for (const [label, name] of cases) {
    await t.test(`our card data: ${label}`, () => {
      const prev = resolveUpgradeDeck(deck(`${name}_1`), ourSource)
      const next = resolveUpgradeDeck(deck(`${name}_2`), ourSource)
      assert.equal(upgradeStats(prev, next).xpSpent, next.xp)
    })
  }

  await t.test('Arcane Research and Down the Rabbit Hole: optimize across customizable and card upgrades', () => {
    const [prev, next] = pair('arcane_research_dtrh_customizable')
    const stats = upgradeStats(prev, next)
    assert.deepEqual(stats.modifierStats.arcaneResearch, { available: 2, used: 2 })
    assert.deepEqual(stats.modifierStats.downTheRabbitHole, { available: 2, used: 2 })
    assert.equal(stats.xpAvailable, 0)
    assert.equal(stats.xpSpent, 8)
  })

  await t.test('Arcane Research: upgrade and re-add a level 1 spell', () => {
    const [prev, next] = pair('arcane_research_readd')
    const stats = upgradeStats(prev, next)
    assert.deepEqual(stats.changes.slots, { '08103': 1, '10092': -1 })
    assert.deepEqual(stats.modifierStats.arcaneResearch, { available: 2, used: 2 })
    assert.equal(stats.xpSpent, 2)
  })

  const withDtrhInsteadOfAr = (d) => {
    d.slots = { ...d.slots, [SPECIAL.ARCANE_RESEARCH]: 0, [SPECIAL.DOWN_THE_RABBIT_HOLE]: 1 }
  }

  await t.test('Down the Rabbit Hole: upgrade and re-add a retained card', () => {
    const [prev, next] = pair('arcane_research_swap')
    withDtrhInsteadOfAr(prev)
    withDtrhInsteadOfAr(next)
    const stats = upgradeStats(prev, next)
    assert.deepEqual(stats.modifierStats.downTheRabbitHole, { available: 2, used: 1 })
    assert.equal(stats.xpSpent, 3)
  })

  await t.test('Arcane Research: upgrade, re-add, and purchase another copy', () => {
    const [prev, next] = pair('arcane_research_swap')
    next.slots = { ...next.slots, 60426: 2 }
    const stats = upgradeStats(prev, next)
    assert.deepEqual(stats.modifierStats.arcaneResearch, { available: 2, used: 2 })
    assert.equal(stats.xpSpent, 5)
  })

  /* Our cases: one-for-one swaps as the in-app upgrade makes them (the mockup's
   * Roland, 4 XP). Card data inline so these don't depend on any card file. */
  const ours = new Map([
    ['01018', { code: '01018', real_name: 'Beat Cop', xp: 0, deck_limit: 2, real_traits: 'Ally. Police.' }],
    ['01028', { code: '01028', real_name: 'Beat Cop', xp: 2, deck_limit: 2, real_traits: 'Ally. Police.' }],
    ['01088', { code: '01088', real_name: 'Emergency Cache', xp: 0, deck_limit: 2, real_traits: 'Supply.' }],
    ['01026', { code: '01026', real_name: 'Extra Ammunition', xp: 1, deck_limit: 2, real_traits: 'Supply.' }],
    ['01023', { code: '01023', real_name: 'Dodge', xp: 0, deck_limit: 2, real_traits: 'Tactic.' }],
    ['01087', { code: '01087', real_name: 'Flashlight', xp: 0, deck_limit: 2, real_traits: 'Item. Tool.' }],
    ['01027', { code: '01027', real_name: 'Police Badge', xp: 2, deck_limit: 2, real_traits: 'Item.' }],
    ['09xx1', { code: '09xx1', real_name: 'Big Exceptional', xp: 2, exceptional: true, deck_limit: 1 }],
    ['09xx2', { code: '09xx2', real_name: 'Myriad Thing', xp: 0, myriad: true, deck_limit: 3 }],
  ])
  const oursSource = { card: (code) => ours.get(code), taboo: () => undefined }
  const base = { '01018': 2, '01088': 2, '01023': 2 }
  const swap = (slots, xp = 4) => {
    const prev = resolveUpgradeDeck({ slots: base, xp: 0 }, oursSource)
    const next = resolveUpgradeDeck({ slots, xp }, oursSource)
    return upgradeStats(prev, next)
  }

  await t.test('ours: a level-0 card swapped for another level-0 card costs 1', () => {
    assert.equal(swap({ '01018': 2, '01088': 2, '01023': 1, '01087': 1 }).xpSpent, 1)
  })
  await t.test('ours: a level-0 card upgraded to its level-2 version costs the difference', () => {
    assert.equal(swap({ '01018': 1, '01028': 1, '01088': 2, '01023': 2 }).xpSpent, 2)
  })
  await t.test('ours: the mockup picks (Beat Cop 0→2, Emergency Cache→Extra Ammunition) cost 3 and leave 1', () => {
    const stats = swap({ '01018': 1, '01028': 1, '01088': 1, '01026': 1, '01023': 2 })
    assert.equal(stats.xpSpent, 3)
    assert.equal(stats.xpAvailable, 1)
  })
  await t.test('ours: adding the third mockup pick goes over budget', () => {
    const stats = swap({ '01018': 1, '01028': 1, '01088': 1, '01026': 1, '01023': 1, '01027': 1 })
    assert.equal(stats.xpSpent, 5)
    assert.equal(stats.xpAvailable, -1)
  })
  await t.test('ours: a new Exceptional card costs double', () => {
    assert.equal(swap({ '01018': 2, '01088': 2, '01023': 1, '09xx1': 1 }).xpSpent, 4)
  })
  await t.test('ours: Myriad copies are paid once', () => {
    assert.equal(swap({ '01018': 2, '01088': 1, '09xx2': 3 }).xpSpent, 1)
  })
  await t.test('ours: no change costs nothing', () => {
    assert.equal(swap(base).xpSpent, 0)
  })

  await t.test('Down the Rabbit Hole: upgrade one copy and purchase another', () => {
    const [prev, next] = pair('arcane_research_swap')
    withDtrhInsteadOfAr(prev)
    withDtrhInsteadOfAr(next)
    next.slots = { ...next.slots, 60408: 0, 60426: 2 }
    const stats = upgradeStats(prev, next)
    assert.deepEqual(stats.modifierStats.downTheRabbitHole, { available: 2, used: 1 })
    assert.equal(stats.xpSpent, 6)
  })
})
