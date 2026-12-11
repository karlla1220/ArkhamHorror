<script lang="ts" setup>
/* An enemy's health as a bar over the top of its card (map and engaged token): one cell per health,
 * the bar's length set by the shared reference health (enemyHealth.ts), and the health left as a
 * number at its right end. It lays itself above the box it is put in (absolute; the box must be
 * positioned) and ignores the pointer, so the card keeps its clicks and its hover overlay.
 *
 * Damage the engine holds but has not placed yet (pending) blinks in the cells it will take. When a
 * damage row is played back on this enemy (재생: `shot`, the same row as the gunshot FX), the cells it
 * took show pale and drain toward the new end. That drain is playback only: the state already says
 * what is left, so a reload shows the same bar without it. */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { type EnemyHealthReading, healthBarLayout, TICK_EVERY } from '@/arkham/enemyHealth'
// Spans, not <i>: base.css turns every <i> inside a <button> (the engaged token is one) into
// display: contents, which drew no cells.

const props = defineProps<{
  reading: EnemyHealthReading
  /** The damage of a row being played back on this enemy (useBoardHighlight().shotOf), else 0. */
  shot?: number
  /** It cannot be damaged right now: the bar greys. */
  locked?: boolean
}>()

const { t } = useI18n()
const layout = computed(() => healthBarLayout(props.reading))

// The stretch the played row took: right after what is left, as many cells as it dealt (never past
// the bar's end).
const drain = computed(() => {
  const l = layout.value
  const max = props.reading.max
  if (!l || !max || !props.shot) return null
  const cells = Math.min(props.shot, max - l.label)
  if (cells <= 0) return null
  return { left: `${(l.label / max) * 100}%`, width: `${(cells / max) * 100}%` }
})

const ticks = computed(() => {
  const max = props.reading.max
  return max ? `${(TICK_EVERY / max) * 100}%` : undefined
})

const label = computed(() =>
  props.reading.max === null || props.reading.left === null
    ? ''
    : `${t('hud.picker.enemyHealth', { current: props.reading.left, max: props.reading.max })}`,
)
</script>

<template>
  <span
    v-if="layout"
    class="enemy-hb"
    :class="{ 'enemy-hb--locked': locked, 'enemy-hb--hit': !!drain }"
    :style="{ '--hb-length': layout.length }"
    role="img"
    :aria-label="label"
  >
    <span class="enemy-hb__track">
      <template v-if="layout.cells">
        <span v-for="(cell, i) in layout.cells" :key="i" :class="`enemy-hb__cell enemy-hb__cell--${cell}`" />
      </template>
      <template v-else>
        <span class="enemy-hb__fill" :style="{ width: `${layout.fullShare * 100}%` }" />
        <span
          v-if="layout.pendingShare > 0"
          class="enemy-hb__fill enemy-hb__fill--pending"
          :style="{ left: `${layout.fullShare * 100}%`, width: `${layout.pendingShare * 100}%` }"
        />
        <span class="enemy-hb__ticks" :style="{ '--tick': ticks }" />
      </template>
      <span v-if="drain" :key="`${shot}:${layout.label}`" class="enemy-hb__drain" :style="drain" />
    </span>
    <b class="enemy-hb__num">{{ layout.label }}</b>
  </span>
  <!-- No health value (a dash) but damage on it anyway: never hide damage that landed. -->
  <span v-else-if="reading.max === null && reading.dealt > 0" class="enemy-hb enemy-hb--bare" :style="{ '--hb-length': 0 }">
    <b class="enemy-hb__num">-{{ reading.dealt }}</b>
  </span>
</template>

<style scoped>
/* Sized from the card it sits on (its containing block): the full bar is 70% of the card's width,
   leaving room for the number just past its end (never over its cells). */
.enemy-hb {
  --cell-gap: 1px;
  --hb-height: calc(6px * var(--hb-scale, 1));
  --hb-num: calc(15px * var(--hb-scale, 1));
  position: absolute;
  left: 5%;
  bottom: calc(100% + 4px * var(--hb-scale, 1));
  width: calc(70% * var(--hb-length));
  height: var(--hb-height);
  pointer-events: none;
  z-index: var(--z-index-6, 6);
}

.enemy-hb__track {
  position: absolute;
  inset: 0;
  display: flex;
  gap: var(--cell-gap);
  padding: 1px;
  border-radius: 2px;
  background: color-mix(in oklch, var(--health) 18%, black);
  box-shadow:
    0 0 0 1px color-mix(in oklch, var(--gothic-parchment-ink) 60%, black),
    0 1px 3px rgba(0, 0, 0, 0.6);
  overflow: hidden;
}

.enemy-hb__cell {
  flex: 1;
  border-radius: 1px;
}

.enemy-hb__cell--full,
.enemy-hb__cell--pending,
.enemy-hb__fill {
  background: linear-gradient(
    180deg,
    color-mix(in oklch, var(--health) 80%, white),
    var(--health) 55%,
    color-mix(in oklch, var(--health) 70%, black)
  );
}

.enemy-hb__cell--empty {
  background: color-mix(in oklch, var(--health) 22%, black);
}

/* About to go: the engine has dealt it but not placed it yet. */
.enemy-hb__cell--pending,
.enemy-hb__fill--pending {
  animation: enemy-hb-pending 0.9s ease-in-out infinite;
}

@keyframes enemy-hb-pending {
  50% {
    background: color-mix(in oklch, var(--health) 22%, black);
    box-shadow: 0 0 3px color-mix(in oklch, var(--health) 60%, white);
  }
}

.enemy-hb__fill {
  position: absolute;
  top: 1px;
  bottom: 1px;
  left: 1px;
  border-radius: 1px;
}

.enemy-hb__ticks {
  position: absolute;
  inset: 1px;
  background: repeating-linear-gradient(
    90deg,
    transparent 0 calc(var(--tick) - 1px),
    rgba(0, 0, 0, 0.6) calc(var(--tick) - 1px) var(--tick)
  );
}

/* A played damage row: the cells it took, pale, draining toward what is left. */
.enemy-hb__drain {
  position: absolute;
  top: 1px;
  bottom: 1px;
  background: var(--health-drain);
  box-shadow: 0 0 4px color-mix(in oklch, var(--health-drain) 70%, transparent);
  transform-origin: left center;
  animation: enemy-hb-drain 0.9s cubic-bezier(0.5, 0, 0.3, 1) 0.3s both;
}

@keyframes enemy-hb-drain {
  from { transform: scaleX(1); opacity: 1; }
  to { transform: scaleX(0); opacity: 0.6; }
}

/* The health left, in the attack discs' figure: a small red seal past the bar's right end. */
.enemy-hb__num {
  position: absolute;
  top: 50%;
  left: calc(100% + 2px);
  transform: translateY(-50%);
  display: grid;
  place-items: center;
  min-width: var(--hb-num);
  height: var(--hb-num);
  padding: 0 2px;
  box-sizing: border-box;
  border-radius: calc(var(--hb-num) / 2);
  background: radial-gradient(circle at 40% 35%, color-mix(in oklch, var(--health) 80%, white), color-mix(in oklch, var(--health) 65%, black));
  box-shadow: 0 0 0 1px color-mix(in oklch, var(--health) 30%, black), 0 1px 3px rgba(0, 0, 0, 0.6);
  font: 400 calc(var(--hb-num) * 0.72) / 1 'Unquiet Spirits', 'Times New Roman', serif;
  color: #fbf3e2;
  -webkit-text-stroke: calc(var(--hb-num) * 0.09) color-mix(in oklch, var(--health) 25%, black);
  paint-order: stroke fill;
}

.enemy-hb--hit .enemy-hb__num {
  animation: enemy-hb-pop 0.5s ease-out 0.3s;
}

@keyframes enemy-hb-pop {
  40% { transform: translateY(-50%) scale(1.35); }
}

.enemy-hb--bare .enemy-hb__num {
  left: 0;
  transform: translate(0, -50%);
}

.enemy-hb--locked {
  filter: grayscale(1) brightness(0.9);
}

@media (prefers-reduced-motion: reduce) {
  .enemy-hb__cell--pending,
  .enemy-hb__fill--pending {
    animation: none;
    background: repeating-linear-gradient(135deg, var(--health-drain) 0 2px, var(--health) 2px 4px);
  }
  .enemy-hb__drain { display: none; }
  .enemy-hb--hit .enemy-hb__num { animation: none; }
}
</style>
