<script lang="ts" setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import EnemyDefeatArt from '@/arkham/ux/components/EnemyDefeatArt.vue'
import PlaybackFx from '@/arkham/ux/components/PlaybackFx.vue'
import AttackShotFx from '@/arkham/ux/components/fx/AttackShotFx.vue'
import { GUN_AIM_MS, enemyDefeatTiming, strikeGapMs } from '@/arkham/ux/components/fx/fxTiming'
import { type GunShot, exitSpray, gunHole, GUN_TRAVEL_MS, shotLine } from '@/arkham/ux/components/fx/gunShots'
import type { AttackCutinState } from '@/arkham/composables/useAttackCutin'
import { artCrop } from '@/arkham/cardImages'
import { enemyArtPlace } from '@/arkham/enemyArt'
import { withParticle } from '@/arkham/particle'

/* A · 정면 대치 (Head-to-Head Face-Off) — played exclusively when an investigator's attack
 * defeats an enemy (paired via log order `defeatedByDamage`), replacing a separate defeat
 * scene so the lethal strike and 4-way restrained defeat play as one unified moment. Laid out
 * as the harmony mockup's A: the two illustrations full-bleed, facing each other, their far
 * edges fading into the dark.
 * The investigator's portrait on the left drifts slowly, as a cut-in does, against the
 * enemy's illustration (its card cropped to the art, in EnemyDefeatArt) on the right: one 16:9
 * stage in the middle of the screen, a phone's full width, at most 960px on a PC.
 * - Pre-shots (`N - 1`, tokens off) play in `EnemyDefeatArt`'s slot right as the attacker
 *   strikes, followed by the finalized 4-way defeat finisher (no stamp on the card). */
const props = defineProps<{
  cutin: AttackCutinState
}>()

const { t } = useI18n()
const defeat = computed(() => props.cutin.defeat!)
const target = computed(() => props.cutin.targets[0] ?? null)
/* The enemies going down: one, or a volley's kills (ActionAnnouncer volleyAnnouncements), each
 * with its own strikes and cuts, all finishing together at the scene's finisher. Two side by
 * side, three as a triangle, more on a grid. */
const pack = computed(() =>
  props.cutin.targets.filter((tgt) => tgt.image).map((tgt) => ({
    ...tgt,
    // Its illustration alone, where it sits on this card.
    place: enemyArtPlace(tgt.image),
    crop: artCrop('enemy', tgt.image),
    seed: tgt.seq ?? props.cutin.seq,
    amount: tgt.damage ?? props.cutin.damage,
    preShots: tgt.damage === undefined ? defeat.value.preShots : enemyDefeatTiming(tgt.damage, defeat.value.cause, 'faceoff').preShots,
  })),
)
const packCols = computed(() => (pack.value.length <= 2 ? pack.value.length : pack.value.length <= 4 ? 2 : Math.ceil(Math.sqrt(pack.value.length))))
const isFirearm = computed(() => defeat.value.cause === 'firearm')
// A gun's shots, a tracer each from the investigator's side to its hole in the enemy's art
// (gunShots): the N-1 as their holes open (AttackFirearmFx), the last into the finisher's
// (FinisherFirearmFx, at --defeat-at), with what flies out the back. Measured once the enemy has
// come in (at the strikes' start), in px of the duel; `at` from then.
const duel = ref<HTMLElement | null>(null)
const gun = ref<{ x: number; y: number; shots: GunShot[] } | null>(null)

function aimGun() {
  // A volley's kills: their holes open on each art (FinisherFirearmFx) without the tracers.
  if (pack.value.length > 1) return
  const box = duel.value?.getBoundingClientRect()
  const art = duel.value?.querySelector('.enemy-defeat-art__img')?.getBoundingClientRect()
  if (!box || !art || art.width === 0) return
  const { preShots, strikeAtMs, finisherAtMs } = defeat.value
  const x = box.width * 0.36
  const y = box.height * 0.46
  const gap = strikeGapMs('firearm', preShots)
  const shots = Array.from({ length: preShots + 1 }, (_, i) => {
    const [hx, hy] = gunHole(props.cutin.seq, i, 'art')
    const to = [art.left - box.left + (art.width * hx) / 100, art.top - box.top + (art.height * hy) / 100] as const
    const last = i === preShots
    const at = last ? finisherAtMs - strikeAtMs - GUN_TRAVEL_MS : GUN_AIM_MS + i * gap
    return { at, ...shotLine([x, y], to), ...exitSpray(art.width, last ? 'final' : 'art') }
  })
  gun.value = { x, y, shots }
}

// Bare-handed (no card named the attack): the action's own name, "전투" (the user's pick); the
// enemy is already there, large.
const subtitle = computed(() => {
  const tgt = target.value?.name
  // A source card in the investigator's place already names the attack.
  if (props.cutin.attackerArtPosition) return ''
  if (!props.cutin.weaponName) return t('hud.skillTest.actionName.Fight')
  return tgt ? `→ ${tgt} · ${props.cutin.weaponName}` : props.cutin.weaponName
})

// The enemy comes in over this and stands still: fxTiming's faceoff strikeAtMs (480 ms) is after
// it has, so a cut never lands on a picture still sliding in.
const FACEOFF_ENTER_MS = 360
let preShotTimer: ReturnType<typeof setTimeout> | null = null

onMounted(() => {
  if (!isFirearm.value) return
  const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  if (reduced) return
  preShotTimer = setTimeout(aimGun, defeat.value.strikeAtMs)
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
      'attack-faceoff--explosion': defeat.cause === 'explosion',
    }"
    :style="{
      '--faceoff-enter': `${FACEOFF_ENTER_MS}ms`,
      '--faceoff-total': `${defeat.sceneMs}ms`,
      '--faceoff-finisher': `${defeat.finisherAtMs}ms`,
    }"
    role="status"
    aria-live="polite"
  >
    <div class="attack-faceoff__dim" aria-hidden="true" />
    <div class="attack-faceoff__flash" aria-hidden="true" />

    <div ref="duel" class="attack-faceoff__duel">
      <!-- Investigator side (PC left, mobile bottom) -->
      <div class="attack-faceoff__attacker">
        <div class="attack-faceoff__attacker-frame">
          <img
            v-if="cutin.attackerFaceoffImage || cutin.attackerImage"
            :src="cutin.attackerFaceoffImage || cutin.attackerImage || ''"
            alt=""
            class="attack-faceoff__attacker-art"
            :class="{ 'attack-faceoff__attacker-art--card': cutin.attackerArtPosition }"
            :style="cutin.attackerArtPosition ? { '--attacker-art': cutin.attackerArtPosition } : undefined"
            draggable="false"
          />
        </div>
      </div>

      <!-- Enemy side (PC right, mobile top): reuses 4-way restrained EnemyDefeatArt -->
      <div
        class="attack-faceoff__enemy"
        :class="{ 'attack-faceoff__enemy--pack': pack.length > 1, 'attack-faceoff__enemy--triangle': pack.length === 3 }"
        :style="{ '--pack-cols': packCols }"
      >
        <div v-for="tgt in pack" :key="tgt.seed" class="attack-faceoff__cell">
          <EnemyDefeatArt
            class="attack-faceoff__enemy-art"
            :class="`attack-faceoff__enemy-art--${tgt.place}`"
            :style="{ '--enemy-art-crop': tgt.crop }"
            :src="tgt.image!"
            :cause="defeat.cause"
            :delay-ms="defeat.finisherAtMs"
            :has-pre-shots="tgt.preShots > 0"
            :pre-shots="tgt.preShots"
            :strike-at-ms="defeat.strikeAtMs"
            :seed="tgt.seed"
          >
            <PlaybackFx
              v-if="tgt.preShots > 0"
              :key="`${tgt.seed}-pre`"
              :kind="defeat.cause"
              :seed="tgt.seed"
              :amount="tgt.amount"
              :shots="tgt.preShots"
              :show-tokens="false"
            />
          </EnemyDefeatArt>
        </div>
      </div>

      <AttackShotFx v-if="gun" :x="gun.x" :y="gun.y" :seed="cutin.seq" :shots="gun.shots" />

      <!-- Bottom title: legible at a glance without a panel header -->
      <div class="attack-faceoff__title">
        <span class="attack-faceoff__kicker">{{ cutin.verb }}</span>
        <span class="attack-faceoff__name">{{ cutin.attackerName }}</span>
        <!-- With a weapon: "[seal] 로 공격", its card as the seal chip the skill test names its
             cause with (the enemy is already there, large); else whom it was. -->
        <i18n-t
          v-if="cutin.weaponSeal && cutin.weaponName"
          keypath="hud.announce.verb.attackWith"
          tag="span"
          scope="global"
          class="attack-faceoff__sub"
        >
          <template #weapon>
            <span class="seal-ref"><span class="seal-ref__seal"><img :src="cutin.weaponSeal.image" alt="" class="card-token-art" :style="{ '--art-crop': cutin.weaponSeal.crop, '--art-zoom': '1.9' }" draggable="false" /></span><span class="seal-ref__name">{{ cutin.weaponName }}</span></span>
          </template>
          <template #particle>{{ withParticle(cutin.weaponName) }}</template>
        </i18n-t>
        <span v-else-if="subtitle" class="attack-faceoff__sub">{{ subtitle }}</span>
        <span class="attack-faceoff__rule" aria-hidden="true" />
      </div>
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
  /* A board update that moves an entity runs a view transition (Game.vue), and its named board
     cards (investigators, enemies) are drawn above the whole page meanwhile, over this scene too:
     named, it is drawn in that layer as well, after them. */
  view-transition-name: playback-faceoff;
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

/* A gun's kill is lit on the art itself (FinisherFirearmFx), not across the screen. */
.attack-faceoff--firearm .attack-faceoff__flash {
  display: none;
}

/* The harmony mockup's A: the two illustrations full-bleed, facing each other, their far
   edges fading into the dark: the investigator left, the enemy right. One size rule for every
   screen: as wide as it goes, up to 960px (past that the printed pictures, under 800px wide,
   blur, and the finishers' filters repaint too many pixels to keep the frame rate), and never
   taller than 70% of a low window. */
.attack-faceoff__duel {
  position: absolute;
  inset: 0;
  margin: auto;
  width: min(100%, 960px, 70dvh * 16 / 9);
  /* The width's three limits at 16:9, written out: Safari 18 gives aspect-ratio with
     height: fit-content no height here, and both pictures were gone. */
  height: min(56.25vw, 540px, 70dvh);
  container-type: inline-size;
  z-index: 2;
}

.attack-faceoff__attacker {
  position: absolute;
  left: 4%;
  top: 6%;
  width: 44%;
  height: 84%;
  mask-image:
    linear-gradient(90deg, transparent, #000 14%, #000 70%, transparent),
    linear-gradient(transparent, #000 10%, #000 80%, transparent);
  mask-composite: intersect;
  /* No wind-up or lunge: a cut-in's slow drift over the whole scene; the strikes are the
     blade's (or the gun's) on the enemy, not the investigator's body. */
  animation: faceoff-atk-drift var(--faceoff-total, 2400ms) linear forwards;
}

.attack-faceoff__attacker-frame {
  width: 100%;
  height: 100%;
}

.attack-faceoff__attacker-art {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: 40% 25%;
}

/* A source card in the investigator's place (no investigator behind the damage): its art, the
   card zoomed in around it. */
.attack-faceoff__attacker-art--card {
  object-position: var(--attacker-art);
  transform-origin: var(--attacker-art);
  scale: 2;
}

.attack-faceoff__enemy {
  position: absolute;
  right: 2%;
  top: 2%;
  width: 52%;
  height: 88%;
  mask-image:
    linear-gradient(270deg, transparent, #000 12%, #000 72%, transparent),
    linear-gradient(transparent, #000 10%, #000 80%, transparent);
  mask-composite: intersect;
  animation: faceoff-enemy-enter var(--faceoff-enter, 360ms) cubic-bezier(0.22, 1, 0.36, 1) forwards;
}

.attack-faceoff__cell {
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
}

/* A volley's kills share the enemy's side: a grid of --pack-cols, three as a triangle. The side
   reaches further in and every art melts into the dark at its edges, as the one enemy's does: no
   card's border shows, the arts only meet. */
.attack-faceoff__enemy--pack {
  display: grid;
  grid-template-columns: repeat(var(--pack-cols), minmax(0, 1fr));
  grid-auto-rows: minmax(0, 1fr);
  right: 0;
  top: 0;
  width: 62%;
  height: 94%;
}

.attack-faceoff__enemy--pack .attack-faceoff__cell {
  scale: 1.14;
  mask-image:
    linear-gradient(90deg, transparent, #000 20%, #000 80%, transparent),
    linear-gradient(transparent, #000 18%, #000 82%, transparent);
  mask-composite: intersect;
}

/* An explosion's fire is not cut by its cell: the art alone melts at its edges (below). */
.attack-faceoff--explosion :is(.attack-faceoff__enemy, .attack-faceoff__cell) {
  mask-image: none;
}

.attack-faceoff__enemy--triangle {
  grid-template-columns: repeat(4, minmax(0, 1fr));
}

.attack-faceoff__enemy--triangle .attack-faceoff__cell {
  grid-column: span 2;
}

.attack-faceoff__enemy--triangle .attack-faceoff__cell:first-child {
  grid-column: 2 / span 2;
}

.attack-faceoff__enemy-art {
  --defeat-art-width: 100%;
  --defeat-art-height: 100%;
  --defeat-art-max-width: none;
  --defeat-art-max-height: none;
  --defeat-art-fit: cover;
  --defeat-art-position: var(--enemy-art-crop);
  /* An enemy's art fills the foot of its card, about half its height: past the text box. */
  --defeat-art-zoom: 2.1;
  width: 100%;
  height: 100%;
}

/* What moves of the picture melts at its own edges too, not only at its side's: thrown about by a
   blow, parted by a blade or crushed, its cut-off edge came out of the side's mask as a straight
   line, plain on a bright picture. On the piece, over its tones as one, not on each copy. (A gun's
   holes are the picture's mask, and it only sinks.) */
.attack-faceoff__enemy-art :deep(:is(.enemy-defeat-art__half, .enemy-defeat-art__blunt-art, .enemy-defeat-art__blast-art)),
.attack-faceoff__enemy-art.enemy-defeat-art--spell :deep(.enemy-defeat-art__img) {
  mask-image:
    linear-gradient(90deg, transparent, #000 22%, #000 86%, transparent),
    linear-gradient(transparent, #000 10%, #000 90%, transparent);
  mask-composite: intersect;
}

/* Where the browser can (object-view-box: Chromium) the card is cut to its art window itself,
   so the art covers the side whatever its shape (a phone's wide band, a fold's near square). */
@supports (object-view-box: inset(0)) {
  .attack-faceoff__enemy-art {
    --defeat-art-zoom: 1;
    --defeat-art-view-box: inset(64% 3% 3% 3%);
    --defeat-art-position: 50% 35%;
  }

  /* Down to the text's arch. */
  .attack-faceoff__enemy-art--top {
    --defeat-art-view-box: inset(1% 3% 63% 3%);
  }

  /* Between the title banner and the text, left of the diamond printed in the middle. */
  .attack-faceoff__enemy-art--landscape {
    --defeat-art-view-box: inset(20% 62% 38% 4%);
  }
}

.attack-faceoff__title {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 2%;
  z-index: 4;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  margin: 0 auto;
  max-width: min(640px, 92%);
  animation: faceoff-title-in 360ms 120ms ease-out both;
}

.attack-faceoff__kicker {
  font-size: clamp(0.62rem, 1.15cqw, 0.8rem);
  font-weight: 800;
  letter-spacing: 0.28em;
  color: var(--faceoff-accent);
  text-shadow: 0 2px 8px rgba(0, 0, 0, 0.95);
  margin-bottom: 3px;
}

.attack-faceoff__name {
  font-family: var(--gothic-serif);
  font-size: clamp(1.05rem, 3.2cqw, 2.2rem);
  font-weight: 800;
  line-height: 1.15;
  letter-spacing: 0.04em;
  color: var(--gothic-gold-bright);
  text-shadow: 0 3px 14px rgba(0, 0, 0, 0.95);
}

.attack-faceoff__sub {
  margin-top: clamp(1px, 0.4cqw, 4px);
  font-size: clamp(0.72rem, 1.6cqw, 1.05rem);
  color: #e8dcc4;
  text-shadow: 0 2px 8px rgba(0, 0, 0, 0.95);
}

.attack-faceoff__rule {
  display: block;
  width: clamp(140px, 34cqw, 320px);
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

@keyframes faceoff-atk-drift {
  0% {
    opacity: 0;
    translate: calc(var(--dx) * -2.5%) calc(var(--dy) * -2.5%);
    scale: 1.02;
  }
  10% {
    opacity: 1;
  }
  100% {
    opacity: 1;
    translate: calc(var(--dx) * 2.5%) calc(var(--dy) * 2.5%);
    scale: 1.06;
  }
}

@keyframes faceoff-enemy-enter {
  0% {
    opacity: 0;
    translate: calc(var(--dx) * 36px) calc(var(--dy) * 36px);
  }
  100% {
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
