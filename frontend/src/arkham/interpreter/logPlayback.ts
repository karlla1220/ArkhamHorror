import type { LogEntry } from '@/arkham/types/GameLog'

/* Which engine log rows are played back as they arrive (see AGENTS.md: playback
 * explains why the next question was asked).
 *
 * - marker: the game moving on (a round, a turn, a phase). Played big, so the
 *   player knows the game moved on without them.
 * - scene: a turn in the story -- an act or agenda advancing, an enemy defeated, an
 *   investigator out of the scenario (the engine logs a defeated investigator as
 *   eliminated). Played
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
  'log.phase.mythos': 'marker',
  'log.phase.investigation': 'marker',
  'log.phase.enemy': 'marker',
  'log.phase.upkeep': 'marker',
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

/* Shown rows that are the scenario acting on an investigator: their places get the
 * threat ring (--threat, stronger than an attacking enemy's steady one) instead of the
 * hovered one. A defeat is one by key only when it is an investigator's: see logThreat. */
export const LOG_THREAT_KEYS: ReadonlySet<string> = new Set([
  'log.enemyAttacks',
  'log.enemySpawned',
  'log.enemySpawnedAt',
  'log.drawsEncounter',
  'log.drawsTreachery',
  'log.drawsPeril',
  'log.takesDamage',
  'log.takesDamageFrom',
  'log.takesHorror',
  'log.takesHorrorFrom',
  'log.takesDamageAndHorror',
  'log.takesDamageAndHorrorFrom',
])

/** Whether a played row is a threat: one of LOG_THREAT_KEYS, or an investigator defeated
 * (the engine writes every defeat with one key; what went down is the row's target). */
export function logThreat(entry: LogEntry): boolean {
  const head = entry.body.find((p) => p.tag === 'LogI18n')
  if (head?.tag !== 'LogI18n') return false
  const [key, vars] = head.contents
  if (LOG_THREAT_KEYS.has(key)) return true
  const target = vars.target
  return (key === 'log.defeated' || key === 'log.defeatedBy') && target?.tag === 'LogRefPart' && target.contents.kind === 'RefInvestigator'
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
