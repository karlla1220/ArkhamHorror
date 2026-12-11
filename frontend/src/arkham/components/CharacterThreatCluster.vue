<script lang="ts" setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import PlaybackFx from '@/arkham/components/PlaybackFx.vue'
import TokenPool from '@/arkham/components/TokenPool.vue'
import SceneEnemyDiscs from '@/arkham/components/SceneEnemyDiscs.vue'
import EnemyHealthBar from '@/arkham/components/EnemyHealthBar.vue'
import { enemyHealthReading } from '@/arkham/enemyHealth'
import SceneEnemyArt from '@/arkham/components/SceneEnemyArt.vue'
import SceneEnemyStats from '@/arkham/components/SceneEnemyStats.vue'
import { markSceneEnemyFrameMissing, sceneEnemyFrame } from '@/arkham/sceneEnemy'
import { CARD_FLIGHT_ATTR, cardFlightStyle, useCardFlightState } from '@/arkham/cardFlight'
import { artCrop, cardArt, cardImage } from '@/arkham/cardImages'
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
      enemy.asSelfLocation === null &&
      !isCthulhuBoardEnemy(enemy.cardCode),
  )
})

// The token is the enemy's small scene card (sceneEnemy.ts): the frame over the card's art, its
// name, stats and attack drawn on; without the frame, the zoomed art as before.
const sceneSrc = (_enemy: Enemy) => sceneEnemyFrame()

function enemyActions(enemy: Enemy) {
  return choicesForEnemy(enemy.id)
}

function canEngage(enemy: Enemy): boolean {
  return enemyActions(enemy).some((c) => c.actionCategory === 'engage')
}

// Damage is the health bar (EnemyHealthBar), as on the map; the other tokens ride the left edge.
function enemyTokens(enemy: Enemy) {
  const { Damage: _damage, ...rest } = enemy.tokens ?? {}
  return rest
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
  openEnemyPicker(enemy.id)
}
</script>

<template>
  <div v-if="engagedEnemies.length > 0" class="character-threat-cluster">
    <button
      v-for="enemy in engagedEnemies"
      :key="enemy.id"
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
        'engaged-enemy-thumb--scene': !!sceneSrc(enemy),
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
      <SceneEnemyArt v-if="sceneSrc(enemy)" class="engaged-enemy-thumb__art" :image="cardImage(enemy.cardCode)" />
      <img
        v-if="sceneSrc(enemy)"
        :src="sceneSrc(enemy)!"
        alt=""
        class="engaged-enemy-thumb__scene"
        draggable="false"
        data-fallback-chain=""
        @error="markSceneEnemyFrameMissing()"
      />
      <span v-else class="engaged-enemy-thumb__crop">
        <img
          :src="cardImage(enemy.cardCode)"
          alt=""
          class="engaged-enemy-thumb__img card-token-art"
          :style="{ '--art-crop': artCrop('enemy') }"
          draggable="false"
        />
      </span>
      <SceneEnemyStats
        v-if="sceneSrc(enemy)"
        :fight="enemy.modifiedFight"
        :health="enemy.modifiedHealth"
        :evade="enemy.modifiedEvade"
        :printedFight="enemy.printedFight"
        :printedEvade="enemy.printedEvade"
        :reading="enemyHealthReading(enemy)"
        :shot="highlight.shotOf(enemy.id, enemy.cardId)"
      />
      <SceneEnemyDiscs
        v-if="sceneSrc(enemy)"
        class="engaged-enemy-thumb__discs"
        :damage="enemy.healthDamage"
        :horror="enemy.sanityDamage"
        :threat="hub.attackingEnemyIds.includes(enemy.id)"
      />
      <EnemyHealthBar
        v-if="!sceneSrc(enemy) || enemy.modifiedHealth === null"
        class="engaged-enemy-thumb__hp"
        :reading="enemyHealthReading(enemy)"
        :shot="highlight.shotOf(enemy.id, enemy.cardId)"
      />
      <div class="engaged-enemy-thumb__tokens">
        <TokenPool :tokens="enemyTokens(enemy)" :target="enemyTarget(enemy.id)" />
      </div>
      <PlaybackFx v-if="highlight.shotOf(enemy.id, enemy.cardId)" kind="gunshot" :amount="highlight.shotOf(enemy.id, enemy.cardId)" />
    </button>
  </div>
</template>

<style scoped>
/* One red plate holds the engagement; each enemy in it wears only the state rings (usable, hovered,
 * threat), as on the map. Enemies stack downward, so the location's investigator column grows by one
 * token's width, not by one per enemy (Location.vue sizes that column to this). They overlap to save
 * room (the user's call): each later token covers the lower part of the one before and leaves its
 * top showing (a scene card's diamonds with the health, a fallback's health bar); hovering one
 * brings it to the top whole. */
.character-threat-cluster {
  --bar-room: calc(var(--scene-enemy-width) * 0.3);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  margin-left: 2px;
  padding: 2px;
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

.engaged-enemy-thumb {
  position: relative;
  width: 48px;
  height: 62px;
  padding: 0;
  border-radius: 5px;
  border: 2px solid transparent;
  background: transparent;
  cursor: default;
  /* its own stack, so its tokens and discs stay with it under the next token; under the portrait
     it tucks behind (Location.vue, z-index 3) until hovered */
  z-index: 2;
  transition: transform 0.14s ease, border-color 0.14s ease, box-shadow 0.14s ease;
}

/* The fallback picture is a zoomed crop of the card: clipped in its own box, so the health bar and
   the tokens can sit past the token's edges. */
.engaged-enemy-thumb__crop {
  position: absolute;
  inset: 0;
  overflow: hidden;
  border-radius: 3px;
  background: color-mix(in oklch, var(--threat) 15%, black);
}

.engaged-enemy-thumb--scene {
  width: var(--scene-enemy-width);
  height: auto;
  /* the whole card shows (nothing to crop), its discs hang off its corners and its diamonds rise
     166/765 of its width past its top: room for them above */
  overflow: visible;
  margin-top: calc(var(--scene-enemy-width) * 0.217);
}

.engaged-enemy-thumb__art {
  border-radius: 3px;
}

/* the frame: in flow (it gives the token its height) and positioned, so it paints over the art */
.engaged-enemy-thumb__scene {
  position: relative;
  display: block;
  width: 100%;
  height: auto;
  border-radius: 3px;
}

.engaged-enemy-thumb__discs {
  --disc: 30cqw;
  --disc-inset: -9cqw;
  --disc-bottom: calc(var(--disc) * -0.46);
}

/* Room above the first token for its health bar, below the last scene one for the discs hanging off
   it (46% of a 30%-wide disc), and beside them for the discs (9%) and the token rail. Between tokens
   the next one rides up over the one before: a fallback's bar lands on the upper half of the token
   above; a scene card (body 655/765 of its width high, diamonds rising 166/765 past its top) has its
   diamonds over the lower 45% of the body above. */
.character-threat-cluster {
  row-gap: 0;
  padding-top: var(--bar-room);
}

.engaged-enemy-thumb + .engaged-enemy-thumb {
  margin-top: -20px;
}

.character-threat-cluster:has(.engaged-enemy-thumb--scene) {
  padding-top: 2px;
  padding-bottom: calc(var(--scene-enemy-width) * 0.14);
  padding-inline: calc(var(--scene-enemy-width) * 0.16);
}

.engaged-enemy-thumb--scene + .engaged-enemy-thumb--scene {
  margin-top: calc(var(--scene-enemy-width) * -0.168);
}

/* Hovered (here or anywhere that hovers this enemy): on top of its neighbours, whole. */
.engaged-enemy-thumb:hover,
.engaged-enemy-thumb:focus-visible {
  z-index: 10;
}

/* Exhausted: tilted 10° and grey, not see-through (the agreed look). The grey is on the card's
   parts, not the button, so a usable ring keeps its colour; doom, clues and the like keep theirs. */
.engaged-enemy-thumb--exhausted {
  transform: rotate(10deg);
}

.engaged-enemy-thumb--exhausted > :not(.engaged-enemy-thumb__tokens) {
  filter: grayscale(1) brightness(0.85);
}

/* Something to do with it (fight, evade, engage…): the usable ring, as on the map. */
.engaged-enemy-thumb--actionable {
  cursor: pointer;
  border-color: var(--usable);
  box-shadow: var(--usable-glow);
}

.engaged-enemy-thumb--attacking {
  border-color: var(--threat);
  box-shadow: var(--threat-glow);
}

/* On the board: glow, no lift. Hovering the thumb itself sets the hover ids too. */
.engaged-enemy-thumb--highlighted {
  border-color: var(--hovered);
  box-shadow: var(--hovered-glow);
  z-index: 6;
}

/* A threat row playing back on this enemy (재생): louder than the attacking ring. */
.engaged-enemy-thumb--playing-threat {
  border-color: var(--threat);
  box-shadow: var(--threat-glow-strong);
  z-index: 6;
}

/* Doom, clues and the like hang on the left edge at the discs' size, as on the map: from just under
   the fight diamond's left corner (16%), so two of them clear the damage disc below. */
.engaged-enemy-thumb__tokens {
  position: absolute;
  top: 16%;
  left: calc(var(--scene-enemy-token) * -0.55);
  z-index: 7;
  display: flex;
  flex-direction: column;
  gap: 2px;
  pointer-events: none;
}

/* --width too: a clue's picture sizes itself by it (PoolItem), not by the item's width */
.engaged-enemy-thumb__tokens :deep(.poolItem) {
  --width: var(--scene-enemy-token);
  width: var(--scene-enemy-token);
  font-size: calc(var(--scene-enemy-token) * 0.62);
}

/* TokenPool lays exactly two tokens in a row: on the rail they stack like the rest */
.engaged-enemy-thumb__tokens :deep(.token-pool--row) {
  flex-direction: column;
  gap: 2px;
}

.engaged-enemy-thumb__tokens :deep(.token-pool--clumped) {
  --token-size: var(--scene-enemy-token) !important;
  pointer-events: auto;
}
</style>
