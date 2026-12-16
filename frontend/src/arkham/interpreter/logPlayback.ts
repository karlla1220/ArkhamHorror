import type { Game } from '@/arkham/types/Game'
import type { LogEntry, LogPart, LogRefKind } from '@/arkham/types/GameLog'
import { interpretSeatOf } from '@/arkham/interpreter/interpretGameChoices'
import type { InterpretedChoice } from '@/arkham/interpreter/types'
import type { Sfx } from '@/arkham/sfx'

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
  'log.drawsHiddenCard': 'shown',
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
  'log.drawsHiddenCard': 'ring',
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

/* What a played row sounds like (sfx.ts) as it plays: the one table to edit when a row
 * kind gets a sound of its own. null: silent -- a test's result (its screen already gave
 * the verdict), a round or turn (the turn sound is Game.vue's, for the seat whose turn it
 * is). Split by the row's target kind where the board effect is (a defeat: an enemy down
 * is a stamp, one of ours a loss). Hitting an enemy sounds as its FX (ATTACK_SOUNDS), so
 * a later fist or blade FX brings its own sound. Every played key has an entry;
 * tests/logPlayback.test.mjs fails when one is missing. */
type SoundByTarget = { readonly [kind in LogRefKind]?: Sfx | null } & { readonly other: Sfx | null }

const ATTACK_SOUNDS: Readonly<Record<AttackFx, Sfx>> = { gunshot: 'gunshot' }

export const LOG_SOUNDS: Readonly<Record<string, Sfx | null | SoundByTarget>> = {
  'log.round': null,
  'log.turn': null,
  'log.phase.mythos': 'phase',
  'log.phase.investigation': 'phase',
  'log.phase.enemy': 'phase',
  'log.phase.upkeep': 'phase',
  'log.skillTestPassed': null,
  'log.skillTestPassedAgainst': null,
  'log.skillTestPassedVs': null,
  'log.skillTestFailed': null,
  'log.skillTestFailedAgainst': null,
  'log.skillTestFailedVs': null,
  'log.movesTo': 'step',
  'log.isMovedTo': 'step',
  'log.enemyMovesTo': 'enemyStep',
  'log.locationRevealed': 'door',
  'log.discoveredCluesAt': 'pen', // a clue is written into the investigator's notes
  'log.placesClues': 'token',
  'log.placesCluesOnLocation': 'token',
  'log.removesClues': 'token',
  'log.spendsClues': 'token',
  'log.placesDoom': 'doom',
  'log.removesDoom': 'calm',
  'log.gainsResources': 'coins',
  'log.spendsResources': 'spend',
  'log.takesDamage': 'hit',
  'log.takesDamageFrom': 'hit',
  'log.takesHorror': 'horror',
  'log.takesHorrorFrom': 'horror',
  'log.takesDamageAndHorror': 'hit',
  'log.takesDamageAndHorrorFrom': 'hit',
  'log.healsDamage': 'heal',
  'log.healsHorror': 'calm',
  'log.enemySpawned': 'spawn',
  'log.enemySpawnedAt': 'spawn',
  'log.engages': 'engage',
  'log.disengages': 'evade',
  'log.enemyAttacks': 'swing',
  'log.retaliate': 'swing',
  'log.evades': 'evade',
  'log.defeated': { RefEnemy: 'stamp', other: 'loss' },
  'log.defeatedBy': { RefEnemy: 'stamp', other: 'loss' },
  'log.damageCancelled': 'cancel',
  'log.horrorCancelled': 'cancel',
  'log.attackCancelled': 'cancel',
  'log.attackCancelledBy': 'cancel',
  'log.revelationCancelled': 'cancel',
  'log.revelationCancelledBy': 'cancel',
  'log.attackOfOpportunityIgnored': 'cancel',
  'log.attackOfOpportunityIgnoredBy': 'cancel',
  'log.actAdvances': 'act',
  'log.agendaAdvances': 'agenda',
  'log.activatesAbility': 'ability',
  'log.triggersAbility': 'ability',
  'log.triggersForcedAbility': 'forced',
  'log.triggersHauntedAbility': 'haunted',
  'log.playsCard': 'cardPlay',
  'log.drawsCard': 'cardDraw',
  'log.drawsCardFrom': 'cardDraw',
  'log.drawsHiddenCard': 'cardDraw',
  'log.drawsEncounter': 'encounter',
  'log.drawsTreachery': 'treachery',
  'log.drawsPeril': 'treachery',
  'log.discarded': 'cardDiscard',
  'log.discardedBy': 'cardDiscard',
  'log.discardsCards': 'cardDiscard',
  'log.attachesTo': 'cardPlay',
  'log.takesControlOf': 'cardDraw',
  'log.removedFromGame': 'remove',
  'log.exiled': 'remove',
  'log.surge': 'encounter',
  'log.surgeFrom': 'encounter',
  'log.searchFound': 'clue',
  'log.returnsCardsFromDiscardToHand': 'cardDraw',
  'log.exposes': 'door',
  'log.exposesAt': 'door',
  'log.placesConcealed': 'cardPlay',
  'log.placesConcealedAt': 'cardPlay',
  'log.placedConcealed': 'cardPlay',
  'log.eliminated': 'loss',
  'log.resigns': 'resign',
  'log.agnesCollectsMemory': 'calm',
  'log.agnesStealsMemory': 'calm',
  'log.elspethCollectsMemory': 'calm',
}

/** What a played row sounds like (LOG_SOUNDS); null for none. */
export function logSound(entry: LogEntry): Sfx | null {
  const effect = logBoardEffect(entry)
  if (effect !== 'ring' && effect !== 'threat') return ATTACK_SOUNDS[effect]
  const head = entry.body.find((p) => p.tag === 'LogI18n')
  if (head?.tag !== 'LogI18n') return null
  const [key, vars] = head.contents
  const sound = LOG_SOUNDS[key] ?? null
  if (sound === null || typeof sound === 'string') return sound
  const target = vars.target?.tag === 'LogRefPart' ? vars.target.contents.kind : null
  return (target && sound[target]) ?? sound.other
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

/* Rows that only say back what this seat just clicked: "Roland plays .45 Automatic" after
 * Roland played it. Played in every other seat; in the clicking seat's own the row is left
 * out of the playback (it stays in the log), so it doesn't hold that seat's next question
 * to tell it what it already knows. What the click set off -- a card's effect, an attack of
 * opportunity, a draw, a test -- still plays there.
 *
 * One path for every key (echoRows): a row is an echo when
 *   1. its key has an entry here,
 *   2. it names this seat's investigator as the one who did it,
 *   3. it is not an effect inside a card's block (a card played by anyone: Emergency Cache's
 *      resources are what the card did; Shortcut moving Roland is Daisy's click),
 *   4. it comes before the game moves on (a turn, round or phase starting): what follows
 *      belongs to the next part of the game, not to the click,
 *   5. and its entry says yes.
 * An entry that is the investigator's own decision by the rules says yes outright. One
 * the engine writes the same whether clicked or not (a move, resources gained, an enemy engaging)
 * asks the choices the seat had on screen before the update; those are empty unless the
 * engine was waiting on this seat alone (ownEchoes), so a row of anyone else's answer is
 * never taken for its click. A new kind is one line here. */
export interface EchoContext {
  vars: Readonly<Record<string, LogPart>>
  choices: readonly InterpretedChoice[]
}
const names = (choice: InterpretedChoice, part: LogPart | undefined) => {
  const ref = part?.tag === 'LogRefPart' ? part.contents : null
  return !!ref && [ref.entityId, ref.cardId].some((id) => id !== null && choice.highlightIds.includes(id))
}
const own = () => true
const pressedEncounterDeck = ({ choices }: EchoContext) =>
  choices.some((c) => c.targetRef?.kind === 'scenario' && c.targetRef.id === 'EncounterDeck')
export const LOG_ECHOES: Readonly<Record<string, (ctx: EchoContext) => boolean>> = {
  // The investigator's own decision by the rules: forced abilities have a key of their own.
  'log.playsCard': own,
  'log.activatesAbility': own,
  'log.triggersAbility': own,
  // Written the same whether clicked or not: only a choice on screen tells. (A move the game
  // makes without forcing it reads "moves to" too.)
  'log.movesTo': ({ vars, choices }) => choices.some((c) => (c.actionCategory === 'move' || c.kind === 'target') && names(c, vars.location)),
  'log.gainsResources': ({ choices }) => choices.some((c) => c.actionCategory === 'resource'),
  'log.engages': ({ vars, choices }) => choices.some((c) => c.actionCategory === 'engage' && names(c, vars.enemy)),
  // Pressing the encounter deck (TargetPromptBar): its reveal follows at once and says the rest.
  // Every other seat still plays the row, the only place an enemy's reveal names who drew it.
  'log.drawsEncounter': pressedEncounterDeck,
  'log.drawsTreachery': pressedEncounterDeck,
}

const MOVES_ON = /^log\.(turn|round|phase\.)/
const cardEffect = (e: LogEntry) =>
  e.group?.role === 'GroupMember' && e.group.id.split('/').some((k) => k.startsWith('cardPlay:'))

/** The seqs of the rows among `fresh` that only repeat a click of the seat playing
 * `investigatorId`, given the choices it had on screen. */
export function echoRows(
  fresh: readonly LogEntry[],
  investigatorId: string,
  choices: readonly InterpretedChoice[],
): Set<number> {
  const echoes = new Set<number>()
  for (const e of fresh) {
    const key = headKey(e)
    if (key && MOVES_ON.test(key)) break
    const echo = key ? LOG_ECHOES[key] : undefined
    const vars = headVars(e)
    if (!echo || !vars || cardEffect(e)) continue
    const who = vars.investigator?.tag === 'LogRefPart' ? vars.investigator.contents.entityId : null
    if (who === investigatorId && echo({ vars, choices })) echoes.add(e.seq)
  }
  return echoes
}

/** echoRows for one seat, from the game as it stood before the rows arrived. */
export function ownEchoes(before: Game, playerId: string, fresh: readonly LogEntry[]): Set<number> {
  const seat = interpretSeatOf(before, playerId)
  if (!seat.investigatorId) return new Set()
  const asked = Object.keys(before.question ?? {}).filter((pid) => before.question[pid])
  const alone = asked.length === 1 && asked[0] === playerId
  return echoRows(fresh, seat.investigatorId, alone ? seat.allChoices : [])
}
