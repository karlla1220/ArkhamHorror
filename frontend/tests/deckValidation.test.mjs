import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

/* Deck validation cases ported from arkham.build (AGPL-3.0):
 * frontend/src/store/lib/deck-validation.spec.ts, its snapshot (error types)
 * and test/fixtures/decks/validation at 2eb000fcb7e07c45cb1f5e48996e2fe8a116e3ca.
 * Decks are cut to the fields validation reads; fixtures/deckValidation/cards.json
 * is cut from arkham.build's card stub to the cards they name.
 * Left out: the fan-made investigator case (faction_select_option_id) and the
 * limited card pool cases (not ported, see deckValidation.ts). */

const fixtures = new URL('./fixtures/deckValidation/', import.meta.url)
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
    const { code: _c, taboo_set_id: _t, ...fields } = t
    return fields
  },
}

/* [label, fixture, error types when invalid] */
const cases = [
  // Basic, valid decks
  ['valid: no errors', 'base_case'],
  ['valid: forbidden card of quantity 0', 'forbidden_quantity_0'],
  ['valid: max XP Lola', 'max_xp_lola'],
  // Deck size
  ['invalid: too few cards', 'too_few_cards', ['TOO_FEW_CARDS']],
  ['invalid: too many cards', 'too_many_cards', ['TOO_MANY_CARDS']],
  // Deck limit
  ['invalid: too many copies of a card', 'deck_limit_exceeded', ['INVALID_CARD_COUNT']],
  ['invalid: too many copies of a card by subname', 'deck_limit_exceeded_subname', ['TOO_FEW_CARDS', 'INVALID_CARD_COUNT']],
  ['invalid: too many copies of a card by name', 'deck_limit_exceeded_name', ['INVALID_CARD_COUNT']],
  // Signatures
  ['invalid: no signature', 'required_missing_signature', ['DECK_REQUIREMENTS_NOT_MET']],
  ['invalid: no signature weakness', 'required_missing_weakness', ['DECK_REQUIREMENTS_NOT_MET']],
  ['valid: replacement signatures only', 'required_replacements'],
  ['valid: signatures and replacement signatures', 'required_replacements_in_addition'],
  ['valid: advanced signatures', 'required_advanced_only'],
  ['valid: advanced signature and a signature weakness (after challenge scenario)', 'required_advanced'],
  ['valid: all possible signatures', 'required_all'],
  ['valid: signatures with correct quantity', 'required_quantity'],
  ['invalid: signatures with incorrect quantity', 'required_quantity_invalid', ['DECK_REQUIREMENTS_NOT_MET']],
  ['invalid: missing replacement signature', 'required_replacements_invalid', ['DECK_REQUIREMENTS_NOT_MET']],
  ['invalid: missing advanced signature', 'required_advanced_invalid', ['DECK_REQUIREMENTS_NOT_MET']],
  ['valid: reprinted signatures mixed with original', 'mixed_signatures'],
  // Random basic weaknesses
  ['valid: random basic weakness present', 'rbw'],
  ['valid: second stage of multi-stage random basic weakness present', 'rbw_multistage'],
  ['invalid: missing random basic weakness', 'rbw_invalid_missing', ['DECK_REQUIREMENTS_NOT_MET']],
  // Off-class access
  ['valid: dunwich off-class access', 'dunwich'],
  ['invalid: too many dunwich off-class cards', 'dunwich_invalid', ['INVALID_DECK_OPTION']],
  ['valid: off-class access with faction selection', 'faction_select'],
  ['invalid: off-class access with faction selection', 'faction_select_invalid', ['INVALID_DECK_OPTION']],
  ['valid: tag-based off-class access', 'tag_based_access'],
  ['valid: tag-based access and versatile overlap', 'tag_based_access_versatile'],
  ['invalid: tag-based access and versatile overlap', 'tag_based_access_versatile_invalid', ['INVALID_DECK_OPTION']],
  ['invalid: tag-based off-class access', 'tag_based_access_invalid', ['INVALID_DECK_OPTION']],
  ['valid: trait-based off-class access', 'trait_based_access'],
  ['invalid: trait-based off-class access', 'trait_based_access_invalid', ['INVALID_DECK_OPTION']],
  // Customizable cards
  ['valid: customizable level in investigator range', 'customizable_level'],
  ['invalid: customizable level exceeded', 'customizable_level_exceeded', ['FORBIDDEN']],
  ['invalid: customizable level below investigator range', 'customizable_level_below', ['INVALID_DECK_OPTION']],
  // At least constraints
  ["valid: 'at least x cards of y factions' requirement", 'atleast_factions'],
  ["invalid: 'at least x cards of y factions' requirement", 'atleast_factions_invalid', ['INVALID_DECK_OPTION']],
  // Deck size adjustments
  ['valid: Forced Learning with correct deck size', 'forced_learning'],
  ['valid: Underworld Market with correct deck size', 'underworld_market'],
  // Ancestral Knowledge
  ['valid: Ancestral Knowledge with at least 10 skill cards', 'ancestral_knowledge'],
  ['invalid: Ancestral Knowledge with less than 10 skill cards', 'ancestral_knowledge_invalid', ['INVALID_DECK_OPTION']],
  // Covenants
  ['valid: one Covenant', 'covenant'],
  ['invalid: more than one Covenant', 'covenant_invalid', ['INVALID_DECK_OPTION']],
  // Mandy Thompson
  ['valid: Mandy Thompson with deck size selected', 'mandy'],
  ['valid: Mandy Thompson taboo forces deck size of 50', 'mandy_taboo'],
  ['invalid: Mandy Thompson with too few cards', 'mandy_too_few_cards', ['TOO_FEW_CARDS']],
  ['invalid: Mandy Thompson with too many cards', 'mandy_too_many_cards', ['TOO_MANY_CARDS']],
  ['invalid: Mandy Thompson with too few signatures for deck size', 'mandy_signature_count_invalid', ['DECK_REQUIREMENTS_NOT_MET']],
  // Underworld Support
  ['valid: Underworld Support with only singletons', 'underworld_support'],
  ['valid: Underworld Support with more than one copy of a a weakness', 'underworld_support_weaknesses'],
  ['invalid: Underworld Support invalid deck size', 'underworld_support_invalid_size', ['TOO_MANY_CARDS']],
  ['invalid: Underworld Support with more than one copy of a card', 'underworld_support_invalid_deck_limit', ['INVALID_CARD_COUNT']],
  ['invalid: Underworld Support with more than one copy of a myriad card', 'underworld_support_invalid_myriad', ['INVALID_CARD_COUNT']],
  // Honed Instinct
  ['valid: three copies Honed Instinct with Impulse Control unlocked', 'honed_instinct'],
  ['invalid: three copies Honed Instinct with Impulse Control not unlocked', 'honed_instinct_invalid', ['INVALID_CARD_COUNT']],
  // Versatile
  ['valid: Versatile with added off-class card', 'versatile'],
  ['invalid: Versatile with too many off-class cards', 'versatile_invalid', ['INVALID_DECK_OPTION']],
  // Collector
  ['valid: Collector preserves overlapping limited access for cards that need it', 'collector_with_overlapping_limited_access'],
  ['invalid: Collector does not claim excess cards from another limited option', 'collector_with_other_limited_access_invalid', ['INVALID_DECK_OPTION', 'INVALID_DECK_OPTION']],
  ['invalid: Collector + Dunwich Splash', 'collector_splash_invalid', ['INVALID_DECK_OPTION']],
  ['valid: Collector + Dunwich Splash', 'collector_splash_valid'],
  // || Jenny
  ['valid: || Jenny Barnes with 10 off-class Talents', 'parallel_jenny'],
  ['invalid: || Jenny Barnes with more than 10 off-class Talents', 'parallel_jenny_invalid_limit', ['INVALID_DECK_OPTION']],
  ['invalid: || Jenny Barnes with permanent Talents', 'parallel_jenny_invalid_forbidden', ['FORBIDDEN']],
  // || Roland (front)
  ['valid: || Roland (front) with three Directives', 'parallel_roland'],
  ['invalid: || Roland (front) with too many Directives', 'parallel_roland_invalid', ['DECK_REQUIREMENTS_NOT_MET']],
  // || Wendy (front)
  ['valid: || Wendy (front) with Tidal Memento', 'parallel_wendy_front'],
  ['invalid: || Wendy (front) without Tidal Memento', 'parallel_wendy_front_invalid', ['DECK_REQUIREMENTS_NOT_MET']],
  // || Wendy (back)
  ['valid: || Wendy (back) valid for selected option', 'parallel_wendy'],
  ['invalid: || Wendy (back) invalid for selected option', 'parallel_wendy_invalid', ['TOO_MANY_CARDS', 'FORBIDDEN']],
  // Precious Memento
  ['valid: Precious Memento with correct limits', 'precious_memento'],
  ['invalid: Too many copies of a Precious Memento', 'precious_memento_invalid', ['INVALID_CARD_COUNT']],
  // On Your Own
  ['valid: On Your Own without allies in deck', 'on_your_own'],
  ['valid: On Your Own with story ally in deck', 'on_your_own_story_ally'],
  ['valid: On Your Own with Summoned Servitor, upgraded to lose ally slot', 'on_your_own_summoned_servitor'],
  ['invalid: On Your Own with ally in deck', 'on_your_own_invalid', ['FORBIDDEN']],
  ['invalid: On Your Own with Summoned Servitor occupying an ally slot', 'on_your_own_summoned_servitor_invalid', ['FORBIDDEN']],
  // Transformed investigator
  ["valid: transformed investigator (Y'thian)", 'transformed_investigator'],
  // Marie (promo)
  ['valid: Marie (promo) with promo signatures', 'promo_marie'],
  ['invalid: Marie (promo) with missing signature', 'promo_marie_invalid', ['DECK_REQUIREMENTS_NOT_MET']],
  // Eldritch Brand
  ['valid: Eldritch Brand with a singleton attachment', 'eldritch_brand'],
  ['invalid: Eldritch Brand with too many copies of an attachment', 'eldritch_brand_invalid', ['INVALID_CARD_COUNT']],
  // Lily Chen
  ['valid: Lily Chen with correct pairs of signatures and weaknesses', 'lily_chen'],
  ['invalid: Lily Chen with too few weaknesses', 'lily_chen_invalid_too_few_weaknesses', ['DECK_REQUIREMENTS_NOT_MET']],
  ['invalid: Lily Chen with too many weaknesses', 'lily_chen_invalid_too_many_weaknesses', ['DECK_REQUIREMENTS_NOT_MET']],
  // || Jim / Extra deck
  ['valid: extra deck with no error', 'extra_deck'],
  ['invalid: extra deck with forbidden cards', 'extra_deck_invalid_forbidden', ['FORBIDDEN']],
  ['invalid: extra deck with too many copies of a card', 'extra_deck_invalid_deck_limit', ['INVALID_CARD_COUNT']],
  ['invalid: extra deck with too many cards', 'extra_deck_invalid_size_exceeded', ['TOO_MANY_CARDS']],
  ['invalid: extra deck with too few cards', 'extra_deck_invalid_size_below', ['TOO_FEW_CARDS']],
  // Silas Marsh
  ['valid: Silas Marsh with cycle signatures', 'silas_marsh'],
  ['valid: Silas Marsh with replacement signatures', 'silas_marsh_replacements'],
  // || Agnes
  ['valid: || Agnes with ignored duplicates', 'parallel_agnes'],
  ['valid: || Agnes with card over deck_limit', 'parallel_agnes_deck_limit'],
  ['invalid: || Agnes with card over deck_limit', 'parallel_agnes_invalid_deck_limit', ['INVALID_CARD_COUNT']],
  // Myriad
  ['valid: myriad cards with different subnames', 'myriad_subname'],
  ['invalid: myriad cards with different subnames', 'myriad_subname_invalid', ['INVALID_CARD_COUNT']],
  // Upgrades change deck limit
  ['invalid: upgrade changes deck limit', 'limits_by_name_invalid', ['INVALID_CARD_COUNT']],
  // Suzi
  ["valid: Suzi with valid 'at_least' constraint", 'suzi'],
  ["invalid: Suzi with invalid 'at_least' constraint and forbidden card", 'suzi_invalid', ['INVALID_DECK_OPTION', 'FORBIDDEN']],
  // || Lola
  ['valid: || Lola faction validation', 'parallel_lola'],
  ['invalid: || Lola faction validation', 'parallel_lola_invalid', ['INVALID_DECK_OPTION']],
  // Joe Diamond
  ['valid: at least x of trait', 'atleast_traits_valid'],
  ['invalid: at least x of trait', 'atleast_traits_invalid', ['INVALID_DECK_OPTION']],
]

/* Cases that fail on our card data (cards_en.json + taboos.json) for a gap in
 * ArkhamDB's data, not the logic. Reported as todo. */
const PROMO_MARIE = "the promo signatures 99002/99003 have no duplicate_of_code (05018/05019) and are restricted to 99001, so they don't meet Marie's requirements"
const PARALLEL_JIM = 'parallel Jim (90049) has no side_deck_options / side_deck_requirements, so his spirit deck is not checked'
const OUR_DATA_GAPS = {
  promo_marie: PROMO_MARIE,
  promo_marie_invalid: PROMO_MARIE,
  extra_deck_invalid_forbidden: PARALLEL_JIM,
  extra_deck_invalid_deck_limit: PARALLEL_JIM,
  extra_deck_invalid_size_exceeded: PARALLEL_JIM,
  extra_deck_invalid_size_below: PARALLEL_JIM,
  atleast_traits_invalid: 'Joe Diamond (05002) lacks the "at least 11 Insight" option arkham.build adds',
}

test('deck validation', async (t) => {
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  t.after(() => server.close())
  const { validateDeck } = await server.ssrLoadModule('/src/arkham/deckUpgrade/deckValidation.ts')
  const { canIncludeCard } = await server.ssrLoadModule('/src/arkham/deckUpgrade/deckAccess.ts')
  const { resolveUpgradeDeck, resolveCard } = await server.ssrLoadModule('/src/arkham/deckUpgrade/resolve.ts')
  const { arkhamDbCardSource } = await server.ssrLoadModule('/src/arkham/deckUpgrade/arkhamDbSource.ts')

  const check = (src, [label, name, errorTypes]) => {
    const result = validateDeck(resolveUpgradeDeck(deck(name), src), src)
    const expectValid = label.startsWith('valid:')
    assert.equal(result.valid, expectValid, JSON.stringify(result.errors))
    if (!expectValid) assert.deepEqual(result.errors.map((e) => e.type), errorTypes)
  }

  for (const c of cases) await t.test(c[0], () => check(source, c))

  const publicFile = (name) => JSON.parse(readFileSync(new URL(`../public/${name}`, import.meta.url), 'utf8'))
  const ourSource = arkhamDbCardSource(publicFile('cards_en.json'), publicFile('taboos.json'))
  for (const c of cases) {
    await t.test(`our card data: ${c[0]}`, { todo: OUR_DATA_GAPS[c[1]] }, () => check(ourSource, c))
  }

  /* Our cases, on our card data. */
  const card = (code) => resolveCard(ourSource, code)

  await t.test('ours: Roland may take guardian 0-5, seeker 0-2 and neutral cards, not mystic', () => {
    const may = canIncludeCard(resolveUpgradeDeck({ investigator_code: '01001', slots: {} }, ourSource))
    for (const code of ['01016', '02301', '01030', '01042', '01087', '01006', '01007', '01000']) assert.ok(may(card(code)), code)
    // Cryptic Research (seeker 4), Shrivelling, Fearless (mystic), Switchblade (rogue), another's signature.
    for (const code of ['01043', '01060', '01067', '01044', '02010']) assert.ok(!may(card(code)), code)
  })

  /* Jenny Barnes: rogue/neutral 0-5, and up to 5 other level-0 cards. */
  const jenny = (offClass) =>
    resolveUpgradeDeck(
      {
        investigator_code: '02003',
        slots: {
          '02010': 1, '02011': 1, '01000': 1,
          '01044': 2, '01045': 2, '01046': 2, '01047': 2, '01049': 2, '01050': 2, '01051': 2,
          '01052': 2, '01053': 2, '01086': 2, '01087': 2, '01088': 2, '01089': 1,
          ...offClass,
        },
      },
      ourSource,
    )

  await t.test('ours: Jenny with 5 off-class level-0 cards is a legal deck', () => {
    const result = validateDeck(jenny({ '01016': 2, '01030': 2, '01060': 1 }), ourSource)
    assert.deepEqual(result.errors, [])
  })
  await t.test('ours: the 6th off-class card breaks the limit of 5', () => {
    const result = validateDeck(jenny({ '01016': 2, '01030': 2, '01060': 2 }), ourSource)
    const option = result.errors.filter((e) => e.type === 'INVALID_DECK_OPTION')
    assert.deepEqual(option.map((e) => e.details.count), ['(6 / 5)'])
    assert.ok(!result.errors.some((e) => e.type === 'FORBIDDEN'))
  })
  await t.test('ours: a level-1 off-class card is not allowed at all', () => {
    const may = canIncludeCard(jenny({}))
    assert.ok(may(card('01016')))
    assert.ok(!may(card('01026')), 'Extra Ammunition (guardian 1)')
  })
})
