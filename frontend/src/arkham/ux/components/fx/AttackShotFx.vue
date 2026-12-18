<script lang="ts" setup>
import { computed } from 'vue'
import { type GunShot, GUN_TRAVEL_MS, scraps } from '@/arkham/ux/components/fx/gunShots'

/* 공격 FX · 총기, between the shooter and the one shot (the chosen A, 관통): at each shot a muzzle
 * flash where it leaves, a tracer along its line to its hole (gunShots), and out the hole's back a
 * spark and torn scraps thrown on along the shot, past the card's edge. Laid from (x, y) in px of
 * whatever box the host draws it in (the board's .location-cards-container, the face-off's duel),
 * one line per shot: each ends where its hole opens. `seed`: the attack's row, so every seat
 * throws the same scraps. Nothing shows before its shot: each part waits at opacity 0. */
const props = defineProps<{ x: number; y: number; seed: number; shots: readonly GunShot[] }>()

const COLORS = ['#e8dcc4', '#2a1a10', '#c9a46a', '#5a2a1a']

const drawn = computed(() =>
  props.shots.map((s, i) => {
    const end = [props.x + Math.cos(s.angle) * s.length, props.y + Math.sin(s.angle) * s.length]
    const muzzle = Math.max(24, s.length * 0.12)
    return {
      line: { left: `${props.x}px`, top: `${props.y}px`, width: `${s.length}px`, rotate: `${s.angle}rad` },
      at: s.at,
      muzzle: { width: `${muzzle}px`, height: `${muzzle}px`, animationDelay: `${s.at}ms` },
      exit: { left: `${end[0]}px`, top: `${end[1]}px` },
      spark: { width: `${s.spark}px`, height: `${s.spark}px`, animationDelay: `${s.at + GUN_TRAVEL_MS}ms` },
      scraps: scraps(props.seed, i, s.angle, s.reach, s.bits).map((b) => ({
        width: `${b.w}px`,
        height: `${b.h}px`,
        background: COLORS[b.color],
        '--to': `${b.dx}px ${b.dy}px`,
        '--rot': `${b.rot}deg`,
        animationDuration: `${b.ms}ms`,
        animationDelay: `${s.at + GUN_TRAVEL_MS}ms`,
      })),
    }
  }),
)
</script>

<template>
  <div class="attack-shot" aria-hidden="true">
    <template v-for="(s, i) in drawn" :key="i">
      <div class="attack-shot__line" :style="s.line">
        <i class="attack-shot__tracer" :style="{ animationDelay: `${s.at}ms` }" />
        <i class="attack-shot__muzzle" :style="s.muzzle" />
      </div>
      <div class="attack-shot__exit" :style="s.exit">
        <i class="attack-shot__spark" :style="s.spark" />
        <i v-for="(b, k) in s.scraps" :key="k" class="attack-shot__scrap" :style="b" />
      </div>
    </template>
  </div>
</template>

<style scoped>
.attack-shot {
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: 30;
}

.attack-shot__line,
.attack-shot__exit {
  position: absolute;
  height: 0;
}

.attack-shot__line {
  transform-origin: 0 50%;
}

.attack-shot i {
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
  animation: attack-shot-tracer 260ms linear forwards;
}

.attack-shot__muzzle {
  translate: -50% -50%;
  border-radius: 50%;
  background: radial-gradient(circle, #fffbe8 0 12%, #ffcf6a 24%, rgba(255, 122, 42, 0.53) 42%, transparent 66%);
  animation: attack-shot-muzzle 220ms ease-out forwards;
}

.attack-shot__spark {
  translate: -50% -50%;
  border-radius: 50%;
  background:
    radial-gradient(circle, #fff 0 8%, #ffd28a 18%, transparent 40%),
    repeating-conic-gradient(#ffe2a8 0 4deg, transparent 4deg 24deg);
  mask-image: radial-gradient(circle, #000 30%, transparent 70%);
  animation: attack-shot-spark 320ms ease-out forwards;
}

.attack-shot__scrap {
  border-radius: 1px;
  animation: attack-shot-scrap 480ms cubic-bezier(0.15, 0.7, 0.4, 1) forwards;
}

/* Every part starts hidden and ends hidden: `forwards`, never `both`, so a shot not fired yet
   leaves nothing on the picture. */
@keyframes attack-shot-tracer {
  0% { opacity: 1; transform: scaleX(0); }
  28% { opacity: 1; transform: scaleX(1); }
  100% { opacity: 0; transform: scaleX(1); }
}

@keyframes attack-shot-muzzle {
  0% { opacity: 0; scale: 0.3; }
  20% { opacity: 1; scale: 1.2; }
  100% { opacity: 0; scale: 1.6; }
}

@keyframes attack-shot-spark {
  0% { opacity: 0; scale: 0.2; }
  18% { opacity: 1; scale: 1; }
  100% { opacity: 0; scale: 1.6; }
}

@keyframes attack-shot-scrap {
  0% { opacity: 1; translate: 0 0; rotate: 0deg; }
  60% { opacity: 1; }
  100% { opacity: 0; translate: var(--to); rotate: var(--rot); }
}

@media (prefers-reduced-motion: reduce) {
  .attack-shot { display: none; }
}
</style>
