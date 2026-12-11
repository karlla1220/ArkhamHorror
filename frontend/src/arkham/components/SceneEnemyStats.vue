<script lang="ts" setup>
/* Fight/health/evade on an enemy's scene frame, drawn as text in its three diamonds (centres
 * 186/408/631 by 172/196/172 of the 765x657 frame; health larger, the side two smaller and inside
 * their diamonds, clear of the fist and boot: the user's picks). The values
 * are the engine's (Enemy.modifiedFight/Health/Evade); one it cannot give (X, none) shows "—". A
 * fight or evade the game has changed from the card's glows: up like the scenario acting on you
 * (--threat), down like a choice you have (--usable). Health is not marked (the user's call: per-
 * investigator and other health changes are not worth a mark). Lays itself over the box it is put
 * in (absolute, inset 0, no pointer); sizes are in frame widths (cqw). */
import { computed } from 'vue'

const props = defineProps<{
  /** null: the engine has no number for it ("—"); absent: no enemy in play to ask, nothing drawn */
  fight?: number | null
  health?: number | null
  evade?: number | null
  printedFight?: number | null
  printedEvade?: number | null
}>()

const show = (v: number | null | undefined) => (v === null ? '—' : String(v))
const drift = (v: number | null | undefined, printed: number | null | undefined) =>
  v === null || v === undefined || printed === null || printed === undefined || v === printed ? null : v > printed ? 'up' : 'down'
const fightDrift = computed(() => drift(props.fight, props.printedFight))
const evadeDrift = computed(() => drift(props.evade, props.printedEvade))
</script>

<template>
  <span class="scene-stats">
    <span v-if="fight !== undefined" class="scene-stats__n scene-stats__n--fight" :class="fightDrift && `scene-stats__n--${fightDrift}`">{{ show(fight) }}</span>
    <span v-if="health !== undefined" class="scene-stats__n scene-stats__n--health">{{ show(health) }}</span>
    <span v-if="evade !== undefined" class="scene-stats__n scene-stats__n--evade" :class="evadeDrift && `scene-stats__n--${evadeDrift}`">{{ show(evade) }}</span>
  </span>
</template>

<style scoped>
.scene-stats {
  position: absolute;
  inset: 0;
  container-type: inline-size;
  pointer-events: none;
  line-height: normal;
}

/* white with an ink outline in Unquiet Spirits, like the attack discs */
.scene-stats__n {
  --fs: 12.5cqw;
  position: absolute;
  transform: translate(-50%, -50%);
  font: 400 var(--fs) / 1 'Unquiet Spirits', 'Times New Roman', serif;
  color: #fbf3e2;
  -webkit-text-stroke: calc(var(--fs) * 0.16) var(--gothic-parchment-ink);
  paint-order: stroke fill;
}

.scene-stats__n--fight { left: 24.31cqw; top: 22.48cqw; }
.scene-stats__n--health { left: 53.33cqw; top: 25.62cqw; --fs: 20cqw; }
.scene-stats__n--evade { left: 82.48cqw; top: 22.48cqw; }

/* filter, not text-shadow: Chrome paints no text-shadow under paint-order: stroke fill */
.scene-stats__n--up {
  filter:
    drop-shadow(0 0 calc(var(--fs) * 0.1) var(--threat))
    drop-shadow(0 0 calc(var(--fs) * 0.28) color-mix(in oklch, var(--threat) 85%, transparent));
}

.scene-stats__n--down {
  filter:
    drop-shadow(0 0 calc(var(--fs) * 0.1) var(--usable))
    drop-shadow(0 0 calc(var(--fs) * 0.28) color-mix(in oklch, var(--usable) 85%, transparent));
}
</style>
