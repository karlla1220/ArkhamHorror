import type { Game } from '@/arkham/types/Game'
import type { LogEntry, LogPart, LogRef } from '@/arkham/types/GameLog'
import type { Treachery } from '@/arkham/types/Treachery'

/** A row's i18n head: its key and its named parts. */
export const logHead = (e: LogEntry) =>
  e.body.find((p): p is Extract<LogPart, { tag: 'LogI18n' }> => p.tag === 'LogI18n') ?? null

export const logRef = (part: LogPart | undefined): LogRef | null => (part?.tag === 'LogRefPart' ? part.contents : null)

/* The id playback rings for what a part names. A card ref (ToLogRef Card: a card drawn,
 * an enemy spawned) carries its cardId and no entityId. A card in hand or an asset takes
 * its card's id (boardAnchor.ts), but a treachery's entity id is its own, so the places
 * that can show a drawn card also match by their cardId (isHighlighted(id, cardId)). */
export const logRefId = (part: LogPart | undefined): string | null => {
  const ref = logRef(part)
  return ref?.entityId ?? ref?.cardId ?? null
}

/** Every entity/card id a part names, unpacking LogList (e.g. log.enemyAttacks targets). */
export const logRefIds = (part: LogPart | undefined): string[] => {
  if (!part) return []
  if (part.tag === 'LogList') return part.contents.flatMap(logRefIds)
  const id = logRefId(part)
  return id ? [id] : []
}

// The cards a row names, by card id: a reveal or draw is placed after its row by these (lockQueue.ts).
export const logCardIds = (e: LogEntry): string[] =>
  Object.values(logHead(e)?.contents[1] ?? {})
    .flatMap((part) => (part.tag === 'LogList' ? part.contents : [part]))
    .flatMap((part) => logRef(part)?.cardId ?? [])

/* The one place a row is about, which the 재생 모달 sits beside (ActionAnnouncer): what it
 * is done to, then where it happens (a move's destination), then who; else the first place
 * the row names. Read by var name: the engine's vars carry no order to go by. */
const PRIMARY_VARS = ['target', 'location', 'enemy', 'investigator']
export const logPrimaryId = (vars: Record<string, LogPart>): string | null =>
  PRIMARY_VARS.flatMap((name) => logRefIds(vars[name]))[0] ??
  Object.values(vars).flatMap(logRefIds)[0] ??
  null

/** Whose it is: the investigator named, or the controller of the asset named. */
export function logOwner(game: Game, ref: LogRef | null): string | null {
  if (!ref?.entityId) return null
  if (ref.kind === 'RefInvestigator') return ref.entityId
  if (ref.kind === 'RefAsset') return game.assets?.[ref.entityId]?.controller ?? null
  if (ref.kind === 'RefEvent') return game.events?.[ref.entityId]?.controller ?? null
  return null
}

/** The card a row shows: the first face-up card it names, other than its investigator. */
export const logArt = (vars: Record<string, LogPart>): string | null =>
  Object.entries(vars)
    .filter(([name]) => name !== 'investigator')
    .map(([, part]) => logRef(part))
    .find((ref) => ref?.cardCode && !ref.faceDown)?.cardCode ?? null

/* The rows a seat reads. A row addressed to another seat is hidden, except a card drawn into
 * hand: the table may know a card was drawn, only not which, so that row reads as
 * log.drawsHiddenCard with the card (and its source) left out. With no seat (a spectator)
 * every draw reads that way. A Peril card hidden from the seat (`perils`, interpreter/peril.ts)
 * reads 위험 카드 in every row that names it, until it resolves. */
const HIDDEN_DRAWS = new Set(['log.drawsCard', 'log.drawsCardFrom'])
export function seatEntry(e: LogEntry, playerId: string | null | undefined, perils: readonly Treachery[] = []): LogEntry | null {
  if (e.audience.tag === 'Everyone' || e.audience.contents === playerId) return withoutPerils(e, perils)
  const head = logHead(e)
  if (!head || !HIDDEN_DRAWS.has(head.contents[0])) return null
  const { investigator } = head.contents[1]
  const vars: Record<string, LogPart> = investigator ? { investigator } : {}
  return { ...e, body: [{ tag: 'LogI18n', contents: ['log.drawsHiddenCard', vars] }], audience: { tag: 'Everyone' }, children: [] }
}
export const forSeat = (entries: readonly LogEntry[], playerId: string | null | undefined, perils: readonly Treachery[] = []) =>
  entries.flatMap((e) => seatEntry(e, playerId, perils) ?? [])

const PERIL_CARD: LogPart = { tag: 'LogI18n', contents: ['hud.peril.card', {}] }
// A row that names none of them stays the same object, so the log does not draw it again.
function withoutPerils(e: LogEntry, perils: readonly Treachery[]): LogEntry {
  if (perils.length === 0) return e
  const names = (ref: LogRef | null) => !!ref && perils.some((t) => ref.entityId === t.id || ref.cardId === t.cardId)
  let named = false
  const seen = JSON.parse(JSON.stringify(e), (key, value) => {
    const part = value?.tag === 'LogRefPart' && names(value.contents)
    // The row's own cause is a bare ref, not a part.
    if (!part && !(key === 'source' && names(value))) return value
    named = true
    return part ? PERIL_CARD : null
  }) as LogEntry
  return named ? seen : e
}

export const logRowSig = (e: LogEntry) => `${e.step}|${JSON.stringify(e.body)}`

/* What a new log brings, against the one seen before (seq -> logRowSig). The engine
 * numbers rows in order, and an undo cuts the log back and numbers what follows again
 * from there. So the rows still as they were are history (`kept` is the last of them),
 * and news is what lies past it; scrollback paged in sits below it. With none of them
 * left (an undo past the whole tail) there is no telling: nothing is news. */
export function logNews(before: ReadonlyMap<number, string>, entries: readonly LogEntry[]) {
  const sigs = new Map(entries.map((e) => [e.seq, logRowSig(e)] as const))
  let kept = -Infinity
  for (const [seq, sig] of sigs) if (seq > kept && before.get(seq) === sig) kept = seq
  const rewound = before.size > 0 && kept === -Infinity
  const fresh = rewound ? [] : [...new Map(entries.filter((e) => e.seq > kept).map((e) => [e.seq, e] as const)).values()]
  return { sigs, kept, rewound, fresh }
}
