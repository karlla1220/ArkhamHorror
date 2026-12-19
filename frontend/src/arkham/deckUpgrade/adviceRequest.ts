/* The in-app upgrade's starting point and the advisor request built from it, in
 * one place: the upgrade screen (InAppUpgrade.vue) and the prefetch from the
 * campaign's continue screen (prefetch.ts) must send byte-for-byte the same
 * body, or the advisor's answer cache cannot serve the later ask. Pure; the
 * callers load the data (upgradeData.ts) and name the campaign steps. */

import type { UpgradeAdviceRequest } from '@/arkham/api'
import { tabooListToId } from '@/arkham/taboo'
import type { CampaignStep } from '@/arkham/types/CampaignStep'
import type { Deck } from '@/arkham/types/Deck'
import type { Game } from '@/arkham/types/Game'
import type { Investigator } from '@/arkham/types/Investigator'
import { campaignCardPool } from './cardPool'
import { createSession, slotsOf, type Session } from './swapSession'
import type { UpgradeCardSource } from './types'
import type { UpgradeData } from './upgradeData'

export type CampaignInfo = { name?: string; played?: string; next?: string }

/* The step the coming upgrade leads to: the continue screen holds it as its own
 * step, and the upgrade step carries it inside (UpgradeDeckStep -> ContinueCampaignStep -> nextStep). */
export function nextStepAfterUpgrade(step: CampaignStep | null | undefined): CampaignStep | undefined {
  if (!step) return undefined
  if (step.tag === 'UpgradeDeckStep') return nextStepAfterUpgrade(step.contents)
  if (step.tag === 'ContinueCampaignStep') return step.contents.nextStep
  return step
}

const SCENARIO_STEPS = ['ScenarioStep', 'ScenarioStepWithOptions', 'StandaloneScenarioStep', 'StandaloneScenarioStepWithOptions']

/* The campaign facts for the advice; `name` turns a step into its title (campaignStepName, which needs a component's i18n). */
export function campaignInfo(game: Game, next: CampaignStep | undefined, name: (step: CampaignStep) => string | undefined): CampaignInfo | undefined {
  const c = game.campaign
  if (!c) return undefined
  const named = (step: CampaignStep | undefined) => {
    try {
      return step ? name(step) : undefined
    } catch {
      return undefined
    }
  }
  return {
    name: c.name,
    played: named([...(c.completedSteps ?? [])].reverse().find((s) => SCENARIO_STEPS.includes(s.tag))),
    next: named(next),
  }
}

const campaignCards = (game: Game, inv: Investigator) => game.campaign?.decks[inv.id] ?? []

// Cards whose choices live only in the deck meta: without the saved deck they would be lost.
const META_CARDS = ['03264', '07303', '09077', '10079', '11080']

/* Why this deck cannot be upgraded in the app, or null. */
export function unavailableReason(game: Game, inv: Investigator, savedDeck: Deck | null): 'overlay' | 'noSavedDeck' | null {
  if (savedDeck?.overlay) return 'overlay'
  const needsMeta = campaignCards(game, inv).some((c) =>
    (c.customizations ?? []).some(([, [n]]) => n > 0) || META_CARDS.includes(c.cardCode.replace(/^c/, '')))
  return savedDeck === null && needsMeta ? 'noSavedDeck' : null
}

/* The saved deck the game was loaded from holds the meta a campaign deck lacks
 * (checkboxes, attachments, parallel sides); the server keeps it in step on upgrade. */
export function savedDeckOf(decks: Deck[], inv: Investigator): Deck | null {
  return decks.find((d) => !!d.url && d.url === inv.deckUrl) ?? null
}

/* The saved deck's side deck in ArkhamDB codes (the server keeps the game's "c" ids). */
export function savedSideSlots(savedDeck: Deck | null): Record<string, number> | undefined {
  const side = savedDeck?.list.sideSlots
  return side ? Object.fromEntries(Object.entries(side).map(([code, n]) => [code.replace(/^c/, ''), n])) : undefined
}

/* The campaign deck as a swap session: the campaign's cards, the saved deck's
 * meta, the game's taboo list (the roster can change it), the XP on hand, and
 * the cards this campaign's pool offers that the app implements (a Researched
 * one only once the campaign log records its research). */
export function upgradeSession(game: Game, inv: Investigator, savedDeck: Deck | null, source: UpgradeCardSource, implemented: UpgradeData['implemented']): Session {
  const list = savedDeck?.list
  const log = game.campaign?.log
  const recorded = new Set([...(log?.recorded ?? []), ...(log?.recordedCounts ?? []).map(([key]) => key)].map((key) => key.tag))
  return createSession(
    {
      // Our server hands a saved deck back with the game's card ids ("c01001"); the rule code takes ArkhamDB codes.
      investigator_code: (list?.investigator_code ?? inv.cardCode).replace(/^c/, ''),
      slots: slotsOf(campaignCards(game, inv).map((c) => c.cardCode)),
      sideSlots: savedSideSlots(savedDeck),
      meta: list?.meta ?? '{}',
      taboo_id: inv.taboo ? tabooListToId(inv.taboo) : null,
    },
    inv.xp - inv.spentXp,
    source,
    campaignCardPool(implemented.filter((c) => !c.researched || recorded.has(c.researched)).map((c) => c.cardCode.replace(/^c/, '')), game.campaign?.id),
  )
}

export function adviceRequest(game: Game, inv: Investigator, savedDeck: Deck | null, session: Session, opts: { lang: string; guide?: string; campaign?: CampaignInfo }): UpgradeAdviceRequest {
  const s = session
  return {
    gameId: game.id,
    investigatorId: inv.id,
    lang: opts.lang,
    investigator: { code: inv.cardCode.replace(/^c/, ''), name: inv.name.title },
    deck: { investigator_code: s.prev.investigator_code, slots: s.prev.slots, meta: s.prev.meta, taboo_id: s.prev.taboo_id, sideSlots: savedSideSlots(savedDeck) },
    xpAvailable: s.xp,
    guide: opts.guide,
    trauma: { physical: inv.physicalTrauma, mental: inv.mentalTrauma },
    team: Object.values(game.investigators)
      .filter((other) => other.id !== inv.id)
      .map((other) => ({ code: other.cardCode.replace(/^c/, ''), name: other.name.title })),
    campaign: opts.campaign,
    candidates: s.pool,
  }
}

/* The deck guide its author wrote on ArkhamDB / arkham.build, when the deck came from there. */
export async function deckGuide(deckUrl: string | undefined): Promise<string | undefined> {
  if (!deckUrl || !/^https:\/\/([a-z0-9-]+\.)?(arkhamdb\.com|api\.arkham\.build)\//.test(deckUrl)) return undefined
  try {
    const guide = (await (await fetch(deckUrl)).json())?.description_md
    return typeof guide === 'string' && guide.trim() ? guide : undefined
  } catch {
    return undefined
  }
}
