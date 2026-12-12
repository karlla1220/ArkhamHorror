/* The shapes the deck-upgrade XP calculation reads. Kept to the fields the
 * calculation needs, so any card source (a test fixture, cards_<lang>.json plus
 * taboo data) can be adapted onto it. Field names follow ArkhamDB's card JSON. */

export type CustomizationOption = {
  xp?: number
  deck_limit?: number
  real_traits?: string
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
  deck_requirements?: { size?: number | null } | null
  customization_options?: CustomizationOption[] | null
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
  taboo: (code: string, tabooId: number) => Partial<UpgradeCard> | undefined
}
