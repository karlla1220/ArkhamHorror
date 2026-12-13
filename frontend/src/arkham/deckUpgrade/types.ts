/* The shapes the deck-upgrade XP calculation and deck validation read. Kept to
 * the fields they need, so any card source (a test fixture, cards_<lang>.json
 * plus taboo data) can be adapted onto it. Field names follow ArkhamDB's card JSON. */

export type CustomizationOption = {
  xp?: number
  deck_limit?: number
  real_traits?: string
  real_slot?: string
  tags?: string[]
  choice?: string
}

export type LevelRange = { min: number; max: number }

/* An investigator's deckbuilding option (ArkhamDB `deck_options`). */
export type DeckOption = {
  id?: string
  name?: string
  error?: string
  faction?: string[]
  faction_select?: string[]
  option_select?: DeckOption[]
  deck_size_select?: string | string[]
  level?: LevelRange
  base_level?: LevelRange
  limit?: number
  atleast?: { min: number; factions?: number; types?: number; traits?: number }
  not?: boolean
  permanent?: boolean
  trait?: string[]
  type?: string[]
  uses?: string[]
  tag?: string[]
  text?: string[]
  text_exact?: string[]
  slot?: string[]
  /** option_select entries: deck size this choice adds. */
  size?: number
  /** Checked on its own, outside the per-option card allocation. */
  virtual?: boolean
}

export type DeckRequirements = {
  size?: number | null
  /** Required card code -> the codes that each satisfy it. */
  card?: Record<string, Record<string, string>> | null
  random?: { target: string; value: string }[] | null
}

export type UpgradeCard = {
  code: string
  real_name: string
  real_subname?: string | null
  subname?: string | null
  xp?: number | null
  exceptional?: boolean
  myriad?: boolean
  permanent?: boolean
  taboo_xp?: number | null
  real_traits?: string | null
  deck_limit?: number | null
  type_code?: string
  deck_requirements?: DeckRequirements | null
  customization_options?: CustomizationOption[] | null
  // Deck validation (deckValidation.ts).
  subtype_code?: string | null
  faction_code?: string
  faction2_code?: string | null
  faction3_code?: string | null
  deck_options?: DeckOption[] | null
  side_deck_options?: DeckOption[] | null
  side_deck_requirements?: DeckRequirements | null
  restrictions?: { investigator?: Record<string, string>; faction?: string[]; trait?: string[] } | null
  tags?: string[] | null
  real_text?: string | null
  real_customization_text?: string | null
  real_slot?: string | null
  encounter_code?: string | null
  hidden?: boolean | null
  double_sided?: boolean | null
  pack_code?: string
  duplicate_of_code?: string | null
  /** Reprints of this card (the inverse of duplicate_of_code). */
  duplicated_by?: string[] | null
  alternate_of_code?: string | null
  /** Set by resolveUpgradeDeck: XP spent on this card's checkboxes. */
  customization_xp?: number
}

export type Customization = {
  index: number
  xp_spent: number
  selections: string
}

export type Slots = Record<string, number>

export type UpgradeDeck = {
  slots: Slots
  extraSlots: Slots
  exileSlots: Slots
  ignoreDeckLimitSlots: Slots
  customizations: Record<string, Record<number, Customization>>
  /** Each card the deck names, with taboo and checkboxes applied. */
  cards: {
    slots: Record<string, UpgradeCard>
    extraSlots: Record<string, UpgradeCard>
    ignoreDeckLimitSlots: Record<string, UpgradeCard>
  }
  xp: number | null
  xp_adjustment: number | null
  // Deck validation (deckValidation.ts).
  /** Parsed decklist meta (selections, alternate sides, attachments_*). */
  meta: Record<string, unknown>
  /** The investigator's back (deckbuilding) and front sides, taboo applied. */
  investigatorBack?: UpgradeCard
  investigatorFront?: UpgradeCard
}

/* An ArkhamDB / arkham.build decklist, as the json APIs and exports give it. */
export type UpgradeDecklist = {
  investigator_code?: string
  meta?: string | Record<string, unknown> | null
  slots: Slots
  sideSlots?: Slots | unknown[] | null
  ignoreDeckLimitSlots?: Slots | null
  exile_string?: string | null
  taboo_id?: number | null
  xp?: number | null
  xp_adjustment?: number | null
}

/* Where card data comes from: the base card, and its taboo'd form if the taboo
 * list changes it. */
export type UpgradeCardSource = {
  card: (code: string) => UpgradeCard | undefined
  /** What a taboo list lays over the card. A Forbidden card has "Forbidden." in real_text. */
  taboo: (code: string, tabooId: number) => Partial<UpgradeCard> | undefined
}
