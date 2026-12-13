/* Which cards an investigator may put in a deck: deck_options, signatures,
 * weaknesses and restrictions turned into card predicates.
 *
 * Ported from arkham.build (AGPL-3.0, https://github.com/fspoettel/arkham.build):
 * frontend/src/store/lib/filtering.ts (makeOptionFilter, parseOption,
 * filterInvestigatorAccess, makePlayerCardsFilter, filterInvestigatorWeaknessAccess
 * and the filters they call), deck-options.ts, utils/fp.ts and the bits of
 * lookup-tables.ts they read, at 2eb000fcb7e07c45cb1f5e48996e2fe8a116e3ca.
 * Left out: buildql deck options (ArkhamDB data has none), fan-made cards and
 * placeholder investigators, and the deck builder's limited-access UI filter. */

import { cardLimit, cardLevel, isParallel, range, SPECIAL_CARD_CODES, splitMultiValue } from './cardUtils'
import type { DeckOption, UpgradeCard, UpgradeDeck } from './types'

export type CardFilter = (card: UpgradeCard) => boolean

const and = (fns: CardFilter[]): CardFilter => (c) => !fns.length || fns.every((f) => f(c))
const or = (fns: CardFilter[]): CardFilter => (c) => !fns.length || fns.some((f) => f(c))
const not = (fn: CardFilter): CardFilter => (c) => !fn(c)
const notUnless = (notFilter: CardFilter, unless: CardFilter[]): CardFilter => (c) =>
  (!!unless.length && or(unless)(c)) || !notFilter(c)

const REGEX_USES = /Uses\s\(\d+?\s(\w+?)\)/
const REGEX_BONDED = /Bonded\s\((.*?)\)(\.|\s)/
const NO_SLOT_STRING = 'none'
const FIREARM = /[Ff]irearm/

/* How a deck's options are read. Customizable cards are judged by the
 * customizations the deck has bought.
 * shortcut: arkham.build's 'all' mode (a customizable card counts if any configuration fits) is not
 * ported; add it if a card list should offer customizables an investigator can only reach by upgrading. */
export type InvestigatorAccessConfig = {
  /** Options granted by cards in the deck (Versatile, On Your Own, ...). */
  additionalDeckOptions?: DeckOption[]
  /** Some parallel fronts change traits that trait-based access reads. */
  investigatorFront?: UpgradeCard
  /** Decklist meta: faction_selected, option_selected, option ids. */
  meta?: Record<string, unknown>
  targetDeck?: 'slots' | 'extraSlots' | 'both'
}

export function isRewardCard(card: UpgradeCard): boolean {
  return !!card.encounter_code && card.xp != null
}

export function filterPlayerCards(card: UpgradeCard): boolean {
  return !card.encounter_code || isRewardCard(card)
}

function filterFactions(factions: string[]): CardFilter {
  const ands: CardFilter[] = []
  const ors: CardFilter[] = []
  for (const faction of factions) {
    if (faction === 'multiclass') ands.push((c) => !!c.faction2_code)
    else ors.push((c) => c.faction_code === faction || c.faction2_code === faction || c.faction3_code === faction)
  }
  return and([or(ors), ...ands])
}

function isLevelInRange(level: number | null | undefined, value: [number, number]) {
  // -1 means "no level" (story cards).
  if (value[0] === -1 && level == null) return true
  return level != null && value[1] !== -1 && level >= value[0] && level <= value[1]
}

function filterTag(tag: string): CardFilter {
  return (card) =>
    !!card.tags?.includes(tag) ||
    // Customizable cards are "firearm" by their text, not a tag.
    (tag === 'fa' && !!card.customization_options && !!card.real_text?.match(FIREARM))
}

function filterTraits(traits: string[]): CardFilter {
  return (card) => {
    const own = splitMultiValue(card.real_traits).map((t) => t.toLowerCase())
    return traits.some((trait) => own.includes(trait.toLowerCase()))
  }
}

function cardUses(card: UpgradeCard) {
  const match = card.real_text?.split('\n').at(0)?.match(REGEX_USES)
  if (!match) return undefined
  const uses = match[1].toLowerCase()
  return uses === 'charge' ? 'charges' : uses
}

function filterText(regex: string): CardFilter {
  let re: RegExp
  try {
    re = new RegExp(regex)
  } catch {
    return () => true
  }
  // shortcut: arkham.build also matches the back text; our card data has no English back text.
  return (card) => !!card.real_customization_text?.match(re) || !!card.real_text?.match(re)
}

function filterRestrictions(card: UpgradeCard, investigator: UpgradeCard) {
  const r = card.restrictions
  if (Array.isArray(r?.faction)) return !!investigator.faction_code && r.faction.includes(investigator.faction_code)
  if (Array.isArray(r?.trait)) {
    const traits = r.trait
    return splitMultiValue(investigator.real_traits).some((t) => traits.includes(t.toLowerCase()))
  }
  return true
}

function isBonded(card: UpgradeCard) {
  const firstLine = card.real_text?.split('\n').at(0)
  return !!firstLine && REGEX_BONDED.test(firstLine)
}

function parseOption(option: DeckOption) {
  const optionFilter: CardFilter[] = []
  let filterCount = 0

  if (option.limit || option.not) filterCount += 1

  if (option.faction) {
    filterCount += 1
    optionFilter.push(filterFactions(option.faction))
  }

  const level = option.base_level ?? option.level
  if (level) {
    filterCount += 1
    optionFilter.push((c) => isLevelInRange(cardLevel(c), [level.min, level.max]))
  }

  // An explicit `false` forbids permanents; no key allows both.
  if (option.permanent) optionFilter.push((c) => !!c.permanent)
  else if (option.permanent === false) optionFilter.push((c) => !c.permanent)

  if (option.trait) {
    filterCount += 1
    optionFilter.push(filterTraits(option.trait))
  }

  if (option.uses) {
    filterCount += 1
    const uses = option.uses
    optionFilter.push((c) => {
      const u = cardUses(c)
      return !!u && uses.includes(u)
    })
  }

  if (option.type) {
    filterCount += 1
    const types = option.type
    optionFilter.push((c) => !!c.type_code && types.includes(c.type_code))
  }

  if (option.tag?.length) {
    filterCount += 1
    optionFilter.push(or(option.tag.map(filterTag)))
  }

  // Text matching is the fallback for options that also carry tags.
  if (option.text && !option.tag?.length) {
    filterCount += 1
    optionFilter.push(or(option.text.map(filterText)))
  }

  if (option.text_exact && !option.tag?.length) {
    filterCount += 1
    const texts = option.text_exact
    optionFilter.push((c) => texts.some((t) => !!c.real_text?.includes(t) || !!c.real_customization_text?.includes(t)))
  }

  if (option.slot) {
    filterCount += 1
    const slots = option.slot
    optionFilter.push((c) =>
      slots.some((slot) =>
        slot === NO_SLOT_STRING ? c.type_code === 'asset' && !c.real_slot : !!c.real_slot?.includes(slot),
      ),
    )
  }

  return { filterCount, optionFilter }
}

/* One deck option as a predicate, or undefined when the option names no card
 * property (deck size choice, or tags handled elsewhere: "st" signatures, "uc"). */
export function makeOptionFilter(option: DeckOption, config?: InvestigatorAccessConfig): CardFilter | undefined {
  if (option.deck_size_select || option.tag?.includes('st') || option.tag?.includes('uc')) return undefined

  const optionFilter: CardFilter[] = []
  let filterCount = 0

  if (option.faction_select) {
    filterCount += 1
    const selection = config?.meta?.[option.id ?? 'faction_selected']
    optionFilter.push(filterFactions(typeof selection === 'string' ? [selection] : option.faction_select))
  }

  // Parallel Wendy, Marion: one of several sub-options, the one chosen if any.
  if (option.option_select) {
    const selection = config?.meta?.[option.id ?? 'option_selected']
    const selectFilters = option.option_select
      .filter((select) => !selection || select.id === selection)
      .map((select) => and(parseOption(select).optionFilter))
    filterCount += selectFilters.length + 1
    optionFilter.push(or(selectFilters))
  }

  const parsed = parseOption(option)
  optionFilter.push(...parsed.optionFilter)
  filterCount += parsed.filterCount

  return filterCount > 1 ? and(optionFilter) : undefined
}

/* Signatures: cards restricted to this investigator (or the card it reprints or
 * is a parallel of). Parallel-only signatures need a parallel front that uses them. */
function filterRequired(investigator: UpgradeCard, investigatorFront?: UpgradeCard): CardFilter {
  const canonicalCode = investigatorFront?.code ?? investigator.code
  const canAccessParallels =
    canonicalCode === SPECIAL_CARD_CODES.PARALLEL_ROLAND || canonicalCode === SPECIAL_CARD_CODES.PARALLEL_WENDY
  const required = new Set([
    ...Object.keys(investigator.deck_requirements?.card ?? {}),
    ...Object.keys(investigator.side_deck_requirements?.card ?? {}),
  ])

  return (card) => {
    const restricted = card.restrictions?.investigator
    if (!restricted) return false
    const isSignature =
      !!restricted[investigator.code] ||
      (!!investigator.duplicate_of_code && !!restricted[investigator.duplicate_of_code]) ||
      (!!investigator.alternate_of_code && !!restricted[investigator.alternate_of_code])
    // shortcut: arkham.build excludes cards required by any investigator; we look at this investigator's
    // requirements only, which covers every parallel card in the data today.
    const isParallelCard =
      isParallel(card) &&
      !required.has(card.code) &&
      !card.real_text?.includes('Advanced.') &&
      !card.real_text?.includes('Replacement.')
    if (isSignature && isParallelCard) return canAccessParallels
    return isSignature
  }
}

function makePlayerCardsFilter(
  investigator: UpgradeCard,
  mode: 'slots' | 'extraSlots',
  config?: InvestigatorAccessConfig,
): CardFilter | undefined {
  let options = mode === 'slots' ? investigator.deck_options : investigator.side_deck_options
  const requirements = (mode === 'slots' ? investigator.deck_requirements : investigator.side_deck_requirements)?.card ?? {}
  if (!options) return undefined

  const code = investigator.alternate_of_code ?? investigator.code
  // Suzi's text lets her take any level 0-5 card, which her deck options do not say.
  if (code === SPECIAL_CARD_CODES.SUZI) {
    options = [...options]
    options.splice(1, 0, {
      level: { max: 5, min: 0 },
      faction: ['neutral', 'guardian', 'mystic', 'rogue', 'seeker', 'survivor'],
    })
  }

  const ands: CardFilter[] = [
    (card) => filterRestrictions(card, investigator),
    (card) => !['investigator', 'location', 'story'].includes(card.type_code ?? ''),
  ]
  const ors: CardFilter[] = []

  if (mode === 'extraSlots') {
    ors.push((card) => card.code in requirements)
  } else {
    ors.push(
      filterRequired(investigator, config?.investigatorFront),
      (card) => card.subtype_code === 'basicweakness' && filterRestrictions(card, investigator),
      // Campaign cards a deck may hold (story assets).
      (card) =>
        !!card.encounter_code && card.xp == null && !!cardLimit(card) && !card.double_sided && card.faction_code !== 'mythos',
    )
  }

  const filters: CardFilter[] = []
  for (const option of options) {
    const filter = makeOptionFilter(option, config)
    if (!filter) continue
    // A NOT excludes cards unless an earlier option already allowed them.
    if (option.not) ands.push(filters.length ? notUnless(filter, [...filters]) : not(filter))
    else filters.push(filter)
  }
  ors.push(...filters)

  if (mode !== 'extraSlots') {
    for (const option of config?.additionalDeckOptions ?? []) {
      const filter = makeOptionFilter(option, config)
      if (!filter) continue
      if (option.not) ands.push(not(filter))
      else ors.push(filter)
    }
  }

  return and([or(ors), ...ands])
}

/* Player cards (not weaknesses) the investigator may include, by deck_options. */
export function filterInvestigatorAccess(
  investigatorBack: UpgradeCard,
  config?: InvestigatorAccessConfig,
): CardFilter | undefined {
  const mode = config?.targetDeck ?? 'slots'
  const investigator = config?.investigatorFront
    ? { ...investigatorBack, real_traits: config.investigatorFront.real_traits ?? investigatorBack.real_traits }
    : investigatorBack

  const deckFilter = mode !== 'extraSlots' ? makePlayerCardsFilter(investigator, 'slots', config) : undefined
  const extraDeckFilter = mode !== 'slots' ? makePlayerCardsFilter(investigator, 'extraSlots', config) : undefined

  if (mode === 'slots') return deckFilter
  if (mode === 'extraSlots') return extraDeckFilter
  return or([deckFilter, extraDeckFilter].filter((f): f is CardFilter => !!f))
}

/* Weaknesses the investigator may include: their signature weaknesses, basic
 * weaknesses and unrestricted campaign weaknesses. Bonded weaknesses never. */
export function filterInvestigatorWeaknessAccess(
  investigator: UpgradeCard,
  config?: InvestigatorAccessConfig,
): CardFilter {
  const ors: CardFilter[] =
    config?.targetDeck !== 'extraSlots'
      ? [
          filterRequired(investigator, config?.investigatorFront),
          (c) => c.subtype_code === 'basicweakness' && filterRestrictions(c, investigator),
          (c) => c.xp == null && !c.restrictions && !c.hidden,
        ]
      : [(c) => !!investigator.side_deck_requirements?.card?.[c.code]]

  return and([(c) => c.subtype_code === 'basicweakness' || c.subtype_code === 'weakness', not(isBonded), or(ors)])
}

/* Deck options that cards in the deck grant, one set per copy. Select options
 * get an id of their own so their choice is stored apart from the investigator's. */
export function getAdditionalDeckOptions(deck: Pick<UpgradeDeck, 'cards' | 'slots'>): DeckOption[] {
  const acc: DeckOption[] = []
  for (const card of Object.values(deck.cards.slots)) {
    if (card.type_code === 'investigator' || !card.deck_options) continue
    const options = card.deck_options.map((option, index) =>
      option.id == null && (option.option_select || option.faction_select)
        ? { ...option, id: `deck_option:${card.code}:${index}` }
        : option,
    )
    for (const _ of range(0, deck.slots[card.code] ?? 0)) acc.push(...options)
  }
  return acc
}

const UNTARGETED_KEYS = new Set(['name', 'error', 'id', 'level', 'limit'])

/* Card-granted options go right after the investigator's last unlimited option,
 * so they are tried before the investigator's own limited (splash) options. */
export function insertAdditionalDeckOptions(base: DeckOption[], additional: DeckOption[]): DeckOption[] {
  const deckOptions = [...base]
  const unlimitedOptionIndex = deckOptions.findLastIndex((option) => !option.limit)
  for (const option of additional) {
    const onlyUntargeted = Object.keys(option).every((key) => UNTARGETED_KEYS.has(key))
    if (unlimitedOptionIndex !== -1 && !onlyUntargeted) deckOptions.splice(unlimitedOptionIndex + 1, 0, option)
    else deckOptions.push(option)
  }
  return deckOptions
}

type OptionCardQuantities = Map<number, Map<string, number>>

function addCardQuantity(mapping: OptionCardQuantities, optionIndex: number, code: string, quantity: number) {
  let optionMapping = mapping.get(optionIndex)
  if (!optionMapping) {
    optionMapping = new Map()
    mapping.set(optionIndex, optionMapping)
  }
  optionMapping.set(code, (optionMapping.get(code) ?? 0) + quantity)
}

/* Assigns each copy to the first option that takes it, filling limited options
 * with the cards that have the fewest other limited options first. Copies no
 * option takes overflow the last limited option that could have taken them. */
export function mapCardsToDeckOptions(
  cards: UpgradeCard[],
  quantities: Readonly<Record<string, number>>,
  deckOptions: DeckOption[],
  config: InvestigatorAccessConfig,
): { cardsByOption: OptionCardQuantities; overflowByOption: OptionCardQuantities } {
  const cardsByOption: OptionCardQuantities = new Map()
  const overflowByOption: OptionCardQuantities = new Map()
  const matchedByCard = new Map<string, number>()
  const optionFilters = deckOptions.map((option) => (option.virtual ? undefined : makeOptionFilter(option, config)))
  // Once a card matches a `not` option, later options cannot take it.
  const exclusions = new Map<string, number>()

  const countLaterLimitedOptions = (card: UpgradeCard, current: number) => {
    let count = 0
    for (let i = current + 1; i < deckOptions.length; i += 1) {
      const option = deckOptions[i]
      const filter = optionFilters[i]
      if (!filter || !filter(card)) continue
      if (option.not) break
      if (option.limit != null && !option.virtual && !option.atleast) count += 1
    }
    return count
  }

  for (let optionIndex = 0; optionIndex < deckOptions.length; optionIndex += 1) {
    const option = deckOptions[optionIndex]
    const filter = optionFilters[optionIndex]
    if (option.virtual || !filter) continue

    let optionMatchCount = 0
    const limit = option.not ? undefined : option.limit
    // Greedy, not a maximum matching; no official card needs more yet.
    const orderedCards =
      limit != null
        ? cards.toSorted(
            (a, b) => countLaterLimitedOptions(a, optionIndex) - countLaterLimitedOptions(b, optionIndex),
          )
        : cards

    for (const card of orderedCards) {
      if (exclusions.has(card.code)) continue
      const quantity = quantities[card.code] ?? 0
      const matchedQuantity = matchedByCard.get(card.code) ?? 0
      if (quantity <= matchedQuantity || !filter(card)) continue

      if (option.not) {
        exclusions.set(card.code, optionIndex)
        continue
      }

      const available = quantity - matchedQuantity
      const matchCount = Math.min(available, limit == null ? available : limit - optionMatchCount)
      if (matchCount > 0) {
        addCardQuantity(cardsByOption, optionIndex, card.code, matchCount)
        matchedByCard.set(card.code, matchedQuantity + matchCount)
        optionMatchCount += matchCount
      }
      if (limit != null && optionMatchCount >= limit) break
    }
  }

  for (const card of cards) {
    const unmatched = (quantities[card.code] ?? 0) - (matchedByCard.get(card.code) ?? 0)
    if (unmatched <= 0) continue
    const exclusionIndex = exclusions.get(card.code)
    let optionIndex = -1
    for (let i = deckOptions.length - 1; i >= 0; i -= 1) {
      const option = deckOptions[i]
      if (option.limit == null || option.not || option.virtual || option.atleast) continue
      if (exclusionIndex != null && i >= exclusionIndex) continue
      if (optionFilters[i]?.(card)) {
        optionIndex = i
        break
      }
    }
    if (optionIndex === -1) continue
    addCardQuantity(cardsByOption, optionIndex, card.code, unmatched)
    addCardQuantity(overflowByOption, optionIndex, card.code, unmatched)
  }

  return { cardsByOption, overflowByOption }
}

/* Deck-wide rules every deck gets, checked like an option. */
const COVENANT_OPTION: DeckOption = {
  trait: ['Covenant'],
  limit: 1,
  virtual: true,
  error: 'You cannot have more than one Covenant in your deck.',
}

/* The options a deck is checked against: the investigator's plus what cards in
 * the deck grant, and the config to read them with. */
export function deckAccessConfig(
  deck: UpgradeDeck,
  mode: 'slots' | 'extraSlots',
): { config: InvestigatorAccessConfig; deckOptions: DeckOption[] } {
  const back = deck.investigatorBack
  const options = mode === 'slots' ? [COVENANT_OPTION, ...(back?.deck_options ?? [])] : [...(back?.side_deck_options ?? [])]
  const additionalDeckOptions = mode === 'slots' ? getAdditionalDeckOptions(deck) : []
  return {
    config: {
      meta: deck.meta,
      investigatorFront: deck.investigatorFront,
      additionalDeckOptions,
      targetDeck: mode,
    },
    deckOptions: insertAdditionalDeckOptions(options, additionalDeckOptions),
  }
}

/* May this deck's investigator include `card` (resolved with the deck's taboo:
 * resolveCard), given the deck's choices (selected faction/option, parallel
 * sides, options granted by its cards)? Per card only: what counts across the
 * deck (`limit`, `atleast`, deck size, copies) is validateDeck's. */
export function canIncludeCard(deck: UpgradeDeck, mode: 'slots' | 'extraSlots' = 'slots'): CardFilter {
  const back = deck.investigatorBack
  if (!back) return () => false
  const { config } = deckAccessConfig(deck, mode)
  const playerCards = filterInvestigatorAccess(back, config)
  const weaknesses = filterInvestigatorWeaknessAccess(back, config)
  return (card) => {
    if (card.subtype_code ? !weaknesses(card) : !playerCards?.(card)) return false
    return (cardLevel(card) ?? 0) <= 5 && !card.real_text?.includes('Forbidden.')
  }
}
