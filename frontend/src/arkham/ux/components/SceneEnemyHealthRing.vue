<script lang="ts" setup>
/* An enemy's health on its scene card: the cells run around the frame of the centre diamond, the one
 * holding the health left (SceneEnemyStats). Same rules as the bar on the ordinary card
 * (EnemyHealthBar, enemyHealth.ts): one cell per health, the ring's length set by the shared reference
 * health, so the diamond's four sides are REFERENCE_HEALTH (one side, one health, up to 4); past
 * MAX_CELLS it is one line with a tick every TICK_EVERY. The ring grows from the top corner both ways
 * and damage empties it from its right-hand end, as the bar empties from the right.
 *
 * Pending damage (dealt, not placed yet) blinks; a blow of a played damage row landing (재생: `held`
 * drops, healthLanding.ts) shows the cells it took pale and drains them toward what is left. That
 * drain is playback only: a reload shows the same ring without it. Coordinates are the diamonds image's pixels (690x348); this lays itself over that
 * image exactly, so put it where the image is. */
import { computed } from 'vue'
import { useHealthLanding } from '@/arkham/ux/components/fx/healthLanding'
import { type EnemyHealthReading, healthBarLayout, TICK_EVERY } from '@/arkham/enemyHealth'

const props = defineProps<{
  reading: EnemyHealthReading
  /** The damage on this enemy still to land (useBoardHighlight().heldOf): each point landing drains its cell. */
  held?: number
  /** It cannot be damaged right now: the ring greys. */
  locked?: boolean
}>()

type Pt = readonly [number, number]
// The centre diamond's frame (the cream and the gold band together), measured on the image:
// bottom, left, top, right, back to bottom, so the middle of the path is the top corner.
const FRAME: Pt[] = [[347, 325], [185, 174], [347, 22], [512, 174], [347, 325]]
const STROKE = 20
const GAP = 18

const lengths = FRAME.reduce<number[]>((acc, p, i) => {
  acc.push(i === 0 ? 0 : acc[i - 1]! + Math.hypot(p[0] - FRAME[i - 1]![0], p[1] - FRAME[i - 1]![1]))
  return acc
}, [])
const TOTAL = lengths[lengths.length - 1]!

function pointAt(d: number): Pt {
  let i = 1
  while (i < lengths.length - 1 && lengths[i]! < d) i++
  const a = FRAME[i - 1]!, b = FRAME[i]!
  const t = (d - lengths[i - 1]!) / (lengths[i]! - lengths[i - 1]! || 1)
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
}

/** The frame between two distances along it, corners included. */
function stretch(d0: number, d1: number): string {
  const pts: Pt[] = [pointAt(d0)]
  for (let i = 1; i < lengths.length - 1; i++) if (lengths[i]! > d0 && lengths[i]! < d1) pts.push(FRAME[i]!)
  pts.push(pointAt(d1))
  return `M${pts.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' L')}`
}

const layout = computed(() => healthBarLayout(props.reading))
const { drain, drained } = useHealthLanding(() => props.held ?? 0, () => props.reading.left)

const ring = computed(() => {
  const l = layout.value
  const max = props.reading.max
  if (!l || !max) return null
  const span = TOTAL * l.length
  const start = (TOTAL - span) / 2
  const end = start + span
  const at = (health: number) => start + (span * health) / max
  const trough = stretch(Math.max(0, start - 4), Math.min(TOTAL, end + 4))

  let parts: { d: string; kind: string }[]
  if (l.cells) {
    const cell = (span - GAP * (l.cells.length - 1)) / l.cells.length
    parts = l.cells.map((kind, i) => {
      const a = start + i * (cell + GAP)
      return { d: stretch(a, a + cell), kind }
    })
  } else {
    const full = start + span * l.fullShare
    const pending = full + span * l.pendingShare
    parts = [
      { d: stretch(start, full), kind: 'full' },
      ...(pending > full ? [{ d: stretch(full, pending), kind: 'pending' }] : []),
      { d: stretch(pending, end), kind: 'empty' },
    ]
    for (let k = TICK_EVERY; k < max; k += TICK_EVERY) parts.push({ d: stretch(at(k) - 2, at(k) + 2), kind: 'tick' })
  }

  // The stretch the landing blows took: right after what is left.
  const took = drain.value ? stretch(at(drain.value.from), at(Math.min(max, drain.value.to))) : null
  return { trough, parts, drain: took }
})
</script>

<template>
  <svg v-if="ring" class="scene-hp-ring" :class="{ 'scene-hp-ring--locked': locked }" viewBox="0 0 690 348" aria-hidden="true">
    <path class="scene-hp-ring__trough" :d="ring.trough" :stroke-width="STROKE + 8" />
    <path v-for="(p, i) in ring.parts" :key="i" :class="`scene-hp-ring__${p.kind}`" :d="p.d" :stroke-width="p.kind === 'tick' ? STROKE + 4 : STROKE" />
    <path v-if="ring.drain" :key="drain?.key" class="scene-hp-ring__drain" :d="ring.drain" pathLength="1" :stroke-width="STROKE" @animationend="drained" />
  </svg>
</template>

<style scoped>
.scene-hp-ring {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
  pointer-events: none;
}

.scene-hp-ring path {
  fill: none;
  stroke-linejoin: miter;
  stroke-linecap: butt;
}

.scene-hp-ring__trough,
.scene-hp-ring__tick {
  stroke: var(--health-trough);
}

.scene-hp-ring__full,
.scene-hp-ring__pending {
  stroke: var(--health-cell);
}

.scene-hp-ring__empty {
  stroke: var(--health-cell-empty);
}

/* About to go: the engine has dealt it but not placed it yet. */
.scene-hp-ring__pending {
  animation: scene-hp-ring-pending 0.9s ease-in-out infinite;
}

@keyframes scene-hp-ring-pending {
  50% { stroke: var(--health-cell-empty); }
}

/* A blow landing: the cells it took, pale, draining back toward what is left. */
.scene-hp-ring__drain {
  stroke: var(--health-drain);
  stroke-dasharray: 1 1;
  animation: scene-hp-ring-drain 0.5s cubic-bezier(0.5, 0, 0.3, 1) 0.1s both;
}

@keyframes scene-hp-ring-drain {
  from { stroke-dashoffset: 0; opacity: 1; }
  to { stroke-dashoffset: 1; opacity: 0.6; }
}

.scene-hp-ring--locked {
  filter: grayscale(1) brightness(0.9);
}

@media (prefers-reduced-motion: reduce) {
  .scene-hp-ring__pending {
    animation: none;
    stroke: var(--health-drain);
  }
  .scene-hp-ring__drain { display: none; }
}
</style>
