/* The XP a deck upgrade costs: what was spent going from `prev` to `next`.
 *
 * Ported from arkham.build (AGPL-3.0, https://github.com/fspoettel/arkham.build):
 * frontend/src/store/lib/deck-upgrades.ts at 2eb000fcb7e07c45cb1f5e48996e2fe8a116e3ca.
 * The logic is kept as it is there so its test fixtures keep applying; only the
 * types are ours (UpgradeDeck holds cards directly instead of resolved-card
 * wrappers). Rules covered: level-0 minimum, Exceptional, Myriad, taboo xp,
 * upgrades by name, same-level swaps, free level-0 swaps (Adaptable, deck-size
 * cards, exile, upgrades into Permanent, lowered deck limits), Arcane Research,
 * Down the Rabbit Hole, Déjà Vu, customizable checkboxes, the extra deck, and
 * cards that ignore the deck limit. */

import {
  canonicalCardName,
  cardLimit,
  countExperience,
  range,
  realCardLevel,
  SPECIAL_CARD_CODES,
  splitMultiValue,
} from './cardUtils'
import type { Customization, UpgradeCard, UpgradeDeck } from './types'

type SlotKey = 'slots' | 'extraSlots'

type DeckChanges = {
  slots: Record<string, number>
  extraSlots: Record<string, number>
  customizations: Record<string, Customization[]>
}

export type Modifier = 'adaptable' | 'arcaneResearch' | 'dejaVu' | 'downTheRabbitHole'

type Modifiers = Record<Modifier, number>
type ModifierFlags = Record<Modifier, boolean>
export type ModifierStats = Record<Modifier, { used: number; available: number }>

export type UpgradeStats = {
  changes: DeckChanges
  /** XP the deck has to spend: next.xp + next.xp_adjustment. */
  xp: number
  xpAdjustment: number
  xpSpent: number
  /** What is left after this upgrade; negative = over budget. */
  xpAvailable: number
  modifierStats: Partial<ModifierStats>
}

export function upgradeStats(prev: UpgradeDeck, next: UpgradeDeck): UpgradeStats {
  const changes = deckChanges(prev, next)
  const xp = next.xp ?? 0
  const xpAdjustment = next.xp_adjustment ?? 0
  const { xp: xpSpent, modifierStats } = calculateOptimalXpSpent(prev, next, changes)
  return { changes, modifierStats, xp, xpAdjustment, xpSpent, xpAvailable: xp + xpAdjustment - xpSpent }
}

/* With both Arcane Research and Down the Rabbit Hole the order their discounts
 * are taken in changes the total; try each order and keep the cheapest. */
function calculateOptimalXpSpent(prev: UpgradeDeck, next: UpgradeDeck, changes: DeckChanges) {
  const defaultResult = calculateXpSpent(prev, next, changes)

  if (!prev.slots[SPECIAL_CARD_CODES.ARCANE_RESEARCH] || !prev.slots[SPECIAL_CARD_CODES.DOWN_THE_RABBIT_HOLE]) {
    return defaultResult
  }

  const strategies: CalculationStrategy[] = [
    { customizationsFirst: false, dtrhFirst: false },
    { customizationsFirst: true, dtrhFirst: true },
    { customizationsFirst: true, dtrhFirst: false },
  ]

  return strategies.reduce((optimal, strategy) => {
    const result = calculateXpSpent(prev, next, changes, strategy)
    return result.xp < optimal.xp ? result : optimal
  }, defaultResult)
}

function deckChanges(prev: UpgradeDeck, next: UpgradeDeck): DeckChanges {
  return {
    customizations: getCustomizableChanges(prev, next),
    extraSlots: getSlotChanges(prev, next, 'extraSlots'),
    slots: getSlotChanges(prev, next, 'slots'),
  }
}

function getSlotChanges(prev: UpgradeDeck, next: UpgradeDeck, slotKey: SlotKey) {
  const differences: Record<string, number> = {}

  for (const code of new Set([...Object.keys(prev[slotKey] ?? {}), ...Object.keys(next[slotKey] ?? {})])) {
    if (!prev.cards[slotKey][code] && !next.cards[slotKey][code]) continue

    const nextQuantity = next[slotKey]?.[code] ?? 0
    const prevQuantity = prev[slotKey]?.[code] ?? 0

    // Some ArkhamDB decks hold a negative quantity of the random basic weakness.
    if (prevQuantity < 0 || nextQuantity < 0) continue

    // Holds until the extra deck and the main deck can contain the same exilable card.
    if (next.exileSlots[code]) {
      const exileDiff = nextQuantity - (prevQuantity - next.exileSlots[code])
      if (exileDiff !== 0) differences[code] = exileDiff
    } else {
      const diff = nextQuantity - prevQuantity
      if (diff !== 0) differences[code] = diff
    }
  }

  return differences
}

function getCustomizableChanges(prev: UpgradeDeck, next: UpgradeDeck) {
  const differences: Record<string, Customization[]> = {}

  // Checkboxes can't be unchecked, so only one direction is looked at.
  for (const [code, customizations] of Object.entries(next.customizations ?? {})) {
    for (const [idx, customization] of Object.entries(customizations)) {
      const prevXp = next.exileSlots[code] ? 0 : prev.customizations?.[code]?.[Number(idx)]?.xp_spent

      // An unchecked box is illegal; ignore it.
      if (prevXp && prevXp > customization.xp_spent) continue

      if (customization.xp_spent !== prevXp) {
        differences[code] ??= []
        differences[code].push({ ...customization, xp_spent: customization.xp_spent - (prevXp ?? 0) })
      }
    }
  }

  return differences
}

type SlotDiff = [UpgradeCard, number]

type Diff = {
  adds: SlotDiff[]
  removes: SlotDiff[]
  unchanged: SlotDiff[]
}

type CalculationStrategy = {
  customizationsFirst: boolean
  dtrhFirst: boolean
}

const DEFAULT_CALCULATION_STRATEGY: CalculationStrategy = {
  customizationsFirst: false,
  dtrhFirst: true,
}

function calculateXpSpent(
  prev: UpgradeDeck,
  next: UpgradeDeck,
  changes: DeckChanges,
  strategy = DEFAULT_CALCULATION_STRATEGY,
) {
  let xp = 0

  const { modifiers, modifiersAvailable, modifierFlags } = getModifiers(prev, next)
  const originalModifiers = structuredClone(modifiers)

  function applyDownTheRabbitHole(_cost: number) {
    // However many discounts are left, DtRH applies to two cards at most.
    if ((modifiersAvailable.downTheRabbitHole ?? 0) <= 0) return _cost
    let cost = _cost
    if (cost > 0) {
      cost -= 1
      modifiers.downTheRabbitHole -= 1
    }
    if (modifiersAvailable.downTheRabbitHole) modifiersAvailable.downTheRabbitHole -= 1
    return cost
  }

  function applyArcaneResearch(_cost: number) {
    // However many discounts are left, Arcane Research applies to one card.
    if ((modifiersAvailable.arcaneResearch ?? 0) <= 0) return _cost
    let cost = _cost
    for (const _ of range(0, modifiers.arcaneResearch)) {
      if (cost > 0) {
        cost -= 1
        modifiers.arcaneResearch -= 1
      }
    }
    modifiersAvailable.arcaneResearch = 0
    return cost
  }

  function applyDejaVu(card: UpgradeCard, _cost: number, quantity: number) {
    let cost = _cost
    const repurchasable = Math.min(quantity, next.exileSlots[card.code])
    const dejaVuQuantity = next.slots[SPECIAL_CARD_CODES.DEJA_VU]
    for (const _ of range(0, repurchasable)) {
      if (modifiers.dejaVu > 0 && cost > 0) {
        const discount = Math.min(dejaVuQuantity, cost)
        cost -= discount
        modifiers.dejaVu -= discount
      }
    }
    return cost
  }

  function handleDiff(slotKey: SlotKey) {
    const diff = getSlotDiff(prev, next, changes[slotKey], slotKey)
    let free0Cards = countFreeLevel0Cards(prev, next, modifiers, diff, slotKey)

    // Swapping in a level-0 card is free while there is room for it:
    // the deck grew below its legal size, or Adaptable swaps are left.
    function applyFree0Swaps(_cost: number, quantity: number) {
      let cost = _cost
      for (const _ of range(0, Math.min(free0Cards, quantity))) {
        if (cost > 0) {
          cost -= 1
          free0Cards -= 1
        }
      }
      return cost
    }

    const swaps = getSwaps(diff)
    const upgrades = getDirectUpgrades(diff)

    // Myriad cards are paid once per name, whatever the subname.
    const myriadCounted: Record<string, boolean> = {}

    function takeRetainedUpgrade(card: UpgradeCard, isSpell: boolean) {
      const index = diff.unchanged.findIndex((candidate) => {
        if (!findUpgraded(candidate, card)) return false

        const spent = countExperience(card, 1) - countExperience(candidate[0], 1)
        if (spent <= 0) return false

        const arcaneDiscount = isSpell ? Math.min(modifiers.arcaneResearch, spent) : 0

        const sourceCostsMinimumXp =
          realCardLevel(candidate[0]) === 0 &&
          free0Cards <= 0 &&
          !(candidate[0].myriad && myriadCounted[candidate[0].real_name])

        const arcaneResearchIsCheaper =
          (modifiersAvailable.arcaneResearch ?? 0) > 0 && arcaneDiscount > (sourceCostsMinimumXp ? 1 : 0)

        return arcaneResearchIsCheaper || (modifiersAvailable.downTheRabbitHole ?? 0) > 0
      })

      const retained = diff.unchanged[index]
      if (!retained) return undefined

      if (retained[1] === 1) diff.unchanged.splice(index, 1)
      else retained[1] -= 1

      return retained[0]
    }

    for (const [card, _quantity] of diff.adds) {
      // Checking boxes on a customizable card is an upgrade (handleCustomizations);
      // it is only a purchase here when the card is new to the deck.
      if (
        prev.slots[card.code] &&
        !next.exileSlots[card.code] &&
        changes.customizations[card.code]?.some((c) => c.xp_spent)
      ) {
        continue
      }

      let quantity = _quantity

      // Swapping a card for another printing of itself is free.
      const swappedWith = swaps[card.code]
      if (swappedWith) {
        quantity -= swappedWith[1]
        if (quantity <= 0) continue
      }

      // Some player cards are given as story assets; those copies are free.
      if (card.code === SPECIAL_CARD_CODES.ACE_OF_RODS && next.ignoreDeckLimitSlots?.[card.code]) {
        quantity -= next.ignoreDeckLimitSlots[card.code]
        if (quantity <= 0) continue
      }

      const level = realCardLevel(card)

      // Story cards are free.
      if (level == null) continue

      // Further copies of a Myriad card are free.
      if (card.myriad && myriadCounted[card.real_name]) continue

      let cost = countExperience(card, quantity)
      if (card.myriad) myriadCounted[card.real_name] = true

      // Level-0 cards cost at least 1 each (a Myriad set: 1 for all).
      if (level === 0) cost += card.myriad ? 1 : quantity

      // Exiled cards can be bought back, possibly with Déjà Vu's discount.
      if (next.exileSlots[card.code] && level > 0) cost = applyDejaVu(card, cost, quantity)

      // Cards sharing a name with one that ignores the deck limit (parallel Agnes,
      // parallel Skids) pay full XP, plus DtRH's penalty.
      if (Object.values(next.cards.ignoreDeckLimitSlots).some((x) => x.real_name === card.real_name)) {
        xp += cost
        if (modifierFlags.downTheRabbitHole) xp += quantity
        continue
      }

      const isSpell = splitMultiValue(card.real_traits).includes('Spell')
      let upgradedCount = 0

      function applyUpgrade(upgradedFrom: UpgradeCard) {
        cost -= countExperience(upgradedFrom, 1)
        const spent = countExperience(card, 1) - countExperience(upgradedFrom, 1)

        // Upgrades can be discounted by DtRH, and spells by Arcane Research.
        let discounted = spent
        if (strategy.dtrhFirst) {
          discounted = applyDownTheRabbitHole(discounted)
          if (isSpell) discounted = applyArcaneResearch(discounted)
        } else {
          if (isSpell) discounted = applyArcaneResearch(discounted)
          discounted = applyDownTheRabbitHole(discounted)
        }

        cost -= spent - discounted
        upgradedCount += 1
      }

      // Upgrades with a lower-level copy taken out first.
      for (const upgradedFrom of upgrades[card.code] ?? []) {
        for (const _ of range(0, upgradedFrom[1])) {
          if (upgradedCount >= quantity) break
          applyUpgrade(upgradedFrom[0])
        }
      }

      // Then upgrades from lower-level copies that stayed in the deck, where
      // counting them as upgraded and bought back is cheaper.
      while (upgradedCount < quantity) {
        const retainedUpgrade = takeRetainedUpgrade(card, isSpell)
        if (!retainedUpgrade) break
        applyUpgrade(retainedUpgrade)
        diff.adds.push([retainedUpgrade, 1])
      }

      const purchasedQuantity = quantity - upgradedCount

      if (level === 0) {
        cost = applyFree0Swaps(cost, purchasedQuantity)
      } else if (modifierFlags.downTheRabbitHole && purchasedQuantity > 0) {
        const exiled = Math.min(next.exileSlots[card.code] ?? 0, purchasedQuantity)
        const added = purchasedQuantity - exiled
        if (added > 0) cost += card.myriad ? 1 : added
      }

      xp += cost
    }

    modifiers.adaptable = Math.min(modifiers.adaptable, free0Cards)
  }

  function handleCustomizations() {
    // Checking boxes on a card already in the deck is an upgrade.
    for (const [code, entries] of Object.entries(changes.customizations)) {
      if (!prev.slots[code] || next.exileSlots[code]) continue
      const card = prev.cards.slots[code]
      if (!card) continue
      const isSpell = splitMultiValue(card.real_traits).includes('Spell')

      let cost = entries.reduce((acc, curr) => acc + curr.xp_spent, 0)
      if (strategy.dtrhFirst) {
        cost = applyDownTheRabbitHole(cost)
        if (isSpell) cost = applyArcaneResearch(cost)
      } else {
        if (isSpell) cost = applyArcaneResearch(cost)
        cost = applyDownTheRabbitHole(cost)
      }

      xp += cost
    }
  }

  if (strategy.customizationsFirst) handleCustomizations()
  handleDiff('slots')
  handleDiff('extraSlots')
  if (!strategy.customizationsFirst) handleCustomizations()

  const modifierStats: Partial<ModifierStats> = {}
  for (const [key, available] of Object.entries(originalModifiers) as [Modifier, number][]) {
    if (available) modifierStats[key] = { available, used: available - modifiers[key] }
  }

  return { modifierStats, xp }
}

function getModifiers(prev: UpgradeDeck, next: UpgradeDeck) {
  // Arcane Research and DtRH count only from the deck before this upgrade.
  const modifiers: Modifiers = {
    adaptable: (next.slots[SPECIAL_CARD_CODES.ADAPTABLE] ?? 0) * 2,
    arcaneResearch: prev.slots[SPECIAL_CARD_CODES.ARCANE_RESEARCH] ?? 0,
    dejaVu: (next.slots[SPECIAL_CARD_CODES.DEJA_VU] ?? 0) * 3,
    downTheRabbitHole: (prev.slots[SPECIAL_CARD_CODES.DOWN_THE_RABBIT_HOLE] ?? 0) * 2,
  }

  const modifierFlags = Object.fromEntries(
    Object.entries(modifiers).map(([key, val]) => [key, !!val]),
  ) as ModifierFlags

  const modifiersAvailable: Partial<Modifiers> = {
    arcaneResearch: modifiers.arcaneResearch,
    downTheRabbitHole: modifiers.downTheRabbitHole,
  }

  return { modifiers, modifierFlags, modifiersAvailable }
}

function getSlotDiff(prev: UpgradeDeck, next: UpgradeDeck, slots: Record<string, number>, slotKey: SlotKey): Diff {
  const diffs: Diff = { adds: [], removes: [], unchanged: [] }

  for (const [code, quantity] of Object.entries(slots)) {
    const isAdd = quantity > 0
    const targetCard = (isAdd ? next : prev).cards[slotKey][code]
    // A card no longer known (an uninstalled fan-made pack) is skipped.
    if (!targetCard) continue
    ;(isAdd ? diffs.adds : diffs.removes).push([targetCard, quantity])
  }

  for (const [code, previousQuantity] of Object.entries(prev[slotKey] ?? {})) {
    const card = prev.cards[slotKey][code]
    if (!card || previousQuantity <= 0) continue

    const nextQuantity = next[slotKey]?.[code] ?? 0
    const exiledQuantity = next.exileSlots[code] ?? 0
    const retainedQuantity = Math.min(Math.max(previousQuantity - exiledQuantity, 0), nextQuantity)

    if (retainedQuantity > 0) diffs.unchanged.push([card, retainedQuantity])
  }

  // Upgrades before purchases; among upgrades non-Spells first, then larger
  // level jumps. That keeps the most useful discount order when Arcane Research
  // and Down the Rabbit Hole are both present.
  diffs.adds.sort((a, b) => {
    const aCard = a[0]
    const bCard = b[0]

    const aLevel = realCardLevel(aCard) ?? -1
    const bLevel = realCardLevel(bCard) ?? -1

    const upgradeSources = [...diffs.removes, ...diffs.unchanged]
    const aUpgradedFrom = upgradeSources.find((d) => findUpgraded(d, aCard))
    const bUpgradedFrom = upgradeSources.find((d) => findUpgraded(d, bCard))

    const aIsUpgrade = !!aUpgradedFrom
    const bIsUpgrade = !!bUpgradedFrom
    if (aIsUpgrade !== bIsUpgrade) return aIsUpgrade ? -1 : 1

    if (!aUpgradedFrom || !bUpgradedFrom) {
      return bLevel - aLevel || aCard.code.localeCompare(bCard.code)
    }

    const aSpell = aCard.real_traits?.includes('Spell.') ? 1 : 0
    const bSpell = bCard.real_traits?.includes('Spell.') ? 1 : 0
    if (aSpell !== bSpell) return aSpell - bSpell

    const aDiff = aLevel - (realCardLevel(aUpgradedFrom[0]) ?? 0)
    const bDiff = bLevel - (realCardLevel(bUpgradedFrom[0]) ?? 0)
    return bDiff - aDiff || aCard.code.localeCompare(bCard.code)
  })

  return diffs
}

function countFreeLevel0Cards(
  prev: UpgradeDeck,
  next: UpgradeDeck,
  modifiers: Modifiers,
  slotDiff: Diff,
  slotKey: SlotKey,
) {
  let free0Cards = modifiers.adaptable

  if (slotKey === 'slots') {
    // When the deck size grows, that many cards can be bought to fill it.
    let adjustment = 0
    for (const [code, quantity] of Object.entries(next.slots)) {
      const diff = quantity - (prev.slots[code] ?? 0)
      if (diff <= 0) continue

      const card = next.cards.slots[code]
      const deckSizeAdjust = card?.deck_requirements?.size
      if (deckSizeAdjust != null) adjustment += deckSizeAdjust * diff

      // An upgrade that lowers the per-name deck limit frees the copies it pushes out.
      if (cardLimit(card) <= 1 && card) {
        const cardName = canonicalCardName(card)
        const nextLimits = limitQuantitiesByName(next)[cardName]
        const prevLimits = limitQuantitiesByName(prev)[cardName]
        if (nextLimits && prevLimits && nextLimits.limit < prevLimits.limit) {
          adjustment += Math.max(0, prevLimits.quantity - nextLimits.quantity)
        }
      }
    }
    free0Cards += Math.max(adjustment, 0)
  }

  // Each exiled card leaves a slot that can be refilled.
  for (const [code, quantity] of Object.entries(next.exileSlots)) {
    if (prev[slotKey]?.[code]) free0Cards += quantity
  }

  // Upgrading a card into a Permanent of the same name frees a level-0 slot.
  for (const [card, quantity] of slotDiff.adds) {
    if (!card.permanent) continue
    const removed = slotDiff.removes.find((d) => findUpgraded(d, card))
    if (removed && !removed[0].permanent) free0Cards += quantity
  }

  return free0Cards
}

function getDirectUpgrades(slotDiff: Diff) {
  const upgrades: Record<string, SlotDiff[] | undefined> = {}

  // Removals one copy at a time, so one card can be upgraded into from several.
  const removes = slotDiff.removes.flatMap((d) => range(0, Math.abs(d[1])).map(() => [d[0], -1] as SlotDiff))

  for (const [card, quantityAdded] of slotDiff.adds) {
    let unmatched = quantityAdded
    while (unmatched > 0) {
      const removedIdx = removes.findIndex((d) => findUpgraded(d, card))
      if (removedIdx < 0) break
      const removed = removes.splice(removedIdx, 1)[0]
      const quantityRemoved = Math.abs(removed[1])
      upgrades[card.code] ??= []
      upgrades[card.code]?.push([removed[0], Math.min(quantityRemoved, quantityAdded)])
      unmatched -= quantityRemoved
    }
  }

  return upgrades
}

function findUpgraded(diff: SlotDiff, card: UpgradeCard) {
  const x = diff[0]
  return x.real_name === card.real_name && (x.xp ?? 0) < (card.xp ?? 0)
}

function getSwaps(slotDiff: Diff) {
  const swaps: Record<string, SlotDiff | undefined> = {}
  for (const [card, quantityAdded] of slotDiff.adds) {
    const swapped = slotDiff.removes.find(
      (d) => d[0].real_name === card.real_name && d[0].xp === card.xp && d[0].subname === card.subname,
    )
    if (swapped) swaps[card.code] = [swapped[0], Math.min(Math.abs(swapped[1]), quantityAdded)]
  }
  return swaps
}

function limitQuantitiesByName(deck: UpgradeDeck) {
  const acc: Record<string, { limit: number; quantity: number }> = {}
  for (const [code, quantity] of Object.entries(deck.slots)) {
    const card = deck.cards.slots[code]
    if (!card) continue
    const name = canonicalCardName(card)
    if (!acc[name]) {
      acc[name] = { quantity, limit: cardLimit(card) }
    } else {
      acc[name].quantity += quantity
      acc[name].limit = Math.min(acc[name].limit, cardLimit(card))
    }
  }
  return acc
}
