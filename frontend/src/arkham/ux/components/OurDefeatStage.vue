<script lang="ts" setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { thumbOf } from '@/arkham/cardImages'
import type { InvestigatorDefeatCause } from '@/arkham/interpreter/logPlayback'
import type { LogPart } from '@/arkham/types/GameLog'
import LogPartView from '@/arkham/ux/components/LogPart.vue'

/* Playback scenes for our own losses (재생 장면, ActionAnnouncer.vue):
 * - asset (A2 · 재로 스러짐): a compact obsidian mourning panel where the card immediately
 *   chars and sinks without replaying the preceding hit (DamageSoakModal / board hit FX
 *   already played it), keeping a bottom "쓰러짐" epitaph on the card itself so the loss
 *   reads from the card alone.
 * - investigator (I1 · 꺼지는 촛불 무대): a full-stage extinguished-candlelight scene
 *   (no box frame, matching phase/title scenes) with the landscape investigator card at
 *   centre, toned by physical (crimson pulse), mental (indigo double-exposure), or
 *   neutral (unassumed effect) defeat, preserving the portrait while stamping the bottom
 *   ribbon and monumental serif title. */
const props = defineProps<{
  subject: 'asset' | 'investigator'
  cause: InvestigatorDefeatCause
  image: string | null
  actor: string | null
  portrait: string | null
  verb: string
  sentence: string
  parts: LogPart[] | null
  logCause: string | null
}>()

const { t } = useI18n()

const causeLabel = computed(() => {
  if (props.subject !== 'investigator') return null
  if (props.cause === 'physical') return t('hud.announce.defeatCause.physical')
  if (props.cause === 'mental') return t('hud.announce.defeatCause.mental')
  return null
})

const epitaphLabel = computed(() => props.verb || t('hud.announce.verb.defeated'))
const ribbonStatus = computed(() => causeLabel.value ?? t('hud.announce.verb.defeated'))
const cardSrc = computed(() => {
  if (!props.image) return null
  return thumbOf(props.image, props.subject === 'investigator' ? 360 : 240)
})
</script>

<template>
  <div
    class="our-defeat"
    :class="`our-defeat--${subject}`"
    :data-cause="subject === 'investigator' ? cause : 'physical'"
    role="status"
    aria-live="polite"
  >
    <div class="our-defeat__dim" aria-hidden="true" />

    <!-- A2 · 조력자·자산 쓰러짐 (재로 스러짐) -->
    <div v-if="subject === 'asset'" class="our-defeat__panel">
      <div v-if="cardSrc" class="our-defeat__asset-card">
        <img :src="cardSrc" alt="" class="our-defeat__asset-art" />
        <div class="our-defeat__asset-char" aria-hidden="true" />
        <span class="our-defeat__epitaph">{{ epitaphLabel }}</span>
      </div>
      <div class="our-defeat__text">
        <div v-if="actor" class="our-defeat__who">
          <img v-if="portrait" :src="portrait" alt="" class="our-defeat__portrait" />
          <span>{{ actor }}</span>
        </div>
        <div v-if="verb" class="our-defeat__verb">{{ verb }}</div>
        <div class="our-defeat__sentence">
          <LogPartView v-for="(part, i) in parts ?? []" :key="i" :part="part" />
          <template v-if="!parts">{{ sentence }}</template>
        </div>
        <div v-if="logCause" class="our-defeat__log-cause">{{ logCause }}</div>
      </div>
    </div>

    <!-- I1 · 조사자 쓰러짐 (꺼지는 촛불 무대) -->
    <div v-else class="our-defeat__stage">
      <div v-if="causeLabel" class="our-defeat__eyebrow">{{ causeLabel }}</div>
      <div v-if="cardSrc" class="our-defeat__inv-frame">
        <div v-if="cause === 'physical'" class="our-defeat__pulse-ring" aria-hidden="true" />
        <div class="our-defeat__inv-inner">
          <img :src="cardSrc" alt="" class="our-defeat__inv-art" />
          <img v-if="cause === 'mental'" :src="cardSrc" alt="" class="our-defeat__inv-ghost" aria-hidden="true" />
          <div class="our-defeat__ribbon">
            <span v-if="actor">{{ actor }}</span>
            <span v-if="actor" class="our-defeat__ribbon-dot" aria-hidden="true">·</span>
            <span>{{ ribbonStatus }}</span>
          </div>
        </div>
      </div>
      <h2 class="our-defeat__title">{{ verb || t('hud.announce.verb.investigatorDefeated') }}</h2>
      <span class="our-defeat__rule" aria-hidden="true" />
      <div class="our-defeat__stage-sentence">
        <LogPartView v-for="(part, i) in parts ?? []" :key="i" :part="part" />
        <template v-if="!parts">{{ sentence }}</template>
      </div>
      <div v-if="logCause" class="our-defeat__log-cause">{{ logCause }}</div>
    </div>
  </div>
</template>

<style scoped>
.our-defeat {
  position: fixed;
  inset: 0;
  z-index: 1100;
  /* A board update that moves an entity runs a view transition (Game.vue), and its named board
     cards (investigators, enemies) are drawn above the whole page meanwhile, over this scene too:
     named, it is drawn in that layer as well, after them. */
  view-transition-name: playback-our-defeat;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  pointer-events: none;

  /* Default (physical / loss): restrained dried blood */
  --defeat-tone: var(--threat);
  --defeat-deep: var(--auto-fail);
  --defeat-bright: #f3b8b0;
  --defeat-glow: color-mix(in oklch, var(--threat) 44%, transparent);
  --defeat-vignette: color-mix(in oklch, var(--auto-fail) 72%, rgba(60, 0, 0, 0.55));
}

.our-defeat[data-cause='mental'] {
  --defeat-tone: var(--sanity);
  --defeat-deep: var(--horror-token-ink);
  --defeat-bright: var(--willpower-light);
  --defeat-glow: color-mix(in oklch, var(--phase-mythos) 60%, transparent);
  --defeat-vignette: color-mix(in oklch, var(--horror-token-ink) 56%, var(--phase-mythos));
}

.our-defeat[data-cause='neutral'] {
  --defeat-tone: var(--wild);
  --defeat-deep: rgba(28, 26, 24, 0.88);
  --defeat-bright: #dfd4bc;
  --defeat-glow: color-mix(in oklch, var(--gothic-brass) 30%, transparent);
  --defeat-vignette: rgba(16, 14, 12, 0.58);
}

.our-defeat__dim {
  position: absolute;
  inset: 0;
  z-index: 0;
  pointer-events: none;
}

.our-defeat :deep(.log-ref) {
  cursor: default;
}

/* =========================================================
   A2 · Asset / Ally defeat (Fade & Burn-Out)
   ========================================================= */
.our-defeat--asset .our-defeat__dim {
  background: radial-gradient(ellipse at center, rgba(16, 12, 14, 0.45), rgba(5, 7, 11, 0.68));
  animation: od-fade-in 240ms ease-out both;
}

.our-defeat__panel {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: center;
  gap: 16px;
  min-width: 340px;
  max-width: min(470px, 92vw);
  padding: 13px 20px 13px 13px;
  border-radius: 12px;
  background: linear-gradient(180deg, var(--gothic-obsidian-top), var(--gothic-obsidian-bottom));
  border: 1px solid var(--gothic-brass-subtle);
  box-shadow:
    0 16px 44px rgba(0, 0, 0, 0.8),
    inset 0 0 0 1px color-mix(in oklch, var(--defeat-tone) 32%, transparent);
  animation: od-panel-in 240ms cubic-bezier(0.2, 0.8, 0.2, 1) both;
}

.our-defeat__asset-card {
  position: relative;
  flex: none;
  border-radius: 7px;
  overflow: hidden;
  box-shadow: 0 8px 22px rgba(0, 0, 0, 0.62);
}

.our-defeat__asset-art {
  display: block;
  width: auto;
  height: 184px;
  max-width: 220px;
  object-fit: contain;
  border-radius: 7px;
  animation: od-asset-sink 620ms 80ms cubic-bezier(0.22, 0.61, 0.36, 1) both;
}

.our-defeat__asset-char {
  position: absolute;
  inset: 0;
  z-index: 2;
  background:
    radial-gradient(ellipse 75% 70% at 50% 42%, transparent 25%, rgba(8, 6, 8, 0.78) 85%, rgba(4, 4, 6, 0.94) 100%),
    linear-gradient(180deg, transparent 48%, color-mix(in srgb, var(--defeat-deep) 85%, #050507) 100%);
  opacity: 0;
  animation: od-fade-in 520ms 80ms ease-out forwards;
}

.our-defeat__epitaph {
  position: absolute;
  left: 8px;
  right: 8px;
  bottom: 10px;
  z-index: 3;
  text-align: center;
  padding: 4px 8px;
  border-top: 1px solid color-mix(in srgb, var(--defeat-bright) 48%, transparent);
  border-bottom: 1px solid color-mix(in srgb, var(--defeat-bright) 48%, transparent);
  background: rgba(8, 10, 15, 0.82);
  color: var(--defeat-bright);
  font-family: var(--gothic-serif);
  font-size: 0.78rem;
  font-weight: 800;
  letter-spacing: 0.22em;
  white-space: nowrap;
  opacity: 0;
  animation: od-rise-in 300ms 240ms ease-out forwards;
}

.our-defeat__text {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}

.our-defeat__who {
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: 700;
  font-size: 0.94rem;
  color: #f7efde;
}

.our-defeat__portrait {
  width: 30px;
  height: 30px;
  border-radius: 50%;
  object-fit: cover;
  border: 1.5px solid var(--gothic-brass-strong);
}

.our-defeat__verb {
  font-family: var(--gothic-serif);
  font-size: 1.65rem;
  font-weight: 800;
  line-height: 1.2;
  color: var(--defeat-tone);
}

.our-defeat__sentence {
  font-family: 'BonMyeongjo', 'Noto Sans', Georgia, serif;
  font-size: 0.92rem;
  line-height: 1.68;
  color: #d8ccb0;
  word-break: keep-all;
}

.our-defeat__log-cause {
  margin-top: 2px;
  font-size: 0.8rem;
  color: color-mix(in oklch, var(--usable) 80%, white);
}

/* =========================================================
   I1 · Investigator defeat (Extinguished Candlelight Stage)
   ========================================================= */
.our-defeat--investigator .our-defeat__dim {
  background: radial-gradient(
    ellipse 48% 52% at 50% 45%,
    color-mix(in srgb, var(--defeat-vignette) 55%, rgba(28, 22, 16, 0.22)) 0%,
    rgba(4, 5, 8, 0.88) 70%,
    rgba(2, 3, 5, 0.96) 100%
  );
  animation: od-fade-in 650ms ease-out both;
}

.our-defeat__stage {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 12px;
  max-width: min(500px, 92vw);
  width: 100%;
}

.our-defeat__eyebrow {
  font-family: var(--gothic-serif);
  font-size: 0.86rem;
  font-weight: 700;
  letter-spacing: 0.32em;
  color: var(--defeat-bright);
  text-shadow: 0 2px 10px rgba(0, 0, 0, 0.95);
  opacity: 0;
  animation: od-fade-in 420ms 120ms ease-out forwards;
}

.our-defeat__inv-frame {
  position: relative;
  border-radius: 9px;
  padding: 3px;
  background: linear-gradient(
    180deg,
    color-mix(in srgb, var(--defeat-tone) 68%, var(--gothic-brass)),
    rgba(16, 15, 20, 0.92)
  );
  box-shadow:
    0 22px 60px rgba(0, 0, 0, 0.9),
    0 0 40px var(--defeat-glow);
  animation: od-card-enter 640ms cubic-bezier(0.2, 0.8, 0.2, 1) both;
}

.our-defeat__pulse-ring {
  position: absolute;
  inset: -14px;
  border-radius: 14px;
  border: 1.5px solid var(--defeat-tone);
  opacity: 0;
  pointer-events: none;
  animation: od-pulse-ring 920ms 220ms ease-out forwards;
}

.our-defeat__inv-inner {
  position: relative;
  border-radius: 7px;
  overflow: hidden;
}

.our-defeat__inv-art {
  display: block;
  width: min(320px, 84vw);
  height: auto;
  animation: od-inv-drain 950ms 240ms ease-out both;
}

.our-defeat[data-cause='mental'] .our-defeat__inv-art {
  animation: od-inv-drain-mental 1020ms 200ms ease-out both;
}

.our-defeat__inv-ghost {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  opacity: 0;
  pointer-events: none;
  mix-blend-mode: screen;
  animation: od-mental-ghost 820ms 200ms ease-out forwards;
}

.our-defeat__ribbon {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  padding: 16px 12px 6px;
  background: linear-gradient(180deg, transparent 0%, rgba(5, 6, 10, 0.92) 55%);
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  font-family: var(--gothic-serif);
  font-size: 0.8rem;
  font-weight: 700;
  letter-spacing: 0.16em;
  color: var(--defeat-bright);
  text-shadow: 0 1px 6px rgba(0, 0, 0, 0.95);
  opacity: 0;
  animation: od-fade-in 380ms 540ms ease-out forwards;
}

.our-defeat__ribbon-dot {
  opacity: 0.65;
}

.our-defeat__title {
  margin: 2px 0 0;
  font-family: var(--gothic-serif);
  font-size: 2.2rem;
  font-weight: 800;
  letter-spacing: 0.1em;
  color: #efe5cf;
  text-shadow:
    0 3px 16px rgba(0, 0, 0, 0.96),
    0 0 24px var(--defeat-glow);
  opacity: 0;
  animation: od-title-in 520ms 380ms cubic-bezier(0.2, 0.8, 0.2, 1) forwards;
}

.our-defeat__rule {
  display: block;
  width: 220px;
  height: 1px;
  background: linear-gradient(90deg, transparent, var(--defeat-tone), transparent);
  transform: scaleX(0);
  opacity: 0;
  animation: od-rule-grow 540ms 480ms ease-out forwards;
}

.our-defeat__stage-sentence {
  font-family: 'BonMyeongjo', 'Noto Sans', Georgia, serif;
  font-size: 0.96rem;
  line-height: 1.7;
  color: #d6c9ae;
  text-shadow: 0 2px 10px rgba(0, 0, 0, 0.95);
  word-break: keep-all;
  opacity: 0;
  animation: od-rise-in 380ms 600ms ease-out forwards;
}

/* =========================================================
   Keyframes
   ========================================================= */
@keyframes od-fade-in {
  from { opacity: 0; }
  to { opacity: 1; }
}

@keyframes od-panel-in {
  from {
    opacity: 0;
    transform: translateY(6px) scale(0.98);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

@keyframes od-rise-in {
  from {
    opacity: 0;
    transform: translateY(6px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes od-asset-sink {
  from {
    filter: none;
    transform: translateY(0) scale(1);
  }
  to {
    filter: sepia(0.4) grayscale(0.75) brightness(0.58) contrast(1.06);
    transform: translateY(5px) scale(0.97);
  }
}

@keyframes od-card-enter {
  from {
    opacity: 0;
    transform: scale(1.05);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
}

@keyframes od-inv-drain {
  0% { filter: none; }
  24% { filter: saturate(1.22) contrast(1.14) brightness(0.95); }
  100% { filter: grayscale(0.86) brightness(0.58) contrast(1.12); }
}

@keyframes od-inv-drain-mental {
  0% {
    filter: none;
    transform: scale(1);
  }
  26% {
    filter: hue-rotate(-26deg) saturate(1.35) blur(1.2px);
    transform: scale(1.02);
  }
  52% {
    filter: hue-rotate(-18deg) saturate(0.82) blur(0.4px);
    transform: scale(0.996);
  }
  100% {
    filter: grayscale(0.72) hue-rotate(-20deg) brightness(0.58) contrast(1.14);
    transform: scale(1);
  }
}

@keyframes od-mental-ghost {
  0% {
    opacity: 0;
    transform: translate(0, 0) scale(1);
  }
  28% {
    opacity: 0.42;
    transform: translate(-6px, -2px) scale(1.03);
    filter: hue-rotate(-26deg) blur(1.4px);
  }
  62% {
    opacity: 0.22;
    transform: translate(5px, 2px) scale(1.01);
    filter: blur(0.8px);
  }
  100% {
    opacity: 0;
    transform: translate(0, 0) scale(1);
  }
}

@keyframes od-pulse-ring {
  0% {
    opacity: 0.85;
    transform: scale(0.97);
  }
  100% {
    opacity: 0;
    transform: scale(1.12);
  }
}

@keyframes od-title-in {
  from {
    opacity: 0;
    transform: scale(1.06);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
}

@keyframes od-rule-grow {
  from {
    opacity: 0;
    transform: scaleX(0);
  }
  to {
    opacity: 1;
    transform: scaleX(1);
  }
}

/* =========================================================
   Mobile / compact layout (<= 1100px)
   ========================================================= */
@media (max-width: 1100px) {
  .our-defeat__panel {
    min-width: 0;
    max-width: min(320px, 92vw);
    flex-direction: column;
    text-align: center;
    gap: 10px;
    padding: 12px 14px;
  }

  .our-defeat__asset-art {
    height: 156px;
    max-height: 32vh;
  }

  .our-defeat__who {
    justify-content: center;
    font-size: 0.86rem;
  }

  .our-defeat__portrait {
    width: 24px;
    height: 24px;
  }

  .our-defeat__verb {
    font-size: 1.3rem;
  }

  .our-defeat__sentence {
    font-size: 0.86rem;
  }

  .our-defeat__stage {
    gap: 10px;
  }

  .our-defeat__eyebrow {
    font-size: 0.78rem;
    letter-spacing: 0.24em;
  }

  .our-defeat__inv-art {
    width: min(272px, 84vw);
  }

  .our-defeat__ribbon {
    font-size: 0.74rem;
    letter-spacing: 0.12em;
  }

  .our-defeat__title {
    font-size: 1.65rem;
  }

  .our-defeat__rule {
    width: 160px;
  }

  .our-defeat__stage-sentence {
    font-size: 0.88rem;
  }
}

/* =========================================================
   Reduced motion: skip choreography, land on settled state
   ========================================================= */
@media (prefers-reduced-motion: reduce) {
  .our-defeat__dim,
  .our-defeat__panel,
  .our-defeat__asset-art,
  .our-defeat__asset-char,
  .our-defeat__epitaph,
  .our-defeat__eyebrow,
  .our-defeat__inv-frame,
  .our-defeat__inv-art,
  .our-defeat__ribbon,
  .our-defeat__title,
  .our-defeat__rule,
  .our-defeat__stage-sentence {
    animation: none;
  }

  .our-defeat__asset-art {
    filter: sepia(0.4) grayscale(0.75) brightness(0.58) contrast(1.06);
  }

  .our-defeat__inv-art {
    filter: grayscale(0.86) brightness(0.58) contrast(1.12);
  }

  .our-defeat[data-cause='mental'] .our-defeat__inv-art {
    filter: grayscale(0.72) hue-rotate(-20deg) brightness(0.58) contrast(1.14);
  }

  .our-defeat__asset-char,
  .our-defeat__epitaph,
  .our-defeat__eyebrow,
  .our-defeat__ribbon,
  .our-defeat__title,
  .our-defeat__stage-sentence {
    opacity: 1;
    transform: none;
  }

  .our-defeat__rule {
    opacity: 1;
    transform: scaleX(1);
  }

  .our-defeat__pulse-ring,
  .our-defeat__inv-ghost {
    display: none;
  }
}
</style>
