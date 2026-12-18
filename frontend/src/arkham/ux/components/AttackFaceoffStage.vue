<script lang="ts" setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import EnemyDefeatArt from '@/arkham/ux/components/EnemyDefeatArt.vue'
import PlaybackFx from '@/arkham/ux/components/PlaybackFx.vue'
import AttackShotFx from '@/arkham/ux/components/fx/AttackShotFx.vue'
import { GUN_AIM_MS, strikeGapMs } from '@/arkham/ux/components/fx/fxTiming'
import type { AttackCutinState } from '@/arkham/composables/useAttackCutin'
import { artCrop } from '@/arkham/cardImages'

/* A · 정면 대치 (Head-to-Head Face-Off) — played exclusively when an investigator's attack
 * defeats an enemy (paired via log order `defeatedByDamage`), replacing a separate defeat
 * scene so the lethal strike and 4-way restrained defeat play as one unified moment. Laid out
 * as the harmony mockup's A: the two illustrations full-bleed, facing each other, their far
 * edges fading into the dark.
 * - PC: the investigator's portrait on the left lunges right (or kicks back on firearm)
 *   against the enemy's illustration (its card cropped to the art, in EnemyDefeatArt) right.
 * - Mobile (≤ 1100px): the enemy on top, the investigator below lunging up.
 * - Pre-shots (`N - 1`, tokens off) play in `EnemyDefeatArt`'s slot right as the attacker
 *   strikes, followed by the finalized 4-way defeat finisher (no stamp on the card). */
const props = defineProps<{
  cutin: AttackCutinState
}>()

const defeat = computed(() => props.cutin.defeat!)
const target = computed(() => props.cutin.targets[0] ?? null)
const isFirearm = computed(() => defeat.value.cause === 'firearm')
// A gun's shots, a tracer each: the N-1 before the finisher as their holes land, then the last as
// the finisher fires (FinisherFirearmFx's flash at --defeat-at).
const shotTimes = computed(() => {
  const { preShots, strikeAtMs, finisherAtMs } = defeat.value
  const gap = strikeGapMs('firearm', preShots)
  return [...Array.from({ length: preShots }, (_, i) => strikeAtMs + GUN_AIM_MS + i * gap), finisherAtMs]
})
// The enemy's card shows its illustration alone, where an enemy's art sits on the card.
const enemyArtPosition = artCrop('enemy')

const subtitle = computed(() => {
  const tgt = target.value?.name
  if (!tgt) return props.cutin.weaponName ?? ''
  return props.cutin.weaponName ? `→ ${tgt} · ${props.cutin.weaponName}` : `→ ${tgt}`
})

// The lunge keeps its length whatever the strikes after it: its contact (34%) is fxTiming's
// faceoff strikeAtMs.
const FACEOFF_LUNGE_MS = 1400
const preShotsReady = ref(false)
let preShotTimer: ReturnType<typeof setTimeout> | null = null

onMounted(() => {
  if (defeat.value.preShots <= 0) return
  const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  if (reduced) return
  preShotTimer = setTimeout(() => {
    preShotsReady.value = true
  }, defeat.value.strikeAtMs)
})

onBeforeUnmount(() => {
  if (preShotTimer !== null) clearTimeout(preShotTimer)
})
</script>

<template>
  <div
    class="attack-faceoff"
    :class="{
      'attack-faceoff--firearm': isFirearm,
      'attack-faceoff--spell': defeat.cause === 'spell',
    }"
    :style="{
      '--faceoff-lunge': `${FACEOFF_LUNGE_MS}ms`,
      '--faceoff-finisher': `${defeat.finisherAtMs}ms`,
    }"
    role="status"
    aria-live="polite"
  >
    <div class="attack-faceoff__dim" aria-hidden="true" />
    <div class="attack-faceoff__flash" aria-hidden="true" />

    <div class="attack-faceoff__duel">
      <!-- Investigator side (PC left, mobile bottom) -->
      <div class="attack-faceoff__attacker">
        <div class="attack-faceoff__attacker-frame">
          <img
            v-if="cutin.attackerFaceoffImage || cutin.attackerImage"
            :src="cutin.attackerFaceoffImage || cutin.attackerImage || ''"
            alt=""
            class="attack-faceoff__attacker-art"
            draggable="false"
          />
        </div>
      </div>

      <!-- Enemy side (PC right, mobile top): reuses 4-way restrained EnemyDefeatArt -->
      <div class="attack-faceoff__enemy">
        <EnemyDefeatArt
          v-if="target?.image"
          :key="cutin.seq"
          class="attack-faceoff__enemy-art"
          :src="target.image"
          :cause="defeat.cause"
          :delay-ms="defeat.finisherAtMs"
          :has-pre-shots="defeat.preShots > 0"
        >
          <PlaybackFx
            v-if="preShotsReady && defeat.preShots > 0"
            :key="`${cutin.seq}-pre`"
            :kind="defeat.cause"
            :amount="cutin.damage"
            :shots="defeat.preShots"
            :show-tokens="false"
          />
        </EnemyDefeatArt>
      </div>
    </div>

    <AttackShotFx
      v-if="isFirearm"
      x="var(--shot-x)"
      y="var(--shot-y)"
      length="var(--shot-length)"
      angle="var(--shot-angle)"
      :at="shotTimes"
    />

    <!-- Bottom title: legible at a glance without a panel header -->
    <div class="attack-faceoff__title">
      <span class="attack-faceoff__kicker">{{ cutin.verb }}</span>
      <span class="attack-faceoff__name">{{ cutin.attackerName }}</span>
      <span v-if="subtitle" class="attack-faceoff__sub">{{ subtitle }}</span>
      <span class="attack-faceoff__rule" aria-hidden="true" />
    </div>
  </div>
</template>

<style scoped>
.attack-faceoff {
  --faceoff-accent: var(--usable);
  --dx: 1;
  --dy: 0;
  /* The gun's line: from the investigator's side across to the enemy's (the mockup's .shot). */
  --shot-x: 36%;
  --shot-y: 46%;
  --shot-length: 34vw;
  --shot-angle: -6deg;
  position: fixed;
  inset: 0;
  z-index: 1100;
  pointer-events: none;
  word-break: keep-all;
}

.attack-faceoff--spell {
  --faceoff-accent: color-mix(in oklch, var(--mystic) 65%, var(--usable));
}

.attack-faceoff__dim {
  position: absolute;
  inset: 0;
  background: radial-gradient(
    ellipse 72% 62% at 50% 46%,
    color-mix(in srgb, var(--faceoff-accent) 12%, rgba(16, 14, 18, 0.84)) 0%,
    rgba(6, 8, 14, 0.94) 68%,
    rgba(3, 5, 10, 0.97) 100%
  );
  animation: faceoff-dim-in 240ms ease-out forwards;
}

.attack-faceoff__flash {
  position: absolute;
  inset: 0;
  background: radial-gradient(
    circle at 56% 46%,
    color-mix(in srgb, var(--faceoff-accent) 52%, white) 0%,
    color-mix(in srgb, var(--faceoff-accent) 22%, transparent) 26%,
    transparent 56%
  );
  mix-blend-mode: screen;
  opacity: 0;
  animation: faceoff-flash 360ms ease-out var(--faceoff-finisher, 560ms) forwards;
}

/* The harmony mockup's A: the two illustrations full-bleed, facing each other, their far
   edges fading into the dark (PC: the investigator left, the enemy right). */
.attack-faceoff__duel {
  position: absolute;
  inset: 0;
  z-index: 2;
}

.attack-faceoff__attacker {
  position: absolute;
  left: 4%;
  top: 6%;
  width: 44%;
  height: 84%;
  mask-image:
    linear-gradient(90deg, transparent, #000 14%, #000 70%, transparent),
    linear-gradient(transparent, #000 10%, #000 80%, transparent);
  mask-composite: intersect;
  animation: faceoff-atk-lunge var(--faceoff-lunge, 1400ms) cubic-bezier(0.22, 1, 0.36, 1) forwards;
}

.attack-faceoff--firearm .attack-faceoff__attacker {
  animation-name: faceoff-atk-recoil;
}

.attack-faceoff__attacker-frame {
  width: 100%;
  height: 100%;
}

.attack-faceoff__attacker-art {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: 40% 25%;
}

.attack-faceoff__enemy {
  position: absolute;
  right: 2%;
  top: 2%;
  width: 52%;
  height: 88%;
  mask-image:
    linear-gradient(270deg, transparent, #000 12%, #000 72%, transparent),
    linear-gradient(transparent, #000 10%, #000 80%, transparent);
  mask-composite: intersect;
  animation: faceoff-enemy-enter var(--faceoff-lunge, 1400ms) cubic-bezier(0.22, 1, 0.36, 1) forwards;
}

.attack-faceoff__enemy-art {
  --defeat-art-width: 100%;
  --defeat-art-height: 100%;
  --defeat-art-max-width: none;
  --defeat-art-max-height: none;
  --defeat-art-fit: cover;
  --defeat-art-position: v-bind(enemyArtPosition);
  /* An enemy's art fills the foot of its card, about half its height: past the text box. */
  --defeat-art-zoom: 2.1;
  width: 100%;
  height: 100%;
}

/* Where the browser can (object-view-box: Chromium) the card is cut to its art window itself,
   so the art covers the side whatever its shape (a phone's wide band, a fold's near square). */
@supports (object-view-box: inset(0)) {
  .attack-faceoff__enemy-art {
    --defeat-art-zoom: 1;
    --defeat-art-view-box: inset(64% 3% 3% 3%);
    --defeat-art-position: 50% 35%;
  }
}

.attack-faceoff__title {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 7%;
  z-index: 4;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  margin: 0 auto;
  max-width: min(640px, 92vw);
  animation: faceoff-title-in 360ms 120ms ease-out both;
}

.attack-faceoff__kicker {
  font-size: 0.76rem;
  font-weight: 800;
  letter-spacing: 0.28em;
  color: var(--faceoff-accent);
  text-shadow: 0 2px 8px rgba(0, 0, 0, 0.95);
  margin-bottom: 3px;
}

.attack-faceoff__name {
  font-family: var(--gothic-serif);
  font-size: clamp(1.4rem, 3.2vw, 2rem);
  font-weight: 800;
  line-height: 1.15;
  letter-spacing: 0.04em;
  color: var(--gothic-gold-bright);
  text-shadow: 0 3px 14px rgba(0, 0, 0, 0.95);
}

.attack-faceoff__sub {
  margin-top: 4px;
  font-size: clamp(0.84rem, 1.6vw, 0.98rem);
  color: #e8dcc4;
  text-shadow: 0 2px 8px rgba(0, 0, 0, 0.95);
}

.attack-faceoff__rule {
  display: block;
  width: clamp(140px, 34vw, 320px);
  height: 1px;
  margin-top: 10px;
  background: linear-gradient(90deg, transparent, var(--gothic-brass), transparent);
}

@keyframes faceoff-dim-in {
  from { opacity: 0; }
  to { opacity: 1; }
}

@keyframes faceoff-flash {
  0% { opacity: 0; }
  18% { opacity: 0.65; }
  100% { opacity: 0; }
}

@keyframes faceoff-atk-lunge {
  0% {
    opacity: 0;
    translate: calc(var(--dx) * -42px) calc(var(--dy) * -42px);
    scale: 0.98;
  }
  15% {
    opacity: 1;
    translate: 0 0;
    scale: 1;
  }
  26% {
    translate: calc(var(--dx) * -14px) calc(var(--dy) * -14px);
    scale: 1.02;
  }
  34% {
    translate: calc(var(--dx) * 32px) calc(var(--dy) * 32px);
    scale: 1.08;
  }
  52%, 100% {
    opacity: 1;
    translate: calc(var(--dx) * 16px) calc(var(--dy) * 16px);
    scale: 1.05;
  }
}

@keyframes faceoff-atk-recoil {
  0% {
    opacity: 0;
    translate: calc(var(--dx) * -36px) calc(var(--dy) * -36px);
    scale: 0.98;
  }
  15% {
    opacity: 1;
    translate: 0 0;
    scale: 1;
  }
  26% {
    scale: 1.02;
  }
  32% {
    translate: calc(var(--dx) * -12px) calc(var(--dy) * -12px);
    scale: 1.04;
  }
  48%, 100% {
    opacity: 1;
    translate: 0 0;
    scale: 1.03;
  }
}

@keyframes faceoff-enemy-enter {
  0% {
    opacity: 0;
    translate: calc(var(--dx) * 36px) calc(var(--dy) * 36px);
  }
  15%, 100% {
    opacity: 1;
    translate: 0 0;
  }
}

@keyframes faceoff-title-in {
  from {
    opacity: 0;
    translate: 0 10px;
  }
  to {
    opacity: 1;
    translate: 0 0;
  }
}

@media (max-width: 1100px) {
  .attack-faceoff {
    --dx: 0;
    --dy: -1;
    --shot-x: 50%;
    --shot-y: 68%;
    --shot-length: 38vh;
    --shot-angle: -90deg;
  }
  .attack-faceoff__enemy {
    left: 0;
    right: auto;
    top: 2%;
    width: 100%;
    height: 50%;
    mask-image: linear-gradient(transparent, #000 12%, #000 70%, transparent);
  }
  .attack-faceoff__attacker {
    left: 0;
    top: 42%;
    width: 100%;
    height: 46%;
    mask-image: linear-gradient(transparent, #000 14%, #000 80%, transparent);
  }
  .attack-faceoff__flash {
    background: radial-gradient(
      circle at 50% 34%,
      color-mix(in srgb, var(--faceoff-accent) 48%, white) 0%,
      color-mix(in srgb, var(--faceoff-accent) 20%, transparent) 24%,
      transparent 54%
    );
  }
}

@media (prefers-reduced-motion: reduce) {
  .attack-faceoff__dim,
  .attack-faceoff__attacker,
  .attack-faceoff__enemy,
  .attack-faceoff__title {
    animation: none;
    opacity: 1;
    translate: 0 0;
    scale: 1;
  }
  .attack-faceoff__flash {
    display: none;
  }
}
</style>
