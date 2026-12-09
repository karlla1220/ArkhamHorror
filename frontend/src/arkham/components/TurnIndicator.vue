<script lang="ts" setup>
/* Whose turn it is, and whom the table is waiting on (the board's top-left corner).
 *
 * While another seat decides, a ring turns around their portrait and a read-only
 * copy of what they are looking at unfolds beside it, so nobody sits in front of a
 * board that merely stopped. The question map holds every seat's question, so the
 * copy needs nothing from the server. Agenda and act resolutions are not copied:
 * AgendaActAdvanceSpotlight already shows those to the whole table. */
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useActionHub } from '@/arkham/composables/useActionHub'
import { findAgendaActAdvance, type SeatQuestionSummary } from '@/arkham/interpreter'
import { seatDoing, seatMirrorRows } from '@/arkham/seatWaiting'
import { portraitImage } from '@/arkham/cardImages'
import { agendaActChoice, sharedLeadChoice } from '@/arkham/leadChoice'
import { localizedInvestigatorName } from '@/arkham/investigatorName'
import type { Game } from '@/arkham/types/Game'
import { useDbCardStore } from '@/stores/dbCards'
import { useSharedFocus } from '@/arkham/composables/useSharedFocus'

const props = defineProps<{ game: Game; playerId: string }>()
const { t } = useI18n()
const dbCards = useDbCardStore()
const { hub } = useActionHub(() => props.game, () => props.playerId)

const MIRROR_ROWS = 5

const multi = computed(() => Object.keys(props.game.investigators).length > 1)

// The seat the table is on: mine when I have something to answer, else whoever does.
const activeSeat = computed<SeatQuestionSummary | null>(() => {
  const seats = hub.value.seatQuestions.filter((s) => s.choiceCount > 0)
  return seats.find((s) => s.isCurrentPlayer) ?? seats[0] ?? null
})
// Waiting is someone else deciding something; their ordinary action turn is just their turn.
const waitingOn = computed<SeatQuestionSummary | null>(() => {
  const seat = activeSeat.value
  return seat && !seat.isCurrentPlayer && seat.windowKind !== 'action' ? seat : null
})

const turnInvestigator = computed(() =>
  props.game.phase === 'InvestigationPhase' ? props.game.investigators[props.game.activeInvestigatorId] ?? null : null,
)

const subject = computed(() => {
  const seat = activeSeat.value
  // A test is the tested investigator's, whoever else may commit to it; a player window
  // open to every seat is still the turn investigator's turn. A trigger within the test
  // is the triggering seat's to decide, and the line says so.
  if (seat?.windowKind === 'skillTest' && props.game.skillTest && !(seat.hasReaction || seat.hasForced || seat.hasFast)) {
    return props.game.investigators[props.game.skillTest.investigator] ?? null
  }
  if (seat?.windowKind === 'action' && turnInvestigator.value) return turnInvestigator.value
  const inv = seat?.investigatorId ? props.game.investigators[seat.investigatorId] : turnInvestigator.value
  return inv ?? null
})

const mine = computed(() => subject.value?.playerId === props.playerId)


const line = computed(() => {
  const seat = activeSeat.value
  if (seat && seat.windowKind !== 'action') return seatDoing(seat, t)
  const inv = subject.value
  return inv ? t('hud.turn.actionsLeft', { count: inv.remainingActions }) : ''
})

const name = computed(() => (subject.value ? localizedInvestigatorName(subject.value.name.title) : ''))

// What they are looking at. Not their whole action turn, not a test (its own screen
// is shared), not an agenda or act being resolved (the spotlight shows it).
const mirror = computed(() => {
  const seat = waitingOn.value
  if (!seat || seat.windowKind === 'action' || seat.windowKind === 'skillTest') return []
  // Shown in full by the agenda/act spotlight or the lead's shared choice modal.
  if (
    findAgendaActAdvance(props.game, seat.playerId) ||
    sharedLeadChoice(props.game, props.playerId) === seat.playerId ||
    agendaActChoice(props.game, props.playerId)?.lead === seat.playerId
  ) return []
  return seatMirrorRows(props.game, seat.playerId, t, dbCards)
})

/* The card the chooser is looking at (shared focus), in one fixed place beside the copy
 * so it does not jump as they move between options; the row it belongs to is marked.
 * My own hover opens the ordinary overlay, and this one steps back meanwhile. */
const sharedFocus = useSharedFocus()
const peer = computed(() => {
  const seat = waitingOn.value
  return seat && mirror.value.length > 0 ? sharedFocus?.peers.value[seat.playerId] ?? null : null
})
const watchedRow = (row: { ids: string[]; art: string | undefined }) => {
  const p = peer.value
  return !!p && ((!!p.entityId && row.ids.includes(p.entityId)) || (!!p.art && row.art === p.art))
}

const collapsed = ref(false)
watch(() => (peer.value && !collapsed.value ? waitingOn.value?.playerId ?? null : null), (id) => {
  if (sharedFocus) sharedFocus.mirrored.value = id
}, { immediate: true })
// A new wait opens the copy again.
watch(() => waitingOn.value?.playerId ?? null, () => {
  collapsed.value = false
})
</script>

<template>
  <div v-if="multi && subject" class="turn-indicator" :class="{ 'turn-indicator--waiting': waitingOn, 'turn-indicator--mine': mine, 'turn-indicator--mirror': mirror.length > 0 && !collapsed }" role="status">
    <div class="turn-indicator__face">
      <span v-if="waitingOn" class="turn-indicator__ring" aria-hidden="true" />
      <img :src="portraitImage(subject.cardCode)" alt="" class="turn-indicator__portrait" />
    </div>
    <div class="turn-indicator__body">
      <div class="turn-indicator__head">
        <span class="turn-indicator__name">{{ mine ? t('hud.turn.mine') : name }}</span>
        <span class="turn-indicator__line" :class="{ 'turn-indicator__line--busy': waitingOn }">{{ line }}</span>
        <button
          v-if="mirror.length > 0"
          type="button"
          class="turn-indicator__toggle"
          @click="collapsed = !collapsed"
        >{{ collapsed ? t('hud.turn.expand') : t('hud.turn.collapse') }}</button>
      </div>
      <div v-if="mirror.length > 0 && !collapsed" class="turn-indicator__mirror">
        <div
          v-for="row in mirror.slice(0, MIRROR_ROWS)"
          :key="row.key"
          class="turn-indicator__row"
          :class="{ 'turn-indicator__row--watched': watchedRow(row) }"
          :data-image-id="row.art"
          data-card-overlay-above="true"
        >
          <span class="turn-indicator__art" :style="row.image ? { backgroundImage: `url(${row.image})` } : undefined" aria-hidden="true" />
          <span class="turn-indicator__title" v-html="row.title" />
          <span v-if="watchedRow(row)" class="turn-indicator__eye" aria-hidden="true">👁</span>
        </div>
        <div v-if="mirror.length > MIRROR_ROWS" class="turn-indicator__more">{{ t('hud.turn.more', { count: mirror.length - MIRROR_ROWS }) }}</div>
        <div class="turn-indicator__note">{{ t('hud.turn.mirrorNote', { name }) }}</div>
      </div>
    </div>
    <div v-if="peer && !collapsed" class="turn-indicator__peer" :class="{ 'turn-indicator__peer--under': sharedFocus?.local.value }">
      <span class="turn-indicator__caption">{{ t('hud.turn.peerLooking', { name }) }}</span>
      <img :src="peer.image" alt="" />
    </div>
  </div>
</template>

<style scoped>
.turn-indicator {
  position: absolute;
  left: 12px;
  top: 12px;
  z-index: 24;
  display: flex;
  align-items: flex-start;
  gap: 10px;
  pointer-events: none;
  max-width: calc(100% - 24px);
}
/* A fixed width while the copy is open, so the chooser's card beside it holds still. */
.turn-indicator--mirror .turn-indicator__body {
  width: 284px;
  box-sizing: border-box;
}
.turn-indicator__face {
  position: relative;
  flex: none;
  width: 48px;
  height: 48px;
}
.turn-indicator__portrait {
  width: 48px;
  height: 48px;
  border-radius: 50%;
  object-fit: cover;
  object-position: 50% 20%;
  border: 2.5px solid var(--gothic-brass-strong, #b89a5c);
  box-sizing: border-box;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.6);
}
.turn-indicator--mine .turn-indicator__portrait {
  border-color: #7fd18b;
}
.turn-indicator--waiting .turn-indicator__portrait {
  border-color: rgba(127, 180, 255, 0.5);
}
.turn-indicator__ring {
  position: absolute;
  inset: -4px;
  border-radius: 50%;
  border: 3px solid transparent;
  border-top-color: #7fb4ff;
  border-right-color: #7fb4ff;
  animation: turn-indicator-spin 1.1s linear infinite;
}
@keyframes turn-indicator-spin {
  to { transform: rotate(360deg); }
}
@media (prefers-reduced-motion: reduce) {
  .turn-indicator__ring { animation: none; border-color: #7fb4ff; }
}
.turn-indicator__body {
  pointer-events: auto;
  min-width: 0;
  padding: 5px 10px 7px;
  border-radius: 8px;
  border: 1.5px solid var(--gothic-brass-strong, #b89a5c);
  background: linear-gradient(180deg, var(--gothic-obsidian-top, #1d2533), var(--gothic-obsidian-bottom, #121822));
  box-shadow: 0 8px 22px rgba(0, 0, 0, 0.55);
  color: #ece0c6;
}
.turn-indicator--mine .turn-indicator__body { border-color: #7fd18b; }
.turn-indicator--waiting .turn-indicator__body { border-color: #7fb4ff; }
.turn-indicator__head {
  display: flex;
  align-items: baseline;
  gap: 7px;
  flex-wrap: wrap;
}
.turn-indicator__name {
  font-size: 0.82rem;
  font-weight: 800;
  color: #f3d999;
}
.turn-indicator--mine .turn-indicator__name { color: #9be3a3; }
.turn-indicator--waiting .turn-indicator__name { color: #a9cbff; }
.turn-indicator__line {
  font-size: 0.72rem;
  color: #b9c2d0;
}
.turn-indicator__line--busy::after {
  content: '···';
  display: inline-block;
  width: 1.1em;
  /* Revealed by clipping, never by width: the panel keeps its size. */
  animation: turn-indicator-dots 1.2s steps(3, end) infinite;
  vertical-align: bottom;
}
@keyframes turn-indicator-dots {
  from { clip-path: inset(0 100% 0 0); }
  to { clip-path: inset(0 0 0 0); }
}
.turn-indicator__toggle {
  all: unset;
  cursor: pointer;
  margin-left: auto;
  font-size: 0.68rem;
  color: #c9b88f;
}
.turn-indicator__mirror {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-top: 6px;
  max-height: 260px;
  overflow-y: auto;
}
/* Shaped like the HUD's asset tiles: an art band fading out under the name. */
.turn-indicator__row {
  position: relative;
  display: flex;
  align-items: center;
  height: 42px;
  border-radius: 6px;
  border: 1.5px solid #3a4355;
  background: #1b2230;
  overflow: hidden;
  font-size: 0.76rem;
  flex: none;
}
.turn-indicator__art {
  position: absolute;
  inset: 0 auto 0 0;
  width: 96px;
  background-size: cover;
  background-position: 50% 22%;
  -webkit-mask-image: linear-gradient(90deg, #000 45%, transparent);
  mask-image: linear-gradient(90deg, #000 45%, transparent);
  opacity: 0.85;
}
.turn-indicator__title {
  position: relative;
  padding: 0 28px 0 56px;
  font-weight: 700;
  text-shadow: 0 1px 3px #000;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.turn-indicator__row--watched {
  border-color: #7fb4ff;
  box-shadow: 0 0 0 1px rgba(127, 180, 255, 0.55), 0 0 12px rgba(127, 180, 255, 0.35);
}
.turn-indicator__eye {
  position: absolute;
  right: 7px;
  font-size: 0.8rem;
}
.turn-indicator__peer {
  pointer-events: none;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
  transition: opacity 0.15s;
}
.turn-indicator__peer--under { opacity: 0.35; }
.turn-indicator__caption {
  font-size: 0.7rem;
  font-weight: 700;
  color: #cfe2ff;
  background: rgba(18, 24, 34, 0.92);
  border: 1px solid #7fb4ff;
  border-radius: 999px;
  padding: 2px 10px;
  white-space: nowrap;
}
.turn-indicator__peer img {
  width: 168px;
  border-radius: 10px;
  border: 2px solid #7fb4ff;
  box-shadow: 0 14px 40px rgba(0, 0, 0, 0.8);
}
.turn-indicator__more,
.turn-indicator__note {
  font-size: 0.68rem;
  color: #9aa6b8;
}
</style>
