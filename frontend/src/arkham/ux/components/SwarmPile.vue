<script lang="ts" setup>
import { computed, defineAsyncComponent, ref, watch } from 'vue'
import { BugAntIcon } from '@heroicons/vue/20/solid'
import { useActionHub } from '@/arkham/composables/useActionHub'
import { useAttackCutin } from '@/arkham/composables/useAttackCutin'
import { useBoardHighlight } from '@/arkham/composables/useBoardHighlight'
import type { Enemy as EnemyT } from '@/arkham/types/Enemy'
import { Game } from '@/arkham/types/Game'

/* A swarm host's swarm cards, the same way at a location (Enemy.vue) and engaged beside a portrait
 * (CharacterThreatCluster): folded into one pill under the host -- a card on the table is one
 * enemy, the pill its swarm -- with the count only. They come out only when it matters:
 * - picked: when a question offers one of them as a target, or the pill is pressed, they fan out
 *   under it as scene cards (each with its own diamonds) to be chosen, pushing what lies below
 *   down rather than covering it; a new question folds them again;
 * - struck: the pill shakes a little (where it comes from), then the swarm card a played row
 *   hits comes out of it beside it and takes its weapon's FX as a scene card (Enemy.vue,
 *   PlaybackFx), all its strikes on the one card out, then goes back in; one defeated while out
 *   vanishes where it is instead, the pill's count dropping.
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
// A target to pick among (not an action window, where every enemy can be chosen and the pill
// answers a press instead).
const toPick = computed(() => swarm.value.some((e) => choicesForEnemy(e.id).some((c) => c.kind === 'target')))
const pressed = ref(false)
watch(() => props.game.question, () => { pressed.value = false })
const fanned = computed(() => swarm.value.length > 0 && (pressed.value || toPick.value))

const highlight = useBoardHighlight()
// Out from the moment the board's cut-in names it (before the blow lands, so the whole hit shows on
// it), and while the row plays on it.
const cutin = useAttackCutin()
const aimedAt = (id: string) => cutin.active.value?.mode === 'ed' && cutin.active.value.targets.some((t) => t.id === id)
const struck = computed(
  () => swarm.value.find((e) => aimedAt(e.id) || highlight.attackOf(e.id, e.cardId) || highlight.isPlayingThreat(e.id, e.cardId)) ?? null,
)
// The last one out: gone from the game (defeated) when it leaves, it vanishes rather than going back.
const lastOut = ref<string | null>(null)
watch(struck, (e) => { if (e) lastOut.value = e.id })
const outGone = computed(() => lastOut.value !== null && !props.game.enemies[lastOut.value])
</script>

<template>
  <div v-if="swarm.length > 0" class="swarm-pile">
    <button
      type="button"
      class="swarm-indicator"
      :class="{ 'swarm-indicator--highlighted': actionable, 'swarm-indicator--open': fanned, 'swarm-indicator--cue': struck }"
      :aria-expanded="fanned"
      :aria-label="$t('gameUi.swarmCards', { count: swarm.length })"
      @click.stop="pressed = !pressed"
    >
      <BugAntIcon class="swarm-indicator__icon" aria-hidden="true" />
      <Transition name="swarm-count" mode="out-in">
        <span :key="swarm.length" class="swarm-indicator__count">{{ swarm.length }}</span>
      </Transition>
    </button>

    <div v-if="fanned" class="swarm-pile__fan">
      <Enemy
        v-for="(enemy, i) in swarm"
        :key="enemy.id"
        :enemy="enemy"
        :game="game"
        :playerId="playerId"
        :atLocation="true"
        class="swarm-pile__card"
        :style="{ '--i': i - (swarm.length - 1) / 2 }"
        @choose="emit('choose', $event)"
      />
    </div>

    <Transition :name="outGone ? 'swarm-vanish' : 'swarm-pop'">
      <div v-if="struck && !fanned" :key="struck.id" class="swarm-pile__popped" :class="`swarm-pile__popped--${side}`">
        <Enemy :enemy="struck" :game="game" :playerId="playerId" :atLocation="true" @choose="emit('choose', $event)" />
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.swarm-pile {
  position: relative;
  margin-top: 3px;
  z-index: var(--z-index-20);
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

/* Fanned out under the pill, in the column's own flow: a short cascade, each tilted a little from
   the middle, stacked as the engagement cluster stacks its cards (its diamonds over the lower part
   of the card above). In the flow, so the enemies below move down rather than being covered, and
   it stays in the column's width. */
.swarm-pile__fan {
  display: flex;
  flex-direction: column;
  align-items: center;
  animation: swarm-fan-in 220ms cubic-bezier(0.2, 0.9, 0.3, 1) both;
}

.swarm-pile__card {
  flex: none;
  margin-top: calc(var(--scene-enemy-width) * 0.217);
  rotate: calc(var(--i) * 4deg);
}

.swarm-pile__card + .swarm-pile__card {
  margin-top: calc(var(--scene-enemy-width) * -0.168);
}

@keyframes swarm-fan-in {
  from { opacity: 0; translate: 0 -12px; }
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

/* The struck one, out of the pill beside it for its hit (after the cue), then back in. */
.swarm-pile__popped {
  --from: -0.9;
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
.swarm-vanish-leave-active {
  transition: opacity 520ms ease, scale 520ms ease, filter 520ms ease;
}

.swarm-vanish-leave-to {
  opacity: 0;
  scale: 1.06;
  filter: grayscale(1) brightness(0.5);
}

.swarm-pop-enter-from,
.swarm-pop-leave-to {
  opacity: 0;
  scale: 0.3;
  translate: calc(var(--scene-enemy-width) * var(--from)) 0;
}

@media (prefers-reduced-motion: reduce) {
  .swarm-pile__fan { animation: none; }
  .swarm-pop-enter-active,
  .swarm-pop-leave-active,
  .swarm-vanish-leave-active,
  .swarm-count-enter-active,
  .swarm-count-leave-active { transition: none; }
  .swarm-indicator--cue { animation: none; }
}
</style>
