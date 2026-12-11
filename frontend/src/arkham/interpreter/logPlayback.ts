import type { Game } from '@/arkham/types/Game'
import type { LogEntry, LogPart, LogRefKind } from '@/arkham/types/GameLog'
import { interpretSeatOf } from '@/arkham/interpreter/interpretGameChoices'
import type { InterpretedChoice } from '@/arkham/interpreter/types'

/* Which engine log rows are played back as they arrive (see AGENTS.md: playback
 * explains why the next question was asked).
 *
 * - marker (재생 단계진행): a round or a turn starting. Played big, so the player
 *   knows the game moved on without them.
 * - scene (재생 장면): a phase starting, or a turn in the story -- an act or agenda
 *   advancing, an enemy defeated, an investigator out of the scenario (the engine
 *   logs a defeated investigator as eliminated). Played
 *   as a scene, big in the middle over a dimmed board, as a reveal is.
 * - shown: something happening on the board or someone doing something, whatever
 *   caused it.
 * - testScreen: a skill test being decided. The test screen shows these.
 * - hidden: structure, bookkeeping, campaign records, and "cannot" notices (left out
 *   until we know how many there are).
 *
 * Keyed by the engine's i18n keys (Arkham/Log/Narrator.hs and the few cards that
 * narrate themselves); tests/logPlayback.test.mjs fails when the engine grows a key
 * this table doesn't place. */
export type LogPlayKind = 'marker' | 'scene' | 'shown' | 'testScreen' | 'hidden'

export const LOG_PLAY_KINDS: Readonly<Record<string, LogPlayKind>> = {
  // The game moving on.
  'log.round': 'marker',
  'log.turn': 'marker',
  'log.phase.mythos': 'scene',
  'log.phase.investigation': 'scene',
  'log.phase.enemy': 'scene',
  'log.phase.upkeep': 'scene',
  'log.phase.campaign': 'hidden',
  'log.phase.resolution': 'hidden',
  'log.scenarioBegins': 'hidden',
  'log.resolution': 'hidden',
  'log.noResolution': 'hidden',

  // A skill test being decided (ST.1-6), on the test screen.
  'log.testOpens': 'testScreen',
  'log.testOpensAgainst': 'testScreen',
  'log.testOpensVs': 'testScreen',
  'log.commits': 'testScreen',
  'log.drawsChaosTokens': 'testScreen',
  'log.chaosTokenCancelled': 'testScreen',
  'log.chaosTokenCancelledBy': 'testScreen',
  'log.testBreakdown': 'testScreen',
  'log.testArithmetic': 'testScreen',
  'log.baseValue': 'testScreen',
  // Its result opens the results being applied (ST.7), which play on the board.
  'log.skillTestPassed': 'shown',
  'log.skillTestPassedAgainst': 'shown',
  'log.skillTestPassedVs': 'shown',
  'log.skillTestFailed': 'shown',
  'log.skillTestFailedAgainst': 'shown',
  'log.skillTestFailedVs': 'shown',

  // Moving.
  'log.movesTo': 'shown',
  'log.isMovedTo': 'shown',
  'log.enemyMovesTo': 'shown',
  'log.locationRevealed': 'shown',
  // Clues and doom.
  'log.discoveredCluesAt': 'shown',
  'log.placesClues': 'shown',
  'log.placesCluesOnLocation': 'shown',
  'log.removesClues': 'shown',
  'log.spendsClues': 'shown',
  'log.placesDoom': 'shown',
  'log.removesDoom': 'shown',
  // Resources.
  'log.gainsResources': 'shown',
  'log.spendsResources': 'shown',
  // Damage, horror, healing.
  'log.takesDamage': 'shown',
  'log.takesDamageFrom': 'shown',
  'log.takesHorror': 'shown',
  'log.takesHorrorFrom': 'shown',
  'log.takesDamageAndHorror': 'shown',
  'log.takesDamageAndHorrorFrom': 'shown',
  'log.healsDamage': 'shown',
  'log.healsHorror': 'shown',
  // Enemies.
  'log.enemySpawned': 'shown',
  'log.enemySpawnedAt': 'shown',
  'log.engages': 'shown',
  'log.disengages': 'shown',
  'log.enemyAttacks': 'shown',
  'log.retaliate': 'shown',
  'log.evades': 'shown',
  'log.defeated': 'scene',
  'log.defeatedBy': 'scene',
  // Something cancelled.
  'log.damageCancelled': 'shown',
  'log.horrorCancelled': 'shown',
  'log.attackCancelled': 'shown',
  'log.attackCancelledBy': 'shown',
  'log.revelationCancelled': 'shown',
  'log.revelationCancelledBy': 'shown',
  'log.attackOfOpportunityIgnored': 'shown',
  'log.attackOfOpportunityIgnoredBy': 'shown',
  // Acts and agendas.
  'log.actAdvances': 'scene',
  'log.agendaAdvances': 'scene',
  // Abilities.
  'log.activatesAbility': 'shown',
  'log.triggersAbility': 'shown',
  'log.triggersForcedAbility': 'shown',
  'log.triggersHauntedAbility': 'shown',
  // Cards.
  'log.playsCard': 'shown',
  'log.drawsCard': 'shown',
  'log.drawsCardFrom': 'shown',
  'log.drawsEncounter': 'shown',
  'log.drawsTreachery': 'shown',
  'log.drawsPeril': 'shown',
  'log.discarded': 'shown',
  'log.discardedBy': 'shown',
  'log.discardsCards': 'shown',
  'log.attachesTo': 'shown',
  'log.takesControlOf': 'shown',
  'log.removedFromGame': 'shown',
  'log.exiled': 'shown',
  'log.surge': 'shown',
  'log.surgeFrom': 'shown',
  'log.searchFound': 'shown',
  'log.returnsCardsFromDiscardToHand': 'shown',
  'log.shufflesCardsIntoDeck': 'hidden',
  'log.shufflesDiscardBackIn': 'hidden',
  // Concealed cards.
  'log.exposes': 'shown',
  'log.exposesAt': 'shown',
  'log.placesConcealed': 'shown',
  'log.placesConcealedAt': 'shown',
  'log.placedConcealed': 'shown',
  'log.mustPlaceConcealed': 'hidden',
  'log.mustPlaceMoreConcealed': 'hidden',
  'log.choosingSpawnLocation': 'hidden',
  // Investigators out, and memories taken.
  'log.eliminated': 'scene',
  'log.resigns': 'shown',
  'log.agnesCollectsMemory': 'shown',
  'log.agnesStealsMemory': 'shown',
  'log.elspethCollectsMemory': 'shown',

  // Costs folded into the line they paid for, and the campaign's records.
  'log.actionSurcharge': 'hidden',
  'log.resourceSurcharge': 'hidden',
  'log.resources': 'hidden',
  'log.recorded': 'hidden',
  'log.recordedCount': 'hidden',
  'log.crossedOut': 'hidden',
  'log.gainsXp': 'hidden',
  'log.sufferMentalTrauma': 'hidden',
  'log.sufferPhysicalTrauma': 'hidden',
  'log.sufferTraumaBoth': 'hidden',
  // "Cannot": left out until we know how many there are.
  'log.cannotActivateAbility': 'hidden',
  'log.cannotTriggerAbility': 'hidden',
  'log.cannotGainResources': 'hidden',
  'log.cannotGainResourcesBecause': 'hidden',
  'log.cannotShuffleCardsIntoDeck': 'hidden',
  'log.cannotShuffleCardsIntoEmptyDeck': 'hidden',
  'log.cannotShuffleCardsIntoEncounterDeck': 'hidden',
  'log.cannotDreamAnotherCard': 'hidden',
  'log.cannotFlipDreamingCardFaceup': 'hidden',
  'log.noCardInHandWithDreaming': 'hidden',
}

/* What each played row does on the board while it plays (재생): the one table to edit
 * when a row kind gets an effect of its own (doom placed, a clue moved, damage...), with
 * its one case in useBoardHighlight's setPlaying.
 *
 * - ring: the places the row names get the hovered ring.
 * - threat: the scenario acting on an investigator, or the clock running down (doom, the
 *   agenda advancing): the threat ring, louder than an attacking enemy's steady one. A
 *   scene with it takes the threat tone too.
 * - gunshot: an enemy shot on its own card (PlaybackFx), one hole per damage dealt
 *   (logDamageAmount). Picked by attackFx.
 *
 * Where the effect depends on what the row is about, the entry is keyed by the row's
 * target kind (`other` for the rest): the engine writes every defeat with one key, and an
 * enemy going down is the point while one of ours going down is a loss (the scene's stamp
 * follows the same split). Damage goes one step further: its entry names a resolver
 * (attackFx, hitFx) that picks the FX from the row. Every played key has an entry;
 * tests/logPlayback.test.mjs fails when one is missing. Removing doom is good news, so it
 * stays a ring. */
export type LogBoardEffect = 'ring' | 'threat' | AttackFx
/** What hitting an enemy plays on its card (PlaybackFx's kinds). */
export type AttackFx = 'gunshot'
type Resolve = LogBoardEffect | ((vars: Readonly<Record<string, LogPart>>) => LogBoardEffect)
type ByTarget = { readonly [kind in LogRefKind]?: Resolve } & { readonly other: Resolve }

/* What hitting an enemy plays, by what hit it: the row's source card ("takes 2 damage
 * from .45 Automatic"). The one place a later rule picks a fist, a spell or a blade (a
 * card code here, a kind in PlaybackFx, a case in setPlaying); until one is decided every
 * hit is a gunshot. A trait rule would need the card db, which this module doesn't read. */
export const ATTACK_FX_BY_SOURCE: Readonly<Record<string, AttackFx>> = {
  // 'c01016': 'gunshot', // .45 Automatic -- the shape of an entry, not a decision
}

export function attackFx(vars: Readonly<Record<string, LogPart>>): AttackFx {
  const source = vars.source?.tag === 'LogRefPart' ? vars.source.contents.cardCode : null
  return (source && ATTACK_FX_BY_SOURCE[source]) || 'gunshot'
}

/* What one of ours (an investigator, an asset) being hit plays: the threat ring for now.
 * An "investigator hit" FX is a new kind returned from here. */
export const hitFx = (): LogBoardEffect => 'threat'

export const LOG_BOARD_EFFECTS: Readonly<Record<string, LogBoardEffect | ByTarget>> = {
  'log.round': 'ring',
  'log.turn': 'ring',
  'log.phase.mythos': 'ring',
  'log.phase.investigation': 'ring',
  'log.phase.enemy': 'ring',
  'log.phase.upkeep': 'ring',
  'log.skillTestPassed': 'ring',
  'log.skillTestPassedAgainst': 'ring',
  'log.skillTestPassedVs': 'ring',
  'log.skillTestFailed': 'ring',
  'log.skillTestFailedAgainst': 'ring',
  'log.skillTestFailedVs': 'ring',
  'log.movesTo': 'ring',
  'log.isMovedTo': 'ring',
  'log.enemyMovesTo': 'ring',
  'log.locationRevealed': 'ring',
  'log.discoveredCluesAt': 'ring',
  'log.placesClues': 'ring',
  'log.placesCluesOnLocation': 'ring',
  'log.removesClues': 'ring',
  'log.spendsClues': 'ring',
  'log.placesDoom': 'threat',
  'log.removesDoom': 'ring',
  'log.gainsResources': 'ring',
  'log.spendsResources': 'ring',
  'log.takesDamage': { RefEnemy: attackFx, other: hitFx },
  'log.takesDamageFrom': { RefEnemy: attackFx, other: hitFx },
  'log.takesHorror': 'threat',
  'log.takesHorrorFrom': 'threat',
  'log.takesDamageAndHorror': { RefEnemy: attackFx, other: hitFx },
  'log.takesDamageAndHorrorFrom': { RefEnemy: attackFx, other: hitFx },
  'log.healsDamage': 'ring',
  'log.healsHorror': 'ring',
  'log.enemySpawned': 'threat',
  'log.enemySpawnedAt': 'threat',
  'log.engages': 'ring',
  'log.disengages': 'ring',
  'log.enemyAttacks': 'threat',
  'log.retaliate': 'ring',
  'log.evades': 'ring',
  'log.defeated': { RefEnemy: 'ring', other: 'threat' },
  'log.defeatedBy': { RefEnemy: 'ring', other: 'threat' },
  'log.damageCancelled': 'ring',
  'log.horrorCancelled': 'ring',
  'log.attackCancelled': 'ring',
  'log.attackCancelledBy': 'ring',
  'log.revelationCancelled': 'ring',
  'log.revelationCancelledBy': 'ring',
  'log.attackOfOpportunityIgnored': 'ring',
  'log.attackOfOpportunityIgnoredBy': 'ring',
  'log.actAdvances': 'ring',
  'log.agendaAdvances': 'threat',
  'log.activatesAbility': 'ring',
  'log.triggersAbility': 'ring',
  'log.triggersForcedAbility': 'ring',
  'log.triggersHauntedAbility': 'ring',
  'log.playsCard': 'ring',
  'log.drawsCard': 'ring',
  'log.drawsCardFrom': 'ring',
  'log.drawsEncounter': 'threat',
  'log.drawsTreachery': 'threat',
  'log.drawsPeril': 'threat',
  'log.discarded': 'ring',
  'log.discardedBy': 'ring',
  'log.discardsCards': 'ring',
  'log.attachesTo': 'ring',
  'log.takesControlOf': 'ring',
  'log.removedFromGame': 'ring',
  'log.exiled': 'ring',
  'log.surge': 'ring',
  'log.surgeFrom': 'ring',
  'log.searchFound': 'ring',
  'log.returnsCardsFromDiscardToHand': 'ring',
  'log.exposes': 'ring',
  'log.exposesAt': 'ring',
  'log.placesConcealed': 'ring',
  'log.placesConcealedAt': 'ring',
  'log.placedConcealed': 'ring',
  'log.eliminated': 'ring',
  'log.resigns': 'ring',
  'log.agnesCollectsMemory': 'ring',
  'log.agnesStealsMemory': 'ring',
  'log.elspethCollectsMemory': 'ring',
}

/** What a played row does on the board (LOG_BOARD_EFFECTS); a row with no entry rings. */
export function logBoardEffect(entry: LogEntry): LogBoardEffect {
  const head = entry.body.find((p) => p.tag === 'LogI18n')
  if (head?.tag !== 'LogI18n') return 'ring'
  const [key, vars] = head.contents
  const effect = LOG_BOARD_EFFECTS[key] ?? 'ring'
  if (typeof effect === 'string') return effect
  const target = vars.target?.tag === 'LogRefPart' ? vars.target.contents.kind : null
  const resolve = (target && effect[target]) || effect.other
  return typeof resolve === 'function' ? resolve(vars) : resolve
}

/* The var a damage row keeps its damage in (Narrator.hs renderAssignedDamage): `count`
 * when it is damage only, `damage` beside `horror` when it is both. */
const DAMAGE_AMOUNT_VARS: Readonly<Record<string, string>> = {
  'log.takesDamage': 'count',
  'log.takesDamageFrom': 'count',
  'log.takesDamageAndHorror': 'damage',
  'log.takesDamageAndHorrorFrom': 'damage',
}

/** The damage a played row deals, 0 for a row that deals none. */
export function logDamageAmount(entry: LogEntry): number {
  const head = entry.body.find((p) => p.tag === 'LogI18n')
  if (head?.tag !== 'LogI18n') return 0
  const [key, vars] = head.contents
  const part = DAMAGE_AMOUNT_VARS[key] ? vars[DAMAGE_AMOUNT_VARS[key]] : undefined
  return part?.tag === 'LogNumber' ? part.contents : 0
}

/* The shot that killed an enemy, played on its defeat scene before the stamp: by the time
 * the damage row plays the enemy has left the board. It is the nearest damage row before
 * the defeat that hit the same enemy (entity or card id), among `rows` -- the rows that
 * arrived with the defeat, so an earlier hit it survived is never taken for the kill. FX
 * by the same resolver as on the board (attackFx). Defeated without damage (an effect):
 * null, and the scene shows only its stamp. */
export function killingShot(defeat: LogEntry, rows: readonly LogEntry[]): { fx: AttackFx; amount: number } | null {
  const enemy = headVars(defeat)?.target
  if (enemy?.tag !== 'LogRefPart' || enemy.contents.kind !== 'RefEnemy') return null
  const { entityId, cardId } = enemy.contents
  const same = (part: LogPart | undefined) =>
    part?.tag === 'LogRefPart' &&
    ((entityId !== null && part.contents.entityId === entityId) || (cardId !== null && part.contents.cardId === cardId))
  const hit = rows
    .filter((e) => e.seq < defeat.seq && logDamageAmount(e) > 0 && same(headVars(e)?.target))
    .reduce<LogEntry | null>((last, e) => (last && last.seq > e.seq ? last : e), null)
  return hit ? { fx: attackFx(headVars(hit)!), amount: logDamageAmount(hit) } : null
}

const headVars = (e: LogEntry) => {
  const head = e.body.find((p) => p.tag === 'LogI18n')
  return head?.tag === 'LogI18n' ? head.contents[1] : null
}

/* Parts of another row (`log.action.investigate` inside a test's line) and the
 * debug pane's own lines. */
const PART_PREFIXES = ['log.action.', 'log.concealed.', 'log.debug.']

export function logPlayKind(key: string): LogPlayKind {
  return LOG_PLAY_KINDS[key] ?? 'hidden'
}

export const isLogPartKey = (key: string) => PART_PREFIXES.some((p) => key.startsWith(p))

const headKey = (e: LogEntry) => {
  const head = e.body.find((p) => p.tag === 'LogI18n')
  return head?.tag === 'LogI18n' ? head.contents[0] : null
}

// The innermost skill test a row was written in, from its block path.
const testOf = (e: LogEntry) =>
  e.group?.id.split('/').filter((k) => k.startsWith('skillTest:')).at(-1) ?? null

/* A row written while its skill test was still being decided: before the test's result
 * row (the block's summary), which the engine writes as the results start applying.
 * Those rows belong to the test screen; the result row and what follows it play on the
 * board. `log` is every row held, so the result row is found wherever it sits. */
export function inTestDecision(entry: LogEntry, log: readonly LogEntry[]): boolean {
  if (!testOf(entry)) return false
  const result = testResultOf(entry, log)
  return !result || entry.seq < result.seq
}

/* The result row of the skill test a row was written in, if the log holds it: the
 * cause of what the test's results set off ("1 clue discovered" after an investigation
 * passed). Null outside a test, or before its result. */
export function testResultOf(entry: LogEntry, log: readonly LogEntry[]): LogEntry | null {
  const test = testOf(entry)
  if (!test) return null
  return log.find((e) => e.group?.role === 'GroupSummary' && testOf(e) === test) ?? null
}

/** Whether a new row is played back, and how. */
export function logPlayback(entry: LogEntry, log: readonly LogEntry[]): 'marker' | 'scene' | 'shown' | null {
  const key = headKey(entry)
  if (!key) return null
  const kind = logPlayKind(key)
  if (kind === 'testScreen' || kind === 'hidden') return null
  return inTestDecision(entry, log) ? null : kind
}

/* Rows that only say back what the seat that wrote them just clicked: "Roland gains 1
 * resource" after Roland took the resource action. Played in every other seat; in the
 * clicking seat's own the row is left out of the playback (it stays in the log), so it
 * doesn't hold that seat's next question to tell it what it already knows. What the
 * click set off -- a card's effect, an attack of opportunity, a draw, a test -- still
 * plays there.
 *
 * Which click a row repeats is read from the seat's choices on screen before the update
 * (InterpretedChoice), never from the click itself: each entry says which of those
 * choices the row is the echo of, by the place, card or ability the row names. */
type EchoOf = (vars: Readonly<Record<string, LogPart>>, choice: InterpretedChoice) => boolean
const names = (choice: InterpretedChoice, part: LogPart | undefined) => {
  const ref = part?.tag === 'LogRefPart' ? part.contents : null
  return !!ref && [ref.entityId, ref.cardId].some((id) => id !== null && choice.highlightIds.includes(id))
}
export const LOG_ECHOES: Readonly<Record<string, EchoOf>> = {
  'log.gainsResources': (_, c) => c.actionCategory === 'resource',
  // A destination picked from the action dock, or from a card's own "choose a location".
  'log.movesTo': (v, c) => (c.actionCategory === 'move' || c.kind === 'target') && names(c, v.location),
  'log.engages': (v, c) => c.actionCategory === 'engage' && names(c, v.enemy),
  'log.playsCard': (v, c) => (c.actionCategory === 'playCard' || c.triggerKind === 'fast') && names(c, v.card),
  'log.activatesAbility': (v, c) => c.ability !== null && names(c, v.source),
  // Forced abilities are logged under their own key: nobody clicked them.
  'log.triggersAbility': (v, c) => c.ability !== null && names(c, v.source),
  'log.resigns': (_, c) => c.actionCategory === 'resign',
}

/** The one row among `fresh` that repeats one of `choices`, made by `investigatorId`: the
 * first in log order, since one click says back at most one row. */
export function echoedRow(
  fresh: readonly LogEntry[],
  choices: readonly InterpretedChoice[],
  investigatorId: string,
): number | null {
  for (const e of fresh) {
    const key = headKey(e)
    const echo = key ? LOG_ECHOES[key] : undefined
    const vars = headVars(e)
    if (!echo || !vars) continue
    const who = vars.investigator?.tag === 'LogRefPart' ? vars.investigator.contents.entityId : null
    if (who === investigatorId && choices.some((c) => echo(vars, c))) return e.seq
  }
  return null
}

/** The row in `fresh` that repeats this seat's own click, given the game as it stood
 * before the rows arrived. Only when the engine was waiting on this seat alone: then the
 * rows are its answer's. With others asked too (or its question held back behind a
 * reveal, so nothing could be clicked) there is no telling whose answer they are, and
 * every row plays. */
export function ownEcho(before: Game, playerId: string, fresh: readonly LogEntry[]): number | null {
  const asked = Object.keys(before.question ?? {}).filter((pid) => before.question[pid])
  if (asked.length !== 1 || asked[0] !== playerId) return null
  const seat = interpretSeatOf(before, playerId)
  return seat.investigatorId ? echoedRow(fresh, seat.allChoices, seat.investigatorId) : null
}
