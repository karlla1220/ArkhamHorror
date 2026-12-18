<script lang="ts" setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import EnemyDefeatArt from '@/arkham/ux/components/EnemyDefeatArt.vue'
import PlaybackFx from '@/arkham/ux/components/PlaybackFx.vue'
import type { AttackCutinState } from '@/arkham/composables/useAttackCutin'

/* A · 정면 대치 (Head-to-Head Face-Off) — played exclusively when an investigator's attack
 * defeats an enemy (paired via log order `defeatedByDamage`), replacing a separate defeat
 * scene so the lethal strike and 4-way restrained defeat play as one unified moment:
 * - PC: investigator art on the left lunges right (or kicks back on firearm) against the
 *   enemy's reusable `EnemyDefeatArt` on the right.
 * - Mobile (≤ 1100px): enemy `EnemyDefeatArt` on top, investigator art on bottom lunging up.
 * - Pre-shots (`N - 1`, tokens off) play in `EnemyDefeatArt`'s slot right as the attacker
 *   strikes, followed by the finalized 4-way defeat finisher (no stamp on the card). */
const props = defineProps<{
  cutin: AttackCutinState
}>()

const defeat = computed(() => props.cutin.defeat!)
const target = computed(() => props.cutin.targets[0] ?? null)
const isFirearm = computed(() => defeat.value.cause === 'firearm')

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
  position: fixed;
  inset: 0;
  z-index: 1100;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 20px 24px 28px;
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

.attack-faceoff__duel {
  position: relative;
  z-index: 2;
  width: min(920px, 94vw);
  flex: 1;
  min-height: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: clamp(20px, 5vw, 72px);
}

.attack-faceoff__attacker {
  position: relative;
  width: clamp(220px, 34vw, 380px);
  aspect-ratio: 1.28;
  display: flex;
  align-items: center;
  justify-content: center;
  animation: faceoff-atk-lunge var(--faceoff-lunge, 1400ms) cubic-bezier(0.22, 1, 0.36, 1) forwards;
}

.attack-faceoff--firearm .attack-faceoff__attacker {
  animation-name: faceoff-atk-recoil;
}

.attack-faceoff__attacker-frame {
  position: relative;
  width: 100%;
  height: 100%;
  border-radius: 10px;
  overflow: hidden;
  border: 1.5px solid color-mix(in srgb, var(--faceoff-accent) 58%, transparent);
  box-shadow:
    0 22px 48px rgba(0, 0, 0, 0.85),
    0 0 28px color-mix(in srgb, var(--faceoff-accent) 22%, transparent);
  background: var(--gothic-obsidian-bottom);
  mask-image: linear-gradient(90deg, transparent 0%, #000 10%, #000 84%, transparent 100%);
}

.attack-faceoff__attacker-art {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: 38% 24%;
}

.attack-faceoff__enemy {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  animation: faceoff-enemy-enter var(--faceoff-lunge, 1400ms) cubic-bezier(0.22, 1, 0.36, 1) forwards;
}

.attack-faceoff__enemy-art {
  --defeat-art-width: clamp(190px, 23vw, 275px);
  --defeat-art-max-height: min(56vh, 390px);
}

.attack-faceoff__title {
  position: relative;
  z-index: 4;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  margin-top: 8px;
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
    padding: 16px 14px 24px;
  }
  .attack-faceoff__duel {
    flex-direction: column-reverse;
    gap: 16px;
  }
  .attack-faceoff__enemy-art {
    --defeat-art-width: min(46vw, 210px);
    --defeat-art-max-height: min(38vh, 290px);
  }
  .attack-faceoff__attacker {
    width: min(82vw, 310px);
    aspect-ratio: 1.55;
  }
  .attack-faceoff__attacker-frame {
    mask-image: linear-gradient(180deg, transparent 0%, #000 10%, #000 88%, transparent 100%);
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
