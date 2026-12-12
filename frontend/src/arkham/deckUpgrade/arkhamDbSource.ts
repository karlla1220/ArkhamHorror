/* Card data for the upgrade XP calculation from our own files: a cards_<lang>.json
 * list (ArkhamDB's card export; real_name and the rules fields are the same in every
 * language) and public/taboos.json (ArkhamDB's taboo lists). */

import type { CustomizationOption, UpgradeCard, UpgradeCardSource } from './types'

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
  customization_options?: CustomizationOption[]
}

/* One list of /api/public/taboos/: `id` is a decklist's taboo_id; `cards` is a JSON
 * string, each entry's `xp` being the XP the taboo adds (chained) or takes off. */
export type ArkhamDbTabooList = { id: number; cards: string }

type TabooEntry = {
  code: string
  xp?: number
  exceptional?: boolean
  customization_options?: CustomizationOption[]
}

/* Cards that grow the deck, which frees that many level-0 purchases.
 * shortcut: ArkhamDB's data does not record these sizes (its own XP code hard-codes
 * the same three cards); add a card here if a new one grows the deck. */
const DECK_SIZE_INCREASE: Record<string, number> = {
  '06167': 5, // Versatile
  '07303': 5, // Ancestral Knowledge
  '09077': 10, // Underworld Market
}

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
      const card: UpgradeCard = {
        code: c.code,
        real_name: c.real_name,
        subname: c.subname,
        xp: c.xp,
        exceptional: c.exceptional,
        myriad: c.myriad,
        permanent: c.permanent,
        real_traits: c.real_traits,
        deck_limit: c.deck_limit,
        type_code: c.type_code,
        customization_options: c.customization_options,
        deck_requirements: size ? { size } : undefined,
      }
      return card
    },
    // The fields arkham.build lays over a card from its taboo; a deck_limit of 0
    // (Forbidden) is deck legality, not XP.
    taboo: (code, tabooId) => {
      const e = tabooList(tabooId).get(code)
      if (!e) return undefined
      return { taboo_xp: e.xp, exceptional: e.exceptional, customization_options: e.customization_options }
    },
  }
}
