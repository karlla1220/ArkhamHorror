<script lang="ts" setup>
/* 공격 FX · 총기, between the shooter and the one shot (the harmony mockup's .shot): at each
 * shot a muzzle flash where it leaves, a tracer along the line and sparks where it lands. Laid
 * from (x, y), `length` long, turned `angle`, in whatever units the host measures in (the
 * board: px from its container; the face-off: the mockup's % and cqw). `at`: when each shot
 * fires, in ms from mount. */
defineProps<{ x: string; y: string; length: string; angle: string; at: readonly number[] }>()
</script>

<template>
  <div class="attack-shot" :style="{ left: x, top: y, width: length, rotate: angle }" aria-hidden="true">
    <template v-for="(ms, i) in at" :key="i">
      <i class="attack-shot__tracer" :style="{ animationDelay: `${ms}ms` }" />
      <i class="attack-shot__tracer attack-shot__tracer--thin" :style="{ animationDelay: `${ms + 25}ms` }" />
      <i class="attack-shot__muzzle" :style="{ animationDelay: `${ms}ms` }" />
      <i class="attack-shot__impact" :style="{ animationDelay: `${ms + 60}ms` }" />
    </template>
  </div>
</template>

<style scoped>
.attack-shot {
  position: absolute;
  height: 0;
  transform-origin: 0 50%;
  pointer-events: none;
  z-index: 30;
}

.attack-shot > i {
  position: absolute;
  display: block;
  opacity: 0;
}

.attack-shot__tracer {
  left: 0;
  right: 0;
  top: -2px;
  height: 4px;
  border-radius: 2px;
  transform-origin: 0 50%;
  background: linear-gradient(90deg, rgba(255, 243, 208, 0), #ffe7b0 40%, #fffaf0);
  box-shadow: 0 0 8px #ffb04a, 0 0 18px #ff7a2a;
  animation: attack-shot-tracer 300ms linear both;
}

.attack-shot__tracer--thin {
  top: -10px;
  height: 2px;
  animation-name: attack-shot-tracer-thin;
}

.attack-shot__muzzle {
  left: -28px;
  top: -28px;
  width: 56px;
  height: 56px;
  border-radius: 50%;
  background: radial-gradient(circle, #fffbe8 0 12%, #ffcf6a 24%, rgba(255, 122, 42, 0.53) 42%, transparent 66%);
  animation: attack-shot-muzzle 260ms ease-out both;
}

.attack-shot__impact {
  right: -40px;
  top: -40px;
  width: 80px;
  height: 80px;
  border-radius: 50%;
  background:
    radial-gradient(circle, #fff 0 8%, #ffd28a 18%, transparent 40%),
    repeating-conic-gradient(#ffe2a8 0 4deg, transparent 4deg 24deg);
  mask-image: radial-gradient(circle, #000 30%, transparent 70%);
  animation: attack-shot-impact 420ms ease-out both;
}

@keyframes attack-shot-tracer {
  0% { opacity: 1; transform: scaleX(0); }
  28% { opacity: 1; transform: scaleX(1); }
  100% { opacity: 0; transform: scaleX(1); }
}

@keyframes attack-shot-tracer-thin {
  0% { opacity: 0.7; transform: scaleX(0); }
  30% { opacity: 0.7; transform: scaleX(1); }
  85%, 100% { opacity: 0; transform: scaleX(1); }
}

@keyframes attack-shot-muzzle {
  0% { opacity: 0; transform: scale(0.3); }
  20% { opacity: 1; transform: scale(1.2); }
  100% { opacity: 0; transform: scale(1.6); }
}

@keyframes attack-shot-impact {
  0% { opacity: 0; transform: scale(0.2) rotate(0deg); }
  18% { opacity: 1; transform: scale(1) rotate(10deg); }
  100% { opacity: 0; transform: scale(1.7) rotate(20deg); }
}

@media (prefers-reduced-motion: reduce) {
  .attack-shot { display: none; }
}
</style>
