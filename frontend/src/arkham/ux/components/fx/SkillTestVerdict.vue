<script setup lang="ts">
import { useId } from 'vue'

/* A passed test: gold wings open behind the tokens (a failed one: SkillTestGrip). */
defineProps<{ playing: boolean }>()
const metal = useId()
const glint = useId()
</script>

<template>
  <!-- One relief behind the whole row. The token faces and both numbers stay in front.
       Animate the two halves and their highlights only on a new result. -->
  <div class="verdict" :class="{ entering: playing }" aria-hidden="true">
    <svg viewBox="-164 -95 328 172" preserveAspectRatio="none" fill="none" stroke="currentColor">
      <defs>
        <linearGradient :id="metal" x1="0" y1="0" x2="0.28" y2="1">
          <stop stop-color="var(--hovered)" />
          <stop offset=".33" stop-color="currentColor" />
          <stop offset=".66" stop-color="currentColor" stop-opacity=".23" />
          <stop offset="1" stop-color="currentColor" />
        </linearGradient>
        <radialGradient :id="glint">
          <stop stop-color="var(--hovered)" />
          <stop offset=".22" stop-color="currentColor" stop-opacity=".55" />
          <stop offset=".55" stop-color="currentColor" stop-opacity=".14" />
          <stop offset="1" stop-color="currentColor" stop-opacity="0" />
        </radialGradient>
      </defs>
      <g v-for="side in [-1, 1]" :key="side" :transform="`scale(${side} 1)`">
        <g class="fan" :stroke="`url(#${metal})`">
          <!-- Stepped wings, folded sun rays and a crown over the token. -->
          <path d="M0 -67 A67 67 0 0 1 0 67 M0 -71 A71 71 0 0 1 71 0" />
          <path d="M0 -94 L6 -80 0 -67 M8 -71 L16 -89 20 -68 34 -83 32 -64 51 -77 44 -56 69 -69 55 -45 89 -59 64 -32 112 -49 69 -18 143 -40 71 -6" />
          <path :fill="`url(#${metal})`" fill-opacity=".52" stroke="none"
            d="M0 -93 L6 -80 0 -68 Z M16 -88 L20 -68 14 -70 Z M34 -82 L32 -64 25 -67 Z M51 -77 L44 -56 38 -61 Z M69 -69 L55 -45 51 -51 Z M89 -59 L64 -32 60 -38 Z M112 -49 L69 -18 67 -26 Z M143 -40 L71 -6 71 -13 Z" />
          <path d="M70 -3 L161 -25 143 -6 70 6 Z M69 10 L136 0 120 15 67 18 Z M65 23 L113 21 98 33 61 31 Z M58 36 L91 39 78 47 53 43 Z" />
          <path d="M72 1 L152 -20 142 -10 Z M70 14 L127 5 119 11 Z M67 27 L103 25 97 29 Z"
            fill="currentColor" fill-opacity=".65" stroke="none" />
          <g class="stars" stroke="none">
            <circle cx="113" cy="-53" r="18" :fill="`url(#${glint})`" />
            <circle cx="49" cy="54" r="10" :fill="`url(#${glint})`" />
            <path fill="var(--hovered)"
              d="M80 -76 l1 5 4 1 -4 1 -1 5 -1 -5 -4 -1 4 -1 Z M122 14 l2 3 -2 3 -2 -3 Z M94 27 l1 4 4 1 -4 1 -1 4 -1 -4 -4 -1 4 -1 Z M26 -89 l1 2 -1 2 -1 -2 Z" />
          </g>
          <path d="M113 -64 Q114 -53 122 -53 Q114 -52 113 -42 Q112 -52 104 -53 Q112 -53 113 -64 M49 49 L53 54 49 59 45 54 Z"
            fill="var(--hovered)" stroke="none" />
        </g>
      </g>
    </svg>
  </div>
</template>

<style scoped>
.verdict {
  color: var(--usable);
  position: absolute;
  pointer-events: none;
  top: calc(50% - 95px);
  left: 50%;
  translate: -50% 0;
  width: clamp(184px, 50% + 30px, 328px);
  height: 172px;
  background: radial-gradient(ellipse at 50% 54%, color-mix(in srgb, currentColor 39%, transparent), transparent 64%);
}
.verdict svg { width: 100%; height: 100%; }

@media (prefers-reduced-motion: no-preference) {
  .entering .fan { animation: unfold 750ms cubic-bezier(.18,.7,.22,1); }
  .entering .stars { animation: kindle 550ms 190ms backwards; }
}
@keyframes kindle {
  from { opacity: 0; transform: translateY(6px); }
  to { opacity: 1; transform: none; }
}
@keyframes unfold {
  from { opacity: 0; transform: scale(.32,.58) rotate(-18deg); }
  65% { opacity: 1; transform: scale(1.03,1); }
  to { transform: none; }
}
</style>
