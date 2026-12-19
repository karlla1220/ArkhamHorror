/* Is a whole deck legal: size, deck options (limit / atleast / not / selections),
 * copies per name, signatures and required cards, weaknesses, Forbidden cards
 * and the extra deck.
 *
 * Ported from arkham.build (AGPL-3.0, https://github.com/fspoettel/arkham.build):
 * frontend/src/store/lib/deck-validation.ts at
 * 2eb000fcb7e07c45cb1f5e48996e2fe8a116e3ca. Error shapes are kept so its test
 * cases keep applying.
 * shortcut: sealed / limited card pools (CARD_NOT_IN_LIMITED_POOL) are left out; they need pack and
 * reprint metadata our card data lacks. Port arkham.build's validateLimitedCardPool if we offer them. */

import {
  canIncludeCard,
  deckAccessConfig,
  filterPlayerCards,
  isRewardCard,
  makeOptionFilter,
  mapCardsToDeckOptions,
  type InvestigatorAccessConfig,
} from './deckAccess'
import { cardLimit, SPECIAL_CARD_CODES, splitMultiValue } from './cardUtils'
import type { DeckOption, DeckRequirements, UpgradeCard, UpgradeCardSource, UpgradeDeck } from './types'

type Target = 'slots' | 'extraSlots'

export type DeckValidationError =
  | { type: 'INVALID_INVESTIGATOR' }
  | { type: 'TOO_MANY_CARDS' | 'TOO_FEW_CARDS'; details: { target: Target; count: number; countRequired: number } }
  | {
      type: 'INVALID_DECK_OPTION'
      details: {
        count: string
        error: string
        minimum?: { property: 'faction' | 'type' | 'trait'; count: number; groups: number; counts: Record<string, number> }
      }
    }
  | { type: 'INVALID_CARD_COUNT'; details: { code: string; limit: number; quantity: number }[] }
  | { type: 'DECK_REQUIREMENTS_NOT_MET'; details: { code: string; quantity: number; required: number }[] }
  | { type: 'FORBIDDEN'; details: { code: string; real_name: string; target: Target }[] }

export type DeckValidationResult = { valid: boolean; errors: DeckValidationError[] }

const result = (errors: DeckValidationError[]): DeckValidationResult => ({ valid: errors.length === 0, errors })

export function validateDeck(deck: UpgradeDeck, source: UpgradeCardSource): DeckValidationResult {
  const back = deck.investigatorBack
  // Static investigators (Y'thian, Lost Homunculus) build no deck.
  if (back?.type_code === 'investigator' && !back.deck_options) return result([])
  if (!back || !validateInvestigator(back, deck.meta)) return result([{ type: 'INVALID_INVESTIGATOR' }])

  const errors = [...sizeErrors('slots', deckSize(deck), requiredDeckSize(deck, back)), ...validateRewardCardLimit(deck), ...validateSlots(deck, source, 'slots')]
  if (back.side_deck_options) errors.push(...validateExtraDeckSize(deck, back), ...validateSlots(deck, source, 'extraSlots'))
  return result(errors)
}

/* Every selection the investigator asks for has been made. */
function validateInvestigator(back: UpgradeCard, meta: Record<string, unknown>) {
  if (back.type_code !== 'investigator' || !back.deck_options || !back.deck_requirements) return false
  for (const option of back.deck_options) {
    if (option.deck_size_select && !meta.deck_size_selected) return false
    if (option.faction_select && !((option.id && meta[option.id]) || meta.faction_selected || (meta.faction_1 && meta.faction_2))) {
      return false
    }
    if (option.option_select && !meta[option.id ?? 'option_selected']) return false
  }
  return true
}

function selectedDeckSize(back: UpgradeCard, meta: Record<string, unknown>): number | undefined {
  if (!back.deck_options?.some((o) => o.deck_size_select)) return undefined
  const size = Number.parseInt(String(meta.deck_size_selected ?? ''), 10)
  return Number.isNaN(size) ? undefined : size
}

/* Signatures, weaknesses, permanents and story cards don't count. Copies in
 * ignoreDeckLimitSlots flip that rule. */
function countsTowardDeckSize(card: UpgradeCard) {
  return !((!!card.encounter_code && !isRewardCard(card)) || !!card.subtype_code || card.permanent || card.xp == null)
}

function deckSize(deck: UpgradeDeck) {
  let size = 0
  for (const [code, quantity] of Object.entries(deck.slots)) {
    const card = deck.cards.slots[code]
    if (!card) continue
    const inverted = Math.max(0, Math.min(quantity, deck.ignoreDeckLimitSlots[code] ?? 0))
    size += countsTowardDeckSize(card) ? Math.max(quantity - inverted, 0) : inverted
  }
  return size
}

function sizeErrors(target: Target, count: number, countRequired: number): DeckValidationError[] {
  if (count === countRequired) return []
  return [{ type: count > countRequired ? 'TOO_MANY_CARDS' : 'TOO_FEW_CARDS', details: { target, count, countRequired } }]
}

function requiredDeckSize(deck: UpgradeDeck, back: UpgradeCard): number {
  let size = selectedDeckSize(back, deck.meta) ?? back.deck_requirements?.size ?? 0
  const optionSelect = back.deck_options?.find((o) => !!o.option_select)
  const selected = optionSelect?.option_select?.find((o) => o.id === deck.meta.option_selected)
  if (selected?.size) size += selected.size
  for (const [code, quantity] of Object.entries(deck.slots)) {
    const adjust = deck.cards.slots[code]?.deck_requirements?.size
    if (quantity && adjust != null) size += adjust * quantity
  }
  return size
}

/* Cards the deck still takes to reach its size; negative when it is over. */
export function deckRoom(deck: UpgradeDeck): number {
  return deck.investigatorBack ? requiredDeckSize(deck, deck.investigatorBack) - deckSize(deck) : 0
}

function validateRewardCardLimit(deck: UpgradeDeck): DeckValidationError[] {
  let count = 0
  for (const [code, quantity] of Object.entries(deck.slots)) {
    const card = deck.cards.slots[code]
    if (quantity > 0 && card?.permanent && isRewardCard(card)) count += quantity
  }
  if (count <= 1) return []
  return [
    {
      type: 'INVALID_DECK_OPTION',
      details: { count: `(${count} / 1)`, error: 'A deck cannot include more than one reward card with the permanent keyword.' },
    },
  ]
}

function validateExtraDeckSize(deck: UpgradeDeck, back: UpgradeCard): DeckValidationError[] {
  const sizeSelect = back.side_deck_options?.some((o) => !!o.deck_size_select) && deck.meta.deck_size_selected
  // +1: the extra deck's signature counts toward its size (as in arkham.build).
  const required = (sizeSelect ? Number.parseInt(String(sizeSelect), 10) : (back.side_deck_requirements?.size ?? 0)) + 1
  const count = Object.values(deck.extraSlots).reduce((a, b) => a + b, 0)
  return sizeErrors('extraSlots', count, required)
}

type SlotValidator = { add(card: UpgradeCard, quantity: number): void; validate(): DeckValidationError[] }

function validateSlots(deck: UpgradeDeck, source: UpgradeCardSource, mode: Target): DeckValidationError[] {
  const validators: SlotValidator[] = [
    deckLimitsValidator(deck),
    requiredCardsValidator(deck, source, mode),
    deckOptionsValidator(deck, mode),
  ]
  if (mode === 'extraSlots') {
    validators.push(sideDeckLimitsValidator(deck.investigatorBack?.code === SPECIAL_CARD_CODES.PARALLEL_JIM ? 1 : undefined))
  }

  for (const [code, quantity] of Object.entries(deck[mode])) {
    const card = deck.cards[mode][code]
    if (!card) continue
    const isStoryAsset = card.encounter_code && card.faction_code === 'neutral' && !isRewardCard(card)
    if (isStoryAsset || quantity === 0) continue
    // Reprints are checked as the card they reprint (promo Marie's signatures).
    const normalized = (card.duplicate_of_code && source.card(card.duplicate_of_code)) || card
    for (const validator of validators) validator.add(normalized, quantity)
  }

  return validators.flatMap((v) => v.validate())
}

/* Copies per name, after Underworld Support, Myriad, Eldritch Brand and copies
 * that ignore the deck limit (parallel Agnes, Ace of Rods). */
function deckLimitsValidator(deck: UpgradeDeck): SlotValidator {
  const limitOverride = deck.slots[SPECIAL_CARD_CODES.UNDERWORLD_SUPPORT] ? 1 : undefined
  const branded = deck.slots[SPECIAL_CARD_CODES.ELDRITCH_BRAND]
    ? (String(deck.meta[`attachments_${SPECIAL_CARD_CODES.ELDRITCH_BRAND}`] ?? '').split(',').find((x) => x) ?? undefined)
    : undefined
  const byName: Record<string, { quantity: number; limit: number }> = {}
  const violations: Record<string, { code: string; limit: number; quantity: number }> = {}

  const limitOf = (card: UpgradeCard) => {
    if (card.myriad) return limitOverride ?? 3
    if (branded && card.code === branded) return 1
    return cardLimit(card, limitOverride)
  }

  return {
    add(card, quantity) {
      if (card.xp == null) return
      const name = (SPECIAL_CARD_CODES.PRECIOUS_MEMENTOS as readonly string[]).includes(card.code)
        ? `${card.real_name} (${card.real_subname})`
        : card.real_name
      const copies = quantity - (deck.ignoreDeckLimitSlots[card.code] ?? 0)
      const limit = limitOf(card)
      const entry = (byName[name] ??= { quantity: 0, limit })
      entry.quantity += copies
      entry.limit = Math.min(entry.limit, limit)
      if (entry.quantity > entry.limit) violations[name] = { code: card.code, limit: entry.limit, quantity: entry.quantity }
    },
    validate() {
      const details = Object.values(violations)
      return details.length ? [{ type: 'INVALID_CARD_COUNT', details }] : []
    },
  }
}

/* The investigator's required cards (signatures, any of their replacements),
 * the random basic weakness, and the parallel fronts' own requirements. */
function requiredCardsValidator(deck: UpgradeDeck, source: UpgradeCardSource, mode: Target): SlotValidator {
  const back = deck.investigatorBack as UpgradeCard
  const front = deck.investigatorFront ?? back
  const requirements: DeckRequirements = (mode === 'slots' ? back.deck_requirements : back.side_deck_requirements) ?? {}
  const sizeSelection = selectedDeckSize(back, deck.meta)
  const cards: Record<string, UpgradeCard> = {}
  const quantities: Record<string, number> = {}

  // A card and its reprints count as the same card.
  const versions = (card: UpgradeCard) => {
    const base = card.duplicate_of_code ?? card.code
    return [...new Set([card.code, base, ...(source.card(base)?.duplicated_by ?? [])])]
  }

  const cardRequirements = (): DeckValidationError[] => {
    const counts: Record<string, number> = {}
    for (const code of Object.keys(requirements.card ?? {})) counts[code] = 0
    for (const card of Object.values(cards)) {
      const all = versions(card)
      const quantity = all.reduce((acc, code) => acc + (quantities[code] ?? 0), 0)
      for (const [code, alternatives] of Object.entries(requirements.card ?? {})) {
        if (all.some((c) => !!alternatives[c])) counts[code] += quantity
      }
    }

    const errors: DeckValidationError[] = []
    for (const [code, quantity] of Object.entries(counts)) {
      let required = cardLimit(cards[code]) || 1
      let exact = false
      if (sizeSelection && code === SPECIAL_CARD_CODES.OCCULT_EVIDENCE) {
        required = (sizeSelection - 20) / 10
        exact = true
      } else if (code === SPECIAL_CARD_CODES.BURDEN_OF_DESTINY) {
        // Lily Chen: one Burden per Discipline.
        exact = true
        required = Math.max(1, Object.values(cards).filter((c) => c.real_name === 'Discipline' && quantities[c.code] > 0).length)
      }
      if (exact ? quantity !== required : quantity < required) {
        errors.push({ type: 'DECK_REQUIREMENTS_NOT_MET', details: [{ code, quantity, required }] })
      }
    }
    return errors
  }

  // Only the random basic weakness is a random requirement; "The Bell Tolls"
  // (a weakness that counts as a basic one) is why it is checked by card, not data.
  const randomRequirements = (): DeckValidationError[] => {
    if (!requirements.random?.length) return []
    const isRbwLike = (c: UpgradeCard) =>
      c.subtype_code === 'basicweakness' || (c.subtype_code === 'weakness' && filterPlayerCards(c) && !c.restrictions)
    if (Object.values(cards).some(isRbwLike)) return []
    return [{ type: 'DECK_REQUIREMENTS_NOT_MET', details: [{ code: SPECIAL_CARD_CODES.RANDOM_BASIC_WEAKNESS, quantity: 0, required: 1 }] }]
  }

  const parallelFront = (): DeckValidationError[] => {
    if (front.code === SPECIAL_CARD_CODES.PARALLEL_WENDY && !cards[SPECIAL_CARD_CODES.TIDAL_MEMENTO]) {
      return [{ type: 'DECK_REQUIREMENTS_NOT_MET', details: [{ code: SPECIAL_CARD_CODES.TIDAL_MEMENTO, quantity: 0, required: 1 }] }]
    }
    if (front.code === SPECIAL_CARD_CODES.PARALLEL_ROLAND) {
      const directives = Object.values(cards).reduce((acc, c) => (c.real_name === 'Directive' ? acc + quantities[c.code] : acc), 0)
      if (directives !== 3) {
        return [{ type: 'DECK_REQUIREMENTS_NOT_MET', details: [{ code: '90025', quantity: directives, required: 3 }] }]
      }
    }
    return []
  }

  return {
    add(card, quantity) {
      if (card.xp != null) return
      cards[card.code] = card
      quantities[card.code] = quantity
    },
    validate: () => [...cardRequirements(), ...randomRequirements(), ...parallelFront()],
  }
}

/* Access per card (FORBIDDEN), then the deck-wide counts of the options:
 * `atleast`, virtual limits (Covenant, On Your Own) and `limit`. */
function deckOptionsValidator(deck: UpgradeDeck, mode: Target): SlotValidator {
  const { config, deckOptions } = deckAccessConfig(deck, mode)
  const mayInclude = canIncludeCard(deck, mode)
  const cards: UpgradeCard[] = []
  const signatures: UpgradeCard[] = []
  const quantities: Record<string, number> = {}
  const signatureQuantities: Record<string, number> = {}
  const forbidden: Record<string, UpgradeCard> = {}

  return {
    add(card, quantity) {
      if (!mayInclude(card)) {
        forbidden[card.code] = card
      } else if (card.xp == null) {
        // Campaign and signature cards are not counted against deck options.
        signatures.push(card)
        signatureQuantities[card.code] = quantity
      } else {
        cards.push(card)
        quantities[card.code] = quantity
      }
    },
    validate() {
      const errors = [
        ...validateAtLeast(deckOptions, [...cards, ...signatures], { ...quantities, ...signatureQuantities }),
        ...validateVirtualLimit(deckOptions, cards, quantities, config),
        ...validateLimit(deckOptions, cards, quantities, config),
      ]
      const details = Object.values(forbidden).map((c) => ({ code: c.code, real_name: c.real_name, target: mode }))
      if (details.length) errors.push({ type: 'FORBIDDEN', details })
      return errors
    },
  }
}

function validateAtLeast(options: DeckOption[], cards: UpgradeCard[], quantities: Record<string, number>): DeckValidationError[] {
  const errors: DeckValidationError[] = []
  for (const option of options) {
    if (!option.atleast) continue
    const { min, factions, types, traits } = option.atleast
    const clustered: Record<string, number> = {}
    const count = (key: string | null | undefined, quantity: number) => {
      if (key) clustered[key] = (clustered[key] ?? 0) + quantity
    }

    for (const card of cards) {
      const quantity = quantities[card.code]
      if (factions) {
        count(card.faction_code, quantity)
        count(card.faction2_code, quantity)
        count(card.faction3_code, quantity)
      } else if (types) {
        count(card.type_code, quantity)
      } else if (traits) {
        for (const trait of splitMultiValue(card.real_traits)) count(trait, quantity)
      }
    }

    const targetOption = option.faction ?? option.type ?? option.trait
    const targetCount = factions ?? types ?? traits
    const matches = Object.entries(clustered).filter(([key, val]) => targetOption?.includes(key) && val >= min)

    let actual = matches.length
    let required = targetCount
    // "At least N of one group": report the best group against N.
    if (required === 1 && targetOption?.length) {
      required = min
      actual = targetOption.reduce((acc, key) => Math.max(acc, clustered[key] ?? 0), 0)
    }

    if (matches.length < (targetCount ?? 0)) {
      errors.push({
        type: 'INVALID_DECK_OPTION',
        details: {
          count: `(${actual} / ${required})`,
          error: option.error ?? 'Atleast constraint violated.',
          minimum: {
            property: factions ? 'faction' : types ? 'type' : 'trait',
            count: min,
            groups: targetCount ?? 0,
            counts: Object.fromEntries((targetOption ?? []).map((v) => [v, clustered[v] ?? 0])),
          },
        },
      })
    }
  }
  return errors
}

/* Virtual options (Covenant) cap their matches on their own, outside the
 * allocation of cards to options. */
function validateVirtualLimit(
  options: DeckOption[],
  cards: UpgradeCard[],
  quantities: Record<string, number>,
  config: InvestigatorAccessConfig,
): DeckValidationError[] {
  const errors: DeckValidationError[] = []
  for (const option of options) {
    if (!option.virtual || option.atleast) continue
    const filter = makeOptionFilter(option, config)
    if (!filter) continue
    const matchCount = cards.reduce((acc, c) => (filter(c) ? acc + quantities[c.code] : acc), 0)
    if (matchCount > (option.limit ?? 0)) {
      errors.push({
        type: 'INVALID_DECK_OPTION',
        details: { count: `(${matchCount} / ${option.limit})`, error: option.error ?? '' },
      })
    }
  }
  return errors
}

function validateLimit(
  options: DeckOption[],
  cards: UpgradeCard[],
  quantities: Record<string, number>,
  config: InvestigatorAccessConfig,
): DeckValidationError[] {
  const errors: DeckValidationError[] = []
  const { overflowByOption } = mapCardsToDeckOptions(cards, quantities, options, config)
  options.forEach((option, i) => {
    const overflow = overflowByOption.get(i)
    if (option.limit == null || !overflow) return
    const overflowCount = [...overflow.values()].reduce((a, b) => a + b, 0)
    errors.push({
      type: 'INVALID_DECK_OPTION',
      details: { error: option.error ?? 'Too many off-class cards.', count: `(${option.limit + overflowCount} / ${option.limit})` },
    })
  })
  return errors
}

/* Extra deck: one copy of each card for parallel Jim, the card's limit otherwise. */
function sideDeckLimitsValidator(limitOverride?: number): SlotValidator {
  const entries: [UpgradeCard, number][] = []
  return {
    add(card, quantity) {
      if (card.subtype_code !== 'basicweakness') entries.push([card, quantity])
    },
    validate: () =>
      entries
        .filter(([card, quantity]) => quantity > cardLimit(card, limitOverride) && card.xp != null)
        .map(([card, quantity]) => ({ type: 'INVALID_CARD_COUNT', details: [{ code: card.code, limit: 1, quantity }] })),
  }
}
