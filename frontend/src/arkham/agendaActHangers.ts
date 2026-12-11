import type { Act } from '@/arkham/types/Act'
import type { Agenda } from '@/arkham/types/Agenda'
import type { Card } from '@/arkham/types/Card'
import { toCardContents } from '@/arkham/types/Card'
import type { Game } from '@/arkham/types/Game'
import type { ArkhamKey } from '@/arkham/types/Key'

/* What hangs off an agenda or act in the top bar, read from the same placements the old
 * Agenda.vue / Act.vue drew:
 *
 * - attached: on the card itself (an attached treachery, the act's keys, an investigator mini
 *   parked under the agenda by Blood on the Line);
 * - next: "next to the agenda/act" (NextToAgenda / NextToAct entities, cards next to the deck);
 * - under: cards under the card or its deck.
 *
 * Enemies attached to or next to it are not hung: they stand beside the banner as enemies
 * (`besideEnemies`). Deck-level piles (cards under / next to the agenda or act *deck*) belong to the
 * first agenda or act only, so a scenario with several decks does not show them twice. */

export type HangRelation = 'attached' | 'next' | 'under'

export type HangGroup =
  | { kind: 'treachery'; relation: HangRelation; key: string; cardCode: string; ids: string[] }
  | { kind: 'event'; relation: HangRelation; key: string; cardCode: string; ids: string[] }
  | { kind: 'story'; relation: HangRelation; key: string; cardCode: string; ids: string[] }
  | { kind: 'asset'; relation: HangRelation; key: string; cardCode: string; ids: string[] }
  | { kind: 'scarletKey'; relation: HangRelation; key: string; cardCode: null; ids: string[] }
  | { kind: 'key'; relation: HangRelation; key: string; cardCode: null; keys: ArkhamKey[] }
  | { kind: 'investigator'; relation: HangRelation; key: string; cardCode: string; ids: string[] }
  | { kind: 'cards'; relation: HangRelation; key: string; cardCode: string | null; cards: Card[]; hidden: boolean }

export interface Hangers {
  groups: HangGroup[]
  besideEnemies: string[]
}

export function hangCount(group: HangGroup): number {
  switch (group.kind) {
    case 'key': return group.keys.length
    case 'cards': return group.cards.length
    case 'treachery':
    case 'event':
    case 'story':
    case 'asset':
    case 'scarletKey':
    case 'investigator':
      return group.ids.length
    default: {
      const never: never = group
      return never
    }
  }
}

/* The ids a question may name for this group, to ring it when one is offered. */
export function hangEntityIds(group: HangGroup): string[] {
  switch (group.kind) {
    case 'key': return []
    case 'cards': return group.cards.map((c) => toCardContents(c).id)
    case 'treachery':
    case 'event':
    case 'story':
    case 'asset':
    case 'scarletKey':
    case 'investigator':
      return group.ids
    default: {
      const never: never = group
      return never
    }
  }
}

/* The flat lists Agenda.vue / Act.vue (the mobile drawer) draw, read from the same groups the
 * banner hangs, so both layouts show the same cards. */
export function hungIds(
  hangers: Hangers,
  kind: Exclude<HangGroup['kind'], 'key' | 'cards'>,
  relation: HangRelation,
): string[] {
  return hangers.groups.filter((g) => g.kind === kind && g.relation === relation).flatMap(hangEntityIds)
}

export function hungCards(hangers: Hangers, relation: HangRelation): { cards: Card[]; hidden: boolean } {
  const groups = hangers.groups.flatMap((g) => (g.kind === 'cards' && g.relation === relation ? [g] : []))
  return { cards: groups.flatMap((g) => g.cards), hidden: groups.some((g) => g.hidden) }
}

// Deck-level piles and next-to entities belong to the first agenda or act only.
export function isFirstOf(collection: Record<string, unknown> | undefined, id: string): boolean {
  return Object.keys(collection ?? {})[0] === id
}

// Consecutive entities with the same card share one strip, keeping their order.
function runs<T extends { id: string; cardCode: string }>(items: T[]): Array<{ cardCode: string; ids: string[] }> {
  const out: Array<{ cardCode: string; ids: string[] }> = []
  for (const item of items) {
    const last = out[out.length - 1]
    if (last && last.cardCode === item.cardCode) last.ids.push(item.id)
    else out.push({ cardCode: item.cardCode, ids: [item.id] })
  }
  return out
}

function cardCodeOf(card: Card): string {
  return toCardContents(card).cardCode
}

function deckCards(kind: 'cards', relation: HangRelation, key: string, cards: Card[], hidden = false): HangGroup[] {
  if (cards.length === 0) return []
  return [{ kind, relation, key, cardCode: cards[0] ? cardCodeOf(cards[0]) : null, cards, hidden }]
}

/* A scenario whose cards are "placed next to the agenda deck" publishes their placement order in
 * scenario meta, oldest first (the oldest is the one the next placement discards); anything placed
 * since that meta has not recorded comes after it. */
function nextToAgendaOrder(game: Game): string[] {
  const order = game.scenario?.meta?.nextToAgendaOrder
  return Array.isArray(order) ? order.filter((id): id is string => typeof id === 'string') : []
}

export function agendaHangers(game: Game, agenda: Agenda, first: boolean, debugActive: boolean): Hangers {
  const groups: HangGroup[] = []
  const treacheries = (agenda.treacheries ?? []).map((id) => game.treacheries[id]).filter(Boolean)
  for (const run of runs(treacheries)) groups.push({ kind: 'treachery', relation: 'attached', key: `att-${run.ids[0]}`, ...run })

  if (first) {
    const nextTo = Object.values(game.treacheries ?? {}).filter((t) => t.placement?.tag === 'NextToAgenda')
    const order = nextToAgendaOrder(game)
    const ordered = [
      ...order.map((id) => nextTo.find((t) => t.id === id)).filter((t): t is NonNullable<typeof t> => Boolean(t)),
      ...nextTo.filter((t) => !order.includes(t.id)),
    ]
    for (const run of runs(ordered)) groups.push({ kind: 'treachery', relation: 'next', key: `next-${run.ids[0]}`, ...run })
    for (const e of Object.values(game.events ?? {}).filter((e) => e.placement?.tag === 'NextToAgenda')) {
      groups.push({ kind: 'event', relation: 'next', key: `ev-${e.id}`, cardCode: e.cardCode, ids: [e.id] })
    }
    // Cthulhu deck action cards that stay in play (Fifth Eye, Hope Fades) live here.
    for (const s of Object.values(game.stories ?? {}).filter((s) => s.placement?.tag === 'NextToAgenda')) {
      groups.push({ kind: 'story', relation: 'next', key: `st-${s.id}`, cardCode: s.art, ids: [s.id] })
    }
    const scenario = game.scenario
    if (scenario) {
      groups.push(...deckCards('cards', 'next', 'deck-next', scenario.cardsNextToAgendaDeck))
      // Blood on the Altar keeps what is under the agenda hidden (debug may look).
      const hidden = scenario.id === 'c02195' && !debugActive
      groups.push(...deckCards('cards', 'under', 'deck-under', scenario.cardsUnderAgendaDeck, hidden))
    }
  }

  // Blood on the Line parks a defeated investigator's mini under the agenda until the act advances.
  const parked = Object.values(game.investigators ?? {}).filter(
    (i) => i.placement?.tag === 'AttachedToAgenda' && i.placement?.contents === agenda.id,
  )
  if (parked.length > 0) {
    groups.push({ kind: 'investigator', relation: 'under', key: 'inv', cardCode: parked[0].cardCode, ids: parked.map((i) => i.id) })
  }

  const besideEnemies = Object.values(game.enemies ?? {})
    .filter((e) => (e.placement?.tag === 'AttachedToAgenda' && e.placement?.contents === agenda.id) || (first && e.placement?.tag === 'NextToAgenda'))
    .map((e) => e.id)
  return { groups, besideEnemies }
}

export function actHangers(game: Game, act: Act, first: boolean): Hangers {
  const groups: HangGroup[] = []
  const treacheries = (act.treacheries ?? []).map((id) => game.treacheries[id]).filter(Boolean)
  for (const run of runs(treacheries)) groups.push({ kind: 'treachery', relation: 'attached', key: `att-${run.ids[0]}`, ...run })
  if ((act.keys?.length ?? 0) > 0) groups.push({ kind: 'key', relation: 'attached', key: 'keys', cardCode: null, keys: act.keys })

  if (first) {
    const nextTo = Object.values(game.treacheries ?? {}).filter((t) => t.placement?.tag === 'NextToAct')
    for (const run of runs(nextTo)) groups.push({ kind: 'treachery', relation: 'next', key: `next-${run.ids[0]}`, ...run })
    // Story assets placed "next to the act deck" (Starfall) and stories (In the Shadow of
    // Earth's Evidence) belong to no location and no play area: this is the only place they show.
    for (const a of Object.values(game.assets ?? {}).filter((a) => a.placement?.tag === 'NextToAct')) {
      groups.push({ kind: 'asset', relation: 'next', key: `as-${a.id}`, cardCode: a.cardCode, ids: [a.id] })
    }
    const stories = Object.values(game.stories ?? {}).filter((s) => s.placement?.tag === 'NextToAct')
    if (stories.length > 0) {
      groups.push({ kind: 'story', relation: 'next', key: 'stories', cardCode: stories[0].art, ids: stories.map((s) => s.id) })
    }
    const scarlet = Object.values(game.scarletKeys ?? {}).filter((k) => k.placement?.tag === 'NextToAct')
    if (scarlet.length > 0) groups.push({ kind: 'scarletKey', relation: 'next', key: 'scarlet', cardCode: null, ids: scarlet.map((k) => k.id) })
    const scenario = game.scenario
    if (scenario) groups.push(...deckCards('cards', 'next', 'deck-next', scenario.cardsNextToActDeck))
  }

  // Two piles end up under the act: the scenario's cards under the act deck (first act only)
  // and cards placed under the act card itself (e.g. The Apiary's rescued pilgrims).
  const under = [...(first ? game.scenario?.cardsUnderActDeck ?? [] : []), ...(act.cardsUnderneath ?? [])]
  groups.push(...deckCards('cards', 'under', 'under', under))

  const besideEnemies = first
    ? Object.values(game.enemies ?? {}).filter((e) => e.placement?.tag === 'NextToAct').map((e) => e.id)
    : []
  return { groups, besideEnemies }
}

/* Debug turns face-down cards (under the act) face up; otherwise they stay backs so the count is honest. */
export function revealFacedownCard(card: Card): Card {
  switch (card.tag) {
    case 'PlayerCard':
    case 'EncounterCard':
      return { ...card, contents: { ...card.contents, facedown: false } }
    case 'VengeanceCard': {
      const contents = card.contents
      return {
        ...card,
        contents: { ...contents, contents: { ...contents.contents, facedown: false } },
      }
    }
  }
}
