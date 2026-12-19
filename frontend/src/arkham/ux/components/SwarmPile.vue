<script lang="ts" setup>
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { BugAntIcon } from '@heroicons/vue/20/solid'
import { useActionHub } from '@/arkham/composables/useActionHub'
import { useAttackCutin } from '@/arkham/composables/useAttackCutin'
import { useBoardHighlight } from '@/arkham/composables/useBoardHighlight'
import type { Enemy as EnemyT } from '@/arkham/types/Enemy'
import { Game } from '@/arkham/types/Game'

/* A swarm host's swarm cards, the same way at a location (Enemy.vue) and engaged beside a portrait
 * (CharacterThreatCluster): folded into one pill under the host -- a card on the table is one
 * enemy, the pill its swarm -- with the count only. They come out only when it matters:
 * - picked: when a question offers one of them as a target, or the pill is pressed, they come out
 *   as smaller scene cards (each with its own diamonds) in one column beside the host, away from
 *   the location, and one dark region takes in the host and that column: smaller is the swarm,
 *   the larger the enemy it belongs to, and the region where the swarm ends (gestalt: size and a
 *   common region). What lies below moves down by as much as the column outgrows the host; a new
 *   question folds them again;
 * - struck: the pill shakes a little (where it comes from), then each swarm card a played row
 *   hits (several at once in a volley) comes out of it beside it, at the column's size, and takes
 *   its weapon's FX as a scene card (Enemy.vue, PlaybackFx), all its strikes on the one card out,
 *   then goes back in; one defeated while out vanishes where it is instead, the count dropping.
 * Enemy.vue draws each one (atLocation: a scene card), so its rings, choices and FX come with it. */
// `side`: where the struck one comes out, away from the location card (a location's enemies stand
// right of it, an engagement cluster left of it).
const props = withDefaults(defineProps<{ host: EnemyT; game: Game; playerId: string; side?: 'left' | 'right' }>(), { side: 'right' })
const emit = defineEmits<{ choose: [value: number] }>()

// Enemy.vue draws this pile: loaded when first needed, not at import (the two would import each other).
const Enemy = defineAsyncComponent(() => import('@/arkham/ux/components/Enemy.vue'))

const swarm = computed(() =>
  Object.values(props.game.enemies).filter((e) => e.placement.tag === 'AsSwarm' && e.placement.swarmHost === props.host.id),
)
const { choicesForEnemy } = useActionHub(() => props.game, () => props.playerId)
const actionable = computed(() => swarm.value.some((e) => choicesForEnemy(e.id).length > 0))
const highlight = useBoardHighlight()
// A target to pick among: a question's targets, or the action the dock armed (전투, 회피…: the board
// lights its targets for it). Not a bare action window, where every enemy can be chosen and the
// pill answers a press instead.
const toPick = computed(() => {
  const armed = highlight.activeCategory.value
  return swarm.value.some((e) =>
    choicesForEnemy(e.id).some((c) => c.kind === 'target' || (armed !== null && c.kind === 'action' && c.actionCategory === armed)),
  )
})
const pressed = ref(false)
watch(() => props.game.question, () => { pressed.value = false })
const fanned = computed(() => swarm.value.length > 0 && (pressed.value || toPick.value))

// Out from the moment the board's cut-in names it (before the blow lands, so the whole hit shows on
// it), and while the row plays on it.
const cutin = useAttackCutin()
const aimedAt = (id: string) => cutin.active.value?.mode === 'ed' && cutin.active.value.targets.some((t) => t.id === id)
// Every one struck: one effect may hit several of a swarm at once (a volley), each out in a column.
const struck = computed(() =>
  swarm.value.filter((e) => aimedAt(e.id) || highlight.attackOf(e.id, e.cardId) || highlight.isPlayingThreat(e.id, e.cardId)),
)
// Gone from the game (defeated) when it leaves: it vanishes where it is rather than going back. Noted
// before the render that takes it out (a watcher runs first), read as it leaves.
const gone = new Set<string>()
watch(
  () => swarm.value.map((e) => e.id),
  (now, before) => { for (const id of before ?? []) if (!now.includes(id)) gone.add(id) },
)
function leaving(el: Element) {
  const id = (el as HTMLElement).dataset.id
  if (id && gone.has(id)) el.classList.add('swarm-pile__out--gone')
}

// The fan stands beside the host (the element before this pile, in Enemy.vue and the cluster
// alike), from the host's top: measured in layout px (offsets, unaffected by the map's zoom).
const pileEl = ref<HTMLElement | null>(null)
const fanEl = ref<HTMLElement | null>(null)
const hostTop = ref(0)
// The region lies just under the host, in the host's own stack (an engaged card has one, z-index 2,
// over its cluster's tint; a location's enemy none).
const regionZ = ref(-1)
const extra = ref(0)
function measure() {
  const pile = pileEl.value
  const host = pile?.previousElementSibling as HTMLElement | null
  if (!pile || !host) return
  hostTop.value = host.offsetTop - pile.offsetTop
  regionZ.value = (Number.parseInt(getComputedStyle(host).zIndex, 10) || 0) - 1
  const fan = fanEl.value
  const below = pile.offsetHeight - extra.value
  extra.value = fan ? Math.max(0, fan.offsetTop + fan.offsetHeight - below) : 0
}
let resize: ResizeObserver | null = null
watch(fanEl, (el, old) => {
  if (old) resize?.unobserve(old)
  if (el) (resize ??= new ResizeObserver(() => measure())).observe(el)
  void nextTick(measure)
})
onBeforeUnmount(() => resize?.disconnect())
</script>

<template>
  <div v-if="swarm.length > 0" ref="pileEl" class="swarm-pile" :class="{ 'swarm-pile--fanned': fanned }">
    <button
      type="button"
      class="swarm-indicator"
      :class="{ 'swarm-indicator--highlighted': actionable, 'swarm-indicator--open': fanned, 'swarm-indicator--cue': struck.length > 0 }"
      :aria-expanded="fanned"
      :aria-label="$t('gameUi.swarmCards', { count: swarm.length })"
      @click.stop="pressed = !pressed"
    >
      <BugAntIcon class="swarm-indicator__icon" aria-hidden="true" />
      <Transition name="swarm-count" mode="out-in">
        <span :key="swarm.length" class="swarm-indicator__count">{{ swarm.length }}</span>
      </Transition>
    </button>

    <template v-if="fanned">
    <div class="swarm-pile__region" :class="`swarm-pile__region--${side}`" :style="{ top: `${hostTop}px`, zIndex: regionZ }" aria-hidden="true" />
    <div ref="fanEl" class="swarm-pile__fan" :class="`swarm-pile__fan--${side}`" :style="{ top: `${hostTop}px` }">
      <Enemy
        v-for="enemy in swarm"
        :key="enemy.id"
        :enemy="enemy"
        :game="game"
        :playerId="playerId"
        :atLocation="true"
        class="swarm-pile__card"
        @choose="emit('choose', $event)"
      />
    </div>
    <div class="swarm-pile__spacer" :style="{ height: `${extra}px` }" />
    </template>

    <TransitionGroup tag="div" name="swarm-pop" class="swarm-pile__popped" :class="`swarm-pile__popped--${side}`" @before-leave="leaving">
      <div v-for="enemy in fanned ? [] : struck" :key="enemy.id" :data-id="enemy.id" class="swarm-pile__out">
        <Enemy :enemy="enemy" :game="game" :playerId="playerId" :atLocation="true" @choose="emit('choose', $event)" />
      </div>
    </TransitionGroup>
  </div>
</template>

<style scoped>
.swarm-pile {
  /* a swarm card out of the pill: smaller than its host, the enemy it belongs to */
  --swarm-card-width: calc(var(--scene-enemy-width) * 0.7);
  position: relative;
  margin-top: 3px;
  z-index: var(--z-index-20);
}

/* Fanned: no stack of its own, so the region can lie just under the host (regionZ);
   the pill and the column keep the pile's height over the cards around them. */
.swarm-pile--fanned {
  z-index: auto;
}

.swarm-pile--fanned .swarm-indicator,
.swarm-pile--fanned .swarm-pile__fan {
  z-index: var(--z-index-20);
}

.swarm-pile--fanned .swarm-indicator {
  position: relative;
}

.swarm-indicator {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-width: var(--scene-enemy-width);
  height: 22px;
  padding: 0 7px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(0, 0, 0, 0.46);
  color: #fff;
  line-height: 1;
  cursor: pointer;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.35);
  transition: background 0.15s ease, border-color 0.15s ease;
}

.swarm-indicator:hover,
.swarm-indicator--open {
  background: rgba(0, 0, 0, 0.68);
  border-color: rgba(255, 255, 255, 0.32);
}

.swarm-indicator--highlighted {
  border-color: color-mix(in srgb, var(--select) 65%, black);
  background: color-mix(in srgb, var(--select) 55%, black);
  box-shadow: 0 0 8px color-mix(in srgb, var(--select) 45%, transparent), 0 2px 8px rgba(0, 0, 0, 0.35);
}

.swarm-indicator__icon {
  width: 15px;
  height: 15px;
  color: rgba(255, 255, 255, 0.9);
  filter: drop-shadow(0 1px 1px rgba(0, 0, 0, 0.65));
}

.swarm-indicator__count {
  min-width: 1.35em;
  height: 1.35em;
  display: inline-grid;
  place-items: center;
  border-radius: 999px;
  font-size: 0.72rem;
  font-weight: 800;
  line-height: 1;
  background: rgba(255, 255, 255, 0.14);
  border: 1px solid rgba(255, 255, 255, 0.22);
  font-variant-numeric: tabular-nums;
}

/* Fanned: one column of the smaller cards beside the host, its diamonds level with the host's
   (both rise 166/765 of their width past the card's top), away from the location. */
.swarm-pile__fan {
  --scene-enemy-width: var(--swarm-card-width);
  position: absolute;
  left: calc(100% + 8px);
  display: flex;
  flex-direction: column;
  align-items: center;
  margin-top: calc(var(--swarm-card-width) * -0.217);
  animation: swarm-fan-in 220ms cubic-bezier(0.2, 0.9, 0.3, 1) both;
}

.swarm-pile__fan--left {
  left: auto;
  right: calc(100% + 8px);
}

.swarm-pile__card {
  flex: none;
  margin-top: calc(var(--scene-enemy-width) * 0.217 + 2px);
}

/* The host and its column in one region: dark, a candle's edge. Under both (regionZ). */
.swarm-pile__region {
  position: absolute;
  left: -5px;
  right: calc(-1 * (var(--swarm-card-width) + 13px));
  bottom: -4px;
  margin-top: calc(var(--scene-enemy-width) * -0.217 - 5px);
  border-radius: 8px;
  background: rgba(10, 8, 6, 0.55);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--usable) 50%, transparent);
  pointer-events: none;
  animation: swarm-fan-in 220ms cubic-bezier(0.2, 0.9, 0.3, 1) both;
}

.swarm-pile__region--left {
  left: calc(-1 * (var(--swarm-card-width) + 13px));
  right: -5px;
}

@keyframes swarm-fan-in {
  from { opacity: 0; }
}

/* The cue before a card comes out: the pill shakes, once. */
.swarm-indicator--cue {
  animation: swarm-cue 240ms ease-out;
}

@keyframes swarm-cue {
  20% { translate: -3px 0; }
  45% { translate: 3px 0; }
  70% { translate: -1px 0; }
}

/* The count changing (a swarm card defeated or added): the new number pops in. */
.swarm-count-enter-active {
  transition: scale 260ms cubic-bezier(0.2, 1.4, 0.4, 1), opacity 160ms ease;
}

.swarm-count-leave-active {
  transition: opacity 120ms ease, scale 120ms ease;
}

.swarm-count-enter-from {
  opacity: 0;
  scale: 1.8;
}

.swarm-count-leave-to {
  opacity: 0;
  scale: 0.5;
}

/* The struck ones, out of the pill beside it for their hit (after the cue), then back in: a column,
   rising from the pill's foot. */
.swarm-pile__popped {
  display: flex;
  flex-direction: column-reverse;
  align-items: center;
  gap: calc(var(--scene-enemy-width) * 0.217 + 2px);
  --from: -0.9;
  --scene-enemy-width: var(--swarm-card-width);
  position: absolute;
  left: calc(100% + 8px);
  bottom: 0;
  z-index: var(--z-index-30);
}

.swarm-pile__popped--left {
  --from: 0.9;
  left: auto;
  right: calc(100% + 8px);
}

.swarm-pop-enter-active,
.swarm-pop-leave-active {
  transition: opacity 260ms ease, translate 320ms cubic-bezier(0.2, 0.9, 0.3, 1), scale 320ms cubic-bezier(0.2, 0.9, 0.3, 1);
}

.swarm-pop-enter-active {
  transition-delay: 160ms;
}

/* Defeated while out: it fades where it stands, greying, and does not go back. */
.swarm-pile__out--gone.swarm-pop-leave-active {
  transition: opacity 520ms ease, scale 520ms ease, filter 520ms ease;
}

.swarm-pile__out--gone.swarm-pop-leave-to {
  opacity: 0;
  scale: 1.06;
  translate: 0 0;
  filter: grayscale(1) brightness(0.5);
}

.swarm-pop-enter-from,
.swarm-pop-leave-to {
  opacity: 0;
  scale: 0.3;
  translate: calc(var(--scene-enemy-width) * var(--from)) 0;
}

@media (prefers-reduced-motion: reduce) {
  .swarm-pile__fan,
  .swarm-pile__region { animation: none; }
  .swarm-pop-enter-active,
  .swarm-pop-leave-active,
  .swarm-pile__out--gone.swarm-pop-leave-active,
  .swarm-count-enter-active,
  .swarm-count-leave-active { transition: none; }
  .swarm-indicator--cue { animation: none; }
}
</style>
