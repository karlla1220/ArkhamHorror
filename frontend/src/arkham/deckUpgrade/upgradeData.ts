/* What an in-app upgrade needs loaded before it can start: card rules data with
 * taboos, the cards the app implements, and the player's saved decks. Shared by
 * the upgrade screen and the advice prefetch so both start from the same data. */

import { fetchDecks } from '@/arkham/api'
import type { Deck } from '@/arkham/types/Deck'
import { useCardStore } from '@/stores/cards'
import { useDbCardStore } from '@/stores/dbCards'
import { arkhamDbCardSource, type ArkhamDbCardRecord, type ArkhamDbTabooList } from './arkhamDbSource'
import type { UpgradeCardSource } from './types'

export type UpgradeData = {
  source: UpgradeCardSource
  implemented: { cardCode: string; researched?: string }[]
  decks: Deck[]
}

let taboos: Promise<ArkhamDbTabooList[]> | null = null

export async function loadUpgradeData(): Promise<UpgradeData> {
  const dbCards = useDbCardStore()
  const cardStore = useCardStore()
  // Document-relative like the card files (dbCards.ts): the app may be served from a subdirectory.
  taboos ??= fetch('taboos.json').then((r) => r.json() as Promise<ArkhamDbTabooList[]>)
  taboos.catch(() => { taboos = null })
  const [tabooLists, decks] = await Promise.all([
    taboos,
    fetchDecks().catch(() => [] as Deck[]),
    cardStore.fetchCards(),
    dbCards.initDbCards(),
  ])
  // initDbCards returns at once while another caller's load is in flight: wait for that one (up to 20 s).
  for (let i = 0; i < 200 && dbCards.loadingLang; i++) await new Promise((r) => setTimeout(r, 100))
  // Both stores swallow their own load errors.
  if (!cardStore.loaded || dbCards.dbCards.length === 0) throw new Error('card data did not load')
  return {
    source: arkhamDbCardSource(dbCards.dbCards as unknown as ArkhamDbCardRecord[], tabooLists),
    implemented: cardStore.cards,
    decks,
  }
}
