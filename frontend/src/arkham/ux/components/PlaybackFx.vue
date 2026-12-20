<script lang="ts" setup>
import { computed } from 'vue'
import { isHitFx, type AttackFx, type HitFx as HitKind } from '@/arkham/interpreter/logPlayback'
import AttackBladeFx from '@/arkham/ux/components/fx/AttackBladeFx.vue'
import AttackBluntFx from '@/arkham/ux/components/fx/AttackBluntFx.vue'
import AttackFirearmFx from '@/arkham/ux/components/fx/AttackFirearmFx.vue'
import AttackSpellFx from '@/arkham/ux/components/fx/AttackSpellFx.vue'
import HitFx from '@/arkham/ux/components/fx/HitFx.vue'
import { strikesFor } from '@/arkham/ux/components/fx/fxTiming'

/* A played row's effect drawn on the card it hits (재생, transient): a layer inside the
 * card's own box, so it needs no board coordinates and follows the card's rotation. The
 * card that renders it is the place a store lookup named (useBoardHighlight's attackOf /
 * hitOf), or a modal/scene card (DamageSoakModal, ActionAnnouncer, AttackFaceoffStage).
 *
 * This picks the FX; each one is its own file under fx/ (공격 FX: AttackFirearmFx,
 * AttackBladeFx, AttackBluntFx, AttackSpellFx; 피격 FX: HitFx), and how many strikes an
 * attack plays is fxTiming's strikesFor: one per point of damage, a spell or an explosion one big one.
 *
 * - kind: AttackFx ('firearm' | 'blade' | 'spell' | 'explosion' | 'blunt') or HitFx ('hit' | 'blast').
 * - amount: total damage an attack deals (its strikes and its number / tokens).
 * - shots: the strikes to play instead (a defeat scene's N-1 before its finisher).
 * - showTokens: hide damage/horror tokens when the scene omits them.
 * - damage / horror / ghostImage: the hit FX's inputs; ghostImage also the blade's shear and the
 *   spell's ghosts on a printed card (a scene card draws its own). */
const props = withDefaults(
  defineProps<{
    kind: AttackFx | HitKind
    amount?: number
    shots?: number
    showTokens?: boolean
    damage?: number
    horror?: number
    ghostImage?: string | null
    /** What seeds a blade's cuts (bladeCuts), a blow's spots (punch), a gun's holes (gunShots) and a spell's tentacles: the played row's seq, the same on every seat. */
    seed?: number
  }>(),
  {
    amount: 0,
    showTokens: true,
    damage: 0,
    horror: 0,
    ghostImage: null,
    seed: 0,
  },
)

const isHit = (kind: AttackFx | HitKind): kind is HitKind => isHitFx(kind)
const strikes = computed(() => (isHit(props.kind) ? 0 : strikesFor(props.kind, props.shots ?? props.amount)))
const hitDamage = computed(() => (isHit(props.kind) ? props.damage : 0))
const hitHorror = computed(() => (isHit(props.kind) ? props.horror : 0))
</script>

<template>
  <div
    class="playback-fx"
    :class="[
      `playback-fx--${kind}`,
      {
        'playback-fx--hit': isHit(kind),
        'playback-fx--hit-damage': hitDamage > 0,
        'playback-fx--hit-horror': hitHorror > 0,
        'playback-fx--hit-both': hitDamage > 0 && hitHorror > 0,
        'playback-fx--has-shear': kind === 'blade' && !!ghostImage && strikes > 0,
      },
    ]"
    aria-hidden="true"
  >
    <AttackFirearmFx v-if="kind === 'firearm'" :strikes="strikes" :seed="seed" />
    <AttackSpellFx
      v-else-if="kind === 'spell'"
      :strikes="strikes"
      :amount="amount"
      :show-tokens="showTokens"
      :ghost-image="ghostImage"
      :seed="seed"
    />
    <AttackBladeFx
      v-else-if="kind === 'blade'"
      :strikes="strikes"
      :amount="amount"
      :show-tokens="showTokens"
      :ghost-image="ghostImage"
      :seed="seed"
    />
    <AttackBluntFx v-else-if="kind === 'blunt' || kind === 'explosion'" :blast="kind === 'explosion'" :strikes="strikes" :amount="amount" :show-tokens="showTokens" :seed="seed" />
    <HitFx v-else :blast="kind === 'blast'" :damage="hitDamage" :horror="hitHorror" :ghost-image="ghostImage" :show-tokens="showTokens" />
  </div>
</template>

<style scoped>
.playback-fx {
  --number-at: 700ms;
  /* Horror waits 300 ms behind damage when both land on the same hit. */
  --horror-delay: 0ms;
  position: absolute;
  inset: 0;
  z-index: 5;
  pointer-events: none;
  border-radius: inherit;
  overflow: hidden;
}

/* A blade's swing runs past the card it cuts (bladeCuts' cutStroke), a blow's ring past the card
   it strikes (PunchRing), an explosion's fire and sparks past it. */
.playback-fx--blade,
.playback-fx--blunt,
.playback-fx--explosion,
.playback-fx--blast {
  overflow: visible;
}

.playback-fx--hit,
.playback-fx--blade,
.playback-fx--blunt,
.playback-fx--explosion,
.playback-fx--spell {
  container-type: inline-size;
}

.playback-fx--hit-both {
  --horror-delay: 300ms;
}
</style>
