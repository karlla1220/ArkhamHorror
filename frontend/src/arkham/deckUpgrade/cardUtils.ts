/* Card helpers the upgrade XP calculation uses.
 * Ported from arkham.build (AGPL-3.0): shared/src/lib/card-utils.ts and
 * frontend/src/utils/card-utils.ts at 2eb000fcb7e07c45cb1f5e48996e2fe8a116e3ca. */

import type { UpgradeCard } from './types'

export const SPECIAL_CARD_CODES = {
  /** Can be in ignore deck limit slots for TCU. */
  ACE_OF_RODS: '05040',
  ADAPTABLE: '02110',
  ARCANE_RESEARCH: '04109',
  DEJA_VU: '60531',
  DOWN_THE_RABBIT_HOLE: '08059',
  /** Deck limit counts per subname. */
  PRECIOUS_MEMENTOS: ['08114', '08115'],
} as const

/** XP of `quantity` copies: Exceptional doubles, taboo adds, Myriad pays once. */
export function countExperience(card: UpgradeCard, quantity: number): number {
  if (card.customization_xp) return card.customization_xp
  let xp = card.xp ?? 0
  if (card.exceptional) xp *= 2
  if (card.taboo_xp) xp += card.taboo_xp
  return xp * (card.myriad ? Math.min(quantity, 1) : quantity)
}

function cardLevel(card: UpgradeCard): number | null | undefined {
  return card.customization_xp ? Math.round(card.customization_xp / 2) : card.xp
}

/** The level after taboo, which is what XP rules and free swaps look at
 *  (a taboo'd "level 0" card is not a free level-0 swap). null = story card. */
export function realCardLevel(card: UpgradeCard): number | null | undefined {
  const level = cardLevel(card)
  if (level == null) return level
  return level + (card.taboo_xp ?? 0)
}

export function canonicalCardName(card: UpgradeCard): string {
  return (SPECIAL_CARD_CODES.PRECIOUS_MEMENTOS as readonly string[]).includes(card.code)
    ? `${card.real_name} (${card.real_subname})`
    : card.real_name
}

export function cardLimit(card?: UpgradeCard): number {
  if (!card) return 0
  return card.type_code === 'key' ? 1 : (card.deck_limit ?? 0)
}

export function splitMultiValue(s: string | null | undefined): string[] {
  if (!s) return []
  return s.split('.').map((x) => x.trim()).filter((x) => x)
}

export function range(start: number, length: number): number[] {
  return Array.from({ length: Math.max(length, 0) }, (_, i) => start + i)
}
