<script lang="ts" setup>
import { computed, useId } from 'vue'
import PoolItem from '@/arkham/ux/components/PoolItem.vue'
import { imgsrc } from '@/arkham/helpers'
import type { AttackFx, HitFx } from '@/arkham/interpreter/logPlayback'

/* A played row's effect drawn on the card it hits (재생, transient): a layer inside the
 * card's own box, so it needs no board coordinates and follows the card's rotation. The
 * card that renders it is the place a store lookup named (useBoardHighlight's attackOf /
 * hitOf), or a modal/scene card (DamageSoakModal, ActionAnnouncer, AttackFaceoffStage).
 *
 * Shared contract props:
 * - kind: AttackFx ('firearm' | 'blade' | 'spell' | 'blunt') or HitFx ('hit').
 * - amount: total damage dealt on an enemy attack.
 * - shots: override number of strikes played (e.g. N-1 on an enemy defeat scene).
 * - showTokens: hide damage/horror token overlay when the scene omits tokens.
 * - damage / horror / ghostImage: ally/investigator hit FX & blade shear inputs.
 *
 * firearm (gunshot): reticle settles (0.25 s), each hole is a shot with a flash and the
 * card jolts, a beat apart, then the damage token lands (0.7 s).
 * blade (slash): gold-white blade arc wipes in 100 ms, leaves a cut line, shears the art
 * along the cut and rejoins (560 ms), then damage tokens split near centre.
 * blunt (smash): warm burst, 2 shock rings, 5 radial cracks, debris chips and a card
 * squash rebound, then damage tokens split near centre.
 * spell: lightweight arcane sigil placeholder until spell hit FX is finalized.
 * hit (ally/investigator damage & horror):
 * - damage (판화 타격): 45 ms hit-stop, razor-tapered polygon slash wipe + arterial
 *   spatter + diagonal recoil, then damage tokens split irregularly near centre (max 5).
 * - horror (이중 노출 잔상): translucent indigo double-exposure ghost drift + cold
 *   sapphire inner edge surge + shudder, then horror tokens split irregularly near centre.
 * - both: damage lands at 0 ms, then the full horror wave (double-exposure ghosts,
 *   sapphire edge, shudder and horror split tokens) follows after --horror-delay (300 ms). */
const props = withDefaults(
  defineProps<{
    kind: AttackFx | HitFx
    amount?: number
    shots?: number
    showTokens?: boolean
    damage?: number
    horror?: number
    ghostImage?: string | null
  }>(),
  {
    amount: 0,
    showTokens: true,
    damage: 0,
    horror: 0,
    ghostImage: null,
  },
)

const bladeGradId = `fx-blade-grad-${useId()}`

// The log doesn't say how many rounds were fired: one hole/strike per hit, capped.
const MAX_HOLES = 5
// Where the holes land, in % of the card: around the reticle, the first one on it. Above
// the number, which sits low so a card's own tokens (the map's damage pool) don't cover it.
const HOLE_AT = [[50, 52], [61, 62], [39, 60], [59, 42], [42, 44]]
const strikeCount = computed(() => Math.max(0, Math.min(props.shots ?? props.amount, MAX_HOLES)))
const holes = computed(() => HOLE_AT.slice(0, strikeCount.value))
const isGunshot = computed(() => props.kind === 'firearm')

// Blunt smash radial cracks & flying debris chips [dx(cqw), dy(cqw), rot(deg)].
const SMASH_CRACKS = [
  'M50 50 L58 38 L62 40 L70 24 L76 22 L84 6',
  'M50 50 L64 54 L72 50 L86 58 L98 56',
  'M50 50 L52 64 L46 72 L50 84 L44 98',
  'M50 50 L38 56 L34 52 L20 60 L4 58',
  'M50 50 L42 40 L44 32 L32 18 L28 4',
] as const
const SMASH_CHIPS: readonly (readonly [number, number, number])[] = [
  [-30, -22, -140],
  [26, -28, 120],
  [34, 10, 200],
  [-34, 14, -90],
  [6, 32, 160],
  [-10, -34, -60],
]

// Numberless physical tokens splitting rapidly near centre (capped at 5).
const MAX_SPLIT = 5
const SPLIT_DELAYS = [185, 247, 293, 371, 423]
const SPLIT_DURS = [220, 248, 215, 255, 232]
// [tx(cqw), ty(cqw), rot(deg)] per count (1..5): organic scatter legible on 44px..168px cards.
const SCATTER: Readonly<Record<number, readonly (readonly [number, number, number])[]>> = {
  1: [[-2, 2, -8]],
  2: [[-18, -8, -15], [19, 10, 13]],
  3: [[-21, -13, -17], [22, -4, 14], [-3, 18, -6]],
  4: [[-22, -16, -16], [19, -12, 13], [-16, 17, -9], [22, 14, 16]],
  5: [[-23, -17, -18], [21, -15, 14], [0, 0, -5], [-20, 18, -11], [22, 16, 15]],
}

interface SplitToken {
  key: string
  kind: 'damage' | 'horror'
  src: string
  style: Record<string, string>
}

const damageTokenImg = imgsrc('tokens/damage-token.png')
const horrorTokenImg = imgsrc('tokens/horror-token.png')

const hitDamage = computed(() => (props.kind === 'hit' ? props.damage : 0))
const hitHorror = computed(() => (props.kind === 'hit' ? props.horror : 0))
const hitBoth = computed(() => hitDamage.value > 0 && hitHorror.value > 0)
const ghostStyle = computed(() => (props.ghostImage ? { backgroundImage: `url(${JSON.stringify(props.ghostImage)})` } : undefined))

function makeSplits(kind: 'damage' | 'horror', count: number, dual: boolean, delayShift: number): SplitToken[] {
  const n = Math.min(MAX_SPLIT, Math.max(0, count))
  if (n === 0) return []
  const pts = SCATTER[n]
  const ox = dual ? (kind === 'damage' ? '40%' : '61%') : '50%'
  const oy = dual ? (kind === 'damage' ? '42%' : '64%') : '53%'
  const spread = dual ? 0.72 : 1
  const sizeW = dual ? (n >= 3 ? '26cqw' : '29cqw') : (n >= 3 ? '31cqw' : '35cqw')
  const src = kind === 'damage' ? damageTokenImg : horrorTokenImg
  const glow = kind === 'damage' ? '#ff7058' : '#7a9dff'

  return pts.map(([x, y, rot], i) => ({
    key: `${kind}-${i}`,
    kind,
    src,
    style: {
      '--ox': ox,
      '--oy': oy,
      '--tx': `${(x * spread).toFixed(1)}cqw`,
      '--ty': `${(y * spread).toFixed(1)}cqw`,
      '--rot': `${rot}deg`,
      '--delay':
        kind === 'horror' && dual
          ? `calc(${SPLIT_DELAYS[i] + delayShift}ms + var(--horror-delay, 300ms))`
          : `${SPLIT_DELAYS[i] + delayShift}ms`,
      '--dur': `${SPLIT_DURS[i]}ms`,
      '--st-w': sizeW,
      '--glow': glow,
    },
  }))
}

const splitTokens = computed<SplitToken[]>(() => {
  if (!props.showTokens) return []
  if (props.kind === 'hit') {
    return [
      ...makeSplits('damage', hitDamage.value, hitBoth.value, 0),
      ...makeSplits('horror', hitHorror.value, hitBoth.value, -20),
    ]
  }
  if (props.kind === 'blade' || props.kind === 'blunt') {
    return makeSplits('damage', props.amount, false, props.kind === 'blade' ? 40 : 0)
  }
  return []
})
</script>

<template>
  <div
    class="playback-fx"
    :class="[
      `playback-fx--${kind}`,
      {
        'playback-fx--gunshot': isGunshot,
        'playback-fx--hit-damage': hitDamage > 0,
        'playback-fx--hit-horror': hitHorror > 0,
        'playback-fx--hit-both': hitBoth,
        'playback-fx--has-shear': kind === 'blade' && !!ghostStyle && strikeCount > 0,
      },
    ]"
    :style="{ '--shots': Math.max(1, holes.length) }"
    aria-hidden="true"
  >
    <template v-if="kind === 'firearm'">
      <span v-if="strikeCount > 0" class="playback-fx__reticle" />
      <template v-for="([x, y], i) in holes" :key="i">
        <span class="playback-fx__flash" :style="{ '--i': i }" />
        <span class="playback-fx__hole" :style="{ '--i': i, left: `${x}%`, top: `${y}%` }" />
      </template>
      <PoolItem v-if="showTokens && amount > 0" class="playback-fx__number" type="health" :amount="amount" />
    </template>

    <template v-else-if="kind === 'spell'">
      <!-- Placeholder arcane pulse until spell attack FX is finalized. -->
      <span v-if="strikeCount > 0" class="playback-fx__sigil" />
      <PoolItem v-if="showTokens && amount > 0" class="playback-fx__number" type="health" :amount="amount" />
    </template>

    <template v-else-if="kind === 'blade'">
      <template v-if="strikeCount > 0">
        <div v-if="ghostStyle" class="playback-fx__shear playback-fx__shear--a" :style="ghostStyle" />
        <div v-if="ghostStyle" class="playback-fx__shear playback-fx__shear--b" :style="ghostStyle" />
        <svg class="playback-fx__svg playback-fx__cut" viewBox="0 0 100 100" preserveAspectRatio="none">
          <line x1="104" y1="-4" x2="-4" y2="104" />
        </svg>
        <div class="playback-fx__blade-arc">
          <svg class="playback-fx__svg" viewBox="0 0 100 100" preserveAspectRatio="none">
            <defs>
              <linearGradient :id="bladeGradId" x1="1" y1="0" x2="0" y2="1">
                <stop offset="0" stop-color="#fffaf0" />
                <stop offset="0.45" stop-color="#ffe09a" />
                <stop offset="1" stop-color="#e0412d" stop-opacity="0" />
              </linearGradient>
            </defs>
            <path :fill="`url(#${bladeGradId})`" d="M104,-4 Q42,30 -4,104 Q48,42 104,-4 Z" />
            <path fill="#fff" opacity="0.95" d="M103,-3 Q45,33 -2,102 Q47,38 103,-3 Z" />
          </svg>
        </div>
      </template>
      <div
        v-for="tok in splitTokens"
        :key="tok.key"
        class="playback-fx__split-tok"
        :class="`playback-fx__split-tok--${tok.kind}`"
        :style="tok.style"
      >
        <img :src="tok.src" alt="" draggable="false" />
      </div>
    </template>

    <template v-else-if="kind === 'blunt'">
      <template v-if="strikeCount > 0">
        <span class="playback-fx__smash-flash" />
        <svg class="playback-fx__svg playback-fx__smash-cracks" viewBox="0 0 100 100" preserveAspectRatio="none">
          <template v-for="(d, idx) in SMASH_CRACKS" :key="idx">
            <path class="playback-fx__crack-dark" :d="d" />
            <path class="playback-fx__crack-glint" :d="d" />
          </template>
        </svg>
        <span class="playback-fx__smash-ring" />
        <span class="playback-fx__smash-ring playback-fx__smash-ring--r2" />
        <span
          v-for="([dx, dy, rot], idx) in SMASH_CHIPS"
          :key="idx"
          class="playback-fx__smash-chip"
          :style="{ '--dx': `${dx}cqw`, '--dy': `${dy}cqw`, '--r': `${rot}deg` }"
        />
      </template>
      <div
        v-for="tok in splitTokens"
        :key="tok.key"
        class="playback-fx__split-tok"
        :class="`playback-fx__split-tok--${tok.kind}`"
        :style="tok.style"
      >
        <img :src="tok.src" alt="" draggable="false" />
      </div>
    </template>

    <template v-else-if="kind === 'hit'">
      <!-- Horror (안 C): ghostly double-exposure drift keeping the face readable;
           delayed by --horror-delay (300 ms) when damage lands at the same time. -->
      <template v-if="hitHorror > 0">
        <div v-if="ghostStyle" class="playback-fx__ghost playback-fx__ghost--left" :style="ghostStyle" />
        <div v-if="ghostStyle" class="playback-fx__ghost playback-fx__ghost--right" :style="ghostStyle" />
      </template>

      <!-- Inner edge shocks: crimson at 0 ms, sapphire-indigo at --horror-delay (300 ms when both). -->
      <div v-if="hitDamage > 0" class="playback-fx__edge playback-fx__edge--damage" />
      <div v-if="hitHorror > 0" class="playback-fx__edge playback-fx__edge--horror" />

      <!-- Damage (방향 1): razor-tapered polygon claw gouges + arterial ink spatter -->
      <template v-if="hitDamage > 0">
        <div class="playback-fx__slash-wrap">
          <svg class="playback-fx__svg" viewBox="0 0 100 100" preserveAspectRatio="none">
            <path fill="#ff8f73" opacity="0.88" d="M88,8 C66,28 38,52 10,84 C39,58 67,35 92,14 Z" />
            <path fill="#1e0404" d="M89,10 C67,30 39,54 13,82 C40,56 68,33 90,12 Z" />
            <path fill="#ff664f" opacity="0.82" d="M96,26 C74,46 52,66 24,94 C53,70 76,50 98,31 Z" />
            <path fill="#220404" d="M95,28 C75,47 52,67 28,91 C54,68 75,49 96,29 Z" />
            <path fill="#e0412d" opacity="0.72" d="M70,4 C50,22 28,42 4,68 C29,46 51,26 73,8 Z" />
          </svg>
        </div>
        <svg class="playback-fx__svg playback-fx__spatter" viewBox="0 0 100 100">
          <path fill="#a81b16" d="M26,74 C21,79 18,86 24,88 C29,89 31,81 26,74 Z" />
          <path fill="#d43528" d="M78,24 C84,18 89,22 85,28 C82,31 76,28 78,24 Z" />
          <circle fill="#7a0e0e" cx="16" cy="58" r="2.8" />
          <circle fill="#d43528" cx="62" cy="84" r="2.4" />
          <circle fill="#520808" cx="84" cy="48" r="2.1" />
          <circle fill="#ff7d66" cx="38" cy="22" r="1.8" />
        </svg>
      </template>

      <!-- Numberless physical tokens splitting rapidly near centre -->
      <div
        v-for="tok in splitTokens"
        :key="tok.key"
        class="playback-fx__split-tok"
        :class="`playback-fx__split-tok--${tok.kind}`"
        :style="tok.style"
      >
        <img :src="tok.src" alt="" draggable="false" />
      </div>
    </template>
  </div>
</template>

<style scoped>
.playback-fx {
  --aim: 250ms;
  /* The shots share ~400 ms whatever their number (180 ms apart at most), so the length
     stays the same; each flash is shorter than the gap, so there is a beat between. */
  --gap: min(180ms, calc(400ms / var(--shots)));
  --flash: 70ms;
  --number-at: 700ms;
  /* Horror waits 300 ms behind damage when both land on the same hit. */
  --horror-delay: 0ms;
  position: absolute;
  inset: 0;
  z-index: 5;
  pointer-events: none;
  border-radius: inherit;
  overflow: hidden;
}

.playback-fx--hit,
.playback-fx--blade,
.playback-fx--blunt {
  container-type: inline-size;
}

.playback-fx--hit-both {
  --horror-delay: 300ms;
}

.playback-fx__reticle {
  position: absolute;
  left: 50%;
  top: 52%;
  width: 46%;
  aspect-ratio: 1;
  translate: -50% -50%;
  border: 2px solid var(--threat);
  border-radius: 50%;
  opacity: 0;
  animation: fx-aim var(--aim) ease-out forwards, fx-fade 200ms var(--number-at) forwards;
}

.playback-fx__reticle::before,
.playback-fx__reticle::after {
  content: '';
  position: absolute;
  background: var(--threat);
}

.playback-fx__reticle::before { left: 50%; top: -18%; bottom: -18%; width: 2px; margin-left: -1px; }
.playback-fx__reticle::after { top: 50%; left: -18%; right: -18%; height: 2px; margin-top: -1px; }

.playback-fx__flash {
  position: absolute;
  inset: 0;
  background: #fff7d6;
  opacity: 0;
  animation: fx-flash var(--flash) calc(var(--aim) + var(--i) * var(--gap)) ease-out;
}

.playback-fx__hole {
  position: absolute;
  width: 15%;
  aspect-ratio: 1;
  translate: -50% -50%;
  border-radius: 50%;
  background: radial-gradient(circle, #050505 0 35%, #2a1a10 45%, transparent 70%);
  opacity: 0;
  animation: fx-show 1ms calc(var(--aim) + var(--i) * var(--gap)) forwards;
}

.playback-fx__hole::before,
.playback-fx__hole::after {
  content: '';
  position: absolute;
  left: 50%;
  top: 50%;
  width: 175%;
  height: 1px;
  translate: -50% 0;
  background: rgba(20, 10, 5, 0.7);
  rotate: 35deg;
}

.playback-fx__hole::after { width: 140%; rotate: -55deg; }

.playback-fx__number {
  --pool-token-width: 46%;
  position: absolute;
  left: 50%;
  top: 80%;
  translate: -50% -50%;
  opacity: 0;
  animation: fx-pop 250ms var(--number-at) ease-out forwards;
}

/* Placeholder FX style for spell until spell hit FX is finalized. */
.playback-fx__sigil {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 58%;
  aspect-ratio: 1;
  translate: -50% -50%;
  border-radius: 50%;
  border: 2px solid color-mix(in oklch, var(--phase-mythos, #7c5cbf) 75%, var(--usable));
  box-shadow: 0 0 18px color-mix(in oklch, var(--phase-mythos, #7c5cbf) 65%, transparent);
  opacity: 0;
  animation: fx-aim 280ms ease-out forwards, fx-fade 260ms var(--number-at) forwards;
}

/* ---------- Investigator melee: blade (slash) ---------- */
.playback-fx__shear {
  position: absolute;
  inset: 0;
  background-size: cover;
  background-position: center;
  opacity: 0;
}

.playback-fx__shear--a {
  clip-path: polygon(0 0, 100% 0, 0 100%);
  animation: fx-shear-a 560ms 45ms cubic-bezier(0.2, 0.9, 0.3, 1) both;
}

.playback-fx__shear--b {
  clip-path: polygon(100% 0, 100% 100%, 0 100%);
  animation: fx-shear-b 560ms 45ms cubic-bezier(0.2, 0.9, 0.3, 1) both;
}

.playback-fx__blade-arc {
  position: absolute;
  inset: 0;
  clip-path: polygon(100% 0, 100% 0, 100% 0, 100% 0);
  filter: drop-shadow(0 0 4px #ffd27a) drop-shadow(0 0 14px #ff9a3c);
  animation:
    fx-slash-wipe 100ms 0ms cubic-bezier(0.1, 0.9, 0.2, 1) forwards,
    fx-fade 220ms 90ms ease-out forwards;
}

.playback-fx__cut {
  opacity: 0;
  animation: fx-cutline 620ms 40ms ease-out both;
}

.playback-fx__cut line {
  stroke: #fffaf0;
  stroke-width: 2;
  vector-effect: non-scaling-stroke;
  filter: drop-shadow(0 0 3px #ffd27a) drop-shadow(0 0 8px var(--damage-token-ink));
}

/* ---------- Investigator melee: blunt (smash) ---------- */
.playback-fx__smash-flash {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 80cqw;
  aspect-ratio: 1;
  translate: -50% -50%;
  border-radius: 50%;
  opacity: 0;
  background: radial-gradient(circle, #fffdf2 0 10%, rgba(255, 217, 138, 0.8) 26%, transparent 60%);
  animation: fx-smash-flash 240ms 0ms ease-out both;
}

.playback-fx__smash-ring {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 70cqw;
  aspect-ratio: 1;
  translate: -50% -50%;
  border-radius: 50%;
  border: 2.6cqw solid #ffe6b0;
  box-shadow: 0 0 14px #ffb04a, inset 0 0 10px #ffb04a;
  opacity: 0;
  animation: fx-smash-ring 440ms 15ms cubic-bezier(0.1, 0.8, 0.3, 1) both;
}

.playback-fx__smash-ring--r2 {
  border-color: var(--gothic-brass);
  border-width: 1.4cqw;
  box-shadow: none;
  animation-delay: 95ms;
}

.playback-fx__smash-cracks {
  opacity: 0;
  animation: fx-smash-cracks 900ms 10ms ease-out both;
}

.playback-fx__smash-cracks path {
  fill: none;
  stroke-linejoin: bevel;
  stroke-linecap: round;
}

.playback-fx__crack-dark {
  stroke: #140806;
  stroke-width: 1.6;
}

.playback-fx__crack-glint {
  stroke: #ffcf8a;
  stroke-width: 0.5;
  translate: 0.5px 0.5px;
}

.playback-fx__smash-chip {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 3.6cqw;
  height: 2.6cqw;
  background: #2a1a10;
  border: 1px solid var(--gothic-brass);
  opacity: 0;
  animation: fx-smash-chip 520ms 10ms cubic-bezier(0.15, 0.8, 0.3, 1) both;
}

/* ---------- Ally / Investigator hit (damage = 판화 타격, horror = 이중 노출, both = +300ms stagger) ---------- */
.playback-fx__svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
}

.playback-fx__slash-wrap {
  position: absolute;
  inset: 0;
  clip-path: polygon(100% 0, 100% 0, 100% 0, 100% 0);
  animation:
    fx-slash-wipe 150ms 35ms cubic-bezier(0.12, 0.96, 0.24, 1) forwards,
    fx-fade 400ms 380ms ease-out forwards;
}

.playback-fx__spatter {
  opacity: 0;
  transform-origin: center;
  animation: fx-spatter 500ms 75ms cubic-bezier(0.12, 0.88, 0.24, 1) forwards;
}

.playback-fx__ghost {
  position: absolute;
  inset: 0;
  background-size: cover;
  background-position: center;
  mix-blend-mode: screen;
  filter: hue-rotate(195deg) saturate(2.2) brightness(0.95);
  opacity: 0;
}

.playback-fx__ghost--left {
  animation: fx-ghost-left 620ms calc(20ms + var(--horror-delay, 0ms)) ease-out forwards;
}

.playback-fx__ghost--right {
  animation: fx-ghost-right 620ms calc(20ms + var(--horror-delay, 0ms)) ease-out forwards;
}

.playback-fx__edge {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  opacity: 0;
}

.playback-fx__edge--damage {
  box-shadow:
    inset 0 0 0 2px color-mix(in oklch, var(--damage-token-ink) 92%, white),
    inset 0 0 18px 4px color-mix(in oklch, var(--threat) 82%, transparent);
  animation: fx-edge 560ms 0ms ease-out forwards;
}

.playback-fx__edge--horror {
  box-shadow:
    inset 0 0 0 2.5px #7498ff,
    inset 0 0 22px 5px color-mix(in oklch, var(--horror-token-ink) 88%, transparent);
  animation: fx-edge 720ms var(--horror-delay, 0ms) ease-out forwards;
}

.playback-fx__split-tok {
  position: absolute;
  left: var(--ox, 50%);
  top: var(--oy, 53%);
  translate: -50% -50%;
  z-index: 6;
  opacity: 0;
  transform-origin: center;
  animation: fx-tok-split var(--dur, 230ms) var(--delay, 185ms) cubic-bezier(0.16, 1.38, 0.32, 1) forwards;
}

.playback-fx__split-tok img {
  display: block;
  width: var(--st-w, 34cqw);
  height: auto;
  filter: drop-shadow(0 2px 4px rgba(0, 0, 0, 0.96));
}

.playback-fx__split-tok--horror img {
  width: calc(var(--st-w, 34cqw) * 1.18);
}

@keyframes fx-aim {
  from { opacity: 0; scale: 1.8; }
  to { opacity: 1; scale: 1; }
}

@keyframes fx-flash {
  0% { opacity: 0.85; }
  100% { opacity: 0; }
}

@keyframes fx-show {
  to { opacity: 1; }
}

@keyframes fx-fade {
  to { opacity: 0; }
}

@keyframes fx-pop {
  from { opacity: 0; scale: 1.6; }
  to { opacity: 1; scale: 1; }
}

@keyframes fx-shear-a {
  0% { opacity: 1; translate: 0 0; }
  16% { translate: -3.2cqw 3.2cqw; }
  55% { translate: -2cqw 2cqw; }
  88% { opacity: 1; translate: 0 0; }
  100% { opacity: 0; translate: 0 0; }
}

@keyframes fx-shear-b {
  0% { opacity: 1; translate: 0 0; }
  16% { translate: 3.2cqw -3.2cqw; }
  55% { translate: 2cqw -2cqw; }
  88% { opacity: 1; translate: 0 0; }
  100% { opacity: 0; translate: 0 0; }
}

@keyframes fx-cutline {
  0% { opacity: 0; }
  5% { opacity: 1; }
  45% { opacity: 0.85; }
  100% { opacity: 0; }
}

@keyframes fx-smash-flash {
  0% { opacity: 0; scale: 0.4; }
  15% { opacity: 1; scale: 1; }
  100% { opacity: 0; scale: 1.3; }
}

@keyframes fx-smash-ring {
  0% { opacity: 0.95; scale: 0.12; }
  100% { opacity: 0; scale: 1.6; }
}

@keyframes fx-smash-cracks {
  0% { opacity: 0; clip-path: circle(0% at 50% 50%); }
  2% { opacity: 1; }
  14% { clip-path: circle(75% at 50% 50%); }
  60% { opacity: 1; }
  100% { opacity: 0; clip-path: circle(75% at 50% 50%); }
}

@keyframes fx-smash-chip {
  0% { opacity: 1; translate: 0 0; rotate: 0deg; }
  100% { opacity: 0; translate: var(--dx) var(--dy); rotate: var(--r); }
}

@keyframes fx-slash-wipe {
  0% { clip-path: polygon(100% -10%, 110% -10%, 110% 10%, 100% 10%); }
  100% { clip-path: polygon(-20% -20%, 120% -20%, 120% 120%, -20% 120%); }
}

@keyframes fx-spatter {
  0% { opacity: 0; transform: scale(0.4) translate(0, 0); }
  18% { opacity: 0.95; transform: scale(1.06) translate(-6px, 5px); }
  100% { opacity: 0; transform: scale(1.14) translate(-9px, 7px); }
}

@keyframes fx-ghost-left {
  0% { opacity: 0; translate: 0 0; }
  20% { opacity: 0.56; translate: -7px -2px; }
  55% { opacity: 0.34; translate: -3.5px 1px; }
  100% { opacity: 0; translate: 0 0; }
}

@keyframes fx-ghost-right {
  0% { opacity: 0; translate: 0 0; }
  20% { opacity: 0.48; translate: 7px 2px; }
  55% { opacity: 0.28; translate: 3.5px -1px; }
  100% { opacity: 0; translate: 0 0; }
}

@keyframes fx-edge {
  0% { opacity: 0; }
  12% { opacity: 1; }
  58% { opacity: 0.65; }
  100% { opacity: 0; }
}

@keyframes fx-tok-split {
  0% {
    opacity: 0;
    transform: translate(0, 0) scale(0.28) rotate(0deg);
    filter: brightness(2.2) drop-shadow(0 0 6px var(--glow, #ff7058));
  }
  38% {
    opacity: 1;
    transform: translate(calc(var(--tx, 0px) * 1.16), calc(var(--ty, 0px) * 1.16)) scale(1.14) rotate(calc(var(--rot, 0deg) * 1.18));
    filter: brightness(1.35) drop-shadow(0 2px 5px rgba(0, 0, 0, 0.95));
  }
  100% {
    opacity: 1;
    transform: translate(var(--tx, 0px), var(--ty, 0px)) scale(1) rotate(var(--rot, 0deg));
    filter: brightness(1) drop-shadow(0 2px 4px rgba(0, 0, 0, 0.95));
  }
}

@media (prefers-reduced-motion: reduce) {
  .playback-fx__reticle,
  .playback-fx__flash,
  .playback-fx__hole,
  .playback-fx__sigil,
  .playback-fx__shear,
  .playback-fx__blade-arc,
  .playback-fx__cut,
  .playback-fx__smash-flash,
  .playback-fx__smash-ring,
  .playback-fx__smash-cracks,
  .playback-fx__smash-chip,
  .playback-fx__slash-wrap,
  .playback-fx__spatter,
  .playback-fx__ghost,
  .playback-fx__edge { display: none; }
  .playback-fx__number { animation: none; opacity: 1; }
  .playback-fx__split-tok {
    animation: none;
    opacity: 1;
    transform: translate(var(--tx, 0px), var(--ty, 0px)) rotate(var(--rot, 0deg));
  }
}
</style>

<style>
/* The card being shot or hit jolts: the box holding the FX layer, whichever component draws it.
 * `translate` and `scale`, not `transform`, so an exhausted card keeps its rotation. */
/* The hosts named, not a bare `:has()`: a subject-less :has makes every element a :has subject,
 * so any DOM change anywhere re-checks it up to <html> (seen as style recalcs in a trace). */
:is(.card-wrapper, .engaged-enemy-thumb, .action-announcer__art-wrap):has(> .playback-fx--gunshot) {
  animation: playback-fx-jolt 450ms 250ms linear;
}

:is(.card-wrapper, .engaged-enemy-thumb, .action-announcer__art-wrap):has(> .playback-fx--has-shear) > img {
  animation: playback-fx-cut-dim 600ms 0ms linear;
}

:is(.card-wrapper, .engaged-enemy-thumb, .action-announcer__art-wrap):has(> .playback-fx--blunt) {
  animation: playback-fx-squash 540ms 0ms cubic-bezier(0.2, 0.9, 0.3, 1);
}

:is(.portrait-hit-box, .recipient-card__art, .card-wrapper, .action-announcer__art-wrap):has(> .playback-fx--hit-damage:not(.playback-fx--hit-horror)) {
  animation: playback-fx-slash-recoil 460ms 0ms cubic-bezier(0.2, 0.9, 0.3, 1);
}

:is(.portrait-hit-box, .recipient-card__art, .card-wrapper, .action-announcer__art-wrap):has(> .playback-fx--hit-both) {
  animation:
    playback-fx-slash-recoil 300ms 0ms cubic-bezier(0.2, 0.9, 0.3, 1),
    playback-fx-shudder 520ms 330ms linear;
}

:is(.portrait-hit-box, .recipient-card__art, .card-wrapper, .action-announcer__art-wrap):has(> .playback-fx--hit-damage) > :is(img, .portrait) {
  animation: playback-fx-art-burn 560ms ease-out;
}

:is(.portrait-hit-box, .recipient-card__art, .card-wrapper, .action-announcer__art-wrap):has(> .playback-fx--hit-horror:not(.playback-fx--hit-damage)) {
  animation: playback-fx-shudder 520ms 30ms linear;
}

:is(.portrait-hit-box, .card-wrapper, .action-announcer__art-wrap):has(> .playback-fx--hit-damage:not(.playback-fx--hit-horror)) {
  box-shadow: 0 0 0 2px var(--damage-token-ink), 0 0 20px 3px color-mix(in oklch, var(--threat) 75%, transparent);
}

:is(.portrait-hit-box, .card-wrapper, .action-announcer__art-wrap):has(> .playback-fx--hit-horror:not(.playback-fx--hit-damage)) {
  box-shadow: 0 0 0 2px #7498ff, 0 0 20px 3px color-mix(in oklch, var(--horror-token-ink) 85%, transparent);
}

/* Simultaneous damage + horror: outer glow pulses crimson first, then sapphire-indigo at +300 ms. */
:is(.portrait-hit-box, .card-wrapper, .action-announcer__art-wrap):has(> .playback-fx--hit-both) {
  animation:
    playback-fx-slash-recoil 300ms 0ms cubic-bezier(0.2, 0.9, 0.3, 1),
    playback-fx-shudder 520ms 330ms linear,
    playback-fx-outer-both 960ms 0ms ease-out forwards;
}

@keyframes playback-fx-jolt {
  0%, 100% { translate: 0 0; }
  20% { translate: -3px 1px; }
  40% { translate: 3px -1px; }
  60% { translate: -2px 1px; }
  80% { translate: 2px 0; }
}

@keyframes playback-fx-cut-dim {
  0% { filter: none; }
  6%, 80% { filter: brightness(0.14); }
  92%, 100% { filter: none; }
}

@keyframes playback-fx-squash {
  0% { scale: 1 1; translate: 0 0; filter: none; }
  8% { scale: 0.88 1.07; translate: 5px 0; filter: brightness(1.6) contrast(1.2); }
  22% { scale: 1.06 0.95; translate: -3px 0; filter: brightness(1.1); }
  40% { scale: 0.98 1.02; translate: 2px 0; filter: none; }
  60% { scale: 1.01 0.99; translate: -1px 0; }
  100% { scale: 1 1; translate: 0 0; }
}

@keyframes playback-fx-slash-recoil {
  0%, 10% { translate: 0 0; }
  18% { translate: -5px 3px; }
  36% { translate: 3.5px -2px; }
  56% { translate: -2.5px 1.5px; }
  78% { translate: 1px -0.5px; }
  100% { translate: 0 0; }
}

@keyframes playback-fx-shudder {
  0%, 100% { translate: 0 0; }
  14% { translate: -2.5px 0; }
  28% { translate: 2.5px -1px; }
  42% { translate: -2px 1px; }
  56% { translate: 1.5px 0; }
  74% { translate: -1px 0; }
}

@keyframes playback-fx-outer-both {
  0%, 28% {
    box-shadow: 0 0 0 2px var(--damage-token-ink), 0 0 20px 3px color-mix(in oklch, var(--threat) 78%, transparent);
  }
  34%, 72% {
    box-shadow: 0 0 0 2px #7498ff, 0 0 22px 4px color-mix(in oklch, var(--horror-token-ink) 88%, transparent);
  }
  100% {
    box-shadow: none;
  }
}

@keyframes playback-fx-art-burn {
  0% { filter: none; }
  12% { filter: contrast(1.7) brightness(1.32) sepia(0.45) hue-rotate(-24deg); }
  44% { filter: contrast(1.18) brightness(0.86); }
  100% { filter: none; }
}

@media (prefers-reduced-motion: reduce) {
  :is(.card-wrapper, .engaged-enemy-thumb, .action-announcer__art-wrap):has(> .playback-fx--gunshot),
  :is(.card-wrapper, .engaged-enemy-thumb, .action-announcer__art-wrap):has(> .playback-fx--has-shear) > img,
  :is(.card-wrapper, .engaged-enemy-thumb, .action-announcer__art-wrap):has(> .playback-fx--blunt),
  :is(.portrait-hit-box, .recipient-card__art, .card-wrapper, .action-announcer__art-wrap):has(> .playback-fx--hit),
  :is(.portrait-hit-box, .recipient-card__art, .card-wrapper, .action-announcer__art-wrap):has(> .playback-fx--hit-damage) > :is(img, .portrait) {
    animation: none;
  }
}
</style>
