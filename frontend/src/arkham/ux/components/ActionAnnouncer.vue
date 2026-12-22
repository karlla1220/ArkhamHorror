<script lang="ts" setup>
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { artCrop, cardImage, portraitImage, portraitThumb, sealArtCrop, thumbOf } from '@/arkham/cardImages'
import { localizedInvestigatorName } from '@/arkham/investigatorName'
import { lookupCardName } from '@/arkham/interpreter/choiceDisplay'
import { hiddenPerils } from '@/arkham/interpreter/peril'
import { renderLogPart } from '@/arkham/logTranscript'
import { logArt, logCardIds, logHead, logNews, logOwner, logPrimaryId, logRef, logRefIds, seatEntry } from '@/arkham/logNews'
import {
  ATTACK_SOUNDS,
  defeatSubject,
  damageVolley,
  defeatedByDamage,
  echoSound,
  enemyDefeatCause,
  firstAssignments,
  investigatorDefeatCause,
  isAttackFx,
  isHitFx,
  killingShot,
  logBoardEffect,
  logDamageAmount,
  logHorrorAmount,
  logPlayback,
  logSound,
  ownEchoes,
  testResultOf,
  type AttackFx,
  type DefeatSubject,
  type FirstAssignment,
  type InvestigatorDefeatCause,
  type LogBoardEffect,
} from '@/arkham/interpreter/logPlayback'
import { playHit, playSfx, preloadSfx, type Sfx } from '@/arkham/sfx'
import AttackFaceoffStage from '@/arkham/ux/components/AttackFaceoffStage.vue'
import EnemyDefeatArt from '@/arkham/ux/components/EnemyDefeatArt.vue'
import OurDefeatStage from '@/arkham/ux/components/OurDefeatStage.vue'
import PlaybackFx from '@/arkham/ux/components/PlaybackFx.vue'
import { mapCameraSettled, mapEntityElement, revealMapElements, revealPlaybackAnchor } from '@/arkham/boardAnchor'
import type { Game } from '@/arkham/types/Game'
import type { LogEntry, LogPart, LogRef } from '@/arkham/types/GameLog'
import { openDrawTokens } from '@/arkham/interpreter/chaosTokenReveal'
import { bagFaces } from '@/arkham/skillTestPlayback'
import TokenReelRow from '@/arkham/ux/components/fx/TokenReelRow.vue'
import { chaosTokenImage, type TokenFace } from '@/arkham/types/ChaosToken'
import LogPartView from '@/arkham/ux/components/LogPart.vue'
import { useDbCardStore } from '@/stores/dbCards'
import {
  computeAttackCamera,
  untransformRect,
  useAttackCutin,
  type AttackCutinState,
  type AttackCutinTarget,
} from '@/arkham/composables/useAttackCutin'
import { useLogPlayback } from '@/arkham/composables/useLogPlayback'
import { type HeldHit, useBoardHighlight } from '@/arkham/composables/useBoardHighlight'
import { useLockQueue } from '@/arkham/lockQueue'
import { explosionOf, preloadExplosion } from '@/arkham/ux/components/fx/explosion'
import { BLAST_LEAD_MS, attackSoundTimesMs, type EnemyDefeatTiming, enemyDefeatTiming, shotTimesMs, spellHoldExtraMs, strikeSpanMs, strikesFor } from '@/arkham/ux/components/fx/fxTiming'
import { exitSpray, gunHole, shotLine } from '@/arkham/ux/components/fx/gunShots'

/* New log rows, played big in the middle of the board, one row at a time in log
 * order: what just happened and why the next question is being asked (AGENTS.md).
 * Which rows play is logPlayback's call, whoever did them -- this seat included, but for
 * the rows that only say back what this seat just clicked (ownEchoes, LOG_ECHOES).
 *
 * While rows wait to be played this holds uiLock, the same lock a reveal holds: the
 * board moves on underneath, the question waits (Game.vue queues the update and
 * restores it on release). Taken the moment the rows arrive, before the update is
 * applied, so the question never flashes first. If something else holds the lock (a
 * reveal), or arrived first and waits for it, the rows wait their turn in Game.vue's
 * lock queue, which hands the lock over when it comes (lockQueue.ts). A skill test's
 * intro waits for the lock too, so it plays after the rows that started the test.
 * Only pacing is timed here; nothing is decided by it.
 *
 * The places the row names are ringed by the board itself (useBoardHighlight's
 * setPlaying, with the row's effect from LOG_BOARD_EFFECTS), so a ring follows its card
 * however the board moves while the row plays. A place not on screen shows nothing.
 * The 재생 모달 sits beside the one place the row is about (logPrimaryId), by CSS anchor
 * positioning alone, so it follows a zoom or a scroll as the ring does; with no such
 * place drawn, or no anchor support, it sits in the middle (see the style below). */
const props = defineProps<{ game: Game; playerId: string }>()

const { t } = useI18n()
const dbCards = useDbCardStore()
const gameLog = inject<Ref<readonly LogEntry[]>>('gameLog', ref([]))
const uiLock = inject<Ref<boolean>>('uiLock', ref(false))
const spectate = inject<Ref<boolean>>('spectate', ref(false))
const solo = inject<Ref<boolean>>('solo', ref(false))
const playback = useLogPlayback()
const highlight = useBoardHighlight()
const attackCutin = useAttackCutin()
const lockQueue = useLockQueue()
/* 할당 전 재생: a damage assignment asked for the first time plays its hit (kinds only, no
 * tokens) on the asked investigator before its question shows, on every seat -- each seat holds
 * every seat's question. An enemy's attack plays it as the cut-in's lunge and hit, on from the
 * wind-up its attack's row played (a window between, which may cancel the attack, comes after
 * the wind-up and before the lunge). Other damage is the hit alone. Read off the arriving update (the own seat's
 * question is hidden from props.game while playback holds it); the log watch plays them after
 * the update's rows. */
const beforeApply = inject<Set<(next: Game) => void>>('beforeApply', new Set())
let lastQuestions: Readonly<Record<string, unknown>> | null = props.game.question
let firstAsks: FirstAssignment[] = []
/* A "reveal N, choose M" outside a test: its tokens come by the reel before the seat is asked to
 * choose, on every seat, read off the bag's open draw (the log names the kept ones only after the
 * choice). A hidden Peril's question stays hidden, its tokens too. */
const openDraw = (g: Game) =>
  g.skillTest || hiddenPerils(g, props.playerId, solo.value).length > 0 ? [] : openDrawTokens(g.scenario?.chaosBag.choice)
let lastDraw = new Set(openDraw(props.game).map((tk) => tk.id))
let drawnRow: Row | null = null
function openDrawRow(next: Game): Row | null {
  const faces = openDraw(next).filter((tk) => !lastDraw.has(tk.id)).map((tk) => tk.face)
  if (faces.length === 0) return null
  const asked = Object.keys(next.question)
  const inv = asked.length === 1 ? Object.values(next.investigators).find((i) => i.playerId === asked[0]) : undefined
  const seq = (next.log.at(-1)?.contents as { seq?: number } | undefined)?.seq ?? lastSeq()
  return {
    a: {
      ...bareAnnouncement('openDraw', seq + 0.5),
      actor: inv ? localizedInvestigatorName(inv.name.title) : null,
      portrait: inv ? portraitThumb(inv.cardCode, '', 54) : null,
      verb: t('hud.announce.verb.drawsChaosTokens'),
      faces, reel: true, scene: true, ids: inv ? [inv.id] : [],
    },
    header: false,
    seq: seq + 0.5,
  }
}
// The update its rows arrive with: who it leaves off the map (props.game is still the one before).
let arriving: Game | null = null
/* A place blown up (UIModifier Explosion, drawn on it by Location): it goes off as its update
 * arrives, on the lit board, and the rows the update brings start once it has burnt. */
let blastUntil = 0
function onBlast(next: Game) {
  const places = Object.values(next.locations).filter((l) => {
    const blast = explosionOf(l)
    return blast && blast !== explosionOf(props.game.locations[l.id])
  })
  if (places.length === 0) return
  playSfx('explosion')
  if (reducedMotion()) return
  blastUntil = performance.now() + BLAST_LEAD_MS
  void revealMapElements(places.map((l) => mapEntityElement(l.id)).filter((el) => el !== null))
}
function onArrive(next: Game) {
  arriving = next
  onBlast(next)
  // An undo back to the assignment's start asks nothing new.
  const undone = next.scenarioSteps < props.game.scenarioSteps
  const asks = undone ? [] : firstAssignments(next, lastQuestions)
  const drawn = undone ? null : openDrawRow(next)
  const rows = bringsRows(next)
  // Behind another screen's lock (a reveal) with no rows of its own: Game.vue queues this
  // update and replays it once the lock frees, so its asks are left to that replay.
  if ((asks.length > 0 || drawn) && !rows && uiLock.value && !holding) return
  firstAsks = asks
  drawnRow = drawn
  lastQuestions = next.question
  lastDraw = new Set(openDraw(next).map((tk) => tk.id))
  if ((firstAsks.length === 0 && !drawn) || rows) return
  // No new rows, so the log watch won't run: play them here, taking the lock now so the
  // question waits for them (Game.vue reads uiLock right after the log).
  firstAsks = []
  drawnRow = null
  play([...(drawn ? [drawn] : []), ...asks.map((ask) => askRow(ask, lastSeq() + 0.5))])
  markUnrevealed()
}
beforeApply.add(onArrive)
const lastSeq = () => gameLog.value[gameLog.value.length - 1]?.seq ?? 0
// Whether the update's log tail ends past the one shown (Game.vue's updateGameLog skips the same tail).
function bringsRows(next: Game): boolean {
  const last = next.log[next.log.length - 1]
  const shown = gameLog.value[gameLog.value.length - 1]
  if (last?.tag !== 'LogRowStructured') return false
  return !shown || shown.seq !== last.contents.seq || shown.step !== last.contents.step
}
const ASSIGN_KEY = 'assign'
const HIT_MS = 1100
// When a cut-in's lunge lands (or a gun fires): AttackCutinRibbon's keyframes.
const ATTACK_CONTACT_MS = 330
// The same from the wind-up an attack's row left held (attack-cutin-strike).
const STRIKE_CONTACT_MS = 90
// How long an attack's row holds its wind-up.
const ATTACK_READY_MS = 700
// The attacker whose wind-up the camera still holds, for its assignment's strike to go on from.
let readyFor: string | null = null
// What is played off the state, with no log row of its own.
function bareAnnouncement(key: string, seq: number): Announcement {
  return {
    key, marker: false, seq, groupId: null, actor: null, portrait: null, verb: '', sentence: '',
    parts: null, cause: null, image: null, faces: [], reel: false, ids: [], primary: null,
    effect: 'ring', amount: 0, horror: 0, hitArtFx: false,
    sound: null, scene: false, phase: null, defeat: null, defeatSubject: null,
    defeatedInvestigatorId: null, traumaRows: [], kill: null, enemyDefeatCause: null, outId: null,
    cutin: null, cutinDefeatSound: null, consumedDefeatSeq: null,
  }
}
function assignAnnouncement(ask: FirstAssignment, seq: number): Announcement {
  return {
    ...bareAnnouncement(ASSIGN_KEY, seq), ids: [ask.investigatorId], primary: ask.investigatorId,
    effect: ask.fx, amount: ask.damage, horror: ask.horror, tokens: false,
    sound: ask.damage === 0 ? 'horror' : ask.fx === 'blast' ? 'explosion' : 'claw',
  }
}
function askRow(ask: FirstAssignment, seq: number): Row {
  const a = assignAnnouncement(ask, seq)
  const inv = props.game.investigators[ask.investigatorId]
  const target = buildTargetChip({ kind: 'RefInvestigator', name: '', cardCode: inv?.cardCode ?? null, cardId: null, entityId: ask.investigatorId, faceDown: false })
  const cutin = ask.attackerId ? enemyAttackCutin(seq, ask.attackerId, null, [target], ask) : null
  return { a: { ...a, cutin }, header: false, seq }
}

const NORMAL_MS = 1300
const FAST_MS = 500
// A scene is a turn in the story: never hurried by a backlog.
const SCENE_MS = 1800
// Weight hierarchy for our own losses (OurDefeatStage): ally/asset burn-out stays crisp,
// while investigator defeat holds the stage as the heaviest moment in a scenario.
const ASSET_DEFEAT_MS = 1550
const INVESTIGATOR_DEFEAT_MS = 2500
const FAST_AT = 3
// The landed tokens and their line, before what they set off.
const REEL_HOLD_MS = 1000
const FADE_MS = 220

// The draw keys read as one verb. The drawer's row names the card and shows its art; another
// seat's reads log.drawsHiddenCard (seatEntry).
const DRAW_KEYS = new Set(['log.drawsCard', 'log.drawsCardFrom', 'log.drawsHiddenCard'])
const DAMAGE_KEYS = new Set([
  'log.takesDamage',
  'log.takesDamageFrom',
  'log.takesHorror',
  'log.takesHorrorFrom',
  'log.takesDamageAndHorror',
  'log.takesDamageAndHorrorFrom',
])

interface Announcement {
  key: string
  marker: boolean
  // The log row it tells; an undo that takes it back takes it off the queue.
  seq: number
  groupId: string | null
  actor: string | null
  portrait: string | null
  verb: string
  sentence: string
  // The row's own parts, drawn by LogPart as the log panel draws them (icons, tokens).
  parts: LogPart[] | null
  // What set it off, when its block says: the skill test whose results it is.
  cause: string | null
  image: string | null
  // The chaos tokens it reveals, in the card's place.
  faces: TokenFace[]
  // They come by the slot reel, big in the middle (TokenReelRow). Not the ones kept of an open
  // draw: its reel has shown them already.
  reel: boolean
  // The entities the row names, ringed on the board while it plays.
  ids: string[]
  // The one the 재생 모달 sits beside (logPrimaryId).
  primary: string | null
  // What it does on the board (LOG_BOARD_EFFECTS); a scene with a threat takes its tone.
  effect: LogBoardEffect
  // The damage / horror a hit or attack deals (for PlaybackFx).
  amount: number
  horror: number
  // false: the kinds only (할당 전 재생); the tokens come as the assignment resolves.
  tokens?: boolean
  // A hit on a card not on the map (an asset; one of ours the hit took off it): PlaybackFx on this panel's card art.
  hitArtFx: boolean
  // What it sounds like as it shows (LOG_SOUNDS).
  sound: Sfx | null
  // A turn in the story (logPlayback's scene): big in the middle over a dimmed board.
  scene: boolean
  // A round phase starting (mythos, investigation, enemy, upkeep): its scene takes the phase's tone.
  phase: string | null
  /* A defeat's scene is stamped: an enemy going down is the point (gold), one of ours
   * -- an investigator, an ally -- is a loss (red), as LOG_BOARD_EFFECTS splits it by
   * the row's target. */
  defeat: 'enemy' | 'ours' | null
  // Shared classifier for enemy vs asset vs investigator defeat scenes.
  defeatSubject: DefeatSubject | null
  // Defeated investigator id and any trauma rows from the same batch, read against the
  // updated game state once the scene displays.
  defeatedInvestigatorId: string | null
  traumaRows: readonly LogEntry[]
  // The shot that killed a defeated enemy, when damage caused the defeat.
  kill: { fx: AttackFx; amount: number } | null
  // The 4-way cause driving EnemyDefeatArt (from killing hit or defeat source traits, else 'blunt').
  enemyDefeatCause: AttackFx | null
  /* An investigator out of the scenario. A defeated one is logged as eliminated, as one who
   * resigned is; which it was their state says -- read as the row shows, since the row is
   * taken in before its update reaches the board. */
  outId: string | null
  /* Attack cut-in: E + D-1 (board camera zoom + non-occluding ink ribbon) for normal attacks,
   * or A (head-to-head face-off with EnemyDefeatArt) when an investigator attack defeats an enemy. */
  cutin: AttackCutinState | null
  /* Defeat sound synced to the finisher when `cutin.mode === 'faceoff'`. */
  cutinDefeatSound: Sfx | null
  /* Paired log.defeated / log.defeatedBy seq consumed into a `faceoff` cut-in so it never plays twice. */
  consumedDefeatSeq: number | null
}

const DEFEAT_KEYS = new Set(['log.defeated', 'log.defeatedBy'])
const TRAUMA_KEYS = new Set(['log.sufferPhysicalTrauma', 'log.sufferMentalTrauma', 'log.sufferTraumaBoth'])

const current = ref<Announcement | null>(null)
const visible = ref(false)
const fast = ref(false)
type Row = { a: Announcement; header: boolean; seq: number }
const queue: Row[] = []
// Rows waiting for their turn in Game.vue's lock queue (lockQueue.ts).
const waitingTurns = new Set<Row[]>()
let burst = false
// The log as last seen, seq -> row signature.
let lastSigs = new Map<number, string>()
let pumping = false
let alive = true
// This component took uiLock and must give it back.
let holding = false

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

// Only ever called with the lock free or already the playback's (lockQueue.ts).
function hold() {
  if (uiLock.value) return
  holding = true
  playback.holding.value = true
  uiLock.value = true
}
function release() {
  if (!holding) return
  holding = false
  playback.holding.value = false
  uiLock.value = false
}

const lookupTraits = (cardCode: string) => dbCards.getDbCard(cardCode)?.real_traits

function unpackLogRefs(part: LogPart | undefined): LogRef[] {
  if (!part) return []
  if (part.tag === 'LogRefPart') return [part.contents]
  if (part.tag === 'LogList') return part.contents.flatMap(unpackLogRefs)
  return []
}

// The ribbon's attacker at its largest (AttackCutinRibbon): a card's longest side, its art zoomed 2.1x.
const RIBBON_ART_PX = 430

function buildTargetChip(ref: LogRef): AttackCutinTarget {
  const id = ref.entityId ?? ref.cardId ?? ''
  if (ref.kind === 'RefInvestigator') {
    const inv = ref.entityId ? props.game.investigators[ref.entityId] : undefined
    return {
      id,
      cardId: ref.cardId,
      name: inv ? localizedInvestigatorName(inv.name.title) : ref.cardCode ? lookupCardName(dbCards, ref.cardCode, ref.cardCode) : id,
      image: inv ? portraitThumb(inv.cardCode, '', 130) : ref.cardCode ? portraitThumb(ref.cardCode, '', 130) : null,
      isInvestigator: true,
    }
  }
  const code = ref.cardCode
    ?? (ref.kind === 'RefEnemy' && ref.entityId ? props.game.enemies[ref.entityId]?.cardCode : null)
    ?? (ref.kind === 'RefAsset' && ref.entityId ? props.game.assets[ref.entityId]?.cardCode : null)
    ?? null
  return {
    id,
    cardId: ref.cardId,
    name: code ? lookupCardName(dbCards, code, code) : id,
    image: code ? thumbOf(cardImage(code), 240) : null,
    isInvestigator: false,
    crop: code ? artCrop(dbCards.getDbCard(code.replace(/^c/, ''))?.type_code, code) : undefined,
  }
}

function enemyAttackCutin(
  seq: number,
  enemyId: string,
  enemyRef: LogRef | null,
  targets: AttackCutinTarget[],
  ask: FirstAssignment | null,
): AttackCutinState {
  const enemy = props.game.enemies[enemyId]
  const enemyCode = enemy?.cardCode ?? enemyRef?.cardCode ?? null
  return {
    seq,
    mode: 'ed',
    direction: 'enemy',
    fx: 'claw',
    attackerId: enemyId,
    attackerCardId: enemy?.cardId ?? enemyRef?.cardId ?? null,
    attackerName: enemyCode ? lookupCardName(dbCards, enemyCode, enemyCode) : '',
    attackerImage: enemyCode ? thumbOf(cardImage(enemyCode), RIBBON_ART_PX) : null,
    attackerFaceoffImage: enemyCode ? cardImage(enemyCode) : null,
    attackerArtPosition: enemyCode ? artCrop('enemy', enemyCode) : undefined,
    weaponName: null,
    verb: targets.length > 1 ? t('hud.announce.verb.massiveAttack') : t('hud.announce.verb.enemyAttacks'),
    targets,
    // What the assignment asks: the kinds the hit draws (its tokens come as it resolves); none
    // for the attack's row, which is the wind-up alone.
    damage: ask?.damage ?? 0,
    horror: ask?.horror ?? 0,
    chained: false,
    phase: 'enter',
    lungeX: -1,
    lungeY: 0,
  }
}

function buildAttackCutin(
  entry: LogEntry,
  key: string,
  vars: Readonly<Record<string, LogPart>>,
  effect: LogBoardEffect,
  damage: number,
  log: readonly LogEntry[],
  fresh: readonly LogEntry[],
): { cutin: AttackCutinState; defeatSound: Sfx | null; consumedDefeatSeq: number | null } | null {
  // Enemy -> Investigator (normal, massive, retaliate, opportunity): E + D-1 board camera zoom.
  if (key === 'log.enemyAttacks') {
    const enemyRef = logRef(vars.enemy)
    const enemyId = enemyRef?.entityId ?? null
    const targets = unpackLogRefs(vars.target).map(buildTargetChip).filter((tgt) => tgt.id)
    if (!enemyId) return null
    // The attack's row is its wind-up (no hit: the lunge and hit come with its assignment).
    return { cutin: enemyAttackCutin(entry.seq, enemyId, enemyRef, targets, null), defeatSound: null, consumedDefeatSeq: null }
  }

  // Investigator -> Enemy damage: E + D-1 normally, or A head-to-head face-off when lethal.
  if (!DAMAGE_KEYS.has(key) || !isAttackFx(effect) || damage <= 0) return null
  const targetRef = logRef(vars.target)
  if (!targetRef || targetRef.kind !== 'RefEnemy') return null

  const pairedDefeat = defeatedByDamage(entry, fresh)
  const sourceRef = logRef(vars.source)
  let invId = logOwner(props.game, sourceRef)
  if (!invId && pairedDefeat) {
    const defeatVars = logHead(pairedDefeat)?.contents[1]
    invId = logRef(defeatVars?.investigator)?.entityId ?? null
  }
  if (!invId) {
    const testResult = testResultOf(entry, log)
    const testVars = testResult ? logHead(testResult)?.contents[1] : undefined
    invId = logRef(testVars?.investigator)?.entityId ?? null
  }
  const inv = invId ? props.game.investigators[invId] : undefined
  /* No investigator behind it (an effect, an enemy's or a location's damage): the source card the
   * row names stands where the investigator would, cropped to its art. Nothing named: no cut-in. */
  const sourceCode = sourceRef && sourceRef.kind !== 'RefInvestigator' ? sourceRef.cardCode : null
  if (!inv && !sourceCode) return null

  const targetChip = buildTargetChip(targetRef)
  const weaponName = inv && sourceCode ? lookupCardName(dbCards, sourceCode, '') || null : null
  const attackerName = inv ? localizedInvestigatorName(inv.name.title) : lookupCardName(dbCards, sourceCode!, sourceCode!)
  const attackerPortrait = inv ? portraitThumb(inv.cardCode, '', 240) : thumbOf(cardImage(sourceCode!), RIBBON_ART_PX)
  // The face-off sets the two illustrations full-bleed against each other: the printed portrait.
  const attackerCardArt = inv ? portraitImage(inv.cardCode) : cardImage(sourceCode!)
  const attackerArtPosition = inv ? undefined : artCrop(dbCards.getDbCard(sourceCode!.replace(/^c/, ''))?.type_code, sourceCode)
  const attackerId = inv?.id ?? sourceRef?.entityId ?? null

  if (pairedDefeat) {
    const cause = enemyDefeatCause(pairedDefeat, fresh, lookupTraits)
    const { preShots, strikeAtMs, finisherAtMs, sceneMs } = enemyDefeatTiming(damage, cause, 'faceoff')
    const sentence = (asRead(pairedDefeat)?.body ?? []).map((part) => renderLogPart(part, { t, dbCards, playerId: props.playerId })).join('')
    return {
      cutin: {
        seq: entry.seq,
        mode: 'faceoff',
        direction: 'investigator',
        fx: cause,
        attackerId,
        attackerCardId: null,
        attackerName,
        attackerImage: attackerPortrait,
        attackerFaceoffImage: attackerCardArt,
        attackerArtPosition,
        weaponName,
        weaponSeal:
          weaponName && sourceRef?.cardCode
            ? { code: sourceRef.cardCode, image: thumbOf(cardImage(sourceRef.cardCode), 150), crop: sealArtCrop(dbCards.getDbCard(sourceRef.cardCode.replace(/^c/, ''))?.type_code) }
            : null,
        verb: t('hud.announce.verb.enemyDefeated'),
        // Its illustration full-bleed, cropped from the printed card (a thumbnail would blur).
        targets: [{ ...targetChip, image: targetRef.cardCode ? cardImage(targetRef.cardCode) : targetChip.image }],
        damage,
        horror: 0,
        defeat: { cause, preShots, strikeAtMs, finisherAtMs, sceneMs, sentence },
        chained: false,
        phase: 'enter',
        lungeX: 1,
        lungeY: 0,
      },
      defeatSound: logSound(pairedDefeat, lookupTraits),
      consumedDefeatSeq: pairedDefeat.seq,
    }
  }

  return {
    cutin: {
      seq: entry.seq,
      mode: 'ed',
      direction: 'investigator',
      fx: effect,
      attackerId,
      attackerCardId: null,
      attackerName,
      attackerImage: attackerPortrait,
      attackerFaceoffImage: attackerCardArt,
      attackerArtPosition,
      weaponName,
      verb: t('hud.announce.verb.investigatorAttacks'),
      targets: [targetChip],
      damage,
      horror: 0,
      chained: false,
      phase: 'enter',
      lungeX: 1,
      lungeY: 0,
    },
    defeatSound: null,
    consumedDefeatSeq: null,
  }
}

// A row as this seat reads it, in the state its update brings: a Peril card drawn with it is hidden already.
const asRead = (row: LogEntry) =>
  seatEntry(row, props.playerId, hiddenPerils(arriving ?? props.game, props.playerId, solo.value))

function toAnnouncement(row: LogEntry, log: readonly LogEntry[], fresh: readonly LogEntry[]): Announcement | null {
  // Another seat's draw reads with no card; any other row of theirs isn't this seat's to read.
  const entry = asRead(row)
  if (!entry) return null
  const kind = logPlayback(entry, log)
  if (!kind) return null
  const [key, vars] = logHead(entry)!.contents
  const draw = DRAW_KEYS.has(key)
  // Who it is about: the investigator named, or for damage/defeat the investigator (or the
  // controller of the asset) hit. Rows about no investigator (doom, an enemy) have none.
  const actorId = (DAMAGE_KEYS.has(key) || DEFEAT_KEYS.has(key))
    ? logOwner(props.game, logRef(vars.target))
    : logRef(vars.investigator)?.entityId
  const actor = actorId ? props.game.investigators[actorId] : undefined
  const effect = logBoardEffect(entry, lookupTraits)
  const defeated = DEFEAT_KEYS.has(key) ? logRef(vars.target)?.kind ?? null : null
  const subject = defeatSubject(entry, props.game)
  // A defeat shows what went down, not the first card it names ("defeated by Roland").
  const art = (defeated && logRef(vars.target)?.cardCode) || logArt(vars) || entry.source?.cardCode || null
  const defeat = defeated === null ? null : effect === 'threat' ? 'ours' : 'enemy'
  const outId = key === 'log.eliminated' ? logRef(vars.investigator)?.entityId ?? null : null
  const out = outId ? props.game.investigators[outId] : undefined
  const defeatedInvestigatorId = subject === 'investigator'
    ? (logRef(vars.target)?.entityId ?? outId)
    : outId
  const traumaRows = defeatedInvestigatorId
    ? fresh.filter((e) => {
        const k = logHead(e)?.contents[0]
        return !!k && TRAUMA_KEYS.has(k)
      })
    : []
  const verbKey = `hud.announce.verb.${
    draw ? 'drawsCard'
    : DAMAGE_KEYS.has(key) ? 'damage'
    : defeated === 'RefEnemy' ? 'enemyDefeated'
    : defeated === 'RefInvestigator' ? 'investigatorDefeated'
    : key.startsWith('log.phase.') ? 'phase'
    : key.replace(/^log\./, '')
  }`
  const verb = t(verbKey)
  const damage = logDamageAmount(entry)
  const horror = logHorrorAmount(entry)
  const targetKind = logRef(vars.target)?.kind ?? null
  // One of ours the update leaves off the map (defeated, resigned): their hit plays on the panel's card.
  const targetInv = targetKind === 'RefInvestigator' ? (arriving ?? props.game).investigators[logRef(vars.target)?.entityId ?? ''] : undefined
  const offMap = targetInv?.eliminated ? targetInv : undefined
  const cutinBundle = buildAttackCutin(entry, key, vars, effect, damage, log, fresh)
  const faces = key === 'log.drawsChaosTokens' && vars.tokens?.tag === 'LogList' ? vars.tokens.contents.flatMap((p) => (p.tag === 'LogToken' ? [p.contents as TokenFace] : [])) : []
  const shownFaces = new Set(openDraw(props.game).map((tk) => tk.face))
  const reel = faces.length > 0 && !faces.every((face) => shownFaces.has(face))
  return {
    key,
    marker: kind === 'marker',
    scene: kind === 'scene' || reel || cutinBundle?.cutin.mode === 'faceoff',
    phase: kind === 'scene' && key.startsWith('log.phase.') ? key.slice('log.phase.'.length) : null,
    seq: entry.seq,
    groupId: entry.group?.id ?? null,
    actor: actor ? localizedInvestigatorName(actor.name.title) : null,
    portrait: actor ? portraitThumb(actor.cardCode, '', 54) : null,
    verb: verb === verbKey ? '' : verb,
    sentence: entry.body.map((part) => renderLogPart(part, { t, dbCards, playerId: props.playerId })).join(''),
    parts: entry.body,
    cause: causeOf(entry, log),
    // An investigator out of the scenario is shown by their own card.
    image: out ? cardImage(out.cardCode) : offMap && isHitFx(effect) ? cardImage(offMap.cardCode) : art ? cardImage(art) : null,
    faces,
    reel,
    ids: Object.values(vars).flatMap((part) => logRefIds(part)),
    primary: logPrimaryId(vars),
    effect,
    amount: damage,
    horror,
    hitArtFx: isHitFx(effect) && (targetKind === 'RefAsset' || !!offMap) && (damage > 0 || horror > 0),
    // A reel sounds itself.
    sound: reel ? null : logSound(entry, lookupTraits),
    defeat,
    defeatSubject: subject,
    defeatedInvestigatorId,
    traumaRows,
    kill: defeat === 'enemy' ? killingShot(entry, fresh, lookupTraits) : null,
    enemyDefeatCause: defeat === 'enemy' ? enemyDefeatCause(entry, fresh, lookupTraits) : null,
    outId,
    cutin: cutinBundle?.cutin ?? null,
    cutinDefeatSound: cutinBundle?.defeatSound ?? null,
    consumedDefeatSeq: cutinBundle?.consumedDefeatSeq ?? null,
  }
}

/* One effect hitting several enemies at once (damageVolley: Dynamite, Storm of Spirits). Its rows
 * play as two beats instead of one each: the enemies it leaves standing take their hits on the
 * board under one camera, VOLLEY_GAP_MS apart and overlapping; then the ones it killed go down
 * together in one face-off (they have already left the board). Each beat is the announcement of
 * its first row with the others folded in; the volley's later rows and the kills' defeats are
 * consumed. A
 * volley whose rows have no attack cut-in (no investigator behind the source) plays row by row. */
const VOLLEY_GAP_MS = 400
function volleyAnnouncements(
  entry: LogEntry,
  log: readonly LogEntry[],
  fresh: readonly LogEntry[],
): { beats: Announcement[]; consumed: number[] } | null {
  const volley = damageVolley(entry, fresh)
  if (volley.length < 2) return null
  const each = volley.map((row) => toAnnouncement(row, log, fresh))
  if (each.some((a) => !a?.cutin)) return null
  const all = each as (Announcement & { cutin: AttackCutinState })[]
  const standing = all.filter((a) => a.cutin.mode === 'ed')
  const killed = all.filter((a) => a.cutin.mode === 'faceoff')
  const beats: Announcement[] = []
  if (standing.length > 0) {
    const [first] = standing
    beats.push({
      ...first,
      ids: [...new Set(standing.flatMap((a) => a.ids))],
      cutin: {
        ...first.cutin,
        targets: standing.map((a) => a.cutin.targets[0]),
        strikes: standing.map((a, i) => ({ id: a.cutin.targets[0].id, fx: a.cutin.fx as AttackFx, amount: a.cutin.damage, seq: a.seq, atMs: i * VOLLEY_GAP_MS })),
      },
    })
  }
  if (killed.length > 0) {
    const [first] = killed
    const defeat = first.cutin.defeat!
    const most = Math.max(...killed.map((a) => a.cutin.damage))
    beats.push({
      ...first,
      cutin: {
        ...first.cutin,
        damage: most,
        targets: killed.map((a) => ({ ...a.cutin.targets[0], damage: a.cutin.damage, seq: a.seq })),
        defeat: { ...defeat, ...enemyDefeatTiming(most, defeat.cause, 'faceoff') },
      },
    })
  }
  // Every row but the first (played now) is played by these beats.
  const consumed = [...all.slice(1).map((a) => a.seq), ...killed.map((a) => a.consumedDefeatSeq!)]
  return { beats, consumed }
}

/* A row the results of a skill test set off says so: "Investigate passed". The result
 * row itself is the test, so it has no cause; a row with no test has none either. */
function causeOf(entry: LogEntry, log: readonly LogEntry[]): string | null {
  const result = testResultOf(entry, log)
  if (!result || result.seq === entry.seq) return null
  const [key, vars] = logHead(result)!.contents
  const passed = key.startsWith('log.skillTestPassed')
  const action = vars.verb ? renderLogPart(vars.verb, { t, dbCards, playerId: props.playerId }) : null
  return action
    ? t(passed ? 'hud.announce.cause.actionPassed' : 'hud.announce.cause.actionFailed', { verb: action })
    : t(passed ? 'hud.announce.cause.testPassed' : 'hud.announce.cause.testFailed')
}

const shownDefeatSubject = computed<DefeatSubject | null>(() => {
  const a = current.value
  if (!a) return null
  return a.outId && props.game.investigators[a.outId]?.defeated ? 'investigator' : a.defeatSubject
})
const ourDefeatSubject = computed<'asset' | 'investigator' | null>(() => {
  const s = shownDefeatSubject.value
  return s === 'asset' || s === 'investigator' ? s : null
})
const shownInvestigatorCause = computed<InvestigatorDefeatCause>(() => {
  const a = current.value
  if (!a || shownDefeatSubject.value !== 'investigator') return 'neutral'
  return investigatorDefeatCause(a.defeatedInvestigatorId, a.traumaRows, props.game)
})
const shownDefeat = computed(() => {
  const s = shownDefeatSubject.value
  return s === null ? null : s === 'enemy' ? 'enemy' : 'ours'
})
const enemyDefeat = computed(() => {
  const a = current.value
  if (!a || shownDefeatSubject.value !== 'enemy' || !a.enemyDefeatCause) return null
  const damage = a.kill?.amount ?? 0
  return {
    cause: a.enemyDefeatCause,
    damage,
    ...enemyDefeatTiming(damage, a.enemyDefeatCause, 'scene'),
  }
})
const announcerStyle = computed(() => {
  const style: Record<string, string> = {}
  if (current.value?.phase) style['--phase-tone'] = `var(--phase-${current.value.phase})`
  if (enemyDefeat.value) style['--defeat-at'] = `${enemyDefeat.value.finisherAtMs}ms`
  return Object.keys(style).length > 0 ? style : undefined
})
const shownVerb = computed(() => {
  const a = current.value
  if (a?.outId && props.game.investigators[a.outId]?.defeated) return t('hud.announce.verb.investigatorDefeated')
  return a?.verb ?? ''
})
/* A card play's own line heads its block but is written after the block's members (a
 * forced effect it set off): put it back in front of them. */
function enqueue(list: Row[], row: Row) {
  const groupId = row.a.groupId
  const firstOfGroup = row.header
    ? list.findIndex(({ a: q }) => q.groupId !== null && (q.groupId === groupId || q.groupId.startsWith(`${groupId}/`)))
    : -1
  if (firstOfGroup >= 0) list.splice(firstOfGroup, 0, row)
  else list.push(row)
}

/* The enemy damage a queued row will land on the map (the hits setPlaying / addPlayingAttack play):
 * held off the enemy's health until its blows land (useBoardHighlight's holdDamage). A face-off's
 * enemy has already left the map. */
function heldHits(a: Announcement): HeldHit[] {
  if (a.cutin?.mode === 'faceoff') return []
  if (a.cutin?.strikes?.length) return a.cutin.strikes.map(({ id, seq, fx, amount }) => ({ id, seq, fx, amount }))
  return a.primary && a.amount > 0 && isAttackFx(a.effect) ? [{ id: a.primary, seq: a.seq, fx: a.effect, amount: a.amount }] : []
}
// What is still held for the row playing and those queued or waiting their turn; the rest is let go (pruneHeld).
const liveHeld = () =>
  new Set([...(current.value ? [current.value] : []), ...[...queue, ...[...waitingTurns].flat()].map((r) => r.a)].flatMap((a) => heldHits(a).map((h) => h.seq)))

// The rows whose tokens no reel has landed yet: the one playing (until it lands), queued or waiting.
const reelLanded = ref(false)
function markUnrevealed() {
  const rows = [...(current.value && !reelLanded.value ? [current.value] : []), ...[...queue, ...[...waitingTurns].flat()].map((r) => r.a)]
  playback.unrevealed.value = new Set(rows.filter((a) => a.reel).map((a) => a.seq))
}
let onReelLanded = () => {}
const reelBag = computed(() => bagFaces(props.game.scenario?.chaosBag.chaosTokens ?? []))
// A reveal right after another's spins briefly, as a test's later tokens do.
const reelAgain = ref(false)

/* Their turn: the lock is free, or already the playback's. */
function play(rows: Row[]) {
  waitingTurns.delete(rows)
  if (!alive) return
  for (const row of rows) enqueue(queue, row)
  if (queue.length === 0) return
  // The log panel marks what this playback brought; a new playback starts a new mark.
  playback.fresh.value = new Set([...(pumping ? playback.fresh.value : []), ...queue.map((q) => q.a.seq)])
  hold()
  void pump()
}

// A target's card on the map. A swarm card folded in its host's pill (SwarmPile) is not drawn until
// the cut-in brings it out, so the camera frames that pill, where it comes out.
function targetElement(tgt: { id: string; cardId: string | null }): HTMLElement | null {
  const el = mapEntityElement(tgt.id) ?? mapEntityElement(tgt.cardId)
  if (el) return el
  const placement = props.game.enemies[tgt.id]?.placement
  if (placement?.tag !== 'AsSwarm') return null
  const host = mapEntityElement(placement.swarmHost)
  const pile = host?.closest('.enemy--outer')?.querySelector<HTMLElement>(':scope > .swarm-pile') ?? host?.nextElementSibling
  return pile instanceof HTMLElement && pile.classList.contains('swarm-pile') ? pile : host
}

// The camera's style is on the map only after Vue's flush; then its move is there to wait for.
const cameraArrives = () => nextTick().then(mapCameraSettled)

onMounted(() => {
  preloadExplosion()
  preloadSfx('reelTick', 'reelStop')
  // A press can reveal a card or echo an action before its row reaches the queue.
  preloadSfx(...Object.values(ATTACK_SOUNDS), 'claw', 'swing', 'horror', 'stamp', 'cardFlip', 'step', 'coins', 'cardDraw', 'cardPlay')
})

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
let attackAudio = new AbortController()

function soundAttack(fx: AttackFx, damage: number, defeat?: EnemyDefeatTiming, stamp?: Sfx | null) {
  const signal = attackAudio.signal
  const reduced = reducedMotion()
  const times = reduced && damage > 0 ? [0] : attackSoundTimesMs(fx, damage, defeat)
  // Start on the render that mounts the FX, after any work to prepare the board.
  void nextTick(() => {
    for (const [i, ms] of times.entries()) {
      playSfx(ATTACK_SOUNDS[fx], {
        signal,
        delay: ms / 1000,
        gain: i === times.length - 1 ? 1 : 0.79,
        rate: i % 2 ? 0.96 : 1,
      })
    }
    if (defeat && stamp) {
      const contact = fx === 'spell' ? times.at(-1) : undefined
      playSfx(stamp, { signal, delay: reduced ? 0 : (contact ?? defeat.finisherAtMs) / 1000 })
    }
  })
}

const hitSound = (a: Announcement) => playHit(a.amount, a.horror, a.effect === 'blast' ? 'blast' : 'hit')

async function playEdCutin(
  next: Announcement,
  cameraEngaged: boolean,
): Promise<boolean> {
  const ed = next.cutin!
  const reduced = reducedMotion()
  const isMobile = typeof window !== 'undefined' && window.innerWidth <= 1100
  const container = document.querySelector<HTMLElement>('.location-cards-container')

  let chained = cameraEngaged
  let attackerEl = mapEntityElement(ed.attackerId) ?? mapEntityElement(ed.attackerCardId)
  let targetEls = ed.targets
    .map(targetElement)
    .filter((el): el is HTMLElement => el !== null)

  // If already zoomed from a previous consecutive attack, check whether the next pair's
  // untransformed boxes are visible inside the map container. If off-view, zoom back out
  // briefly so the scroller can bring them into view before zooming in.
  if (chained && container && attackCutin.camera.value) {
    const cRect = container.getBoundingClientRect()
    const prev = attackCutin.camera.value
    const checkEls = [...(attackerEl ? [attackerEl] : []), ...targetEls]
    const allInView = checkEls.every((el) => {
      const r = untransformRect(el.getBoundingClientRect(), cRect, prev)
      return r.left >= -24 && r.right <= cRect.width + 24 && r.top >= -24 && r.bottom <= cRect.height + 24
    })
    if (!allInView) {
      attackCutin.setCamera({ ...prev, tx: 0, ty: 0, zoom: 1, transitionMs: 240, zoomed: false })
      await cameraArrives()
      attackCutin.setCamera(null)
      chained = false
    }
  }

  if (!chained) {
    const revealEls = [...(attackerEl ? [attackerEl] : []), ...targetEls]
    if (revealEls.length > 0) await revealMapElements(revealEls)
    if (!alive) return false
    attackerEl = mapEntityElement(ed.attackerId) ?? mapEntityElement(ed.attackerCardId)
    targetEls = ed.targets
      .map(targetElement)
      .filter((el): el is HTMLElement => el !== null)
  }

  // An enemy attack's row hits nothing yet: its wind-up alone (see onArrive).
  const windupOnly = ed.direction === 'enemy' && ed.damage === 0 && ed.horror === 0
  // Its assignment's strike goes straight on from the wind-up the camera still holds.
  const fromReady = !windupOnly && chained && readyFor !== null && readyFor === ed.attackerId
  readyFor = null

  // A strike from the held wind-up keeps the wind-up's ribbon where it is, as it keeps the camera.
  let ribbon = fromReady ? attackCutin.active.value?.ribbon : undefined
  let lungeX = ed.lungeX
  let lungeY = ed.lungeY

  if (container) {
    const cRect = container.getBoundingClientRect()
    const prevCam = chained ? attackCutin.camera.value : null
    const attackerRect = attackerEl ? untransformRect(attackerEl.getBoundingClientRect(), cRect, prevCam) : null
    const targetRects = targetEls.map((el) => untransformRect(el.getBoundingClientRect(), cRect, prevCam))
    const computedCam = computeAttackCamera(
      { width: cRect.width, height: cRect.height },
      attackerRect,
      targetRects,
      {
        direction: ed.direction,
        isMobile,
        isMassive: ed.targets.length > 1,
        still: reduced,
        transitionMs: reduced ? 0 : chained ? 320 : 380,
      },
    )
    ribbon ??= computedCam.ribbon
    lungeX = computedCam.lungeX
    lungeY = computedCam.lungeY
    // A strike from the held wind-up keeps the camera where it is: the attacker, measured pulled
    // back, would re-aim it, and the blow would land in the middle of that move.
    if (!reduced && !fromReady) attackCutin.setCamera(computedCam.camera)
  }

  attackCutin.setActive({
    ...ed,
    chained,
    phase: fromReady ? 'strike' : 'enter',
    fromReady,
    lungeX,
    lungeY,
    ribbon,
  })
  visible.value = true

  if (!fromReady) {
    // Nothing is struck before the camera is there, however late its move began.
    await Promise.all([wait(reduced ? 100 : chained ? 300 : 420), cameraArrives()])
    if (!alive) return false
  }

  if (windupOnly) {
    attackCutin.setPhase('ready')
    playSfx(next.sound)
    highlight.setPlaying(next)
    await wait(reduced ? 300 : ATTACK_READY_MS)
    highlight.clearPlaying()
    if (!alive) return false
    readyFor = ed.attackerId
  } else {
    // Strike beat: the attacker lunges/recoils and the hit lands with it: an investigator's on the
    // enemy's card, an enemy's on the asked investigator (kinds only; the tokens come as the
    // assignment resolves).
    attackCutin.setPhase('strike')
    // The hit as the lunge lands (AttackCutinRibbon's keyframes).
    const contact = reduced ? 0 : fromReady ? STRIKE_CONTACT_MS : ATTACK_CONTACT_MS
    await wait(contact)
    if (!alive) return false
    const hit = ed.direction === 'enemy' ? ed.targets[0] : undefined
    if (hit && (ed.damage > 0 || ed.horror > 0)) {
      highlight.setPlaying({ ids: [hit.id], primary: hit.id, effect: 'hit', amount: ed.damage, horror: ed.horror, tokens: false })
      await nextTick()
      if (alive) playHit(ed.damage, ed.horror)
    } else {
      highlight.setPlaying(next)
      if (ed.fx !== 'claw') soundAttack(ed.fx, ed.damage)
      else playSfx(next.sound)
      // A volley: the other enemies' hits follow the first's, overlapping (volleyAnnouncements).
      for (const [i, strike] of (ed.strikes ?? []).entries()) {
        if (i === 0) {
          highlight.addPlayingAttack(strike.id, strike)
          continue
        }
        void wait(reduced ? 0 : strike.atMs).then(() => {
          if (!alive || current.value?.seq !== next.seq) return
          highlight.addPlayingAttack(strike.id, strike)
          soundAttack(strike.fx, strike.amount)
        })
      }
      // An investigator's gun: a tracer from the shooter's card to each shot's hole in the one shot
      // (gunShots: the same holes its PlaybackFx opens), and what flies out the back.
      const shooter = attackerEl?.getBoundingClientRect()
      const shotAt = targetEls[0]?.getBoundingClientRect()
      const box = container?.getBoundingClientRect()
      const cur = attackCutin.active.value
      if (!reduced && ed.direction === 'investigator' && ed.fx === 'firearm' && shooter && shotAt && box && cur) {
        const x = shooter.left + shooter.width / 2 - box.left
        const y = shooter.top + shooter.height / 2 - box.top
        const spray = exitSpray(shotAt.width, 'card')
        const shots = shotTimesMs(strikesFor('firearm', ed.damage)).map((at, i) => {
          const [hx, hy] = gunHole(next.seq, i, 'card')
          const to = [shotAt.left + (shotAt.width * hx) / 100 - box.left, shotAt.top + (shotAt.height * hy) / 100 - box.top] as const
          return { at, ...shotLine([x, y], to), ...spray }
        })
        attackCutin.setActive({ ...cur, shot: { x, y, seed: next.seq, shots } })
      }
    }

    // An investigator's attack plays a strike per point of damage (fxTiming): the strikes past
    // the first hold the beat longer.
    const extraMs = (fx: AttackFx | 'claw', damage: number) =>
      reduced || ed.direction !== 'investigator' || fx === 'claw' ? 0
      : fx === 'spell' ? spellHoldExtraMs(damage)
      : strikeSpanMs(fx, strikesFor(fx, damage)) - strikeSpanMs(fx, 1)
    // A volley holds until its last hit has played out.
    const extraStrikesMs = Math.max(extraMs(ed.fx, ed.damage), ...(reduced ? [] : (ed.strikes ?? []).map((s) => s.atMs + extraMs(s.fx, s.amount))))
    await wait((reduced ? 650 : fromReady ? 1100 : chained ? 940 : 1260) - contact + Math.max(0, extraStrikesMs))
    highlight.clearPlaying()
    if (!alive) return false
  }

  const nextIsEd = queue[0]?.a.cutin?.mode === 'ed'
  if (nextIsEd && !reduced && attackCutin.camera.value) {
    // Stay zoomed so the next consecutive attack pans directly to its pair.
    await wait(90)
    return true
  }

  // Final attack in chain: hide ribbon and zoom smoothly back out to 1x.
  readyFor = null
  attackCutin.setActive(null)
  visible.value = false
  if (!reduced && attackCutin.camera.value) {
    attackCutin.setCamera({
      ...attackCutin.camera.value,
      tx: 0,
      ty: 0,
      zoom: 1,
      transitionMs: 360,
      zoomed: false,
    })
    await cameraArrives()
  } else {
    await wait(FADE_MS)
  }
  attackCutin.clear()
  return false
}

async function pump() {
  if (pumping) return
  pumping = true
  let cameraEngaged = false
  try {
    while (alive && queue.length > 0) {
      hold()
      const blast = blastUntil - performance.now()
      if (blast > 0) await wait(blast)
      // An undo can empty the queue meanwhile.
      if (!alive || queue.length === 0) break
      const next = queue.shift()!.a
      reelAgain.value = current.value?.reel ?? false
      reelLanded.value = false
      // Once a backlog has built up, keep moving fast until it is cleared.
      if (queue.length + 1 >= FAST_AT) burst = true
      fast.value = burst
      attackAudio.abort()
      attackAudio = new AbortController()
      current.value = next
      playback.playing.value = next.seq

      if (next.cutin?.mode === 'ed') {
        await nextTick()
        cameraEngaged = await playEdCutin(next, cameraEngaged)
        continue
      }

      if (cameraEngaged) {
        attackCutin.clear()
        cameraEngaged = false
      }

      if (next.cutin?.mode === 'faceoff' && next.cutin.defeat) {
        const defeat = next.cutin.defeat
        const reduced = reducedMotion()
        attackCutin.setActive(next.cutin)
        visible.value = true
        soundAttack(defeat.cause, next.cutin.damage, defeat, next.cutinDefeatSound)
        await wait(reduced ? 1100 : defeat.sceneMs)
        visible.value = false
        await wait(FADE_MS)
        attackCutin.clear()
        continue
      }

      if (next.key === ASSIGN_KEY) {
        // The hit on the asked investigator alone: no row to tell, so no 재생 모달.
        highlight.setPlaying(next)
        await nextTick()
        hitSound(next)
        await revealPlaybackAnchor()
        await wait(HIT_MS)
        highlight.clearPlaying()
        continue
      }

      highlight.setPlaying(next)
      // The card is struck as the highlight mounts, even if the map has to scroll.
      if (isAttackFx(next.effect)) soundAttack(next.effect, next.amount)
      const boardHit = isHitFx(next.effect) && !next.hitArtFx
      // Its place off the map's view: the map scrolls to it first, then the 재생 모달 shows
      // beside it (laid out with its place off the view, it would stay in the middle).
      await nextTick()
      if (alive && boardHit) hitSound(next)
      await revealPlaybackAnchor()
      if (!alive) break
      visible.value = true
      if (shownDefeatSubject.value === 'enemy' && next.enemyDefeatCause) {
        const damage = next.kill?.amount ?? 0
        soundAttack(next.enemyDefeatCause, damage, enemyDefeatTiming(damage, next.enemyDefeatCause, 'scene'), next.sound)
      } else if (next.hitArtFx) {
        await nextTick()
        if (alive) hitSound(next)
      } else if (!boardHit && !isAttackFx(next.effect)) {
        playSfx(next.sound)
      }
      const sceneMs =
        shownDefeatSubject.value === 'investigator' ? INVESTIGATOR_DEFEAT_MS
        : shownDefeatSubject.value === 'asset' ? ASSET_DEFEAT_MS
        : shownDefeatSubject.value === 'enemy' && next.enemyDefeatCause
          ? enemyDefeatTiming(next.kill?.amount ?? 0, next.enemyDefeatCause, 'scene').sceneMs
        : SCENE_MS
      const span = isAttackFx(next.effect) && !reducedMotion()
        ? strikeSpanMs(next.effect, strikesFor(next.effect, next.amount))
        : 0
      if (next.reel) {
        await new Promise<void>((landed) => (onReelLanded = landed))
        if (!alive) break
        reelLanded.value = true
        markUnrevealed()
        await wait(REEL_HOLD_MS)
      } else await wait(next.scene ? sceneMs : Math.max(span, fast.value ? FAST_MS : NORMAL_MS))
      visible.value = false
      // The fading modal is still anchored to the ring: clearing first sends it to the centre mid-fade.
      await wait(fast.value ? FADE_MS / 2 : FADE_MS)
      highlight.clearPlaying()
    }
  } finally {
    attackCutin.clear()
    highlight.clearPlaying()
    current.value = null
    playback.playing.value = null
    highlight.pruneHeld(liveHeld())
    markUnrevealed()
    pumping = false
    burst = false
    release()
  }
}

// Dev only: why each new entry was or was not played (window.__announceTrace).
function trace(what: string, detail: unknown) {
  if (!import.meta.env.DEV) return
  const w = window as unknown as { __announceTrace?: unknown[] }
  ;(w.__announceTrace ??= []).push({ at: Date.now(), what, detail })
}

/* Sync: Game.vue updates the log before it applies the update's question, and reads
 * uiLock right after, so the lock taken here keeps the question back. */
watch(
  gameLog,
  (entries) => {
    const { sigs, kept, fresh } = logNews(lastSigs, entries)
    // Undone before it was played: it did not happen.
    for (const rows of [queue, ...waitingTurns])
      for (let i = rows.length - 1; i >= 0; i--) if (rows[i].a.seq > kept) rows.splice(i, 1)
    highlight.pruneHeld(liveHeld())
    lastSigs = sigs
    const rows: Row[] = []
    // props.game is still the state the seat answered in: the update is applied after its log.
    const echoes = spectate.value ? new Set<number>() : ownEchoes(props.game, props.playerId, fresh)
    // Defeat rows already folded into an A killing face-off cut-in are skipped so they don't play twice.
    const consumedDefeats = new Set<number>()
    for (const entry of fresh) {
      // A row already played as another surface's resolution beat (DamageSoakModal) is consumed.
      if (playback.handledSeqs.delete(entry.seq) || consumedDefeats.delete(entry.seq)) {
        trace('handled', { seq: entry.seq, kind: entry.kind, body: entry.body[0] })
        continue
      }
      // One effect on several enemies plays as one volley (volleyAnnouncements).
      const volley = echoes.has(entry.seq) ? null : volleyAnnouncements(entry, entries, fresh)
      if (volley) {
        for (const seq of volley.consumed) consumedDefeats.add(seq)
        for (const a of volley.beats) enqueue(rows, { a, header: false, seq: a.seq })
        trace('volley', { seq: entry.seq, beats: volley.beats.map((b) => b.seq), consumed: volley.consumed })
        continue
      }
      // A row only repeating this seat's click isn't played, but still sounds as it lands
      // (unless the press itself did).
      if (echoes.has(entry.seq)) playSfx(echoSound(entry, lookupTraits))
      const a = echoes.has(entry.seq) ? null : toAnnouncement(entry, entries, fresh)
      if (a?.consumedDefeatSeq !== null && a?.consumedDefeatSeq !== undefined) {
        consumedDefeats.add(a.consumedDefeatSeq)
      }
      trace(echoes.has(entry.seq) ? 'echo' : a ? 'queued' : 'skipped', { seq: entry.seq, kind: entry.kind, body: entry.body[0] })
      // In play order already, so a reveal placed among them (lockQueue.ts) cuts them there.
      if (a) enqueue(rows, { a, header: entry.group?.role === 'GroupHeader', seq: a.seq })
    }
    // 할당 전 재생: after the rows, in front of the question that asks it.
    const after = (fresh[fresh.length - 1]?.seq ?? kept) + 0.5
    if (drawnRow) rows.push(drawnRow)
    drawnRow = null
    for (const ask of firstAsks) rows.push(askRow(ask, after))
    firstAsks = []
    for (const { a } of rows) {
      if (a.sound) preloadSfx(a.sound)
      for (const hit of heldHits(a)) highlight.holdDamage(hit)
    }
    if (rows.length === 0 && queue.length === 0 && !pumping) release()
    // Behind a reveal (or anything else queued first), these rows wait their turn.
    const cards = fresh.map((e) => ({ seq: e.seq, cards: logCardIds(e) }))
    for (const wait of lockQueue.turn(holding && uiLock.value, cards, rows, play)) waitingTurns.add(wait)
    markUnrevealed()
  },
  { flush: 'sync' },
)

// The log a page opens with is history, not news.
lastSigs = logNews(new Map(), gameLog.value).sigs

onBeforeUnmount(() => {
  alive = false
  attackAudio.abort()
  beforeApply.delete(onArrive)
  attackCutin.clear()
  release()
})
</script>

<template>
  <Teleport to="body">
    <!-- A face-off, our defeat or a token reel covers the board and the hand: nothing under it answers a pointer
         (a hand card lifting under it), as under the other scenes. A plain layer of its own: the
         stages are named for the board's view transition, and a named element is not hit while one
         runs (the first half second of a kill's face-off). -->
    <div
      v-if="current && visible && ((current.cutin?.mode === 'faceoff' && current.cutin.defeat) || (ourDefeatSubject && !current.cutin) || current.reel)"
      class="action-announcer__blocker"
      aria-hidden="true"
    />
    <transition name="our-defeat">
      <AttackFaceoffStage
        v-if="current && visible && current.cutin?.mode === 'faceoff' && current.cutin.defeat"
        :key="current.seq"
        :cutin="current.cutin"
      />
    </transition>
    <transition name="our-defeat">
      <OurDefeatStage
        v-if="current && visible && ourDefeatSubject && !current.cutin"
        :subject="ourDefeatSubject"
        :cause="shownInvestigatorCause"
        :image="current.image"
        :actor="current.actor"
        :portrait="current.portrait"
        :verb="shownVerb"
        :sentence="current.sentence"
        :parts="current.parts"
        :log-cause="current.cause"
      />
    </transition>
    <div
      v-if="current && visible && current.scene && !ourDefeatSubject && !current.cutin"
      class="action-announcer__dim"
      :class="{
        'action-announcer__dim--loss': shownDefeat === 'ours' || current.effect === 'threat',
        'action-announcer__dim--enemy': !!enemyDefeat,
        'action-announcer__dim--enemy-spell': enemyDefeat?.cause === 'spell',
        // With no card to look at, the board steps back as far as behind the agenda/act screen.
        'fs-backdrop': !current.image && !current.phase,
        'action-announcer__dim--phase': current.phase,
      }"
      :style="current.phase ? { '--phase-tone': `var(--phase-${current.phase})` } : undefined"
    />
    <transition name="announce">
      <div
        v-if="current && visible && !ourDefeatSubject && !current.cutin"
        class="action-announcer"
        :class="{
          'action-announcer--fast': fast,
          'action-announcer--marker': current.marker,
          'action-announcer--scene': current.scene,
          'action-announcer--defeat': shownDefeat,
          'action-announcer--defeat-ours': shownDefeat === 'ours',
          'action-announcer--enemy-defeat': !!enemyDefeat,
          'action-announcer--enemy-spell': enemyDefeat?.cause === 'spell',
          'action-announcer--threat': current.scene && current.effect === 'threat',
          'action-announcer--title': current.scene && !current.image,
          'action-announcer--phase': current.phase,
          'action-announcer--reel': current.reel,
        }"
        :style="announcerStyle"
        role="status"
        aria-live="polite"
      >
        <EnemyDefeatArt
          v-if="current.image && enemyDefeat"
          :key="current.seq"
          class="action-announcer__enemy-art"
          :src="thumbOf(current.image, 240)"
          :cause="enemyDefeat.cause"
          :delay-ms="enemyDefeat.finisherAtMs"
          :has-pre-shots="enemyDefeat.preShots > 0"
          :pre-shots="enemyDefeat.preShots"
          :strike-at-ms="enemyDefeat.strikeAtMs"
          :seed="current.seq"
        >
          <PlaybackFx
            v-if="enemyDefeat.preShots > 0"
            :kind="enemyDefeat.cause"
            :seed="current.seq"
            :amount="enemyDefeat.damage"
            :shots="enemyDefeat.preShots"
            :show-tokens="false"
          />
        </EnemyDefeatArt>
        <div
          v-else-if="current.image"
          class="action-announcer__art-wrap"
        >
          <img :src="thumbOf(current.image, 240)" alt="" class="action-announcer__art" />
          <PlaybackFx
            v-if="current.hitArtFx && isHitFx(current.effect)"
            :key="current.seq"
            :kind="current.effect"
            :damage="current.amount"
            :horror="current.horror"
            :ghost-image="thumbOf(current.image, 240)"
          />
          <span v-if="shownDefeat === 'ours'" class="action-announcer__stamp">{{ shownVerb || current.sentence }}</span>
        </div>
        <!-- Tokens revealed outside a test: the reel is the centrepiece; what they are is told once
             the last has stopped, its line's place kept meanwhile. -->
        <div v-else-if="current.reel" class="action-announcer__reel">
          <div v-if="current.actor" class="action-announcer__who">
            <img v-if="current.portrait" :src="current.portrait" alt="" class="action-announcer__portrait" />
            <span>{{ current.actor }}</span>
          </div>
          <h2 class="fs-title">{{ shownVerb }}</h2>
          <TokenReelRow :key="current.seq" :faces="current.faces" :bag="reelBag" :again="reelAgain" @landed="onReelLanded()" />
          <div class="action-announcer__sentence" :class="{ 'action-announcer__sentence--untold': !reelLanded }"><LogPartView v-for="(part, i) in current.parts ?? []" :key="i" :part="part" /></div>
          <div v-if="current.cause" class="action-announcer__cause">{{ current.cause }}</div>
        </div>
        <div v-else-if="current.faces.length > 0" class="action-announcer__tokens">
          <img v-for="(face, i) in current.faces" :key="i" :src="chaosTokenImage(face)" alt="" />
        </div>
        <!-- A scene with no card (a phase starting): its heading is the centrepiece, in the
             agenda/act screen's heading type (FocusStage's fs-eyebrow / fs-title). -->
        <div v-if="current.scene && !current.image && !current.reel" class="action-announcer__text">
          <span v-if="shownVerb" class="fs-eyebrow">{{ shownVerb }}</span>
          <!-- A phase is typed out, a letter at a time, over a thin ink rule. -->
          <template v-if="current.phase">
            <h2 class="fs-title" :aria-label="current.sentence"><span v-for="(ch, i) in [...current.sentence]" :key="i" class="action-announcer__key" :style="{ '--i': i }" aria-hidden="true">{{ ch }}</span></h2>
            <span class="action-announcer__rule" aria-hidden="true" />
          </template>
          <h2 v-else class="fs-title"><LogPartView v-for="(part, i) in current.parts ?? []" :key="i" :part="part" /><template v-if="!current.parts">{{ current.sentence }}</template></h2>
          <div v-if="current.cause" class="action-announcer__cause">{{ current.cause }}</div>
        </div>
        <div v-else-if="!current.reel" class="action-announcer__text">
          <div v-if="current.actor" class="action-announcer__who">
            <img v-if="current.portrait" :src="current.portrait" alt="" class="action-announcer__portrait" />
            <span>{{ current.actor }}</span>
          </div>
          <div v-if="shownVerb" class="action-announcer__verb">{{ shownVerb }}</div>
          <span v-if="enemyDefeat" class="action-announcer__defeat-rule" aria-hidden="true" />
          <div class="action-announcer__sentence"><template v-for="(part, i) in current.parts ?? []" :key="i">{{ part.tag === 'LogI18n' && part.contents[0] === 'log.testArithmetic' ? ' · ' : '' }}<LogPartView :part="part" /></template><template v-if="!current.parts">{{ current.sentence }}</template></div>
          <div v-if="current.cause" class="action-announcer__cause">{{ current.cause }}</div>
        </div>
      </div>
    </transition>
  </Teleport>
</template>

<style scoped>
.action-announcer {
  position: fixed;
  /* drawn above a board view transition's cards, as its dim (.action-announcer__dim) */
  view-transition-name: playback-announcer;
  /* The middle, centred on 40% of the height. */
  inset: 0 0 20% 0;
  margin: auto;
  width: fit-content;
  height: fit-content;
  z-index: 1100;
  display: flex;
  align-items: center;
  gap: 18px;
  min-width: 400px;
  max-width: min(600px, 92vw);
  padding: 14px 22px 14px 14px;
  border-radius: 12px;
  background: linear-gradient(180deg, rgba(29, 37, 51, 0.96), rgba(18, 24, 34, 0.96));
  border: 1.5px solid var(--gothic-brass-strong, #b89a5c);
  box-shadow: 0 14px 40px rgba(0, 0, 0, 0.65);
  pointer-events: none;
}

/* A shown row (재생 모달) beside the place it is about, by the copy of it holding the anchor
   name (components.css): just below it, else just above it, else in the middle. A marker
   (재생 단계진행) and a scene (재생 장면) stay in the middle.
   Chrome measures a try against the area beside the anchor, not the screen, so each try's
   insets are made empty (x1000) when the anchor lies off the screen -- scrolled out of the
   board -- and the try fails over to the middle; with no anchor at all, anchor()'s
   fallback values do the same. */
@supports (anchor-name: --x) {
  .action-announcer:not(.action-announcer--marker, .action-announcer--scene) {
    position-anchor: --playback-target;
    top: anchor(bottom, 100%);
    bottom: max(0px, calc((anchor(bottom, 100%) - 100%) * 1000));
    left: max(0px, calc(anchor(center, 0px) * -1000));
    right: max(0px, calc(anchor(center, 0px) * -1000));
    justify-self: anchor-center;
    align-self: start;
    margin: 10px 0 0;
    position-try-fallbacks: --playback-above, --playback-middle;
    /* Shown in the middle even when its anchor is clipped (the default would hide it). */
    position-visibility: always;
  }
}

@position-try --playback-above {
  top: max(0px, calc((anchor(top, 0px) - 100%) * 1000));
  bottom: anchor(top, 100%);
  left: max(0px, calc(anchor(center, 0px) * -1000));
  right: max(0px, calc(anchor(center, 0px) * -1000));
  justify-self: anchor-center;
  align-self: end;
  margin: 0 0 10px;
}

@position-try --playback-middle {
  inset: 0 0 20% 0;
  margin: auto;
  justify-self: normal;
  align-self: normal;
}

/* The card in the shape it lies in, its image's own: an agenda or act on its side, most
   cards upright. No crop and no rule by card type; the height is fixed so nothing jumps
   when the image loads. */
.action-announcer__art {
  width: auto;
  height: 168px;
  max-width: 240px;
  object-fit: contain;
  border-radius: 7px;
  flex: none;
}

.action-announcer__who {
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: 700;
  font-size: 1rem;
  color: #f7efde;
}

.action-announcer__portrait {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  object-fit: cover;
  border: 2px solid var(--gothic-brass-strong, #b89a5c);
}

.action-announcer__verb {
  margin-top: 6px;
  font-family: var(--gothic-serif);
  font-size: 1.8rem;
  font-weight: 800;
  color: var(--gothic-gold-bright);
}

.action-announcer__sentence {
  margin-top: 6px;
  font-family: "BonMyeongjo", "Noto Sans", Georgia, serif;
  font-size: 0.95rem;
  line-height: 1.75;
  color: #d8ccb0;
  word-break: keep-all;
}

/* Playback modals are non-interactive (pointer-events: none), so inline refs keep
   their antique prose look without advertising a hover pointer. */
.action-announcer :deep(.log-ref) {
  cursor: default;
}

/* Display headlines (markers and title scenes) drop the inline prose underline so the
   miniature seal sits beside a clean monumental title. */
.action-announcer--marker .action-announcer__sentence :deep(.log-ref__name),
.action-announcer--title .fs-title :deep(.log-ref__name) {
  text-decoration: none;
}

.action-announcer--marker .action-announcer__sentence :deep(.card-chip-thumb),
.action-announcer--title .fs-title :deep(.card-chip-thumb) {
  vertical-align: -0.18em;
}

.action-announcer__art-wrap {
  position: relative;
  flex: none;
  border-radius: 7px;
}

.action-announcer__art-wrap .action-announcer__art {
  display: block;
}

/* Several tokens wrap rather than widen the panel. */
.action-announcer__tokens {
  flex: none;
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 6px;
  max-width: 180px;
}
.action-announcer__tokens img {
  width: 84px;
  height: 84px;
}

/* Tokens on their reel. */
.action-announcer.action-announcer--reel {
  max-width: 96vw;
  padding: 0;
}
.action-announcer__reel {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
}
.action-announcer.action-announcer--reel .fs-title {
  font-size: 2.2rem;
}
.action-announcer__reel .token-reels {
  margin: 8px 0;
}
.action-announcer__reel .action-announcer__sentence {
  min-height: 1.6em;
}
.action-announcer__sentence--untold {
  visibility: hidden;
}

/* A scene: the card big in the middle over a dimmed board. An act or agenda is a
   landscape card, an enemy a portrait one: fit either. */
.action-announcer__blocker {
  position: fixed;
  inset: 0;
  z-index: 1099;
}

.action-announcer__dim {
  position: fixed;
  inset: 0;
  /* A board update that moves an entity runs a view transition (Game.vue), and its named board
     cards (investigators, enemies) are drawn above the whole page meanwhile, over this scene too:
     named, it is drawn in that layer as well, after them. */
  view-transition-name: playback-dim;
  z-index: 1098;
  pointer-events: none;
}

.action-announcer__dim:not(.fs-backdrop) {
  background: rgba(5, 8, 12, 0.55);
}

.action-announcer--scene .action-announcer__art {
  height: auto;
  max-width: 380px;
  max-height: 280px;
}

.action-announcer--scene .action-announcer__verb {
  font-size: 2.2rem;
}

.action-announcer--defeat .action-announcer__art {
  filter: grayscale(0.6);
}

/* An enemy defeated is the point: the stamp is gold. One of ours is a loss: red. */
.action-announcer--defeat .action-announcer__stamp {
  border-color: var(--usable);
  color: var(--usable);
  background: rgba(30, 22, 0, 0.55);
}

.action-announcer--defeat-ours .action-announcer__stamp {
  border-color: var(--threat);
  color: var(--threat);
  background: rgba(30, 0, 0, 0.6);
}

/* A loss, or a scene that is the scenario closing in (an agenda advancing): red. */
.action-announcer--defeat-ours,
.action-announcer--threat {
  border-color: var(--threat);
}

.action-announcer--defeat-ours .action-announcer__verb,
.action-announcer--threat .action-announcer__verb {
  color: var(--threat);
}

.action-announcer__dim--loss {
  background: radial-gradient(ellipse at center, rgba(60, 0, 0, 0.45), rgba(5, 8, 12, 0.7));
}

/* Enemy defeat dim: subtle candlelit brass wash (or deep violet wash for spell defeats). */
.action-announcer__dim.action-announcer__dim--enemy {
  background: radial-gradient(
    ellipse 58% 56% at 44% 50%,
    color-mix(in oklch, var(--usable) 16%, rgba(5, 8, 12, 0.65)),
    rgba(4, 6, 10, 0.78)
  );
  animation: announce-fade 360ms ease-out both;
}

.action-announcer__dim.action-announcer__dim--enemy-spell {
  background: radial-gradient(
    ellipse 58% 58% at 44% 50%,
    color-mix(in oklch, var(--mystic-dark) 26%, rgba(5, 6, 12, 0.7)),
    rgba(4, 5, 10, 0.84)
  );
}

.action-announcer--enemy-defeat {
  gap: 20px;
  padding: 16px 24px 16px 16px;
}

.action-announcer__enemy-art {
  --defeat-art-max-width: 360px;
  --defeat-art-max-height: 260px;
}

/* Hairline brass (or muted mystic) rule drawn under the enemy-defeat heading as it lands. */
.action-announcer__defeat-rule {
  display: block;
  width: 100%;
  height: 1px;
  margin-top: 7px;
  transform-origin: left center;
  background: linear-gradient(90deg, var(--gothic-brass-strong), transparent);
  opacity: 0;
  will-change: transform, opacity;
  animation: announce-defeat-rule 420ms calc(var(--defeat-at, 160ms) + 200ms) ease-out both;
}

.action-announcer--enemy-spell .action-announcer__defeat-rule {
  background: linear-gradient(
    90deg,
    color-mix(in oklch, var(--mystic) 72%, var(--usable)),
    color-mix(in oklch, var(--gothic-brass-strong) 45%, transparent),
    transparent
  );
}

@keyframes announce-defeat-rule {
  from {
    opacity: 0;
    transform: scaleX(0);
  }
  to {
    opacity: 0.88;
    transform: scaleX(1);
  }
}

.action-announcer__stamp {
  position: absolute;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%) rotate(-12deg);
  padding: 4px 14px;
  border: 3px solid var(--threat);
  border-radius: 4px;
  background: rgba(30, 0, 0, 0.55);
  color: var(--threat);
  font-family: var(--gothic-serif);
  font-size: 1.6rem;
  font-weight: 900;
  white-space: nowrap;
  /* Over a killing shot's FX layer. */
  z-index: 6;
}

.action-announcer__cause {
  margin-top: 3px;
  font-size: 0.8rem;
  color: color-mix(in oklch, var(--usable) 80%, white);
}

/* A scene with no card: no panel, the heading floats on the dim as on the agenda/act
   screen, bigger, and its title tracks in (letters drawing together out of a blur). */
.action-announcer--title {
  justify-content: center;
  text-align: center;
  background: none;
  border: 0;
  box-shadow: none;
  text-shadow: 0 2px 8px rgba(0, 0, 0, 0.9);
}

.action-announcer--title .action-announcer__text {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.action-announcer--title .fs-eyebrow {
  font-size: 0.95rem;
}

/* Only opacity and transform move here: they stay on the compositor, so a scene never
   re-lays out or repaints the card-heavy board under it (letter-spacing did, every frame). */
.action-announcer--title .fs-title {
  font-size: 3.4rem;
  animation: announce-title-in 0.6s cubic-bezier(0.2, 0.8, 0.2, 1) both;
}

@keyframes announce-title-in {
  from {
    opacity: 0;
    transform: scale(1.06);
  }
}

/* A phase starting: a flat dark in the phase's tone (no lit centre), the name typed out
   in parchment, a thin ink rule drawn under it. */
.action-announcer__dim.action-announcer__dim--phase {
  background: color-mix(in srgb, var(--phase-tone) 14%, rgba(4, 5, 7, 0.9));
  will-change: opacity;
  animation: announce-fade 0.4s ease-out both;
}

.action-announcer--phase {
  text-shadow: 0 3px 10px rgba(0, 0, 0, 0.95);
}

.action-announcer--phase .fs-eyebrow {
  font-family: var(--gothic-serif);
  font-weight: 400;
  letter-spacing: 0.4em;
  color: color-mix(in srgb, var(--phase-tone) 30%, #8a7f6a);
  animation: announce-fade 0.5s 0.2s both;
}

.action-announcer--phase .fs-title {
  font-weight: 700;
  letter-spacing: 0.14em;
  color: #d9ccb0;
  animation: none;
}

.action-announcer__key {
  display: inline-block;
  will-change: opacity, transform;
  animation: announce-key 0.12s calc(0.25s + var(--i) * 0.16s) ease-out both;
}

@keyframes announce-key {
  from {
    opacity: 0;
    transform: translateY(-4px);
  }
}

.action-announcer__rule {
  display: block;
  width: 220px;
  height: 1px;
  margin: 6px auto 0;
  background: linear-gradient(90deg, transparent, color-mix(in srgb, var(--phase-tone) 55%, #6d6250), transparent);
  will-change: transform;
  animation: announce-rule 0.7s 0.5s ease-out both;
}

@keyframes announce-rule {
  from {
    opacity: 0;
    transform: scaleX(0);
  }
}

@keyframes announce-fade {
  from { opacity: 0; }
}

/* Phone: a compact panel, narrower than the screen, so it can sit beside its place on the
   map (min-width 400px never fit a phone and always fell back to the middle). */
@media (max-width: 1100px) {
  .action-announcer {
    min-width: 0;
    max-width: min(340px, 92vw);
    gap: 10px;
    padding: 8px 12px 8px 8px;
  }
  .action-announcer__art {
    height: 84px;
    max-width: 120px;
  }
  .action-announcer__portrait {
    width: 24px;
    height: 24px;
  }
  .action-announcer__who {
    font-size: 0.86rem;
  }
  .action-announcer__verb {
    margin-top: 2px;
    font-size: 1.15rem;
  }
  /* A scene's card (up to 380px) is wider than the panel here: the card above its words,
     no wider than the panel. Side by side, the card overflowed the screen and the words
     were left one character wide. */
  .action-announcer--scene {
    flex-direction: column;
    text-align: center;
  }
  .action-announcer--scene .action-announcer__art {
    max-width: 100%;
    max-height: 36vh;
  }
  .action-announcer--enemy-defeat {
    gap: 12px;
    padding: 14px 14px;
  }
  .action-announcer__enemy-art {
    --defeat-art-max-width: 100%;
    --defeat-art-max-height: 34vh;
    margin-bottom: 4px;
  }
  .action-announcer__defeat-rule {
    transform-origin: center center;
    margin: 5px auto 0;
    background: linear-gradient(90deg, transparent, var(--gothic-brass-strong), transparent);
  }
  .action-announcer--enemy-spell .action-announcer__defeat-rule {
    background: linear-gradient(
      90deg,
      transparent,
      color-mix(in oklch, var(--mystic) 76%, var(--usable)),
      transparent
    );
  }
}

@media (prefers-reduced-motion: reduce) {
  .action-announcer--title .fs-title,
  .action-announcer__key,
  .action-announcer__rule,
  .action-announcer__dim--enemy {
    animation: none;
  }
  .action-announcer__defeat-rule {
    animation: none;
    opacity: 0.88;
    transform: scaleX(1);
  }
}

/* The game moving on (a round, a turn): the line itself is the headline. */
.action-announcer--marker {
  justify-content: center;
  text-align: center;
}

.action-announcer--marker .action-announcer__sentence {
  font-family: var(--gothic-serif);
  font-size: 2rem;
  font-weight: 800;
  color: var(--gothic-gold-bright);
}

.action-announcer--fast .announce-enter-active,
.announce-leave-active {
  transition: opacity 0.2s ease, transform 0.2s ease;
}

.action-announcer--fast.announce-enter-active,
.action-announcer--fast.announce-leave-active {
  transition-duration: 0.1s;
}

.announce-enter-from,
.announce-leave-to {
  opacity: 0;
  transform: translateY(10px) scale(0.97);
}

.our-defeat-leave-active {
  transition: opacity 0.2s ease;
}

.our-defeat-leave-to {
  opacity: 0;
}
</style>
