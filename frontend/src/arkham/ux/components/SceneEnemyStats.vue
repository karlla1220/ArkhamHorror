<script lang="ts" setup>
/* The diamonds of an enemy's scene card with fight/health/evade drawn in them (centres 184/406/628 by
 * 176/200/176 of a 765x821 box whose bottom 655 is the body: the middle of each diamond's visible part,
 * health under its emblem; health larger, the side two smaller, clear of the fist and boot: the
 * user's picks). The values
 * are the engine's (Enemy.modifiedFight/Health/Evade); one it cannot give (X, none) shows "—". A
 * fight or evade the game has changed from the card's glows: up like the scenario acting on you
 * (--threat), down like a choice you have (--usable). Health is not marked (the user's call: per-
 * investigator and other health changes are not worth a mark). For an enemy in play (`reading`) the
 * health diamond holds the health left and its frame the cells (SceneEnemyHealthRing), so the scene
 * card needs no health bar of its own. Put it in the body's box: it lays
 * itself over it and rises 166 units past its top (no pointer); sizes are in frame widths (cqw). */
import { computed } from 'vue'
import SceneEnemyHealthRing from '@/arkham/ux/components/SceneEnemyHealthRing.vue'
import type { EnemyHealthReading } from '@/arkham/enemyHealth'
import { sceneEnemyGems } from '@/arkham/sceneEnemy'
import { figureInk } from '@/arkham/teutonicFigures'

const props = defineProps<{
  /** null: the engine has no number for it ("—"); absent: no enemy in play to ask, nothing drawn */
  fight?: number | null
  health?: number | null
  evade?: number | null
  printedFight?: number | null
  printedEvade?: number | null
  /** An enemy in play: the health diamond shows the health left, its frame the cells
   *  (SceneEnemyHealthRing). Without it the diamond shows `health` as printed. */
  reading?: EnemyHealthReading
  /** The damage of a row being played back on this enemy (useBoardHighlight().shotOf), else 0. */
  shot?: number
  /** It cannot be damaged right now: the ring greys. */
  locked?: boolean
}>()

const show = (v: number | null | undefined) => (v === null ? '—' : String(v))
const drift = (v: number | null | undefined, printed: number | null | undefined) =>
  v === null || v === undefined || printed === null || printed === undefined || v === printed ? null : v > printed ? 'up' : 'down'
const fightDrift = computed(() => drift(props.fight, props.printedFight))
const evadeDrift = computed(() => drift(props.evade, props.printedEvade))
// The health left when the enemy has a health; the bare value (or "—") otherwise.
const healthShown = computed(() => (props.reading?.left != null ? String(props.reading.left) : show(props.health)))
const hurt = computed(() => (props.reading?.dealt ?? 0) > 0)
</script>

<template>
  <span class="scene-stats">
    <!-- One piece of the diamonds image a diamond, each clipped to its own: a blade's cleave moves
         each with the side of the card it sits on (SceneEnemyFace), its number with it. -->
    <span class="scene-stats__gems scene-stats__gem scene-stats__gem--fight" data-plate="fight">
      <img :src="sceneEnemyGems" alt="" draggable="false" />
    </span>
    <span class="scene-stats__gems scene-stats__gem scene-stats__gem--health" data-plate="health">
      <img :src="sceneEnemyGems" alt="" draggable="false" />
      <SceneEnemyHealthRing v-if="reading" :reading="reading" :shot="shot" :locked="locked" />
    </span>
    <span class="scene-stats__gems scene-stats__gem scene-stats__gem--evade" data-plate="evade">
      <img :src="sceneEnemyGems" alt="" draggable="false" />
    </span>
    <span v-if="fight !== undefined" class="scene-stats__n scene-stats__n--fight" data-plate="fight" :class="fightDrift && `scene-stats__n--${fightDrift}`" :style="figureInk(show(fight))">{{ show(fight) }}</span>
    <span v-if="health !== undefined" class="scene-stats__n scene-stats__n--health" data-plate="health" :class="{ 'scene-stats__n--hurt': hurt, 'scene-stats__n--hit': !!shot }" :style="figureInk(healthShown)">{{ healthShown }}</span>
    <span v-if="evade !== undefined" class="scene-stats__n scene-stats__n--evade" data-plate="evade" :class="evadeDrift && `scene-stats__n--${evadeDrift}`" :style="figureInk(show(evade))">{{ show(evade) }}</span>
  </span>
</template>

<style scoped>
.scene-stats {
  position: absolute;
  left: 0;
  bottom: 0;
  width: 100%;
  aspect-ratio: 765 / 821;
  container-type: inline-size;
  pointer-events: none;
  line-height: normal;
}

/* the diamonds image sits at x 58 of the box (690 of 765 wide), its top at the box's; the health
   ring lays itself over it in the image's own pixels */
.scene-stats__gems {
  position: absolute;
  left: 7.58cqw;
  top: 0;
  width: 90.2cqw;
  aspect-ratio: 690 / 348;
}

.scene-stats__gems > img {
  display: block;
  width: 100%;
  max-width: none;
}

/* Each piece keeps its own diamond: the image split halfway between the diamonds' centres
   (x 126, 348, 570 of its 690), so together they draw it whole. */
.scene-stats__gem--fight > img { clip-path: inset(0 65.7% 0 0); }
.scene-stats__gem--health > img { clip-path: inset(0 33.5% 0 34.3%); }
.scene-stats__gem--evade > img { clip-path: inset(0 0 0 66.5%); }

/* white with an ink outline in Teutonic, like the attack discs (the user's pick, for legibility) */
.scene-stats__n {
  --fs: 12.5cqw;
  position: absolute;
  /* line-height 1 puts Teutonic's figures high in their box: 0.063em down (hhea 750/-250, and measured)
     centres the full-height ones; --ink-mid (teutonicFigures.ts) moves each number onto its own ink */
  --ink-lift: calc(0.063em + (var(--ink-mid, 313) - 313) * 0.001em);
  transform: translate(-50%, calc(-50% + var(--ink-lift)));
  font: 400 var(--fs) / 1 Teutonic, 'Times New Roman', serif;
  color: #fbf3e2;
  -webkit-text-stroke: calc(var(--fs) * 0.16) var(--gothic-parchment-ink);
  paint-order: stroke fill;
}

.scene-stats__n--fight { left: 24.05cqw; top: 23.01cqw; }
.scene-stats__n--health { left: 53.07cqw; top: 26.14cqw; --fs: 20cqw; }

/* Damaged: the health left reddens, as on the ring. */
.scene-stats__n--hurt { color: color-mix(in oklch, #fbf3e2 72%, var(--health)); }

/* A played damage row: the number pops as the ring drains. */
.scene-stats__n--hit { animation: scene-stats-hit 0.5s ease-out 0.3s; }

@keyframes scene-stats-hit {
  40% { transform: translate(-50%, calc(-50% + var(--ink-lift))) scale(1.3); }
}

@media (prefers-reduced-motion: reduce) {
  .scene-stats__n--hit { animation: none; }
}
.scene-stats__n--evade { left: 82.09cqw; top: 23.01cqw; }

/* filter, not text-shadow: Chrome paints no text-shadow under paint-order: stroke fill */
.scene-stats__n--up {
  filter:
    drop-shadow(0 0 calc(var(--fs) * 0.1) var(--threat))
    drop-shadow(0 0 calc(var(--fs) * 0.28) color-mix(in oklch, var(--threat) 85%, transparent));
}

.scene-stats__n--down {
  filter:
    drop-shadow(0 0 calc(var(--fs) * 0.1) var(--usable))
    drop-shadow(0 0 calc(var(--fs) * 0.28) color-mix(in oklch, var(--usable) 85%, transparent));
}
</style>
