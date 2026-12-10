<script lang="ts" setup>
// Fixed scatter so the dust does not jump between renders: [left %, top %, drift px, delay s].
const MOTES = [
  [22, 62, -18, 0.2], [31, 48, 24, 2.6], [38, 70, -30, 1.1], [44, 55, 12, 3.9],
  [52, 66, -8, 0.7], [57, 46, 28, 2.1], [63, 72, -22, 4.4], [69, 52, 16, 1.6],
  [74, 64, -26, 3.2], [27, 78, 20, 4.9], [48, 80, -14, 2.9], [66, 84, 10, 0.4],
] as const
</script>

<!-- Warm overhead lamp behind a spotlit card: a light cone that flickers and dust
     drifting up through it. Opacity/transform only, so it stays on the compositor. -->
<template>
  <div class="lamp" aria-hidden="true">
    <div class="lamp__cone"></div>
    <i
      v-for="([x, y, dx, delay], i) in MOTES"
      :key="i"
      class="lamp__mote"
      :style="{ left: `${x}%`, top: `${y}%`, '--dx': `${dx}px`, animationDelay: `${delay}s` }"
    ></i>
  </div>
</template>

<style scoped>
.lamp {
  position: absolute;
  inset: 0;
  z-index: -1;
  overflow: hidden;
  pointer-events: none;
}

.lamp__cone {
  position: absolute;
  left: 50%;
  top: -12vh;
  width: min(900px, 110vw);
  height: 120vh;
  margin-left: calc(min(900px, 110vw) / -2);
  background: radial-gradient(
    ellipse 45% 58% at 50% 52%,
    var(--lamp-core, rgba(255, 196, 110, 0.3)),
    var(--lamp-edge, rgba(255, 170, 80, 0.1)) 55%,
    transparent 75%
  );
  transform-origin: 50% 0;
  opacity: 0;
  will-change: opacity, transform;
  animation:
    lamp-on 1.2s ease-out forwards,
    lamp-flicker 3.2s 1.2s ease-in-out infinite;
}

.lamp__mote {
  position: absolute;
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: var(--lamp-mote, #ffd99a);
  opacity: 0;
  will-change: opacity, transform;
  animation: lamp-mote 6s linear infinite;
}

@keyframes lamp-on {
  0% {
    opacity: 0;
    transform: scaleY(0.6);
  }
  60% {
    opacity: 1;
  }
  100% {
    opacity: 0.9;
    transform: none;
  }
}

@keyframes lamp-flicker {
  0%,
  100% {
    opacity: 0.9;
  }
  40% {
    opacity: 0.75;
  }
  55% {
    opacity: 0.95;
  }
  70% {
    opacity: 0.8;
  }
}

@keyframes lamp-mote {
  0% {
    opacity: 0;
    transform: translate(0, 40px);
  }
  20% {
    opacity: 0.8;
  }
  100% {
    opacity: 0;
    transform: translate(var(--dx), -220px);
  }
}

@media (prefers-reduced-motion: reduce) {
  .lamp__cone {
    animation: none;
    opacity: 0.85;
  }

  .lamp__mote {
    display: none;
  }
}
</style>
