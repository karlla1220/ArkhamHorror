<script lang="ts" setup>
import type { SplitToken } from '@/arkham/ux/components/fx/splitTokens'

defineProps<{ tokens: readonly SplitToken[] }>()
</script>

<template>
  <div
    v-for="tok in tokens"
    :key="tok.key"
    class="playback-fx__split-tok"
    :class="`playback-fx__split-tok--${tok.kind}`"
    :style="tok.style"
  >
    <img :src="tok.src" alt="" draggable="false" />
  </div>
</template>

<style scoped>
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

/* The horror token keeps the damage token's scale (tokens.css). */
.playback-fx__split-tok--horror img {
  width: calc(var(--st-w, 34cqw) * var(--horror-token-width));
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
  .playback-fx__split-tok {
    animation: none;
    opacity: 1;
    transform: translate(var(--tx, 0px), var(--ty, 0px)) rotate(var(--rot, 0deg));
  }
}
</style>
