<script lang="ts" setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import PlaybackFx from '@/arkham/components/PlaybackFx.vue'
import TokenPool from '@/arkham/components/TokenPool.vue'
import SceneEnemyDiscs from '@/arkham/components/SceneEnemyDiscs.vue'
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

// Damage is shown as remaining health, as Enemy.vue does.
function enemyTokens(enemy: Enemy) {
  const { Damage: _damage, ...rest } = enemy.tokens ?? {}
  return rest
}

function remainingHealth(enemy: Enemy): string | null {
  const dmg = (enemy.tokens?.Damage ?? 0) + (enemy.assignedDamage ?? 0)
  if (enemy.modifiedHealth !== null) {
    return `${Math.max(0, enemy.modifiedHealth - dmg)}`
  }
  return dmg > 0 ? `-${dmg}` : null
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
      <img
        v-else
        :src="cardImage(enemy.cardCode)"
        alt=""
        class="engaged-enemy-thumb__img card-token-art"
        :style="{ '--art-crop': artCrop('enemy') }"
        draggable="false"
      />
      <SceneEnemyStats
        v-if="sceneSrc(enemy)"
        :fight="enemy.modifiedFight"
        :health="enemy.modifiedHealth"
        :evade="enemy.modifiedEvade"
        :printedFight="enemy.printedFight"
        :printedEvade="enemy.printedEvade"
      />
      <SceneEnemyDiscs
        v-if="sceneSrc(enemy)"
        class="engaged-enemy-thumb__discs"
        :damage="enemy.healthDamage"
        :horror="enemy.sanityDamage"
        :threat="hub.attackingEnemyIds.includes(enemy.id)"
      />
      <span v-if="remainingHealth(enemy) !== null" class="engaged-enemy-thumb__hp">
        {{ remainingHealth(enemy) }}
      </span>
      <div class="engaged-enemy-thumb__tokens">
        <TokenPool :tokens="enemyTokens(enemy)" :target="enemyTarget(enemy.id)" />
      </div>
      <span v-if="canEngage(enemy)" class="engaged-enemy-thumb__engage-pip">
        {{ t('Engage') }}
      </span>
      <PlaybackFx v-if="highlight.shotOf(enemy.id, enemy.cardId)" kind="gunshot" :amount="highlight.shotOf(enemy.id, enemy.cardId)" />
    </button>
  </div>
</template>

<style scoped>
.character-threat-cluster {
  display: flex;
  flex-direction: row;
  flex-wrap: wrap;
  align-items: center;
  gap: 3px;
  margin-left: 2px;
  padding: 2px;
  border-radius: 5px;
  background: rgba(110, 20, 24, 0.45);
  border: 1px solid rgba(226, 86, 86, 0.55);
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.55);
}

.engaged-enemy-thumb {
  position: relative;
  width: 48px;
  height: 62px;
  padding: 0;
  border-radius: 5px;
  border: 2px solid #d44646;
  background: #140c0c;
  overflow: hidden;
  cursor: default;
  transition: transform 0.14s ease, border-color 0.14s ease, box-shadow 0.14s ease;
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

/* room below and beside each scene token for the discs hanging off it (46% of a 30%-wide disc below,
   9% of the card past each side) */
.character-threat-cluster:has(.engaged-enemy-thumb--scene) {
  row-gap: calc(var(--scene-enemy-width) * 0.14);
  padding-bottom: calc(var(--scene-enemy-width) * 0.14);
  padding-inline: calc(var(--scene-enemy-width) * 0.1);
}

.engaged-enemy-thumb--exhausted {
  opacity: 0.7;
  transform: rotate(10deg);
}

/* exhausted = tilted and grey; an actionable one keeps its colour (the filter would grey its ring) */
.engaged-enemy-thumb--exhausted:not(.engaged-enemy-thumb--actionable) {
  filter: grayscale(0.85);
}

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

.engaged-enemy-thumb--engageable {
  border-color: #ff9c42;
  box-shadow: 0 0 10px rgba(255, 156, 66, 0.88);
}

.engaged-enemy-thumb__hp {
  position: absolute;
  top: -1px;
  right: -1px;
  min-width: 17px;
  height: 17px;
  padding: 0 3px;
  border-bottom-left-radius: 5px;
  background: rgba(154, 24, 24, 0.95);
  color: #fff6f2;
  font-size: 0.7rem;
  font-weight: 800;
  line-height: 17px;
  text-align: center;
}

/* TokenPool is sized for full cards; shrink it into the thumb's top-left corner. */
.engaged-enemy-thumb__tokens {
  --pool-token-width: 13px;
  position: absolute;
  top: 1px;
  left: 1px;
  display: flex;
  flex-wrap: wrap;
  gap: 1px;
  max-width: 30px;
  font-size: 0.55rem;
}

.engaged-enemy-thumb__tokens :deep(.token-pool--clumped) {
  --token-size: 13px !important;
}

.engaged-enemy-thumb__engage-pip {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(196, 98, 18, 0.95);
  color: #fff8e2;
  font-size: 0.62rem;
  font-weight: 800;
  line-height: 1.25;
  text-align: center;
  letter-spacing: -0.01em;
}
</style>
