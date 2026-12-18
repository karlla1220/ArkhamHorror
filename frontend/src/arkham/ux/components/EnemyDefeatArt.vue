<script lang="ts" setup>
import { computed, useId } from 'vue'
import type { AttackFx } from '@/arkham/interpreter/logPlayback'

/* Reusable defeated-enemy card art with the 4 cause-specific restrained defeat animations
 * (no rubber stamp on the card; the surrounding panel's heading carries the label):
 *
 * - blade:   thin brass slash (top-right -> bottom-left) -> brief pause -> 2-half clip-path
 *            clean cleave sliding into dark sepia-grayscale.
 * - firearm: narrow brass muzzle glint -> charred through-bore hole + radial tear hairlines
 *            + backward perspective topple + soft rising gunsmoke wisp.
 * - spell:   thin violet-gold occult circle/hexagram drawn then cooling + umbral edge void
 *            creeping inward + subtle withering contraction + faint ascending ash motes.
 * - blunt:   central concussive pressure ring + dark impact dent + radial spider cracks +
 *            heavy 4 deg slump (also the neutral fallback when no weapon/spell source is known).
 *
 * Reusable in ActionAnnouncer (standalone/effect defeat or N-1 + finisher) and in the
 * combined lethal face-off scene (Stage 3). Place optional pre-finisher PlaybackFx inside
 * the default slot; it renders over the live card and yields cleanly when the finisher fires
 * at `delayMs`. Under `prefers-reduced-motion: reduce`, each cause settles immediately to its
 * final defeated silhouette with no motion. */
const props = withDefaults(
  defineProps<{
    /** Resolved enemy card image URL (e.g. thumbOf(image, 240) or full card art). */
    src: string
    /** Defeat cause from logPlayback's single AttackFx classifier. */
    cause: AttackFx
    /** Milliseconds from mount before the defeat finisher begins (default 160 ms breath). */
    delayMs?: number
    /** Accessible alt text (empty for decorative playback scenes). */
    alt?: string
    /** True when pre-finisher PlaybackFx strikes (N-1 > 0) are mounted in the default slot. */
    hasPreShots?: boolean
  }>(),
  {
    delayMs: 160,
    alt: '',
    hasPreShots: false,
  },
)

const uid = useId()
const bladeGradId = computed(() => `enemy-defeat-blade-${uid}`)
const smokeGradId = computed(() => `enemy-defeat-smoke-${uid}`)
const rootStyle = computed(() => ({
  '--defeat-at': `${Math.max(0, props.delayMs)}ms`,
}))
</script>

<template>
  <div
    class="enemy-defeat-art"
    :class="[
      `enemy-defeat-art--${cause}`,
      { 'enemy-defeat-art--pre': hasPreShots },
    ]"
    :style="rootStyle"
  >
    <div class="enemy-defeat-art__body">
      <!-- Blade: invisible flow sizer keeps the card's exact aspect/bounds while the two
           clipped halves slide apart cleanly on the compositor. -->
      <template v-if="cause === 'blade'">
        <img :src="src" alt="" aria-hidden="true" class="enemy-defeat-art__sizer" draggable="false" />
        <span class="enemy-defeat-art__blade-gap" aria-hidden="true" />
        <div class="enemy-defeat-art__half enemy-defeat-art__half--top">
          <img :src="src" :alt="alt" class="enemy-defeat-art__img" draggable="false" />
        </div>
        <div class="enemy-defeat-art__half enemy-defeat-art__half--bot">
          <img :src="src" alt="" aria-hidden="true" class="enemy-defeat-art__img" draggable="false" />
        </div>
        <div v-if="$slots.default" class="enemy-defeat-art__slot enemy-defeat-art__slot--clear">
          <slot />
        </div>
        <span class="enemy-defeat-art__blade-flash" aria-hidden="true" />
        <svg class="enemy-defeat-art__blade-svg" viewBox="0 0 160 226" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient :id="bladeGradId" x1="100%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stop-color="#fffef6" />
              <stop offset="55%" stop-color="#f3d999" />
              <stop offset="100%" stop-color="#ffffff" />
            </linearGradient>
          </defs>
          <path class="enemy-defeat-art__blade-seam" d="M164 51 L-4 171" />
          <path class="enemy-defeat-art__blade-line" :stroke="`url(#${bladeGradId})`" d="M174 44 L-14 178" />
        </svg>
      </template>

      <!-- Firearm: charred through-bore + radial tear + backward perspective topple + smoke -->
      <template v-else-if="cause === 'firearm'">
        <img :src="src" :alt="alt" class="enemy-defeat-art__img" draggable="false" />
        <div v-if="$slots.default" class="enemy-defeat-art__slot enemy-defeat-art__slot--reticle-clear">
          <slot />
        </div>
        <span class="enemy-defeat-art__gun-flash" aria-hidden="true" />
        <span class="enemy-defeat-art__gun-bore" aria-hidden="true" />
        <svg class="enemy-defeat-art__gun-tear" viewBox="0 0 160 226" preserveAspectRatio="none" aria-hidden="true">
          <path d="M83 99 L66 86 M83 99 L104 91 M83 99 L94 119 M83 99 L64 112 M83 99 L81 77" />
          <path class="enemy-defeat-art__gun-tear-rim" d="M84 98 L68 86 M84 98 L103 91 M84 98 L93 117" />
        </svg>
        <svg class="enemy-defeat-art__gun-smoke" viewBox="0 0 80 120" aria-hidden="true">
          <defs>
            <linearGradient :id="smokeGradId" x1="0%" y1="100%" x2="0%" y2="0%">
              <stop offset="0%" stop-color="rgba(224, 214, 196, 0.72)" />
              <stop offset="55%" stop-color="rgba(182, 174, 162, 0.34)" />
              <stop offset="100%" stop-color="rgba(140, 136, 130, 0)" />
            </linearGradient>
          </defs>
          <path :stroke="`url(#${smokeGradId})`" d="M40 116 C30 92, 54 74, 37 50 C24 31, 46 18, 42 4" />
        </svg>
      </template>

      <!-- Spell: arcane circle & hexagram draw-and-cool + umbral edge void + ash motes -->
      <template v-else-if="cause === 'spell'">
        <img :src="src" :alt="alt" class="enemy-defeat-art__img" draggable="false" />
        <div v-if="$slots.default" class="enemy-defeat-art__slot enemy-defeat-art__slot--clear">
          <slot />
        </div>
        <span class="enemy-defeat-art__spell-void" aria-hidden="true" />
        <svg class="enemy-defeat-art__spell-glyph" viewBox="0 0 120 120" aria-hidden="true">
          <circle cx="60" cy="60" r="46" />
          <circle cx="60" cy="60" r="36" stroke-width="1" />
          <polygon points="60,16 98,82 22,82" />
          <polygon points="60,104 22,38 98,38" />
        </svg>
        <span class="enemy-defeat-art__spell-ash" style="--ax: 36%; --ay: 56%; --dx: -10px; --d: 0ms" aria-hidden="true" />
        <span class="enemy-defeat-art__spell-ash" style="--ax: 64%; --ay: 52%; --dx: 12px; --d: 90ms" aria-hidden="true" />
        <span class="enemy-defeat-art__spell-ash" style="--ax: 50%; --ay: 40%; --dx: -6px; --d: 160ms" aria-hidden="true" />
        <span class="enemy-defeat-art__spell-ash" style="--ax: 44%; --ay: 68%; --dx: 8px; --d: 220ms" aria-hidden="true" />
      </template>

      <!-- Blunt (and neutral fallback): concussive dent + spider cracks + 4 deg slump -->
      <template v-else>
        <img :src="src" :alt="alt" class="enemy-defeat-art__img" draggable="false" />
        <div v-if="$slots.default" class="enemy-defeat-art__slot enemy-defeat-art__slot--clear">
          <slot />
        </div>
        <span class="enemy-defeat-art__blunt-dent" aria-hidden="true" />
        <span class="enemy-defeat-art__blunt-ring" aria-hidden="true" />
        <svg class="enemy-defeat-art__blunt-cracks" viewBox="0 0 160 226" preserveAspectRatio="none" aria-hidden="true">
          <path
            class="enemy-defeat-art__blunt-crack-rim"
            d="M80 112 L58 88 L46 66 M80 112 L108 96 L128 76 M80 112 L102 140 L114 170 M80 112 L52 130 L34 156 M80 112 L76 148"
          />
          <path
            class="enemy-defeat-art__blunt-crack-core"
            d="M80 112 L58 88 L46 66 M80 112 L108 96 L128 76 M80 112 L102 140 L114 170 M80 112 L52 130 L34 156 M80 112 L76 148"
          />
        </svg>
      </template>
    </div>
  </div>
</template>

<style scoped>
.enemy-defeat-art {
  position: relative;
  flex: none;
  border-radius: 7px;
  perspective: 520px;
}

/* Subtle jolt on the outer host when pre-finisher PlaybackFx strikes land (N-1 > 0).
   Uses `translate` so it never collides with `.enemy-defeat-art__body`'s transform. */
.enemy-defeat-art--pre {
  animation: ed-pre-jolt 360ms 240ms linear;
}

.enemy-defeat-art__body {
  position: relative;
  width: 100%;
  height: 100%;
  border-radius: inherit;
  overflow: visible;
}

.enemy-defeat-art__img,
.enemy-defeat-art__sizer {
  display: block;
  width: var(--defeat-art-width, auto);
  height: var(--defeat-art-height, auto);
  max-width: var(--defeat-art-max-width, 380px);
  max-height: var(--defeat-art-max-height, 260px);
  object-fit: contain;
  border-radius: inherit;
}

.enemy-defeat-art__sizer {
  visibility: hidden;
  pointer-events: none;
}

.enemy-defeat-art__slot {
  position: absolute;
  inset: 0;
  z-index: 5;
  border-radius: inherit;
  pointer-events: none;
}

/* Blade/spell/blunt clear pre-shot overlays at the finisher instant so the cleave gap
   or impact fracture stays crisp. */
.enemy-defeat-art__slot--clear {
  animation: ed-fade-out 140ms var(--defeat-at) ease-out forwards;
}

/* Firearm keeps pre-shot bullet holes tilting with the card, only clearing any active reticle. */
.enemy-defeat-art__slot--reticle-clear :deep(.playback-fx__reticle) {
  animation: ed-reticle-aim 250ms ease-out forwards, ed-fade-out 120ms var(--defeat-at) ease-out forwards;
}

/* =====================================================================
   1. BLADE (근접무기 — 안 2 절제 일도양단)
   ===================================================================== */
.enemy-defeat-art__blade-gap {
  position: absolute;
  inset: 2px;
  border-radius: inherit;
  z-index: 0;
  pointer-events: none;
  background: radial-gradient(ellipse at 50% 50%, rgba(2, 3, 6, 0.94), rgba(4, 6, 10, 0.16) 72%, transparent);
  opacity: 0;
  animation: ed-fade-in 340ms calc(var(--defeat-at) + 140ms) ease-out both;
}

.enemy-defeat-art__half {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  z-index: 2;
  will-change: transform, filter, opacity;
}

.enemy-defeat-art__half .enemy-defeat-art__img {
  width: 100%;
  height: 100%;
  max-width: none;
  max-height: none;
  object-fit: cover;
}

.enemy-defeat-art__half--top {
  clip-path: polygon(0 0, 100% 0, 100% 24.5%, 0 74.5%);
  transform-origin: 42% 38%;
  animation: ed-blade-top 480ms calc(var(--defeat-at) + 140ms) cubic-bezier(0.22, 1, 0.36, 1) both;
}

.enemy-defeat-art__half--bot {
  clip-path: polygon(100% 24%, 100% 100%, 0 100%, 0 74%);
  transform-origin: 58% 66%;
  animation: ed-blade-bot 520ms calc(var(--defeat-at) + 140ms) cubic-bezier(0.22, 1, 0.36, 1) both;
}

.enemy-defeat-art__half--top .enemy-defeat-art__img {
  animation: ed-tone-sepia-top 440ms calc(var(--defeat-at) + 140ms) ease-out both;
}

.enemy-defeat-art__half--bot .enemy-defeat-art__img {
  animation: ed-tone-sepia-bot 480ms calc(var(--defeat-at) + 140ms) ease-out both;
}

.enemy-defeat-art__blade-flash {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  z-index: 7;
  pointer-events: none;
  opacity: 0;
  background: linear-gradient(
    144deg,
    transparent 38%,
    color-mix(in oklch, var(--usable) 36%, transparent) 50%,
    transparent 62%
  );
  animation: ed-flash-pop 180ms calc(var(--defeat-at) + 30ms) ease-out both;
}

.enemy-defeat-art__blade-svg {
  position: absolute;
  inset: -16%;
  width: 132%;
  height: 132%;
  z-index: 8;
  pointer-events: none;
  overflow: visible;
}

.enemy-defeat-art__blade-line {
  fill: none;
  stroke-width: 3.3;
  stroke-linecap: round;
  stroke-dasharray: 260;
  stroke-dashoffset: 260;
  opacity: 0;
  filter: drop-shadow(0 0 5px color-mix(in oklch, var(--usable) 90%, transparent));
  animation:
    ed-stroke-draw 140ms var(--defeat-at) cubic-bezier(0.12, 0.9, 0.2, 1) forwards,
    ed-fade-out 240ms calc(var(--defeat-at) + 140ms) ease-out forwards;
}

.enemy-defeat-art__blade-seam {
  fill: none;
  stroke: var(--hovered);
  stroke-width: 1.6;
  stroke-linecap: round;
  opacity: 0;
  filter: drop-shadow(0 0 4px var(--usable));
  animation: ed-seam-hold 290ms calc(var(--defeat-at) + 55ms) ease-out both;
}

/* =====================================================================
   2. FIREARM (총 — 관통 탄흔 · 후방 젖혀짐 침몰 · 화약 연기)
   ===================================================================== */
.enemy-defeat-art--firearm .enemy-defeat-art__body {
  transform-origin: 50% 82%;
  will-change: transform, filter;
  animation: ed-gun-knockback 520ms var(--defeat-at) cubic-bezier(0.22, 1, 0.36, 1) both;
}

.enemy-defeat-art--firearm .enemy-defeat-art__img {
  animation: ed-tone-gun 460ms calc(var(--defeat-at) + 30ms) ease-out both;
}

.enemy-defeat-art__gun-flash {
  position: absolute;
  left: 52%;
  top: 44%;
  width: 74%;
  aspect-ratio: 1;
  translate: -50% -50%;
  border-radius: 50%;
  z-index: 7;
  pointer-events: none;
  opacity: 0;
  background: radial-gradient(
    circle,
    color-mix(in oklch, var(--hovered) 94%, white) 0%,
    color-mix(in oklch, var(--usable) 44%, transparent) 32%,
    transparent 68%
  );
  animation: ed-gun-flash 210ms var(--defeat-at) ease-out both;
}

.enemy-defeat-art__gun-bore {
  position: absolute;
  left: 52%;
  top: 44%;
  width: 25%;
  aspect-ratio: 1;
  translate: -50% -50%;
  border-radius: 50%;
  z-index: 6;
  pointer-events: none;
  opacity: 0;
  background: radial-gradient(
    circle,
    #010204 0 38%,
    #1a1008 48%,
    rgba(56, 30, 10, 0.85) 60%,
    color-mix(in oklch, var(--usable) 42%, transparent) 69%,
    transparent 80%
  );
  box-shadow: inset 0 2px 6px rgba(0, 0, 0, 0.98), 0 0 8px rgba(0, 0, 0, 0.75);
  animation: ed-gun-bore 140ms calc(var(--defeat-at) + 25ms) ease-out forwards;
}

.enemy-defeat-art__gun-tear {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  z-index: 6;
  pointer-events: none;
  opacity: 0;
  animation: ed-fade-in 180ms calc(var(--defeat-at) + 35ms) ease-out forwards;
}

.enemy-defeat-art__gun-tear path {
  fill: none;
  stroke: rgba(8, 5, 3, 0.94);
  stroke-width: 2;
  stroke-linecap: round;
}

.enemy-defeat-art__gun-tear path.enemy-defeat-art__gun-tear-rim {
  stroke: color-mix(in oklch, var(--usable) 56%, transparent);
  stroke-width: 1.1;
}

.enemy-defeat-art__gun-smoke {
  position: absolute;
  left: 52%;
  top: 42%;
  width: 48%;
  height: 54%;
  translate: -50% -90%;
  z-index: 8;
  pointer-events: none;
  opacity: 0;
  animation: ed-gun-smoke 1180ms calc(var(--defeat-at) + 90ms) ease-out both;
}

.enemy-defeat-art__gun-smoke path {
  fill: none;
  stroke-width: 8.5;
  stroke-linecap: round;
  filter: blur(2.4px);
}

/* =====================================================================
   3. SPELL (주술 — 비전 각인 · 공허 침식 · 시들어 수축)
   ===================================================================== */
.enemy-defeat-art--spell .enemy-defeat-art__body {
  transform-origin: 50% 52%;
  will-change: transform, filter;
  animation: ed-spell-wither 560ms calc(var(--defeat-at) + 80ms) cubic-bezier(0.22, 1, 0.36, 1) both;
}

.enemy-defeat-art--spell .enemy-defeat-art__img {
  animation: ed-tone-spell 560ms calc(var(--defeat-at) + 60ms) ease-out both;
}

.enemy-defeat-art__spell-void {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  z-index: 5;
  pointer-events: none;
  opacity: 0;
  background: radial-gradient(
    ellipse 64% 68% at 50% 48%,
    color-mix(in oklch, var(--mystic-dark) 16%, transparent) 22%,
    color-mix(in oklch, var(--mystic-dark) 48%, rgba(10, 6, 18, 0.85)) 68%,
    rgba(5, 3, 10, 0.96) 100%
  );
  box-shadow: inset 0 0 22px color-mix(in oklch, var(--mystic) 28%, transparent);
  animation: ed-fade-in 520ms calc(var(--defeat-at) + 50ms) ease-out both;
}

.enemy-defeat-art__spell-glyph {
  position: absolute;
  left: 50%;
  top: 48%;
  width: 76%;
  aspect-ratio: 1;
  translate: -50% -50%;
  z-index: 7;
  pointer-events: none;
}

.enemy-defeat-art__spell-glyph circle,
.enemy-defeat-art__spell-glyph polygon {
  fill: none;
  stroke: color-mix(in oklch, var(--mystic) 78%, white);
  stroke-width: 1.5;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-dasharray: 340;
  stroke-dashoffset: 340;
  opacity: 0;
  filter: drop-shadow(0 0 5px color-mix(in oklch, var(--mystic) 85%, transparent));
  animation:
    ed-glyph-draw 360ms var(--defeat-at) cubic-bezier(0.2, 0.9, 0.3, 1) forwards,
    ed-glyph-cool 520ms calc(var(--defeat-at) + 320ms) ease-out forwards;
}

.enemy-defeat-art__spell-ash {
  position: absolute;
  left: var(--ax);
  top: var(--ay);
  width: 3.5px;
  height: 3.5px;
  border-radius: 50%;
  background: color-mix(in oklch, var(--mystic) 75%, white);
  box-shadow: 0 0 5px color-mix(in oklch, var(--mystic) 85%, transparent);
  z-index: 8;
  pointer-events: none;
  opacity: 0;
  animation: ed-ash-float 820ms calc(var(--defeat-at) + 140ms + var(--d, 0ms)) ease-out both;
}

/* =====================================================================
   4. BLUNT (타격 / 중립 폴백 — 중앙 함몰 충격 · 방사형 균열 · 4° 침강)
   ===================================================================== */
.enemy-defeat-art--blunt .enemy-defeat-art__body {
  transform-origin: 50% 84%;
  will-change: transform, filter;
  animation: ed-blunt-slump 500ms var(--defeat-at) cubic-bezier(0.2, 0.9, 0.3, 1) both;
}

.enemy-defeat-art--blunt .enemy-defeat-art__img {
  animation: ed-tone-blunt 440ms calc(var(--defeat-at) + 40ms) ease-out both;
}

.enemy-defeat-art__blunt-dent {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 64%;
  aspect-ratio: 1;
  translate: -50% -50%;
  border-radius: 50%;
  z-index: 5;
  pointer-events: none;
  opacity: 0;
  background: radial-gradient(circle, rgba(4, 3, 2, 0.68) 0%, rgba(16, 11, 6, 0.32) 48%, transparent 74%);
  animation: ed-fade-in 260ms calc(var(--defeat-at) + 30ms) ease-out both;
}

.enemy-defeat-art__blunt-ring {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 52%;
  aspect-ratio: 1;
  translate: -50% -50%;
  border-radius: 50%;
  z-index: 6;
  pointer-events: none;
  opacity: 0;
  border: 1.5px solid color-mix(in oklch, var(--usable) 65%, transparent);
  box-shadow: 0 0 12px color-mix(in oklch, var(--usable) 30%, transparent);
  animation: ed-blunt-ring 360ms var(--defeat-at) cubic-bezier(0.16, 1, 0.3, 1) both;
}

.enemy-defeat-art__blunt-cracks {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  z-index: 7;
  pointer-events: none;
  border-radius: inherit;
  overflow: hidden;
}

.enemy-defeat-art__blunt-crack-rim {
  fill: none;
  stroke: color-mix(in oklch, var(--usable) 84%, transparent);
  stroke-width: 2.8;
  stroke-linecap: round;
  stroke-dasharray: 180;
  stroke-dashoffset: 180;
  opacity: 0;
  animation:
    ed-crack-draw 190ms calc(var(--defeat-at) + 20ms) ease-out forwards,
    ed-crack-settle 380ms calc(var(--defeat-at) + 180ms) ease-out forwards;
}

.enemy-defeat-art__blunt-crack-core {
  fill: none;
  stroke: #050403;
  stroke-width: 2.1;
  stroke-linecap: round;
  stroke-dasharray: 180;
  stroke-dashoffset: 180;
  opacity: 0;
  animation: ed-crack-core 190ms calc(var(--defeat-at) + 30ms) ease-out forwards;
}

/* =====================================================================
   KEYFRAMES (compositor-friendly transform / opacity / filter)
   ===================================================================== */
@keyframes ed-pre-jolt {
  0%, 100% { translate: 0 0; }
  20% { translate: -3px 1px; }
  40% { translate: 3px -1px; }
  60% { translate: -2px 1px; }
  80% { translate: 2px 0; }
}

@keyframes ed-reticle-aim {
  from { opacity: 0; scale: 1.8; }
  to { opacity: 1; scale: 1; }
}

@keyframes ed-fade-in { from { opacity: 0; } to { opacity: 1; } }
@keyframes ed-fade-out { from { opacity: 1; } to { opacity: 0; } }
@keyframes ed-stroke-draw { 0% { stroke-dashoffset: 260; opacity: 1; } 100% { stroke-dashoffset: 0; opacity: 1; } }
@keyframes ed-seam-hold { 0% { opacity: 0; } 20% { opacity: 0.95; } 64% { opacity: 0.85; } 100% { opacity: 0; } }
@keyframes ed-flash-pop { 0% { opacity: 0; } 25% { opacity: 0.9; } 100% { opacity: 0; } }

@keyframes ed-blade-top {
  0% { transform: translate(0, 0) rotate(0deg); }
  100% {
    transform: translate(-5px, -3px) rotate(-1.7deg) scale(0.975);
    filter: drop-shadow(-2px 5px 10px rgba(0, 0, 0, 0.82));
  }
}

@keyframes ed-blade-bot {
  0% { transform: translate(0, 0) rotate(0deg); }
  100% {
    transform: translate(8px, 11px) rotate(3.6deg) scale(0.955);
    filter: drop-shadow(4px 9px 14px rgba(0, 0, 0, 0.92));
  }
}

@keyframes ed-tone-sepia-top {
  0% { filter: none; }
  100% { filter: grayscale(0.8) sepia(0.18) brightness(0.74) contrast(1.06); }
}

@keyframes ed-tone-sepia-bot {
  0% { filter: none; opacity: 1; }
  100% { filter: grayscale(0.92) sepia(0.16) brightness(0.54) contrast(1.1); opacity: 0.86; }
}

@keyframes ed-gun-knockback {
  0% {
    transform: rotateX(0deg) rotate(0deg) translateY(0) scale(1);
    filter: drop-shadow(0 6px 14px rgba(0, 0, 0, 0.55));
  }
  18% { transform: rotateX(22deg) rotate(-3.6deg) translateY(-2px) scale(0.94); }
  100% {
    transform: rotateX(16deg) rotate(-2.8deg) translateY(8px) scale(0.925);
    filter: drop-shadow(0 18px 20px rgba(0, 0, 0, 0.92));
  }
}

@keyframes ed-tone-gun {
  0% { filter: none; }
  20% { filter: brightness(1.18) contrast(1.1); }
  100% { filter: grayscale(0.84) sepia(0.2) brightness(0.64) contrast(1.1); }
}

@keyframes ed-gun-flash {
  0% { opacity: 0; scale: 0.45; }
  22% { opacity: 0.95; scale: 1; }
  100% { opacity: 0; scale: 1.25; }
}

@keyframes ed-gun-bore {
  0% { opacity: 0; scale: 1.5; }
  100% { opacity: 1; scale: 1; }
}

@keyframes ed-gun-smoke {
  0% { opacity: 0; transform: translateY(10px) scaleY(0.45); }
  22% { opacity: 0.72; }
  72% { opacity: 0.45; }
  100% { opacity: 0.16; transform: translateY(-20px) scaleY(1.12); }
}

@keyframes ed-spell-wither {
  0% {
    transform: scale(1) skewY(0deg);
    filter: drop-shadow(0 6px 14px rgba(0, 0, 0, 0.55));
  }
  35% { transform: scale(0.97) skewY(-1.6deg); }
  100% {
    transform: scale(0.935) translateY(4px) skewY(-0.6deg);
    filter: drop-shadow(0 12px 20px rgba(8, 4, 16, 0.92));
  }
}

@keyframes ed-tone-spell {
  0% { filter: none; }
  30% { filter: grayscale(0.45) contrast(1.22) brightness(0.86) hue-rotate(-14deg); }
  100% { filter: grayscale(0.88) brightness(0.54) contrast(1.16); opacity: 0.9; }
}

@keyframes ed-glyph-draw {
  0% { stroke-dashoffset: 340; opacity: 0.98; }
  100% { stroke-dashoffset: 0; opacity: 0.98; }
}

@keyframes ed-glyph-cool {
  0% { opacity: 0.98; stroke: color-mix(in oklch, var(--mystic) 78%, white); }
  100% { opacity: 0.68; stroke: color-mix(in oklch, var(--mystic) 85%, var(--usable)); }
}

@keyframes ed-ash-float {
  0% { opacity: 0; transform: translate(0, 6px) scale(0.8); }
  25% { opacity: 0.8; }
  100% { opacity: 0; transform: translate(var(--dx), -34px) scale(0.2); }
}

@keyframes ed-blunt-slump {
  0% {
    transform: translate(0, 0) rotate(0deg) scale(1);
    filter: drop-shadow(0 6px 14px rgba(0, 0, 0, 0.55));
  }
  16% { transform: translate(-2px, 5px) rotate(1.4deg) scale(0.915); }
  34% { transform: translate(2px, 2px) rotate(2.6deg) scale(0.96); }
  100% {
    transform: translate(2px, 8px) rotate(4deg) scale(0.945);
    filter: drop-shadow(0 14px 18px rgba(0, 0, 0, 0.92));
  }
}

@keyframes ed-tone-blunt {
  0% { filter: none; }
  100% { filter: grayscale(0.84) sepia(0.22) brightness(0.65) contrast(1.12); }
}

@keyframes ed-blunt-ring {
  0% { opacity: 0.82; scale: 0.4; }
  100% { opacity: 0; scale: 1.65; }
}

@keyframes ed-crack-draw {
  0% { stroke-dashoffset: 180; opacity: 0.96; }
  100% { stroke-dashoffset: 0; opacity: 0.96; }
}

@keyframes ed-crack-settle {
  0% { opacity: 0.96; }
  100% { opacity: 0.72; }
}

@keyframes ed-crack-core {
  0% { stroke-dashoffset: 180; opacity: 0; }
  20% { opacity: 0.92; }
  100% { stroke-dashoffset: 0; opacity: 0.92; }
}

/* Reduced motion: settle immediately into each cause's defeated silhouette with no flashes. */
@media (prefers-reduced-motion: reduce) {
  .enemy-defeat-art--pre,
  .enemy-defeat-art__body,
  .enemy-defeat-art__half,
  .enemy-defeat-art__img,
  .enemy-defeat-art__slot--clear,
  .enemy-defeat-art__blade-gap,
  .enemy-defeat-art__gun-bore,
  .enemy-defeat-art__gun-tear,
  .enemy-defeat-art__spell-void,
  .enemy-defeat-art__spell-glyph circle,
  .enemy-defeat-art__spell-glyph polygon,
  .enemy-defeat-art__blunt-dent,
  .enemy-defeat-art__blunt-crack-rim,
  .enemy-defeat-art__blunt-crack-core {
    animation: none !important;
  }

  .enemy-defeat-art__blade-flash,
  .enemy-defeat-art__blade-svg,
  .enemy-defeat-art__gun-flash,
  .enemy-defeat-art__gun-smoke,
  .enemy-defeat-art__spell-ash,
  .enemy-defeat-art__blunt-ring,
  .enemy-defeat-art__slot--clear {
    display: none;
  }

  .enemy-defeat-art__blade-gap,
  .enemy-defeat-art__gun-bore,
  .enemy-defeat-art__gun-tear,
  .enemy-defeat-art__spell-void,
  .enemy-defeat-art__blunt-dent {
    opacity: 1;
  }

  .enemy-defeat-art__half--top {
    transform: translate(-5px, -3px) rotate(-1.7deg) scale(0.975);
  }
  .enemy-defeat-art__half--bot {
    transform: translate(8px, 11px) rotate(3.6deg) scale(0.955);
  }
  .enemy-defeat-art__half--top .enemy-defeat-art__img {
    filter: grayscale(0.8) sepia(0.18) brightness(0.74) contrast(1.06);
  }
  .enemy-defeat-art__half--bot .enemy-defeat-art__img {
    filter: grayscale(0.92) sepia(0.16) brightness(0.54) contrast(1.1);
    opacity: 0.86;
  }

  .enemy-defeat-art--firearm .enemy-defeat-art__body {
    transform: rotateX(16deg) rotate(-2.8deg) translateY(8px) scale(0.925);
  }
  .enemy-defeat-art--firearm .enemy-defeat-art__img {
    filter: grayscale(0.84) sepia(0.2) brightness(0.64) contrast(1.1);
  }

  .enemy-defeat-art--spell .enemy-defeat-art__body {
    transform: scale(0.935) translateY(4px) skewY(-0.6deg);
  }
  .enemy-defeat-art--spell .enemy-defeat-art__img {
    filter: grayscale(0.88) brightness(0.54) contrast(1.16);
    opacity: 0.9;
  }
  .enemy-defeat-art__spell-glyph circle,
  .enemy-defeat-art__spell-glyph polygon {
    stroke-dashoffset: 0;
    opacity: 0.68;
  }

  .enemy-defeat-art--blunt .enemy-defeat-art__body {
    transform: translate(2px, 8px) rotate(4deg) scale(0.945);
  }
  .enemy-defeat-art--blunt .enemy-defeat-art__img {
    filter: grayscale(0.84) sepia(0.22) brightness(0.65) contrast(1.12);
  }
  .enemy-defeat-art__blunt-crack-rim {
    stroke-dashoffset: 0;
    opacity: 0.72;
  }
  .enemy-defeat-art__blunt-crack-core {
    stroke-dashoffset: 0;
    opacity: 0.92;
  }
}
</style>
