<script lang="ts" setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import PlaybackFx from '@/arkham/ux/components/PlaybackFx.vue'
import TokenPool from '@/arkham/ux/components/TokenPool.vue'
import SceneEnemyFace from '@/arkham/ux/components/SceneEnemyFace.vue'
import Treachery from '@/arkham/ux/components/Treachery.vue'
import SwarmPile from '@/arkham/ux/components/SwarmPile.vue'
import { CARD_FLIGHT_ATTR, cardFlightStyle, useCardFlightState } from '@/arkham/cardFlight'
import { cardArt, cardImage } from '@/arkham/cardImages'
import { useActionHub } from '@/arkham/composables/useActionHub'
import { useBoardHighlight } from '@/arkham/composables/useBoardHighlight'
import { enemyTarget } from '@/arkham/debugCardDrop'
import { lookupCardName } from '@/arkham/interpreter/choiceDisplay'
import { isCthulhuBoardEnemy } from '@/arkham/components/TheDrownedCity/cthulhuBoard'
import type { Enemy } from '@/arkham/types/Enemy'
import type { Game } from '@/arkham/types/Game'
import { useDbCardStore } from '@/stores/dbCards'

const props = defineProps<{
  game: Game
  investigatorId: string
  playerId: string
}>()
const emit = defineEmits<{ choose: [value: number] }>()

const { t } = useI18n()
const dbCards = useDbCardStore()
const { hub, choicesForEnemy, openEnemyPicker, activePickerCategory, activePickerEnemyId } = useActionHub(
  () => props.game,
  () => props.playerId,
)
const highlight = useBoardHighlight()
// Engaged enemies are drawn only here (not in Location's enemy row), so this is where a revealed one flies to.
const flightState = useCardFlightState()
const pickerOpen = computed(
  () => activePickerCategory.value !== null || activePickerEnemyId.value !== null,
)

const engagedEnemies = computed<Enemy[]>(() => {
  return Object.values(props.game.enemies ?? {}).filter(
    (enemy) =>
      (enemy.engagedInvestigators ?? []).includes(props.investigatorId) &&
      // A massive enemy engages everyone at its location but stays there: Location's row draws it, once.
      enemy.placement.tag !== 'AtLocation' &&
      // A swarm card is its host's: folded into the pill under it (SwarmPile), as on the map.
      enemy.placement.tag !== 'AsSwarm' &&
      enemy.asSelfLocation === null &&
      !isCthulhuBoardEnemy(enemy.cardCode),
  )
})

function enemyActions(enemy: Enemy) {
  return choicesForEnemy(enemy.id)
}

function canEngage(enemy: Enemy): boolean {
  return enemyActions(enemy).some((c) => c.actionCategory === 'engage')
}

// Damage is the health ring, as on the map; the other tokens ride the left edge.
function enemyTokens(enemy: Enemy) {
  const { Damage: _damage, ...rest } = enemy.tokens ?? {}
  return rest
}

function attachedTo(enemy: Enemy) {
  return enemy.treacheries.map((id) => props.game.treacheries[id]).filter(Boolean)
}

function enemyTooltip(enemy: Enemy): string {
  const name = lookupCardName(dbCards, enemy.cardCode, enemy.cardCode)
  const actions = enemyActions(enemy)
  if (actions.length === 0) return name
  const labels = Array.from(
    new Set(
      actions.map((a) => {
        if (a.actionCategory === 'engage') return t('Engage')
        if (a.actionCategory === 'fight') return t('Fight')
        if (a.actionCategory === 'evade') return t('Evade')
        if (a.actionCategory === 'parley') return t('Parley')
        return t('hud.dock.seatAction')
      }),
    ),
  )
  return `${name} (${labels.join(' / ')})`
}

function onClickEnemy(enemy: Enemy, event: MouseEvent) {
  const actions = enemyActions(enemy)
  if (actions.length === 0) return
  highlight.clearHover()
  // Dismiss CardOverlay immediately so it never covers ActionPickerModal.
  ;(event.currentTarget as HTMLElement | null)?.blur()
  window.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }))
  // A finger has no mouseout: clear the overlay outright (CardOverlay), on every input.
  document.dispatchEvent(new Event('arkham:clear-card-overlay'))
  openEnemyPicker(enemy.id)
}
</script>

<template>
  <div v-if="engagedEnemies.length > 0" class="character-threat-cluster">
    <template v-for="enemy in engagedEnemies" :key="enemy.id">
    <button
      type="button"
      class="engaged-enemy-thumb"
      :class="{
        'engaged-enemy-thumb--exhausted': enemy.exhausted,
        'engaged-enemy-thumb--actionable': enemyActions(enemy).length > 0,
        'engaged-enemy-thumb--engageable': canEngage(enemy),
        'engaged-enemy-thumb--highlighted': highlight.isHighlighted(enemy.id, enemy.cardId) && !highlight.isPlayingThreat(enemy.id, enemy.cardId) && !highlight.shotOf(enemy.id, enemy.cardId),
        'engaged-enemy-thumb--attacking': hub.attackingEnemyIds.includes(enemy.id),
        'engaged-enemy-thumb--playing-threat': highlight.isPlayingThreat(enemy.id, enemy.cardId),
        'playback-anchor': highlight.isPlayingPrimary(enemy.id, enemy.cardId),
        'focus-target': highlight.isFocusedTarget(enemy.id),
      }"
      :data-engaged-enemy-id="enemy.id"
      :data-image-id="pickerOpen ? undefined : cardArt(enemy.cardCode)"
      :data-card-code="pickerOpen ? undefined : enemy.cardCode"
      :data-game-id="game.id"
      :data-player-id="playerId"
      :[CARD_FLIGHT_ATTR]="enemy.cardId"
      :style="cardFlightStyle(flightState, enemy.cardId)"
      :data-game-actionable="enemyActions(enemy).length > 0 ? 'true' : undefined"
      :title="enemyTooltip(enemy)"
      @mouseenter="highlight.setHoverIds([enemy.id, enemy.cardId])"
      @mouseleave="highlight.clearHover()"
      @click.stop="onClickEnemy(enemy, $event)"
    >
      <!-- the same face as on the map (SceneEnemyFace); the button keeps the click and the classes -->
      <SceneEnemyFace
        :image="cardImage(enemy.cardCode)"
        :enemy="enemy"
        :attack="highlight.attackOf(enemy.id, enemy.cardId)"
        :exhausted="enemy.exhausted"
        :playingThreat="highlight.isPlayingThreat(enemy.id, enemy.cardId)"
        :hovered="highlight.isHighlighted(enemy.id, enemy.cardId) && !highlight.isPlayingThreat(enemy.id, enemy.cardId) && !highlight.shotOf(enemy.id, enemy.cardId)"
        :attacking="hub.attackingEnemyIds.includes(enemy.id)"
        :usable="enemyActions(enemy).length > 0"
        draggable="false"
      >
        <template #tokens><TokenPool :tokens="enemyTokens(enemy)" :target="enemyTarget(enemy.id)" /></template>
      </SceneEnemyFace>
      <PlaybackFx
        v-if="highlight.attackOf(enemy.id, enemy.cardId)"
        :kind="highlight.attackOf(enemy.id, enemy.cardId)!.fx"
        :amount="highlight.attackOf(enemy.id, enemy.cardId)!.amount"
        :seed="highlight.attackOf(enemy.id, enemy.cardId)!.seq"
      />
    </button>
    <SwarmPile :host="enemy" :game="game" :playerId="playerId" side="left" @choose="emit('choose', $event)" />
    <!-- What is attached to it, as under an enemy on the map. After the pile, which measures the element before it. -->
    <div v-if="attachedTo(enemy).length > 0" class="engaged-enemy-attachments">
      <Treachery
        v-for="treachery in attachedTo(enemy)"
        :key="treachery.id"
        :treachery="treachery"
        :game="game"
        :playerId="playerId"
        :attached="true"
        @choose="emit('choose', $event)"
      />
    </div>
    </template>
  </div>
</template>

<style scoped>
/* One red plate holds the engagement; each enemy in it is its scene card (SceneEnemyFace), which
 * draws its own state rings and exhaustion, as on the map. Enemies stack downward, so the location's
 * investigator column grows by one token's width, not by one per enemy (Location.vue sizes that
 * column to this). They overlap to save room (the user's call): each later card covers the lower part
 * of the one before and leaves its diamonds with the health showing; hovering one brings it to the
 * top whole. */
.character-threat-cluster {
  display: flex;
  flex-direction: column;
  align-items: center;
  margin-left: 2px;
  /* below the last card for the discs hanging off it (46% of a 30%-wide disc), beside them for the
     discs (9%) and the token rail */
  padding: 2px calc(var(--scene-enemy-width) * 0.16) calc(var(--scene-enemy-width) * 0.14);
  position: relative;
}

/* The plate, a layer of its own so it can fade: in an attack's cut-in the spotlight is clear and
   only its cards are lit (AttackCutinRibbon). */
.character-threat-cluster::before {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
  transition: opacity 280ms ease;
  border-radius: 8px;
  /* fades in from the open side toward the portrait it tucks behind */
  background: linear-gradient(
    90deg,
    color-mix(in oklch, var(--threat) 18%, transparent),
    color-mix(in oklch, var(--threat) 52%, transparent)
  );
  box-shadow:
    inset 0 0 0 1px color-mix(in oklch, var(--threat) 55%, transparent),
    inset 0 0 14px color-mix(in oklch, var(--threat) 35%, transparent),
    0 2px 8px rgba(0, 0, 0, 0.45);
}

.character-threat-cluster:has(> [data-attack-cutin])::before {
  opacity: 0;
}

/* The button is only the face's box: the face sizes and rings itself. Its diamonds rise 166/765 of
   its width past its top: room for them above. */
.engaged-enemy-thumb {
  position: relative;
  padding: 0;
  border: 0;
  background: transparent;
  cursor: default;
  margin-top: calc(var(--scene-enemy-width) * 0.217);
  /* its own stack, so its tokens and discs stay with it under the next card; under the portrait it
     tucks behind (Location.vue, z-index 7) until hovered */
  z-index: 2;
  transition: transform 0.14s ease;
}

/* The next card rides up over the one before (body 655/765 of its width high, diamonds rising
   166/765 past its top): its diamonds over the lower 45% of the body above. */
.engaged-enemy-thumb ~ .engaged-enemy-thumb {
  margin-top: calc(var(--scene-enemy-width) * -0.168);
}

/* After a host's swarm fanned out (SwarmPile's region round the host and its column), the next card
   stands clear of that region instead of riding up over it: where the swarm ends shows. */
.swarm-pile--fanned + .engaged-enemy-thumb {
  margin-top: calc(var(--scene-enemy-width) * 0.217 + 8px);
}

/* Under its enemy's discs; the next card stands clear of it (no riding up), so its name shows. */
.engaged-enemy-attachments {
  width: var(--scene-enemy-width);
  position: relative;
  z-index: 1;
}

.engaged-enemy-attachments + .engaged-enemy-thumb {
  margin-top: calc(var(--scene-enemy-width) * 0.217 + 2px);
}

/* Hovered (here or anywhere that hovers this enemy): on top of its neighbours, whole. */
.engaged-enemy-thumb:hover,
.engaged-enemy-thumb:focus-visible {
  z-index: 10;
}

/* Hovered on the board, or a threat row playing back on it (재생): above its neighbours. */
.engaged-enemy-thumb--highlighted,
.engaged-enemy-thumb--playing-threat,
/* for the whole cut-in: its order must not change between the wind-up and the blow */
.engaged-enemy-thumb[data-attack-cutin] {
  z-index: 6;
}

.engaged-enemy-thumb--actionable {
  cursor: pointer;
}
</style>
