/* An in-app deck upgrade as a list of one-for-one swaps over the campaign deck:
 * pricing (upgradeStats), legality (validateDeck, canIncludeCard) and the
 * options a swap's two slots can take. Pure; the component keeps the state. */

import { canIncludeCard } from './deckAccess'
import { validateDeck, type DeckValidationError } from './deckValidation'
import { resolveCard, resolveUpgradeDeck } from './resolve'
import type { Slots, UpgradeCard, UpgradeCardSource, UpgradeDeck, UpgradeDecklist } from './types'
import { upgradeStats } from './xpCost'

export type Swap = { out: string | null; in: string | null }

/* An AI recommendation: the card in, and the cards it could replace, best first.
 * The first has the reason for the pair; the others only a note on when to
 * prefer them. `pending` until its text arrives. */
export type Recommendation = {
  id?: number
  in: string
  outs: { out: string; reason: string; note?: string }[]
  how?: string
  pending?: boolean
}

export type Session = {
  /** The campaign deck as a decklist (slots, saved meta, taboo). */
  prev: UpgradeDecklist
  /** XP the investigator has to spend now. */
  xp: number
  source: UpgradeCardSource
  /** Player cards this investigator may take that the app implements, bare codes. */
  pool: string[]
}

/* Counts of bare card codes; campaign cards carry a 'c' prefix. */
export function slotsOf(cardCodes: string[]): Slots {
  const slots: Slots = {}
  for (const raw of cardCodes) {
    const code = raw.replace(/^c/, '')
    slots[code] = (slots[code] ?? 0) + 1
  }
  return slots
}

export function createSession(prev: UpgradeDecklist, xp: number, source: UpgradeCardSource, candidates: string[]): Session {
  const deck = resolveUpgradeDeck(prev, source)
  const may = canIncludeCard(deck)
  const seen = new Set<string>()
  const pool = candidates.filter((code) => {
    const card = resolveCard(source, code, prev.taboo_id)
    if (!card || card.xp == null || card.subtype_code || card.type_code === 'investigator' || !may(card)) return false
    // A reprint is the same card for deckbuilding; list it once.
    const key = card.duplicate_of_code ?? code
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  return { prev, xp, source, pool }
}

const complete = (s: Swap): s is { out: string; in: string } => !!s.out && !!s.in

export function applySwaps(slots: Slots, swaps: Swap[]): Slots {
  const next = { ...slots }
  for (const s of swaps.filter(complete)) {
    next[s.out] = (next[s.out] ?? 0) - 1
    if (next[s.out] <= 0) delete next[s.out]
    next[s.in] = (next[s.in] ?? 0) + 1
  }
  return next
}

export function nextDecklist(session: Session, swaps: Swap[]): UpgradeDecklist {
  return { ...session.prev, slots: applySwaps(session.prev.slots, swaps) }
}

const resolved = (session: Session, swaps: Swap[]): UpgradeDeck => resolveUpgradeDeck(nextDecklist(session, swaps), session.source)

/* XP these swaps cost together (not the sum of each alone: free swaps and
 * discounts are shared). */
export function xpSpent(session: Session, swaps: Swap[]): number {
  return upgradeStats(resolved(session, []), resolved(session, swaps)).xpSpent
}

/* Rule errors the swaps add. Errors the campaign deck already has (story cards,
 * a deck built elsewhere) are not the upgrade's to fix. */
export function newErrors(session: Session, swaps: Swap[]): DeckValidationError[] {
  const key = (e: DeckValidationError) => JSON.stringify(e)
  const before = new Set(validateDeck(resolved(session, []), session.source).errors.map(key))
  return validateDeck(resolved(session, swaps), session.source).errors.filter((e) => !before.has(key(e)))
}

export type Blocked = 'current' | 'xp' | 'rules' | 'none-left' | 'locked' | null

export type InOption = { code: string; cost: number; upgrade: boolean; recommended: boolean; blocked: Blocked }

/* What row `i`'s "in" slot can become: recommended cards first, in the order given. */
export function inOptions(session: Session, swaps: Swap[], i: number, recommended: string[]): InOption[] {
  const row = swaps[i]
  const rec = recommended.filter((code) => session.pool.includes(code))
  const codes = [...rec, ...session.pool.filter((code) => !rec.includes(code))]
  const others = swaps.filter((_, j) => j !== i)
  const outCard = row.out ? session.source.card(row.out) : undefined
  return codes.map((code) => {
    const trial = [...others, { out: row.out, in: code }]
    const card = session.source.card(code) as UpgradeCard
    const upgrade = !!outCard && outCard.real_name === card.real_name && (card.xp ?? 0) > (outCard.xp ?? 0)
    const cost = row.out ? xpSpent(session, [{ out: row.out, in: code }]) : 0
    let blocked: Blocked = null
    if (row.in === code) blocked = 'current'
    else if (row.out && xpSpent(session, trial) > session.xp) blocked = 'xp'
    else if (row.out && newErrors(session, trial).length > 0) blocked = 'rules'
    return { code, cost, upgrade, recommended: rec.includes(code), blocked }
  })
}

export type OutOption = { code: string; left: number; cost: number; blocked: Blocked }

/* What row `i`'s "out" slot can become: the campaign deck's cards. Cards with no
 * level (signatures, weaknesses, story cards) are locked. */
export function outOptions(session: Session, swaps: Swap[], i: number): OutOption[] {
  const row = swaps[i]
  const others = swaps.filter((_, j) => j !== i)
  const remaining = applySwaps(session.prev.slots, others)
  return Object.keys(session.prev.slots).map((code) => {
    const card = session.source.card(code)
    const left = remaining[code] ?? 0
    const trial = [...others, { out: code, in: row.in }]
    const cost = row.in ? xpSpent(session, [{ out: code, in: row.in }]) : 0
    let blocked: Blocked = null
    if (!card || card.xp == null || card.subtype_code) blocked = 'locked'
    else if (row.out === code) blocked = 'current'
    else if (left <= 0) blocked = 'none-left'
    else if (row.in && xpSpent(session, trial) > session.xp) blocked = 'xp'
    else if (row.in && newErrors(session, trial).length > 0) blocked = 'rules'
    return { code, left, cost, blocked }
  })
}

/* Higher-level versions of cards in the deck: the "upgrade your cards" list,
 * which needs no AI. One pair per deck card and upgrade. */
export function upgradePairs(session: Session): { out: string; in: string; cost: number }[] {
  const pairs: { out: string; in: string; cost: number }[] = []
  for (const out of Object.keys(session.prev.slots)) {
    const from = session.source.card(out)
    if (!from || from.xp == null || from.subtype_code) continue
    for (const code of session.pool) {
      const to = session.source.card(code)
      if (to?.real_name === from.real_name && (to.xp ?? 0) > (from.xp ?? 0)) {
        pairs.push({ out, in: code, cost: xpSpent(session, [{ out, in: code }]) })
      }
    }
  }
  return pairs.sort((a, b) => a.cost - b.cost)
}

/* A recommendation's reason (or, for an alternative, its note) belongs to its exact pair; an edited pair has none. */
export function reasonFor(recommendations: Recommendation[], swap: Swap): string | null {
  const rec = recommendations.find((r) => r.in === swap.in)
  const o = rec?.outs.find((x) => x.out === swap.out)
  return o?.reason || o?.note || null
}
