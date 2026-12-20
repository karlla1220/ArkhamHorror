<script lang="ts" setup>
import { computed } from 'vue'
import ExplosionBurst from '@/arkham/ux/components/fx/ExplosionBurst.vue'
import SplitTokens from '@/arkham/ux/components/fx/SplitTokens.vue'
import { makeSplits } from '@/arkham/ux/components/fx/splitTokens'

/* 피격 FX: one of ours (an investigator, an asset) taking damage and/or horror on its card.
 * - damage (판화 타격): 45 ms hit-stop, razor-tapered polygon slash wipe + arterial
 *   spatter + diagonal recoil, then damage tokens split irregularly near centre (max 5).
 *   From an explosion (`blast`): the fireball in the slash's and spatter's place.
 * - horror (이중 노출 잔상): translucent indigo double-exposure ghost drift + cold
 *   sapphire inner edge surge + shudder, then horror tokens split irregularly near centre.
 * - both: damage lands at 0 ms, then the full horror wave follows after --horror-delay
 *   (300 ms, PlaybackFx's root). */
const props = defineProps<{ damage: number; horror: number; ghostImage: string | null; showTokens: boolean; blast?: boolean }>()

const both = computed(() => props.damage > 0 && props.horror > 0)
const ghostStyle = computed(() => (props.ghostImage ? { backgroundImage: `url(${JSON.stringify(props.ghostImage)})` } : undefined))
const tokens = computed(() =>
  props.showTokens
    ? [...makeSplits('damage', props.damage, both.value, 0), ...makeSplits('horror', props.horror, both.value, -20)]
    : [],
)
</script>

<template>
  <!-- Horror (안 C): ghostly double-exposure drift keeping the face readable;
       delayed by --horror-delay (300 ms) when damage lands at the same time. -->
  <template v-if="horror > 0">
    <div v-if="ghostStyle" class="playback-fx__ghost playback-fx__ghost--left" :style="ghostStyle" />
    <div v-if="ghostStyle" class="playback-fx__ghost playback-fx__ghost--right" :style="ghostStyle" />
  </template>

  <!-- Inner edge shocks: crimson at 0 ms, sapphire-indigo at --horror-delay (300 ms when both). -->
  <div v-if="damage > 0" class="playback-fx__edge playback-fx__edge--damage" />
  <div v-if="horror > 0" class="playback-fx__edge playback-fx__edge--horror" />

  <!-- Damage (방향 1): razor-tapered polygon claw gouges + arterial ink spatter -->
  <!-- wider than on an enemy: a portrait is narrow, and the fire takes in more than it -->
  <ExplosionBurst v-if="blast && damage > 0" :size="260" />
  <template v-else-if="damage > 0">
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

  <SplitTokens :tokens="tokens" />
</template>

<style scoped>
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
  /* Kept light: a heavy inner wash reddened the whole card and buried the slash. */
  box-shadow:
    inset 0 0 0 1.5px color-mix(in oklch, var(--damage-token-ink) 80%, white),
    inset 0 0 12px 2px color-mix(in oklch, var(--threat) 55%, transparent);
  animation: fx-edge 560ms 0ms ease-out forwards;
}

.playback-fx__edge--horror {
  box-shadow:
    inset 0 0 0 1.5px #7498ff,
    inset 0 0 15px 3px color-mix(in oklch, var(--horror-token-ink) 62%, transparent);
  animation: fx-edge 720ms var(--horror-delay, 0ms) ease-out forwards;
}

@keyframes fx-fade {
  to { opacity: 0; }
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

@media (prefers-reduced-motion: reduce) {
  .playback-fx__slash-wrap,
  .playback-fx__spatter,
  .playback-fx__ghost,
  .playback-fx__edge { display: none; }
}
</style>


<style>
/* The card being struck moves with it: the box holding the FX layer, whichever component
 * draws it. `translate` and `scale`, not `transform`, so an exhausted card keeps its rotation.
 * The hosts named, not a bare `:has()`: a subject-less :has makes every element a :has subject,
 * so any DOM change anywhere re-checks it up to <html> (seen as style recalcs in a trace). */
:is(.portrait-hit-box, .recipient-card__art, .card-wrapper, .action-announcer__art-wrap):has(> .playback-fx--hit-damage:not(.playback-fx--hit-horror)) {
  animation:
    playback-fx-slash-recoil 460ms 0ms cubic-bezier(0.2, 0.9, 0.3, 1),
    playback-fx-outer-out 560ms 400ms ease-out forwards;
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
  animation:
    playback-fx-shudder 520ms 30ms linear,
    playback-fx-outer-out 560ms 400ms ease-out forwards;
}

:is(.portrait-hit-box, .card-wrapper, .action-announcer__art-wrap):has(> .playback-fx--hit-damage:not(.playback-fx--hit-horror)) {
  box-shadow: 0 0 0 2px var(--damage-token-ink), 0 0 20px 3px color-mix(in oklch, var(--threat) 75%, transparent);
}

:is(.portrait-hit-box, .card-wrapper, .action-announcer__art-wrap):has(> .playback-fx--hit-horror:not(.playback-fx--hit-damage)) {
  box-shadow: 0 0 0 2px #7498ff, 0 0 20px 3px color-mix(in oklch, var(--horror-token-ink) 85%, transparent);
}

:is(.portrait-hit-box, .card-wrapper, .action-announcer__art-wrap):has(> .playback-fx--hit-both) {
  animation:
    playback-fx-slash-recoil 300ms 0ms cubic-bezier(0.2, 0.9, 0.3, 1),
    playback-fx-shudder 520ms 330ms linear,
    playback-fx-outer-both 960ms 0ms ease-out forwards;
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

/* The hit's outer light (damage or horror alone) burns down rather than going out with the FX. */
@keyframes playback-fx-outer-out {
  to { box-shadow: 0 0 0 0 transparent, 0 0 0 0 transparent; }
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
  :is(.portrait-hit-box, .recipient-card__art, .card-wrapper, .action-announcer__art-wrap):has(> .playback-fx--hit),
  :is(.portrait-hit-box, .recipient-card__art, .card-wrapper, .action-announcer__art-wrap):has(> .playback-fx--hit-damage) > :is(img, .portrait) {
    animation: none;
  }
}
</style>
