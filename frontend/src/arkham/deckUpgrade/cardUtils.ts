/* Card helpers the upgrade XP calculation and deck validation use.
 * Ported from arkham.build (AGPL-3.0): shared/src/lib/card-utils.ts,
 * shared/src/lib/constants.ts and frontend/src/utils/card-utils.ts at
 * 2eb000fcb7e07c45cb1f5e48996e2fe8a116e3ca. */

import type { UpgradeCard } from './types'

export const SPECIAL_CARD_CODES = {
  /** Can be in ignore deck limit slots for TCU. */
  ACE_OF_RODS: '05040',
  ADAPTABLE: '02110',
  ARCANE_RESEARCH: '04109',
  /** Quantity scales with signature count. */
  BURDEN_OF_DESTINY: '08015',
  DEJA_VU: '60531',
  DOWN_THE_RABBIT_HOLE: '08059',
  /** Its attached card is limited to one copy. */
  ELDRITCH_BRAND: '11080',
  /** Required quantity scales with the selected deck size. */
  OCCULT_EVIDENCE: '06008',
  /** Has an extra (spirit) deck of singletons. */
  PARALLEL_JIM: '90049',
  /** Parallel fronts with deckbuilding impact. */
  PARALLEL_ROLAND: '90024',
  PARALLEL_WENDY: '90037',
  /** Deck limit counts per subname. */
  PRECIOUS_MEMENTOS: ['08114', '08115'],
  RANDOM_BASIC_WEAKNESS: '01000',
  /** Deckbuilding beyond her deck options: any level 0-5 card. */
  SUZI: '89001',
  /** Required by parallel Wendy's front. */
  TIDAL_MEMENTO: '90038',
  /** Every card is limited to one copy. */
  UNDERWORLD_SUPPORT: '08046',
} as const

/* Packs of the "parallel" cycle. arkham.build reads the cycle from pack
 * metadata; ArkhamDB's card export has only pack_code. */
const PARALLEL_PACKS = ['rod', 'aon', 'bad', 'btb', 'rtr', 'otr', 'ltr', 'ptr', 'rop', 'hfa', 'pap', 'enc', 'aof']

export function isParallel(card: UpgradeCard): boolean {
  return !!card.pack_code && PARALLEL_PACKS.includes(card.pack_code)
}

/** XP of `quantity` copies: Exceptional doubles, taboo adds, Myriad pays once. */
export function countExperience(card: UpgradeCard, quantity: number): number {
  if (card.customization_xp) return card.customization_xp
  let xp = card.xp ?? 0
  if (card.exceptional) xp *= 2
  if (card.taboo_xp) xp += card.taboo_xp
  return xp * (card.myriad ? Math.min(quantity, 1) : quantity)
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

export function cardLimit(card?: UpgradeCard, limitOverride?: number): number {
  if (!card) return 0
  return limitOverride ?? (card.type_code === 'key' ? 1 : (card.deck_limit ?? 0))
}

export function cardLevel(card: UpgradeCard): number | null | undefined {
  return card.customization_xp ? Math.round(card.customization_xp / 2) : card.xp
}

export function splitMultiValue(s: string | null | undefined): string[] {
  if (!s) return []
  return s.split('.').map((x) => x.trim()).filter((x) => x)
}

export function range(start: number, length: number): number[] {
  return Array.from({ length: Math.max(length, 0) }, (_, i) => start + i)
}
