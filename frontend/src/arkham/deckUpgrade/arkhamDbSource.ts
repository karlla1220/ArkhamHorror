/* Card data for the upgrade XP calculation and deck validation from our own
 * files: a cards_<lang>.json list (ArkhamDB's card export; real_name, real_text
 * and the rules fields are the same in every language) and public/taboos.json
 * (ArkhamDB's taboo lists). */

import type { CustomizationOption, DeckOption, DeckRequirements, UpgradeCard, UpgradeCardSource } from './types'

export type ArkhamDbCardRecord = {
  code: string
  real_name: string
  subname?: string
  xp?: number | null
  exceptional?: boolean
  myriad?: boolean
  permanent?: boolean
  real_traits?: string
  deck_limit?: number
  type_code?: string
  customization_options?: ArkhamDbCustomizationOption[]
  subtype_code?: string | null
  faction_code?: string
  faction2_code?: string | null
  faction3_code?: string | null
  deck_options?: DeckOption[] | null
  side_deck_options?: DeckOption[] | null
  deck_requirements?: DeckRequirements | null
  side_deck_requirements?: DeckRequirements | null
  /** ArkhamDB keys faction restrictions by faction (`{guardian: {...}}`). */
  restrictions?: {
    investigator?: Record<string, string>
    faction?: Record<string, unknown> | string[]
    trait?: string[]
  } | null
  /** "hd.hh." */
  tags?: string | null
  real_text?: string | null
  real_slot?: string | null
  encounter_code?: string | null
  hidden?: boolean | null
  double_sided?: boolean | null
  pack_code?: string
  duplicate_of_code?: string | null
  duplicated_by?: string[] | null
  alternate_of_code?: string | null
}

/* One list of /api/public/taboos/: `id` is a decklist's taboo_id; `cards` is a JSON
 * string, each entry's `xp` being the XP the taboo adds (chained) or takes off. */
export type ArkhamDbTabooList = { id: number; cards: string }

type TabooEntry = {
  code: string
  xp?: number
  exceptional?: boolean
  customization_options?: ArkhamDbCustomizationOption[]
  deck_limit?: number
  deck_options?: DeckOption[]
  deck_requirements?: DeckRequirements
}

/* What ArkhamDB's data does not record but arkham.build's does (its own XP and
 * validation code hard-codes the same cards). shortcut: add a card here if a new
 * one grows the deck or grants deckbuilding options. */
const DECK_SIZE_INCREASE: Record<string, number> = {
  '06167': 5, // Versatile
  '07303': 5, // Ancestral Knowledge
  '08031': 15, // Forced Learning
  '08046': -5, // Underworld Support
  '09077': 10, // Underworld Market
  '12181': 5, // Collector
}

const CARD_DECK_OPTIONS: Record<string, DeckOption[]> = {
  '06167': [{ name: 'Versatile', error: 'Too many off-class cards for Versatile.', level: { min: 0, max: 0 }, limit: 1 }],
  '07303': [
    { type: ['skill'], error: 'Deck must have at least 10 skill cards.', atleast: { min: 10, types: 1 }, virtual: true },
  ],
  '12181': [
    {
      name: 'Collector',
      error: 'Too many off-class cards for Collector.',
      level: { min: 0, max: 3 },
      limit: 1,
      trait: ['relic', 'charm'],
      type: ['asset'],
    },
  ],
  // ArkhamDB has the NOT but not its level range, so a story ally would be caught by it.
  '53010': [
    {
      not: true,
      slot: ['Ally'],
      error: 'You cannot have assets that take up an ally slot.',
      level: { min: 0, max: 5 },
      virtual: true,
    },
  ],
}

const splitTags = (tags: string | null | undefined) => tags?.split('.').filter((t) => t) ?? null

type ArkhamDbCustomizationOption = Omit<CustomizationOption, 'tags'> & { tags?: string }

const customizationOptions = (options: ArkhamDbCustomizationOption[] | null | undefined) =>
  options?.map((o) => (o.tags ? { ...o, tags: splitTags(o.tags) ?? undefined } : (o as CustomizationOption)))

export function arkhamDbCardSource(cards: ArkhamDbCardRecord[], taboos: ArkhamDbTabooList[]): UpgradeCardSource {
  const byCode = new Map(cards.map((c) => [c.code, c]))
  const tabooEntries = new Map<number, Map<string, TabooEntry>>()

  const tabooList = (id: number) => {
    let entries = tabooEntries.get(id)
    if (!entries) {
      const list = taboos.find((t) => t.id === id)
      const parsed: TabooEntry[] = list ? JSON.parse(list.cards) : []
      entries = new Map(parsed.map((e) => [e.code, e]))
      tabooEntries.set(id, entries)
    }
    return entries
  }

  return {
    card: (code) => {
      const c = byCode.get(code)
      if (!c) return undefined
      const size = DECK_SIZE_INCREASE[code]
      const factionRestriction = c.restrictions?.faction
      const card: UpgradeCard = {
        code: c.code,
        real_name: c.real_name,
        subname: c.subname,
        real_subname: c.subname,
        xp: c.xp,
        exceptional: c.exceptional,
        myriad: c.myriad,
        permanent: c.permanent,
        real_traits: c.real_traits,
        deck_limit: c.deck_limit,
        type_code: c.type_code,
        customization_options: customizationOptions(c.customization_options),
        deck_requirements: size ? { size } : c.deck_requirements,
        subtype_code: c.subtype_code,
        faction_code: c.faction_code,
        faction2_code: c.faction2_code,
        faction3_code: c.faction3_code,
        deck_options: CARD_DECK_OPTIONS[code] ?? c.deck_options,
        side_deck_options: c.side_deck_options,
        side_deck_requirements: c.side_deck_requirements,
        restrictions: c.restrictions && {
          ...c.restrictions,
          faction: factionRestriction && !Array.isArray(factionRestriction) ? Object.keys(factionRestriction) : factionRestriction,
        },
        tags: splitTags(c.tags),
        real_text: c.real_text,
        real_slot: c.real_slot,
        encounter_code: c.encounter_code,
        hidden: c.hidden,
        double_sided: c.double_sided,
        pack_code: c.pack_code,
        duplicate_of_code: c.duplicate_of_code,
        duplicated_by: c.duplicated_by,
        alternate_of_code: c.alternate_of_code,
      }
      return card
    },
    // The fields arkham.build lays over a card from its taboo. ArkhamDB marks a
    // Forbidden card with deck_limit 0; validation reads "Forbidden." in its text.
    taboo: (code, tabooId) => {
      const e = tabooList(tabooId).get(code)
      if (!e) return undefined
      return {
        taboo_xp: e.xp,
        exceptional: e.exceptional,
        customization_options: customizationOptions(e.customization_options),
        deck_options: e.deck_options,
        deck_requirements: e.deck_requirements,
        real_text: e.deck_limit === 0 ? `Forbidden.\n${byCode.get(code)?.real_text ?? ''}` : undefined,
      }
    },
  }
}
