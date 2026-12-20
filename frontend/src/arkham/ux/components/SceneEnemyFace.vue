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
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import EnemyHealthBar from '@/arkham/ux/components/EnemyHealthBar.vue'
import SceneEnemyArt from '@/arkham/ux/components/SceneEnemyArt.vue'
import SceneEnemyDiscs from '@/arkham/ux/components/SceneEnemyDiscs.vue'
import SceneEnemyStats from '@/arkham/ux/components/SceneEnemyStats.vue'
import { enemyHealthReading, withHeld } from '@/arkham/enemyHealth'
import { type BoardAttack, useBoardHighlight } from '@/arkham/composables/useBoardHighlight'
import { BLADE_CONTACT_MS, strikeGapMs, strikesFor } from '@/arkham/ux/components/fx/fxTiming'
import { playCleaves } from '@/arkham/ux/components/fx/cleave'
import { playPunches } from '@/arkham/ux/components/fx/punch'
import { TENTACLE_END_MS, TENTACLE_HIT_MS, playTentacles, spellHitMotion } from '@/arkham/ux/components/fx/tentacles'
import { playMindHit, playSqueeze } from '@/arkham/ux/components/fx/mindHit'
import { sceneEnemyFrame } from '@/arkham/sceneEnemy'
import type { Enemy } from '@/arkham/types/Enemy'

defineOptions({ inheritAttrs: false })

const props = defineProps<{
  /** The card image the art is cut from. */
  image: string
  /** The enemy in play: its numbers, health and attack. Without one the frame shows no numbers. */
  enemy?: Enemy | null
  /** The attack being played back on this enemy (useBoardHighlight().attackOf), if any. */
  attack?: BoardAttack | null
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

// The health as the map shows it: less the damage still to land from rows waiting to play (재생).
const highlight = useBoardHighlight()
const held = computed(() => (props.enemy ? highlight.heldOf(props.enemy.id, props.enemy.cardId) : 0))
const reading = computed(() => (props.enemy ? withHeld(enemyHealthReading(props.enemy), held.value) : undefined))

const ring = computed(() =>
  props.playingThreat ? 'playing-threat'
  : props.hovered ? 'hovered'
  : props.attacking ? 'attacking'
  : props.source ? 'source'
  : props.usable ? 'usable'
  : null,
)

/* A blade's hit cleaves the card itself, once a strike, along that strike's cut (bladeCuts, the
 * line the blade FX's arc runs): the card and a copy of it each keep one side and part, sliding
 * well past the card's edge, then close. The plates on it -- each disc, the token rail -- are not
 * cut: each rides the side its centre sits on, so a cut down the middle parts the discs and one
 * across carries them together. The diamonds stay put: they are where the health is seen to
 * drop. Played on the elements (Web Animations): each strike has its own cut, and every plate
 * its own side. */
const face = ref<HTMLElement | null>(null)
const cleaving = computed(() => (props.attack?.fx === 'blade' ? strikesFor('blade', props.attack.amount) : 0))
let running: Animation[] = []

// The card's plates, each the elements that move as one: a disc's parts, the token rail.
function platesOf(root: HTMLElement): Element[][] {
  const plates = new Map<string, Element[]>()
  for (const el of root.querySelectorAll('[data-plate]')) plates.set(el.getAttribute('data-plate')!, [...(plates.get(el.getAttribute('data-plate')!) ?? []), el])
  const rail = root.querySelector(':scope > .scene-face__tokens')
  if (rail) plates.set('tokens', [rail])
  return [...plates.values()]
}

function playCleave(strikes: number, seed: number) {
  const root = face.value
  if (!root) return
  const card = (b: boolean) => [...root.children].filter((el) => el.matches('.scene-face__art, .scene-face__frame') && el.matches('.scene-face__half-b') === b)
  const plates = platesOf(root)
  running.forEach((a) => a.cancel())
  running = playCleaves({ box: root, sideA: card(false), sideB: card(true), plates, revealB: true }, seed, strikes, BLADE_CONTACT_MS, strikeGapMs('blade', strikes))
}
// Immediate: a card can mount already struck (a swarm card out of its pile for its hit, SwarmPile).
watch(cleaving, (n) => {
  if (n > 0) void nextTick(() => playCleave(n, props.attack?.seq ?? 0))
}, { immediate: true })
/* A blow (fx/punch), an explosion's too, moves the card itself the same way: its art and frame squash where it lands
 * and are knocked along it, its plates follow a beat behind, its diamonds stay put. */
const punching = computed(() => (props.attack?.fx === 'blunt' || props.attack?.fx === 'explosion' ? strikesFor(props.attack.fx, props.attack.amount) : 0))
// Keyed on the row too: two blows of the same damage in a row each play.
watch([punching, () => props.attack?.seq], ([n]) => {
  if (n <= 0) return
  void nextTick(() => {
    const root = face.value
    if (!root) return
    running.forEach((a) => a.cancel())
    const body = [...root.querySelectorAll(':scope > .scene-face__art, :scope > .scene-face__frame')]
    running = playPunches({ box: root, body, plates: platesOf(root).flat() }, props.attack?.seq ?? 0, n, 0, strikeGapMs('blunt', n))
  })
}, { immediate: true })
onBeforeUnmount(() => running.forEach((a) => a.cancel()))
/* A spell's hit (AttackSpellFx's, for a scene card): its tentacles rise inside the card, over its
 * art and frame and under its diamonds, cut by the card's box; the card takes the mind hit (its
 * art as two ghosts, the art and frame shuddering) and, at 2+ damage, the grip's squeeze. The
 * diamonds stay put. */
const spellCanvas = ref<HTMLCanvasElement | null>(null)
const spelling = computed(() => (props.attack?.fx === 'spell' && props.attack.amount > 0 ? props.attack : null))
let stopTentacles = () => {}
function playSpell(amount: number, seed: number) {
  const root = face.value
  const art = root?.querySelector(':scope > .scene-face__art')
  const frame = root?.querySelector(':scope > .scene-face__frame')
  const layer = root?.querySelector(':scope > .scene-face__spell')
  if (!root || !art || !frame || !layer || !spellCanvas.value) return
  const motion = spellHitMotion(amount)
  stopTentacles()
  running.forEach((a) => a.cancel())
  stopTentacles = playTentacles(spellCanvas.value, motion, seed)
  const moving = [art, frame, layer]
  running = [...playMindHit(art, moving, TENTACLE_HIT_MS[motion]), ...(motion === 'grip' ? playSqueeze(moving, TENTACLE_HIT_MS[motion]) : [])]
}
watch(spelling, (a) => {
  if (a) void nextTick(() => playSpell(a.amount, a.seq))
}, { immediate: true })
onBeforeUnmount(() => {
  stopTentacles()
  running.forEach((a) => a.cancel())
})
</script>

<template>
  <span ref="face" class="scene-face" :class="{ 'scene-face--exhausted': exhausted, 'scene-face--focus': focus }">
    <SceneEnemyArt class="scene-face__art" :image="image" />
    <img
      v-bind="$attrs"
      class="scene-face__frame"
      :class="ring && `scene-face__frame--${ring}`"
      :src="sceneEnemyFrame"
      alt=""
    />
    <!-- the cleave's other half: the same art and frame, under the other side of the cut -->
    <template v-if="cleaving">
      <SceneEnemyArt class="scene-face__art scene-face__half-b" :image="image" aria-hidden="true" />
      <img class="scene-face__frame scene-face__half-b" :src="sceneEnemyFrame" alt="" aria-hidden="true" />
    </template>
    <span v-if="spelling" class="scene-face__spell" :style="{ '--spell-ms': `${TENTACLE_END_MS[spellHitMotion(spelling.amount)]}ms` }" aria-hidden="true">
      <span class="scene-face__spell-veil" />
      <canvas ref="spellCanvas" class="scene-face__spell-canvas" />
    </span>
    <SceneEnemyStats
      class="scene-face__stats"
      :fight="enemy?.modifiedFight"
      :health="enemy?.modifiedHealth"
      :evade="enemy?.modifiedEvade"
      :printedFight="enemy?.printedFight"
      :printedEvade="enemy?.printedEvade"
      :reading="reading"
      :held="held"
      :locked="locked"
    />
    <SceneEnemyDiscs class="scene-face__discs" :damage="enemy?.healthDamage" :horror="enemy?.sanityDamage" :threat="attacking" />
    <!-- The diamond holds the health; only damage on an enemy with no health value needs the bar's bare count. -->
    <EnemyHealthBar v-if="reading && reading.max === null" :reading="reading" :held="held" :locked="locked" />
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

/* The cleave's other half (playCleave): shown only while a strike moves it. */
.scene-face__half-b {
  opacity: 0;
  pointer-events: none;
}

.scene-face__frame.scene-face__half-b {
  position: absolute;
  top: 0;
  left: 0;
}

/* A spell's tentacles (playSpell): over the art and frame, under the diamonds, cut by the card. */
.scene-face__spell {
  position: absolute;
  inset: 0;
  z-index: 1;
  overflow: hidden;
  border-radius: inherit;
  pointer-events: none;
}

.scene-face__spell-veil {
  position: absolute;
  inset: 0;
  background: rgba(12, 8, 22, 1);
  opacity: 0;
  animation: scene-face-spell-veil var(--spell-ms) ease-out both;
}

.scene-face__spell-canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

@keyframes scene-face-spell-veil {
  0% { opacity: 0; }
  20%, 80% { opacity: 0.5; }
  100% { opacity: 0; }
}

@media (prefers-reduced-motion: reduce) {
  .scene-face__spell { display: none; }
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
