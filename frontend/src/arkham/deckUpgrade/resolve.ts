/* Turns an ArkhamDB-format decklist into the UpgradeDeck the XP calculation and
 * deck validation read.
 *
 * Ported from arkham.build (AGPL-3.0, https://github.com/fspoettel/arkham.build):
 * frontend/src/store/lib/resolve-deck.ts, slots.ts, deck-meta.ts, card-edits.ts
 * at 2eb000fcb7e07c45cb1f5e48996e2fe8a116e3ca, cut down to what those read.
 * Customizations change only the fields validation checks (deck limit, traits,
 * slot, tags), not the card text. */

import type {
  Customization,
  Slots,
  UpgradeCard,
  UpgradeCardSource,
  UpgradeDeck,
  UpgradeDecklist,
} from './types'
import { cardLimit, isParallel } from './cardUtils'

type DeckMeta = Record<string, unknown>

function decodeDeckMeta(meta: UpgradeDecklist['meta']): DeckMeta {
  if (meta && typeof meta === 'object') return meta
  try {
    const parsed = JSON.parse(meta ?? '')
    return typeof parsed === 'object' && parsed != null ? parsed : {}
  } catch {
    return {}
  }
}

export function decodeExileSlots(s: string | null | undefined): Slots {
  const slots: Slots = {}
  for (const code of s?.split(',') ?? []) {
    if (code) slots[code] = (slots[code] ?? 0) + 1
  }
  return slots
}

function decodeExtraSlots(meta: DeckMeta): Slots {
  const slots: Slots = {}
  if (typeof meta.extra_deck !== 'string') return slots
  for (const code of meta.extra_deck.split(',')) {
    if (code) slots[code] = (slots[code] ?? 0) + 1
  }
  return slots
}

/* Checkboxes are kept as `cus_{code}: {index}|{xp}|{choice?},...`; an entry
 * without an xp part is an unchecked choice and does not count. */
function decodeCustomizations(meta: DeckMeta, source: UpgradeCardSource) {
  const customizations: UpgradeDeck['customizations'] = {}
  for (const [key, value] of Object.entries(meta)) {
    if (!key.startsWith('cus_') || typeof value !== 'string' || !value) continue
    const code = key.slice('cus_'.length)
    const options = source.card(code)?.customization_options
    const entries: Record<number, Customization> = {}
    for (const part of value.split(',')) {
      const [rawIndex, rawXp, selections] = part.split('|')
      if (rawXp === undefined) continue
      const index = Number.parseInt(rawIndex, 10)
      if (!options?.[index]) continue
      entries[index] = { index, xp_spent: Number.parseInt(rawXp, 10), selections: selections ?? '' }
    }
    customizations[code] = entries
  }
  return customizations
}

function applyTaboo(card: UpgradeCard, source: UpgradeCardSource, tabooId: number | null | undefined): UpgradeCard {
  if (!tabooId) return card
  const taboo = source.taboo(card.code, tabooId)
  if (!taboo) return card
  const next: UpgradeCard = { ...card }
  for (const [key, value] of Object.entries(taboo)) {
    if (value === undefined) continue
    ;(next as Record<string, unknown>)[key] = value
    // A taboo that makes a card Exceptional also limits it to one copy.
    if (key === 'exceptional') next.deck_limit = value ? 1 : cardLimit(card)
  }
  return next
}

function applyCustomizations(card: UpgradeCard, customizations: UpgradeDeck['customizations']): UpgradeCard {
  const chosen = customizations[card.code]
  if (!chosen || !card.customization_options) return card
  const next: UpgradeCard = { ...card, customization_xp: 0 }
  card.customization_options.forEach((option, i) => {
    const entry = chosen[i]
    if (!entry) return
    // Clamped: a deck built under a taboo that raised an option's cost may keep that xp after the taboo is dropped.
    const xpSpent = Math.min(entry.xp_spent ?? 0, option.xp ?? 0)
    next.customization_xp = (next.customization_xp ?? 0) + xpSpent
    if (xpSpent >= (option.xp ?? 0)) {
      if (option.deck_limit) next.deck_limit = option.deck_limit
      if (option.real_traits) next.real_traits = option.real_traits
      if (option.real_slot) next.real_slot = option.real_slot
      if (option.tags) next.tags = [...(next.tags ?? []), ...option.tags]
      // The selection is the index of the slot to remove.
      const removed = Number.parseInt(entry.selections, 10)
      if (option.choice === 'remove_slot' && !Number.isNaN(removed) && card.real_slot) {
        next.real_slot = card.real_slot
          .split('.')
          .map((x) => x.trim())
          .filter((_, i) => i !== removed)
          .join('. ')
      }
    }
  })
  return next
}

/* The investigator side a deck plays: `transform_into` replaces both sides; a
 * parallel front or back is chosen in meta. */
function investigatorSide(
  deck: UpgradeDecklist,
  meta: DeckMeta,
  source: UpgradeCardSource,
  key: 'alternate_front' | 'alternate_back',
): UpgradeCard | undefined {
  const code = deck.investigator_code
  if (!code) return undefined
  if (typeof meta.transform_into === 'string') return resolveCard(source, meta.transform_into, deck.taboo_id)
  const alternate = meta[key]
  if (typeof alternate === 'string' && alternate !== code) {
    const card = source.card(alternate)
    if (card && card.alternate_of_code === code && isParallel(card)) return resolveCard(source, alternate, deck.taboo_id)
  }
  return resolveCard(source, code, deck.taboo_id)
}

/* A card as a deck with this taboo list sees it (e.g. a swap candidate). */
export function resolveCard(source: UpgradeCardSource, code: string, tabooId?: number | null): UpgradeCard | undefined {
  const card = source.card(code)
  return card && applyTaboo(card, source, tabooId)
}

export function resolveUpgradeDeck(deck: UpgradeDecklist, source: UpgradeCardSource): UpgradeDeck {
  const meta = decodeDeckMeta(deck.meta)
  const customizations = decodeCustomizations(meta, source)
  const extraSlots = decodeExtraSlots(meta)
  const exileSlots = decodeExileSlots(deck.exile_string)
  const ignoreDeckLimitSlots = deck.ignoreDeckLimitSlots ?? {}

  const resolve = (code: string) => {
    const base = source.card(code)
    return base && applyCustomizations(applyTaboo(base, source, deck.taboo_id), customizations)
  }

  const cards: UpgradeDeck['cards'] = { slots: {}, extraSlots: {}, ignoreDeckLimitSlots: {} }
  for (const code of Object.keys(deck.slots)) {
    const card = resolve(code)
    if (!card) continue
    cards.slots[code] = card
    if (ignoreDeckLimitSlots[code]) cards.ignoreDeckLimitSlots[code] = card
  }
  for (const code of Object.keys(extraSlots)) {
    const card = resolve(code)
    if (card) cards.extraSlots[code] = card
  }

  return {
    slots: deck.slots,
    extraSlots,
    exileSlots,
    ignoreDeckLimitSlots,
    customizations,
    cards,
    xp: deck.xp ?? null,
    xp_adjustment: deck.xp_adjustment ?? null,
    meta,
    investigatorBack: investigatorSide(deck, meta, source, 'alternate_back'),
    investigatorFront: investigatorSide(deck, meta, source, 'alternate_front'),
  }
}
