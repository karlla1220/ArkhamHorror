/* Ask the advisor early: as soon as the campaign's continue screen shows, each
 * seat asks for advice for the investigators it plays, with the same body the
 * upgrade screen will send (adviceRequest.ts), so the advisor's answer cache
 * serves the upgrade screen's own ask at once. Fire and forget: the answer is read and dropped,
 * nothing shows, failures are only logged. */

import { streamUpgradeAdvice } from '@/arkham/api'
import type { Game } from '@/arkham/types/Game'
import type { Investigator } from '@/arkham/types/Investigator'
import { adviceRequest, deckGuide, savedDeckOf, unavailableReason, upgradeSession, type CampaignInfo } from './adviceRequest'
import { loadUpgradeData } from './upgradeData'

// Once per investigator and upgrade window. Keyed on the XP earned (xp), not the XP
// on hand: an upgrade that leaves XP brings this screen back with less on hand, and a
// fresh paid answer then is wasted unless the player opens the upgrade again (which asks itself).
const asked = new Set<string>()

export async function prefetchAdvice(game: Game, investigators: Investigator[], lang: string, campaign: CampaignInfo | undefined): Promise<void> {
  const due = investigators.filter((inv) => inv.xp - inv.spentXp > 0 && !asked.has(`${game.id}:${inv.id}:${inv.xp}`))
  if (!game.campaign || due.length === 0) return
  for (const inv of due) asked.add(`${game.id}:${inv.id}:${inv.xp}`)
  try {
    const data = await loadUpgradeData()
    await Promise.all(due.map(async (inv) => {
      const saved = savedDeckOf(data.decks, inv)
      if (unavailableReason(game, inv, saved)) return
      const session = upgradeSession(game, inv, saved, data.source, data.implemented)
      const body = adviceRequest(game, inv, saved, session, { lang, guide: await deckGuide(inv.deckUrl), campaign })
      await streamUpgradeAdvice(body, () => {}).catch((e) => console.debug('advice prefetch', inv.id, e))
    }))
  } catch (e) {
    console.debug('advice prefetch', e)
  }
}
