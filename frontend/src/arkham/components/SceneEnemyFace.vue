<script lang="ts" setup>
/* An enemy drawn as its scene card (sceneEnemy.ts), the one look for every place it shows: on a
 * location (Enemy.vue), engaged beside a portrait (CharacterThreatCluster) and revealed in the focus
 * stage (SceneEnemyCard). The art cut from the card under the shared frame; the engine's
 * fight/health/evade in the diamonds with the health ring (SceneEnemyStats); the attack as discs;
 * doom, clues and the like on a rail down the left edge (the `tokens` slot); the state ring on the
 * frame; exhausted, tilted 10° and grey. Each caller keeps its own box and interaction: the frame
 * <img> takes the caller's attributes (class, data-*, handlers), so whatever looks for them there
 * (boardAnchor, the card overlay, the harness) still finds them.
 *
 * Sized in its own width (cqw): --scene-face-width, the map's --scene-enemy-width unless the caller
 * sets it. `focus` is the large card of the focus stage, whose discs take a smaller share. */
import { computed } from 'vue'
import EnemyHealthBar from '@/arkham/components/EnemyHealthBar.vue'
import SceneEnemyArt from '@/arkham/components/SceneEnemyArt.vue'
import SceneEnemyDiscs from '@/arkham/components/SceneEnemyDiscs.vue'
import SceneEnemyStats from '@/arkham/components/SceneEnemyStats.vue'
import { enemyHealthReading } from '@/arkham/enemyHealth'
import { markSceneEnemyFrameMissing } from '@/arkham/sceneEnemy'
import type { Enemy } from '@/arkham/types/Enemy'

defineOptions({ inheritAttrs: false })

const props = defineProps<{
  /** The shared frame's URL (sceneEnemyFrame()). */
  frame: string
  /** The card image the art is cut from. */
  image: string
  /** The enemy in play: its numbers, health and attack. Without one the frame shows no numbers. */
  enemy?: Enemy | null
  /** The damage of a row being played back on this enemy (useBoardHighlight().shotOf), else 0. */
  shot?: number
  /** It cannot be damaged right now: the health ring greys. */
  locked?: boolean
  exhausted?: boolean
  focus?: boolean
  /* The state ring, strongest first: a threat row playing back on it (재생), hovered, attacking,
     the source of the pending question, usable. */
  playingThreat?: boolean
  hovered?: boolean
  attacking?: boolean
  source?: boolean
  usable?: boolean
}>()

const reading = computed(() => (props.enemy ? enemyHealthReading(props.enemy) : undefined))

const ring = computed(() =>
  props.playingThreat ? 'playing-threat'
  : props.hovered ? 'hovered'
  : props.attacking ? 'attacking'
  : props.source ? 'source'
  : props.usable ? 'usable'
  : null,
)
</script>

<template>
  <span class="scene-face" :class="{ 'scene-face--exhausted': exhausted, 'scene-face--focus': focus }">
    <SceneEnemyArt class="scene-face__art" :image="image" />
    <img
      v-bind="$attrs"
      class="scene-face__frame"
      :class="ring && `scene-face__frame--${ring}`"
      :src="frame"
      alt=""
      data-fallback-chain=""
      @error="markSceneEnemyFrameMissing()"
    />
    <SceneEnemyStats
      class="scene-face__stats"
      :fight="enemy?.modifiedFight"
      :health="enemy?.modifiedHealth"
      :evade="enemy?.modifiedEvade"
      :printedFight="enemy?.printedFight"
      :printedEvade="enemy?.printedEvade"
      :reading="reading"
      :shot="shot"
      :locked="locked"
    />
    <SceneEnemyDiscs class="scene-face__discs" :damage="enemy?.healthDamage" :horror="enemy?.sanityDamage" :threat="attacking" />
    <!-- The diamond holds the health; only damage on an enemy with no health value needs the bar's bare count. -->
    <EnemyHealthBar v-if="reading && reading.max === null" :reading="reading" :shot="shot" :locked="locked" />
    <span v-if="$slots.tokens" class="scene-face__tokens"><slot name="tokens" /></span>
  </span>
</template>

<style scoped>
.scene-face {
  --face-token: 26cqw;
  position: relative;
  display: block;
  width: var(--scene-face-width, var(--scene-enemy-width));
  container-type: inline-size;
  border-radius: 4px;
  line-height: normal;
  transition: transform 0.2s linear;
}

.scene-face--focus {
  border-radius: 10px;
}

.scene-face__art {
  border-radius: inherit;
}

/* the body: in flow, so it gives the card its height; over the art */
.scene-face__frame {
  position: relative;
  z-index: 1;
  display: block;
  width: 100%;
  max-width: none;
  height: auto;
  border-radius: inherit;
  transition: box-shadow 0.14s ease;
}

/* Rings are shadows, not borders: the card keeps its size whatever its state. */
.scene-face__frame--usable {
  cursor: pointer;
  box-shadow: 0 0 0 var(--ring) var(--usable), var(--usable-glow);
}

.scene-face__frame--source {
  box-shadow: 0 0 0 2px var(--important), 0 0 6px 1px var(--important);
}

.scene-face__frame--attacking {
  box-shadow: 0 0 0 var(--ring) var(--threat), var(--threat-glow);
}

.scene-face__frame--hovered {
  box-shadow: 0 0 0 var(--ring) var(--hovered), var(--hovered-glow);
}

.scene-face__frame--playing-threat {
  box-shadow: 0 0 0 var(--ring) var(--threat), var(--threat-glow-strong);
}

.scene-face__stats,
.scene-face__discs {
  z-index: 2;
}

/* The map and the engaged token: discs hanging half off the bottom corners and a little past the
   sides (30% wide, 9% out: the user's picks). The focus card keeps the discs' own smaller share. */
.scene-face:not(.scene-face--focus) .scene-face__discs {
  --disc: 30cqw;
  --disc-inset: -9cqw;
  --disc-bottom: calc(var(--disc) * -0.46);
}

/* Doom, clues and the like down the left edge at the discs' size: from just under the fight
   diamond's left corner (16%), so two of them clear the damage disc below. */
.scene-face__tokens {
  position: absolute;
  top: 16%;
  left: calc(var(--face-token) * -0.55);
  z-index: 3;
  display: flex;
  flex-direction: column;
  gap: 2px;
  pointer-events: none;
}

/* --width too: a clue's picture sizes itself by it (PoolItem), not by the item's width. !important:
   a location's column forces every token in it to its own size (Location.vue, as specific as this
   without the extra .scene-face), and on the rail the tokens are the discs' size wherever the card is. */
.scene-face .scene-face__tokens :deep(.poolItem) {
  --width: var(--face-token);
  width: var(--face-token) !important;
  font-size: calc(var(--face-token) * 0.62);
}

/* TokenPool lays exactly two tokens in a row: on the rail they stack like the rest */
.scene-face__tokens :deep(.token-pool--row) {
  flex-direction: column;
  gap: 2px;
}

.scene-face__tokens :deep(.token-pool--clumped) {
  --token-size: var(--face-token) !important;
  pointer-events: auto;
}

/* Exhausted: tilted 10° and grey, not see-through (the agreed look). The grey is on the card's
   parts, so the tokens keep their colour, and a ringed frame keeps its ring. */
.scene-face--exhausted {
  transform: rotate(10deg);
}

.scene-face--exhausted > :is(.scene-face__art, .scene-face__stats, .scene-face__discs),
.scene-face--exhausted > .scene-face__frame:not([class*='scene-face__frame--']) {
  filter: grayscale(1) brightness(0.85);
}
</style>
