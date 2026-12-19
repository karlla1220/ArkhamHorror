/* An in-app deck upgrade as a list of swaps over the campaign deck: one card out
 * for one card in, or only a card in where the deck has room for it (a Permanent,
 * which does not count toward the deck size, or the cards Versatile makes room for).
 * Pricing (upgradeStats), legality (validateDeck, canIncludeCard) and the options
 * a swap's two slots can take. Pure; the component keeps the state. */

import { canIncludeCard } from './deckAccess'
import { deckRoom, validateDeck, type DeckValidationError } from './deckValidation'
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
  /** `out` is null for a card that takes no other card's place (a Permanent). */
  outs: { out: string | null; reason: string; note?: string }[]
  how?: string
  pending?: boolean
}

export type Session = {
  /** The campaign deck as a decklist (slots, saved meta, taboo). */
  prev: UpgradeDecklist
  /** XP the investigator has to spend now. */
  xp: number
  source: UpgradeCardSource
  /** The codes offered, before the deck's rules. */
  candidates: string[]
  /** Those this investigator may take with the deck as it is. */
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

const CREATION_ONLY = /Purchase (only )?at deck creation/
const RESEARCHED = /^Researched\b/

/* The candidates an upgrade may buy for this deck. */
function purchasable(deck: UpgradeDeck, tabooId: UpgradeDecklist['taboo_id'], source: UpgradeCardSource, candidates: string[]): string[] {
  const may = canIncludeCard(deck)
  const inDeck = Object.values(deck.cards.slots)
  const seen = new Set<string>()
  return candidates.filter((code) => {
    const card = resolveCard(source, code, tabooId)
    if (!card || card.xp == null || card.subtype_code || card.type_code === 'investigator' || !may(card)) return false
    if (CREATION_ONLY.test(card.real_text ?? '')) return false
    // A Researched card is only ever an upgrade of its unidentified version.
    if (RESEARCHED.test(card.real_text ?? '') && !inDeck.some((c) => isUpgrade(c, card))) return false
    // A reprint is the same card for deckbuilding; list it once.
    const key = card.duplicate_of_code ?? code
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

export function createSession(prev: UpgradeDecklist, xp: number, source: UpgradeCardSource, candidates: string[]): Session {
  return { prev, xp, source, candidates, pool: purchasable(resolveUpgradeDeck(prev, source), prev.taboo_id, source, candidates) }
}

/* The pool once `rows` are in the deck: Versatile opens a level-0 card of any class. */
function poolWith(session: Session, rows: Swap[]): string[] {
  if (!rows.some((r) => r.in && session.source.card(r.in)?.deck_options)) return session.pool
  return purchasable(resolved(session, rows), session.prev.taboo_id, session.source, session.candidates)
}

const isUpgrade = (from: UpgradeCard | undefined, to: UpgradeCard | undefined) =>
  !!from && !!to && from.real_name === to.real_name && (to.xp ?? 0) > (from.xp ?? 0)

/* Every row with a card in, its card out too if it has one. */
export function applySwaps(slots: Slots, swaps: Swap[]): Slots {
  const next = { ...slots }
  for (const s of swaps) {
    if (!s.in) continue
    if (s.out) {
      next[s.out] = (next[s.out] ?? 0) - 1
      if (next[s.out] <= 0) delete next[s.out]
    }
    next[s.in] = (next[s.in] ?? 0) + 1
  }
  return next
}

/* The deck with exactly these rows applied, finished or not. */
const decklistOf = (session: Session, rows: Swap[]): UpgradeDecklist => ({ ...session.prev, slots: applySwaps(session.prev.slots, rows) })
const resolved = (session: Session, rows: Swap[]): UpgradeDeck => resolveUpgradeDeck(decklistOf(session, rows), session.source)
const room = (session: Session, rows: Swap[]) => deckRoom(resolved(session, rows))

/* A Permanent takes no card's place, so a card picked to go out for it stays in
 * the deck; only a lower level of the same card is traded in. */
export function fitSwap(session: Session, s: Swap): Swap {
  const card = s.in ? session.source.card(s.in) : undefined
  return card?.permanent && s.out && !isUpgrade(session.source.card(s.out), card) ? { out: null, in: s.in } : s
}

/* Can this row's card go in with nothing taken out, after `rows`? */
const fitsAlone = (session: Session, rows: Swap[], s: Swap) =>
  !!s.in && !s.out && room(session, [...rows, s]) >= Math.min(0, room(session, rows))

/* The finished rows, in the order given: a card in for a card out, and a card in
 * alone while the deck has room for it. The others still need a card. */
export function finished(session: Session, swaps: Swap[]): Swap[] {
  const done = new Set(swaps.filter((s) => s.in && s.out))
  const alone = swaps.filter((s) => s.in && !s.out)
  const sizeless = (s: Swap) => !!session.source.card(s.in as string)?.permanent
  // Permanents first: one of them may be what makes the room for the others.
  for (const s of [...alone.filter(sizeless), ...alone.filter((x) => !sizeless(x))]) {
    if (fitsAlone(session, [...done], s)) done.add(s)
  }
  return swaps.filter((s) => done.has(s))
}

export function nextDecklist(session: Session, swaps: Swap[]): UpgradeDecklist {
  return decklistOf(session, finished(session, swaps))
}

/* XP these swaps cost together (not the sum of each alone: free swaps and
 * discounts are shared). */
export function xpSpent(session: Session, swaps: Swap[]): number {
  return spentOn(session, finished(session, swaps))
}

const spentOn = (session: Session, rows: Swap[]) => upgradeStats(resolved(session, []), resolved(session, rows)).xpSpent

/* What each row adds to the cost of those above it, so the rows add up to the
 * total whatever they share (Versatile's free cards, a Myriad set). */
export function rowCosts(session: Session, swaps: Swap[]): number[] {
  const upTo = swaps.map((_, i) => xpSpent(session, swaps.slice(0, i + 1)))
  return upTo.map((n, i) => n - (upTo[i - 1] ?? 0))
}

/* Rule errors the swaps add or make worse. Errors the campaign deck already has
 * (story cards, a deck built elsewhere) are not the upgrade's to fix. */
export function newErrors(session: Session, swaps: Swap[]): DeckValidationError[] {
  return errorsOf(session, finished(session, swaps))
}

function errorsOf(session: Session, rows: Swap[]): DeckValidationError[] {
  const before = validateDeck(resolved(session, []), session.source).errors
  return validateDeck(resolved(session, rows), session.source).errors.filter((e) => !before.some((b) => noWorse(e, b)))
}

function noWorse(e: DeckValidationError, before: DeckValidationError): boolean {
  if ((e.type === 'TOO_MANY_CARDS' || e.type === 'TOO_FEW_CARDS') && before.type === e.type) {
    const gap = (x: typeof e) => Math.abs(x.details.count - x.details.countRequired)
    return e.details.target === before.details.target && gap(e) <= gap(before)
  }
  if (e.type === 'INVALID_DECK_OPTION' && before.type === e.type) {
    const gap = (count: string) => {
      const [n, of] = (count.match(/\d+/g) ?? []).map(Number)
      return Math.abs(n - of)
    }
    return e.details.error === before.details.error && gap(e.details.count) <= gap(before.details.count)
  }
  if (e.type === 'INVALID_CARD_COUNT' && before.type === e.type) {
    return e.details.every((d) => before.details.some((b) => b.code === d.code && d.quantity - d.limit <= b.quantity - b.limit))
  }
  if (e.type === 'FORBIDDEN' && before.type === e.type) {
    return e.details.every((d) => before.details.some((b) => b.code === d.code))
  }
  return JSON.stringify(e) === JSON.stringify(before)
}

/* Why these finished rows cannot stand. A deck still short of cards can: another
 * row fills it (Versatile's five, the slot an upgrade into a Permanent leaves). */
export function blockedBy(session: Session, swaps: Swap[]): 'xp' | 'rules' | null {
  const rows = finished(session, swaps)
  const copies = (code: string) => session.prev.slots[code] ?? 0
  if (rows.some((s) => s.out && rows.filter((r) => r.out === s.out).length > copies(s.out))) return 'rules'
  if (spentOn(session, rows) > session.xp) return 'xp'
  return errorsOf(session, rows).some((e) => e.type !== 'TOO_FEW_CARDS') ? 'rules' : null
}

export type Blocked = 'current' | 'xp' | 'rules' | 'none-left' | 'locked' | 'unneeded' | null

/* `cost`: what the pick adds to the other rows' XP; null while the row would still need a card. */
export type InOption = { code: string; cost: number | null; upgrade: boolean; recommended: boolean; blocked: Blocked }

/* What row `i`'s "in" slot can become: recommended cards first, in the order given. */
export function inOptions(session: Session, swaps: Swap[], i: number, recommended: string[]): InOption[] {
  const row = swaps[i]
  const others = finished(session, swaps.filter((_, j) => j !== i))
  const pool = poolWith(session, others)
  const rec = recommended.filter((code) => pool.includes(code))
  const codes = [...rec, ...pool.filter((code) => !rec.includes(code))]
  const outCard = row.out ? session.source.card(row.out) : undefined
  const before = spentOn(session, others)
  return codes.map((code) => {
    const pick = fitSwap(session, { out: row.out, in: code })
    const card = session.source.card(code)
    const upgrade = isUpgrade(outCard, card)
    const stands = !!pick.out || fitsAlone(session, others, pick)
    const cost = stands ? spentOn(session, [...others, pick]) - before : null
    let blocked: Blocked = null
    if (row.in === code) blocked = 'current'
    else if (stands) blocked = blockedBy(session, [...others, pick])
    return { code, cost, upgrade, recommended: rec.includes(code), blocked }
  })
}

export type OutOption = { code: string; left: number; cost: number | null; blocked: Blocked }

/* What row `i`'s "out" slot can become: the campaign deck's cards. Cards with no
 * level (signatures, weaknesses, story cards) are locked. */
export function outOptions(session: Session, swaps: Swap[], i: number): OutOption[] {
  const row = swaps[i]
  const others = finished(session, swaps.filter((_, j) => j !== i))
  // A card picked to go out is spoken for, even before its row is finished.
  const taken = (code: string) => swaps.filter((s, j) => j !== i && s.out === code).length
  const before = spentOn(session, others)
  return Object.keys(session.prev.slots).map((code) => {
    const card = session.source.card(code)
    const left = session.prev.slots[code] - taken(code)
    const pick = { out: code, in: row.in }
    const cost = row.in ? spentOn(session, [...others, pick]) - before : null
    let blocked: Blocked = null
    if (!card || card.xp == null || card.subtype_code) blocked = 'locked'
    else if (row.out === code) blocked = 'current'
    else if (left <= 0) blocked = 'none-left'
    else if (!fitSwap(session, pick).out) blocked = 'unneeded'
    else if (row.in) blocked = blockedBy(session, [...others, pick])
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
      if (isUpgrade(from, to)) {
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
