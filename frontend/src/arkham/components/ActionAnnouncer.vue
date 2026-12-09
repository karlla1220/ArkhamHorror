<script lang="ts" setup>
import { computed, inject, onBeforeUnmount, ref, watch, type Ref } from 'vue'
import { findAgendaActAdvance } from '@/arkham/interpreter'
import { useActionHub } from '@/arkham/composables/useActionHub'
import { agendaActChoice } from '@/arkham/leadChoice'
import { useI18n } from 'vue-i18n'
import { cardImage, portraitImage } from '@/arkham/cardImages'
import { localizedInvestigatorName } from '@/arkham/investigatorName'
import { renderLogPart } from '@/arkham/logTranscript'
import { logNews } from '@/arkham/logNews'
import type { Game } from '@/arkham/types/Game'
import type { LogEntry, LogPart, LogRef } from '@/arkham/types/GameLog'
import { useDbCardStore } from '@/stores/dbCards'
import { useSkillTestIntro } from '@/arkham/composables/useSkillTestIntro'

/* What another investigator just did, big in the middle of the board, the way a
 * card game shows the opponent's move: "Roland Banks — Move → Hallway",
 * "Roland Banks — Play card" with the card. Read from the game log, so it is
 * what actually happened (a move made by clicking the map included), never a
 * guess about what someone is about to do.
 *
 * Not shown for the seat being viewed (it did the thing itself), nor for an
 * action that opened a skill test: SkillTestIntro already says that one. Never
 * blocks: a queue that shows each for 1.5 s, speeds up once three are waiting,
 * and keeps only the last three once eight are, and waits while a revelation or
 * another blocking result holds the screen. */
const props = defineProps<{ game: Game; playerId: string }>()

const { t } = useI18n()
const dbCards = useDbCardStore()
const gameLog = inject<Ref<readonly LogEntry[]>>('gameLog', ref([]))
const uiLock = inject<Ref<boolean>>('uiLock', ref(false))
// The seat on screen: in a multihanded game, switching tabs changes this, not playerId.
const selectedSeat = inject<Ref<string> | null>('selectedSeatPlayerId', null)
const viewedPlayerId = () => selectedSeat?.value || props.playerId
const intro = useSkillTestIntro()
// This seat has something to answer that is not its own action turn (an encounter draw, a
// damage split): another seat's news would sit on top of it. Held until it is answered.
const { hub } = useActionHub(() => props.game, () => props.playerId)
const ownPrompt = computed(() => hub.value.windowKind !== 'action' && hub.value.allChoices.length > 0)
// Cut off by this seat's own question: told again once it is answered, not lost -- once.
let cutByPrompt = false
// Pacing only: questions often come one after another (a damage split, then the next),
// and an announcement in every gap would flash. Nothing is decided by it.
let promptClearedAt = 0
const PROMPT_SETTLE_MS = 1200
watch(ownPrompt, (on) => {
  if (!on) {
    promptClearedAt = Date.now()
    return
  }
  if (visible.value) cutByPrompt = true
  cut.value = true
  visible.value = false
})
// An agenda or act on its spotlight (a seat is asked to resolve it) is read first, as a reveal is.
const advanceShowing = computed(
  () =>
    Object.keys(props.game.question ?? {}).some((pid) => findAgendaActAdvance(props.game, pid) !== null) ||
    agendaActChoice(props.game, props.playerId) !== null,
)

const NORMAL_MS = 1500
const FAST_MS = 500
const FAST_AT = 3
const DROP_AT = 8
const KEEP_LAST = 3
const FADE_MS = 220
const SETTLE_MS = 350

// Engine "mechanic" lines that are still something a player chose to do.
// (An enemy engaging is the enemy's doing, so log.engages is not one of them. A
// treachery drawn is otherwise seen only by the investigator who drew it.)
const ANNOUNCED_MECHANICS = new Set([
  'log.evades',
  'log.gainsResources',
  'log.resigns',
  'log.drawsTreachery',
  'log.eliminated',
])
// A draw is told to the drawer alone; the others hear only that cards were drawn.
const DRAW_KEYS = new Set(['log.drawsCard', 'log.drawsCardFrom'])
/* Damage and horror landing on an investigator or on an asset they control: how an
 * assignment came out ("Leo De Luca 1 damage · Roland Banks 1 horror"). One line per
 * target from the engine; one announcement per owner here. A test's failure is news
 * too, so these are not held back as a test's result. */
const DAMAGE_KEYS = new Set([
  'log.takesDamage',
  'log.takesDamageFrom',
  'log.takesHorror',
  'log.takesHorrorFrom',
  'log.takesDamageAndHorror',
  'log.takesDamageAndHorrorFrom',
])
/* The engine files every row written while a test is open under that test's block
 * (a group path with a skillTest: segment): its result ("evaded the Ghoul") and a
 * reaction to it chosen on the test screen, which can arrive after skillTest is gone. */
const inTestBlock = (entry: LogEntry) => entry.group?.id.split('/').some((k) => k.startsWith('skillTest:')) ?? false

function keyOf(entry: LogEntry): string | null {
  const head = entry.body.find((p) => p.tag === 'LogI18n')
  return head?.tag === 'LogI18n' ? head.contents[0] : null
}

interface Announcement {
  key: string
  count: number
  // The log rows it tells; an undo that takes any of them back takes it off the queue.
  seqs: number[]
  // Already cut short once by this seat's own question.
  recut?: boolean
  actorId: string
  groupId: string | null
  // The engine step it was written under: one answer's doing.
  step: number | null
  queuedAt: number
  actor: string
  portrait: string | null
  verb: string
  sentence: string
  image: string | null
}

const current = ref<Announcement | null>(null)
const visible = ref(false)
// Cut, not faded, when a skill test's cause card needs the middle of the screen.
const cut = ref(false)
const fast = ref(false)
const waiting = ref(0)
const queue: Announcement[] = []
let burst = false
// The log as last seen, seq -> row signature.
let lastSigs = new Map<number, string>()
let primed = false
// Where the game is, as the log itself tells it (an entry's context is not filled in):
// nothing before the first round heading is news (setup placing investigators), and
// the upkeep phase's resource for everyone is not anybody's move.
let started = false
let phase: string | null = null
let pumping = false
let alive = true

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

function refOf(part: LogPart | undefined): LogRef | null {
  return part?.tag === 'LogRefPart' ? part.contents : null
}

function follow(entry: LogEntry) {
  const key = keyOf(entry)
  if (key === 'log.round') started = true
  if (key?.startsWith('log.phase.')) phase = key
}
/* A long round's headings can lie before the tail a page loads: where the log does not
 * say, the game does. It starts in the campaign phase, and its phase names the log's. */
const PHASE_KEYS: Record<string, string> = {
  MythosPhase: 'log.phase.mythos',
  InvestigationPhase: 'log.phase.investigation',
  EnemyPhase: 'log.phase.enemy',
  UpkeepPhase: 'log.phase.upkeep',
}
function followLog(entries: readonly LogEntry[]) {
  started = false
  phase = null
  entries.forEach(follow)
  if (props.game.phase !== 'CampaignPhase') started = true
  phase ??= PHASE_KEYS[props.game.phase] ?? null
}

// Whose damage it is: the investigator hit, or the controller of the asset hit.
function damageOwner(ref: LogRef | null): string | null {
  if (!ref?.entityId) return null
  if (ref.kind === 'RefInvestigator') return ref.entityId
  if (ref.kind === 'RefAsset') return props.game.assets?.[ref.entityId]?.controller ?? null
  return null
}

function toAnnouncement(entry: LogEntry): Announcement | null {
  const head = entry.body.find((p) => p.tag === 'LogI18n')
  if (!head || head.tag !== 'LogI18n') return null
  const [key, vars] = head.contents
  if (!started) return null
  const draw = DRAW_KEYS.has(key)
  const damage = DAMAGE_KEYS.has(key)
  if (entry.kind !== 'Action' && !ANNOUNCED_MECHANICS.has(key) && !draw && !damage) return null
  if (draw && phase === 'log.phase.upkeep') return null
  if (key === 'log.gainsResources' && phase === 'log.phase.upkeep') return null
  const actorId = damage ? damageOwner(refOf(vars.target)) : refOf(vars.investigator)?.entityId
  if (!actorId) return null
  const actor = props.game.investigators[actorId]
  if (!actor || actor.playerId === viewedPlayerId()) return null
  // A resign is eliminated right after; the resign line already said it.
  if (key === 'log.eliminated' && actor.resigned) return null
  // Being knocked out, or hurt, is news even when a test did it.
  const newsAnyway = key === 'log.eliminated' || damage
  // During a test the skill test screen lists what the other seats do ("During this test"):
  // not announced again once it is over.
  if ((props.game.skillTest || inTestBlock(entry)) && !newsAnyway) return null
  const art = Object.entries(vars)
    .filter(([name]) => name !== 'investigator')
    .map(([, part]) => refOf(part))
    .find((ref) => ref?.cardCode && !ref.faceDown)?.cardCode
    ?? entry.source?.cardCode
    ?? null
  const verbKey = `hud.announce.verb.${draw ? 'drawsCard' : damage ? 'damage' : key.replace(/^log\./, '')}`
  const verb = t(verbKey)
  return {
    key: draw ? 'draw' : damage ? 'damage' : key,
    count: 1,
    seqs: [entry.seq],
    actorId,
    groupId: entry.group?.id ?? null,
    step: entry.step,
    queuedAt: Date.now(),
    actor: localizedInvestigatorName(actor.name.title),
    portrait: portraitImage(actor.cardCode),
    verb: verb === verbKey ? '' : verb,
    sentence: draw
      ? t('hud.announce.drewCards', { count: 1 }, 1)
      : entry.body.map((part) => renderLogPart(part, { t, dbCards, playerId: props.playerId })).join(''),
    image: art && !draw ? cardImage(art) : null,
  }
}

async function pump() {
  if (pumping) return
  pumping = true
  try {
    while (alive && queue.length > 0) {
      if (
        uiLock.value ||
        intro.pending.value ||
        advanceShowing.value ||
        ownPrompt.value ||
        Date.now() - promptClearedAt < PROMPT_SETTLE_MS
      ) {
        await wait(150)
        continue
      }
      // Pacing only: a moment after it came in, so a line does not pop up mid-click.
      const settle = queue[0].queuedAt + SETTLE_MS - Date.now()
      if (settle > 0) {
        await wait(settle)
        continue
      }
      const next = queue.shift()!
      const after = queue[0]
      // "Used the Parlor's ability" says less than the resign the same answer brought.
      if (
        next.key === 'log.activatesAbility' &&
        after?.actorId === next.actorId &&
        next.step !== null &&
        after.step === next.step
      ) {
        after.image ??= next.image
        trace('dropped: specific line follows', next)
        continue
      }
      // Once a backlog has built up, keep moving fast until it is cleared.
      if (queue.length + 1 >= FAST_AT) burst = true
      fast.value = burst
      current.value = next
      waiting.value = queue.length
      cut.value = false
      visible.value = true
      await wait(fast.value ? FAST_MS : NORMAL_MS)
      visible.value = false
      if (cutByPrompt) {
        cutByPrompt = false
        if (!next.recut) queue.unshift({ ...next, recut: true })
        continue
      }
      await wait(fast.value ? FADE_MS / 2 : FADE_MS)
    }
  } finally {
    current.value = null
    waiting.value = 0
    pumping = false
    burst = false
  }
}

// Dev only: why each new entry was or was not announced (window.__announceTrace).
function trace(what: string, detail: unknown) {
  if (!import.meta.env.DEV) return
  const w = window as unknown as { __announceTrace?: unknown[] }
  ;(w.__announceTrace ??= []).push({ at: Date.now(), what, detail })
}

watch(gameLog, (entries) => {
  const { sigs, kept, rewound, fresh } = logNews(lastSigs, entries)
  // Undone before it was told: it did not happen.
  for (let i = queue.length - 1; i >= 0; i--) if (queue[i].seqs.some((q) => q > kept)) queue.splice(i, 1)
  waiting.value = queue.length
  lastSigs = sigs
  if (rewound) followLog(entries)
  // The log a page opens with is history, not news.
  if (!primed) {
    primed = entries.length > 0
    followLog(entries)
    return
  }
  if (fresh.length === 0) return
  for (const entry of fresh) {
    const a = toAnnouncement(entry)
    follow(entry)
    trace(a ? 'queued' : 'skipped', { seq: entry.seq, kind: entry.kind, body: entry.body[0] })
    if (!a) continue
    const last = queue[queue.length - 1]
    // One assignment's lines (an ally's damage, the investigator's horror) are one announcement.
    if (a.key === 'damage' && last?.key === 'damage' && last.actorId === a.actorId) {
      last.sentence += ` · ${a.sentence}`
      last.seqs.push(...a.seqs)
      continue
    }
    if (a.key === 'draw' && last?.key === 'draw' && last.actorId === a.actorId) {
      last.seqs.push(...a.seqs)
      last.count += 1
      last.sentence = t('hud.announce.drewCards', { count: last.count }, last.count)
      continue
    }
    // A card play's own line heads its group but is written after the group's
    // members (a forced effect it set off): put it back in front of them.
    const firstOfGroup = entry.group?.role === 'GroupHeader' ? queue.findIndex((q) => q.groupId !== null && (q.groupId === a.groupId || q.groupId.startsWith(`${a.groupId}/`))) : -1
    if (firstOfGroup >= 0) {
      queue.splice(firstOfGroup, 0, a)
    } else queue.push(a)
  }
  if (queue.length >= DROP_AT) queue.splice(0, queue.length - KEEP_LAST)
  waiting.value = queue.length
  void pump()
})

// A skill test's cause card takes the middle of the screen: get out of its way.
watch(intro.pending, (on) => {
  if (!on) return
  cut.value = true
  visible.value = false
})

primed = gameLog.value.length > 0
lastSigs = logNews(new Map(), gameLog.value).sigs
followLog(gameLog.value)

onBeforeUnmount(() => {
  alive = false
})
</script>

<template>
  <Teleport to="body">
    <transition name="announce" :css="!cut">
      <div
        v-if="current && visible"
        class="action-announcer"
        :class="{ 'action-announcer--fast': fast }"
        role="status"
        aria-live="polite"
      >
        <img v-if="current.image" :src="current.image" alt="" class="action-announcer__art" />
        <div class="action-announcer__text">
          <div class="action-announcer__who">
            <img v-if="current.portrait" :src="current.portrait" alt="" class="action-announcer__portrait" />
            <span>{{ current.actor }}</span>
          </div>
          <div v-if="current.verb" class="action-announcer__verb">{{ current.verb }}</div>
          <div class="action-announcer__sentence">{{ current.sentence }}</div>
        </div>
        <span v-if="waiting > 0" class="action-announcer__queue">{{ t('hud.announce.waiting', { count: waiting }) }}</span>
      </div>
    </transition>
  </Teleport>
</template>

<style scoped>
.action-announcer {
  position: fixed;
  left: 50%;
  top: 40%;
  transform: translate(-50%, -50%);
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

.action-announcer__art {
  width: 120px;
  height: 168px;
  object-fit: cover;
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
  color: var(--gothic-gold-bright, #f3d999);
}

.action-announcer__sentence {
  margin-top: 4px;
  font-size: 0.95rem;
  color: #d8ccb0;
}

.action-announcer__queue {
  position: absolute;
  top: -10px;
  right: 12px;
  padding: 2px 10px;
  border-radius: 999px;
  font-size: 0.72rem;
  font-weight: 800;
  color: #1d1608;
  background: var(--gothic-gold-bright, #f3d999);
}

.action-announcer--fast .action-announcer__queue {
  background: #ffb36b;
}

.announce-enter-active,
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
  transform: translate(-50%, calc(-50% + 10px)) scale(0.97);
}
</style>
