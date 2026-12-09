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
import { findAgendaActAdvance, interpretGameChoices, type SeatQuestionSummary } from '@/arkham/interpreter'
import { formatChoiceTitle, resolveEntityThumbnailUrl } from '@/arkham/interpreter/choiceDisplay'
import { portraitImage } from '@/arkham/cardImages'
import { agendaActChoice, sharedLeadChoice } from '@/arkham/leadChoice'
import { localizedInvestigatorName } from '@/arkham/investigatorName'
import type { Game } from '@/arkham/types/Game'
import { useDbCardStore } from '@/stores/dbCards'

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
  // open to every seat is still the turn investigator's turn.
  if (seat?.windowKind === 'skillTest' && props.game.skillTest) {
    return props.game.investigators[props.game.skillTest.investigator] ?? null
  }
  if (seat?.windowKind === 'action' && turnInvestigator.value) return turnInvestigator.value
  const inv = seat?.investigatorId ? props.game.investigators[seat.investigatorId] : turnInvestigator.value
  return inv ?? null
})

const mine = computed(() => subject.value?.playerId === props.playerId)

function doing(seat: SeatQuestionSummary): string {
  if (seat.hasForced) return t('hud.turn.doing.forced')
  if (seat.hasReaction) return t('hud.turn.doing.reaction')
  switch (seat.windowKind) {
    case 'damageAssignment': return t('hud.turn.doing.damage')
    case 'skillTest': return t('hud.turn.doing.skillTest')
    case 'action': return t('hud.turn.doing.action')
    case 'fast': return t('hud.turn.doing.fast')
    default: return t('hud.turn.doing.choosing')
  }
}

const line = computed(() => {
  const seat = activeSeat.value
  if (seat && seat.windowKind !== 'action') return doing(seat)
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
  const choices = interpretGameChoices(props.game, seat.playerId).allChoices
  // A hand (a mulligan), a deck being searched: theirs to see, not the table's.
  const hidden = (r: (typeof choices)[number]['targetRef']) => r !== null && (r.inHand || (r.kind === 'card' && !r.inPlay))
  if (choices.some((c) => hidden(c.sourceRef) || hidden(c.targetRef))) return []
  return choices.map((c) => ({
    key: c.index,
    title: formatChoiceTitle(c, props.game, dbCards, t),
    image: resolveEntityThumbnailUrl(props.game, c.sourceRef ?? c.targetRef),
  }))
})

const collapsed = ref(false)
// A new wait opens the copy again.
watch(() => waitingOn.value?.playerId ?? null, () => {
  collapsed.value = false
})
</script>

<template>
  <div v-if="multi && subject" class="turn-indicator" :class="{ 'turn-indicator--waiting': waitingOn, 'turn-indicator--mine': mine }" role="status">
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
        <div v-for="row in mirror.slice(0, MIRROR_ROWS)" :key="row.key" class="turn-indicator__row">
          <img v-if="row.image" :src="row.image" alt="" />
          <span v-html="row.title" />
        </div>
        <div v-if="mirror.length > MIRROR_ROWS" class="turn-indicator__more">{{ t('hud.turn.more', { count: mirror.length - MIRROR_ROWS }) }}</div>
        <div class="turn-indicator__note">{{ t('hud.turn.mirrorNote', { name }) }}</div>
      </div>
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
  max-width: min(360px, calc(100% - 24px));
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
  animation: turn-indicator-dots 1.2s steps(3, end) infinite;
  overflow: hidden;
  vertical-align: bottom;
}
@keyframes turn-indicator-dots {
  from { width: 0; }
  to { width: 1.1em; }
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
.turn-indicator__row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 8px;
  border-radius: 6px;
  border: 1px solid #3b465a;
  background: #1a212d;
  font-size: 0.74rem;
  opacity: 0.75;
}
.turn-indicator__row img {
  width: 24px;
  height: 32px;
  border-radius: 3px;
  object-fit: cover;
  flex: none;
}
.turn-indicator__more,
.turn-indicator__note {
  font-size: 0.68rem;
  color: #9aa6b8;
}
</style>
