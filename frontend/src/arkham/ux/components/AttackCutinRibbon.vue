<script lang="ts" setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { mapEntityElement } from '@/arkham/boardAnchor'
import { POOL_CLEAR, spotlightPools, useAttackCutin } from '@/arkham/composables/useAttackCutin'
import AttackShotFx from '@/arkham/ux/components/fx/AttackShotFx.vue'

/* E + D-1 overlay mounted directly inside `.location-cards-container`, outside
 * `.location-cards-scroller`: the ribbon stays put while the board camera zooms, the spotlight
 * wears the same camera.
 * - Spotlight vignette dims the rest of the board around the zoomed attacker+target box.
 * - D-1 ink ribbon sits at whichever edge (`top` | `bottom`) leaves the attacker and target
 *   cards least occluded, tinted crimson for enemy attacks and gold for investigator attacks. */
const cutin = useAttackCutin()

const activeEd = computed(() => (cutin.active.value?.mode === 'ed' ? cutin.active.value : null))
const camera = computed(() => cutin.camera.value)

/* The spotlight: round pools of light on the attacker and the targets, the rest of the board in the
 * dark. Cards whose pools would touch share one pool round them all. A pool's middle is clear over
 * its cards (a hit's FX, the horror's blue above all, must not be dimmed or tinted), its edge fades.
 * It is a thing on the map: its layer wears the map's own camera, so the two zoom and pan as one and
 * the pools, placed in the map's coordinates, do not change while they do. (Placed on the screen and
 * moved after the cards every frame, it trailed the zoom, which the compositor runs ahead.) The
 * frame loop is for what moves on the map: an attacker alone in its pool takes it along as it lunges,
 * a swarm card comes out of its pill; a shared pool stands still while its cards lunge inside it.
 * The next pair's light comes up as the last one's goes down (the key). */
const pairKey = computed(() => [activeEd.value?.attackerId, ...(activeEd.value?.targets ?? []).map((t) => t.id)].join('|'))
const vignette = ref<HTMLElement | null>(null)
const poolMask = ref('')
let frame = 0
function measurePools() {
  const a = activeEd.value
  const box = vignette.value?.getBoundingClientRect()
  if (!a || !box?.width) return ''
  const zoom = box.width / vignette.value!.offsetWidth
  const attacker = cardOf(a.attackerId, a.attackerCardId)
  const els = [attacker, ...a.targets.map((t) => cardOf(t.id, t.cardId))].filter((el): el is HTMLElement => el !== null)
  return spotlightPools(els.map(restRect))
    .map(({ x, y, r, cards }) => {
      const alone = cards.length === 1 && els[cards[0]] === attacker ? attacker.getBoundingClientRect() : null
      const cx = ((alone ? alone.left + alone.width / 2 : x) - box.left) / zoom
      const cy = ((alone ? alone.top + alone.height / 2 : y) - box.top) / zoom
      return `radial-gradient(circle ${(r / zoom).toFixed(1)}px at ${cx.toFixed(1)}px ${cy.toFixed(1)}px, transparent ${POOL_CLEAR * 100}%, #000 100%)`
    })
    .join(', ')
}
/* Where a card stands without its own lunge, recoil or brace, at the camera's zoom: an element's
 * offset leaves its own transforms out, its offset parent's drawn box has the camera's. */
function restRect(el: HTMLElement) {
  const parent = el.offsetParent as HTMLElement | null
  if (!parent?.offsetWidth) return el.getBoundingClientRect()
  const p = parent.getBoundingClientRect()
  const zoom = p.width / parent.offsetWidth
  const left = p.left + (parent.clientLeft + el.offsetLeft) * zoom
  const top = p.top + (parent.clientTop + el.offsetTop) * zoom
  return { left, top, right: left + el.offsetWidth * zoom, bottom: top + el.offsetHeight * zoom }
}
function followCards() {
  cancelAnimationFrame(frame)
  if (!activeEd.value) return
  poolMask.value = measurePools()
  frame = requestAnimationFrame(followCards)
}
// The dark everywhere, a pool cut out of it at each spot: kept where every layer is opaque.
const vignetteStyle = computed(() =>
  poolMask.value
    ? { background: 'rgba(4, 6, 11, 0.78)', maskImage: poolMask.value, maskRepeat: 'no-repeat', maskComposite: 'intersect' }
    : undefined,
)

/* The board's cards in the cut-in wear data-attack-cutin: attacker / target, then `lit` (the
 * light rises) or `dims` (the wind-up: it burns down before the blow), and in the strike lunge or
 * recoil, or brace for a target the attack doesn't hit itself. Set here on the card the camera
 * frames rather than bound in every card component; Vue leaves an attribute it doesn't bind alone. */
const CARD_ATTR = 'data-attack-cutin'
let marked: Element[] = []
const cardOf = (...ids: (string | null)[]): HTMLElement | null => {
  for (const id of ids) {
    const el = mapEntityElement(id)
    // The portrait's own box (beside the action pips), an asset's card wrapper, else the match.
    if (el) return el.querySelector<HTMLElement>('.portrait-hit-box') ?? el.closest<HTMLElement>('.card-wrapper') ?? el
  }
  return null
}
// Only a card that leaves the cut-in loses its mark: taken off and put back, a light that is
// burning down would go out at once.
function mark(cards: Map<Element, string>) {
  for (const el of marked) if (!cards.has(el)) el.removeAttribute(CARD_ATTR)
  for (const [el, value] of cards) el.setAttribute(CARD_ATTR, value)
  marked = [...cards.keys()]
}
watch(
  activeEd,
  (a) => {
    const cards = new Map<Element, string>()
    if (a) {
      const strike = a.phase === 'strike'
      const light = a.phase === 'enter' ? ' lit' : a.phase === 'ready' ? ' dims' : ''
      const motion = a.phase === 'ready' ? ' ready' : !strike ? '' : a.fromReady ? ' strike' : a.fx === 'firearm' ? ' recoil' : ' lunge'
      const brace = strike && a.damage === 0 && a.horror === 0 ? ' brace' : ''
      for (const t of a.targets) {
        const el = cardOf(t.id, t.cardId)
        if (el) cards.set(el, `target${brace}${light}`)
      }
      const attacker = cardOf(a.attackerId, a.attackerCardId)
      if (attacker) cards.set(attacker, `attacker${motion}${light}`)
    }
    mark(cards)
    followCards()
  },
  { flush: 'post' },
)
onBeforeUnmount(() => {
  mark(new Map())
  cancelAnimationFrame(frame)
})

const subtitle = computed(() => {
  const a = activeEd.value
  if (!a) return ''
  const targetNames = a.targets.map((t) => t.name).filter(Boolean).join(' · ')
  const head = targetNames ? `${a.attackerName} → ${targetNames}` : a.attackerName
  return a.weaponName ? `${head} · ${a.weaponName}` : head
})
</script>

<template>
  <div class="attack-cutin-light" :style="cutin.cameraStyle.value" aria-hidden="true">
    <transition name="cutin-vig">
      <div v-if="activeEd && camera" :key="pairKey" ref="vignette" class="attack-cutin-vignette" :style="vignetteStyle" />
    </transition>
  </div>

  <AttackShotFx
    v-if="activeEd?.shot"
    :key="`shot-${activeEd.seq}`"
    :x="activeEd.shot.x"
    :y="activeEd.shot.y"
    :seed="activeEd.shot.seed"
    :shots="activeEd.shot.shots"
  />

  <transition name="cutin-ribbon" mode="out-in">
    <div
      v-if="activeEd"
      :key="activeEd.seq"
      class="attack-cutin-ribbon"
      :class="[
        `attack-cutin-ribbon--${activeEd.direction}`,
        `attack-cutin-ribbon--${activeEd.ribbonPlacement}`,
        { 'attack-cutin-ribbon--chained': activeEd.chained },
      ]"
      role="status"
      aria-live="polite"
    >
      <div class="attack-cutin-ribbon__band">
        <div v-if="activeEd.attackerImage" class="attack-cutin-ribbon__attacker">
          <img
            :src="activeEd.attackerImage"
            alt=""
            class="attack-cutin-ribbon__attacker-img"
            :style="activeEd.attackerArtPosition ? { objectPosition: activeEd.attackerArtPosition } : undefined"
            draggable="false"
          />
        </div>

        <div class="attack-cutin-ribbon__copy">
          <div class="attack-cutin-ribbon__verb">{{ activeEd.verb }}</div>
          <div class="attack-cutin-ribbon__sub">{{ subtitle }}</div>
        </div>

        <div v-if="activeEd.targets.length > 0" class="attack-cutin-ribbon__targets">
          <div
            v-for="target in activeEd.targets.slice(0, 4)"
            :key="target.id"
            class="attack-cutin-ribbon__chip"
          >
            <img
              v-if="target.image"
              :src="target.image"
              alt=""
              class="attack-cutin-ribbon__chip-img"
              draggable="false"
            />
          </div>
        </div>
      </div>
    </div>
  </transition>
</template>

<style scoped>
/* The same box as the scroller beside it (the container's padding on a phone), so the one camera
 * turns both about the same corner. */
.attack-cutin-light {
  position: absolute;
  inset: 0;
  z-index: 28;
  pointer-events: none;
}

@media (max-width: 1100px) and (orientation: portrait) {
  .attack-cutin-light {
    inset: 5px 0;
  }
}

/* Past the map's edges: the camera may bring those into view. No card on the map: one ellipse. */
.attack-cutin-vignette {
  position: absolute;
  inset: -60%;
  background: radial-gradient(ellipse 20% 20% at center, transparent 45%, rgba(6, 8, 14, 0.56) 78%, rgba(4, 6, 11, 0.82) 100%);
}

.attack-cutin-ribbon {
  --ribbon-accent: var(--threat);
  --ribbon-accent-soft: #ff9a8e;
  --ribbon-band-mid: rgba(26, 11, 13, 0.96);
  position: absolute;
  left: 0;
  right: 0;
  z-index: 30;
  display: flex;
  justify-content: center;
  padding: 0 12px;
  pointer-events: none;
  word-break: keep-all;
}

.attack-cutin-ribbon--bottom {
  bottom: 14px;
}

.attack-cutin-ribbon--top {
  top: 14px;
}

.attack-cutin-ribbon--investigator {
  --ribbon-accent: var(--usable);
  --ribbon-accent-soft: #ffe7b8;
  --ribbon-band-mid: rgba(20, 18, 14, 0.96);
}

.attack-cutin-ribbon__band {
  position: relative;
  width: min(560px, 96%);
  min-height: 62px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 14px;
  padding: 6px 26px;
  background: linear-gradient(
    90deg,
    transparent 0%,
    rgba(12, 8, 10, 0.92) 12%,
    var(--ribbon-band-mid) 50%,
    rgba(12, 8, 10, 0.92) 88%,
    transparent 100%
  );
  filter: drop-shadow(0 12px 24px rgba(0, 0, 0, 0.88));
}

.attack-cutin-ribbon__band::before,
.attack-cutin-ribbon__band::after {
  content: '';
  position: absolute;
  left: 8%;
  right: 8%;
  height: 1.5px;
  background: linear-gradient(
    90deg,
    transparent,
    color-mix(in srgb, var(--ribbon-accent) 90%, transparent) 28%,
    color-mix(in srgb, var(--usable) 78%, white) 50%,
    color-mix(in srgb, var(--ribbon-accent) 90%, transparent) 72%,
    transparent
  );
}

/* Both rules run behind the pictures (attacker, target chips): ::after alone would paint over them. */
.attack-cutin-ribbon__band::before {
  top: 0;
}

.attack-cutin-ribbon__band::after {
  bottom: 0;
}

.attack-cutin-ribbon__attacker {
  position: relative;
  z-index: 1;
  width: 74px;
  height: 74px;
  margin: -10px 0;
  border-radius: 6px;
  overflow: hidden;
  flex: none;
  border: 1.5px solid color-mix(in srgb, var(--ribbon-accent) 88%, transparent);
  box-shadow:
    0 8px 22px rgba(0, 0, 0, 0.85),
    0 0 14px color-mix(in srgb, var(--ribbon-accent) 46%, transparent);
  background: var(--gothic-obsidian-bottom);
}

.attack-cutin-ribbon__attacker-img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: 50% 22%;
  animation: ribbon-art-drift 1900ms ease-out forwards;
}

.attack-cutin-ribbon__copy {
  min-width: 0;
  text-align: left;
}

.attack-cutin-ribbon__verb {
  font-family: var(--gothic-serif);
  font-size: 1.1rem;
  font-weight: 800;
  letter-spacing: 0.06em;
  color: var(--ribbon-accent-soft);
  line-height: 1.15;
  text-shadow: 0 2px 8px rgba(0, 0, 0, 0.95);
}

.attack-cutin-ribbon__sub {
  margin-top: 2px;
  font-size: 0.78rem;
  line-height: 1.3;
  color: #e8dcc4;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: min(320px, 52vw);
}

.attack-cutin-ribbon__targets {
  display: flex;
  gap: 5px;
  flex: none;
}

.attack-cutin-ribbon__chip {
  position: relative;
  z-index: 1;
  width: 36px;
  height: 44px;
  border-radius: 5px;
  overflow: hidden;
  border: 1.5px solid var(--gothic-brass);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.78);
  background: var(--gothic-obsidian-top);
}

.attack-cutin-ribbon__chip-img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: 50% 22%;
}

@keyframes ribbon-art-drift {
  from {
    transform: scale(1.04);
  }
  to {
    transform: translateX(4px) scale(1.1);
  }
}

.cutin-vig-enter-active,
.cutin-vig-leave-active {
  transition: opacity 280ms ease;
}
.cutin-vig-enter-from,
.cutin-vig-leave-to {
  opacity: 0;
}

.cutin-ribbon-enter-active {
  transition: opacity 260ms cubic-bezier(0.18, 0.9, 0.25, 1), translate 260ms cubic-bezier(0.18, 0.9, 0.25, 1);
}
.cutin-ribbon-leave-active {
  transition: opacity 220ms ease-in, translate 220ms ease-in;
}
.cutin-ribbon-enter-from {
  opacity: 0;
  translate: -32px 0;
}
.cutin-ribbon-leave-to {
  opacity: 0;
  translate: 24px 0;
}

@media (max-width: 1100px) {
  .attack-cutin-ribbon--bottom {
    bottom: 10px;
  }
  .attack-cutin-ribbon--top {
    top: 10px;
  }
  .attack-cutin-ribbon__band {
    min-height: 52px;
    gap: 9px;
    padding: 5px 14px;
  }
  .attack-cutin-ribbon__attacker {
    width: 58px;
    height: 60px;
    margin: -8px 0;
  }
  .attack-cutin-ribbon__verb {
    font-size: 0.92rem;
  }
  .attack-cutin-ribbon__sub {
    font-size: 0.72rem;
    max-width: min(210px, 46vw);
  }
  .attack-cutin-ribbon__chip {
    width: 28px;
    height: 35px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .attack-cutin-ribbon__attacker-img {
    animation: none;
  }
  .cutin-ribbon-enter-active,
  .cutin-ribbon-leave-active,
  .cutin-vig-enter-active,
  .cutin-vig-leave-active {
    transition: opacity 120ms ease;
  }
  .cutin-ribbon-enter-from,
  .cutin-ribbon-leave-to {
    translate: 0 0;
  }
}
</style>

<style>
/* Not scoped, here and below. One light for the cut-in, on the attacker and the targets alike, in the
 * attack's colour: it rises as the camera comes in, burns down over the last of the wind-up, and the
 * blow itself is struck by unlit cards, so nothing lies over the hit's own effects. It never goes
 * out at once. The board's rings (the playing row's, an attacking enemy's) stay out of it. */
[data-attack-cutin] {
  --threat-glow: 0 0 #0000;
  --threat-glow-strong: 0 0 #0000;
  --hovered-glow: 0 0 #0000;
}

[data-attack-cutin] .scene-face__frame.scene-face__frame:is(.scene-face__frame--playing-threat, .scene-face__frame--attacking, .scene-face__frame--hovered) {
  box-shadow: none;
}

/* The two classes: over a card's own transition (its hover's). */
.location-cards-container .location-cards [data-attack-cutin] {
  transition: filter 240ms ease-in-out;
}

[data-attack-cutin~="lit"] {
  filter: drop-shadow(0 0 1px var(--attack-col)) drop-shadow(0 0 5px var(--attack-col));
}

/* Held, then out with the end of the wind-up (ActionAnnouncer's ATTACK_READY_MS, 700). */
.location-cards-container .location-cards [data-attack-cutin~="dims"] {
  transition-delay: 440ms;
}

/* The board's cards wear data-attack-cutin (set above). They lunge or recoil along
 * (--attack-lx, --attack-ly) with individual `translate` / `scale` so exhausted cards keep their rotation. */
[data-attack-cutin~="attacker"] {
  position: relative;
  z-index: 22;
}

/* An investigator's portrait and the enemies engaged with them are one stack (their mover's
 * view-transition-name), so their own z-index stays inside it. The stack is lifted for the whole
 * cut-in, over the place's card and over an enemy loose on the map: the portrait is on top from the
 * wind-up to the end, whoever attacks. */
.investigator-mini-mover:has(> * > [data-attack-cutin]) {
  z-index: 24;
}

/* As the mockup's E draft: a wind-up (the attack readying: pulled back, swelling), then the lunge that lands at ATTACK_CONTACT_MS (ActionAnnouncer.vue plays the hit
 * then), then it settles back. A gun aims and kicks instead; a target not hit braces at contact. */
[data-attack-cutin~="lunge"] {
  animation: attack-cutin-lunge 1260ms linear forwards;
}

/* An attack's row: the wind-up, held. Its assignment's strike goes on from it. */
[data-attack-cutin~="ready"] {
  animation: attack-cutin-ready 420ms cubic-bezier(0.3, 0, 0.2, 1) forwards;
}

[data-attack-cutin~="strike"] {
  animation: attack-cutin-strike 1100ms linear forwards;
}

[data-attack-cutin~="recoil"] {
  animation: attack-cutin-recoil 1000ms linear forwards;
}

[data-attack-cutin~="target"] {
  position: relative;
  z-index: 20;
}

[data-attack-cutin~="brace"] {
  animation: attack-cutin-brace 460ms ease-out 330ms forwards;
}

/* 330 ms (26%) is the contact. */
@keyframes attack-cutin-lunge {
  0% {
    translate: 0 0;
    scale: 1;
    animation-timing-function: cubic-bezier(0.3, 0, 0.2, 1);
  }
  14% {
    translate: calc(var(--attack-lx, 1) * -18%) calc(var(--attack-ly, 0) * -18%);
    scale: 1.06;
  }
  20% {
    translate: calc(var(--attack-lx, 1) * -20%) calc(var(--attack-ly, 0) * -20%);
    scale: 1.07;
    animation-timing-function: cubic-bezier(0.6, 0, 1, 0.6);
  }
  26% {
    translate: calc(var(--attack-lx, 1) * 46%) calc(var(--attack-ly, 0) * 46%);
    scale: 1.18;
    animation-timing-function: cubic-bezier(0.2, 0.8, 0.3, 1);
  }
  36%,
  70% {
    translate: calc(var(--attack-lx, 1) * 8%) calc(var(--attack-ly, 0) * 8%);
    scale: 1.05;
    animation-timing-function: cubic-bezier(0.4, 0, 0.2, 1);
  }
  100% {
    translate: 0 0;
    scale: 1;
  }
}

@keyframes attack-cutin-ready {
  0% {
    translate: 0 0;
    scale: 1;
  }
  70%,
  100% {
    translate: calc(var(--attack-lx, 1) * -20%) calc(var(--attack-ly, 0) * -20%);
    scale: 1.07;
  }
}

/* From the held wind-up; 90 ms (8%) is the contact. */
@keyframes attack-cutin-strike {
  0% {
    translate: calc(var(--attack-lx, 1) * -20%) calc(var(--attack-ly, 0) * -20%);
    scale: 1.07;
    animation-timing-function: cubic-bezier(0.6, 0, 1, 0.6);
  }
  8% {
    translate: calc(var(--attack-lx, 1) * 46%) calc(var(--attack-ly, 0) * 46%);
    scale: 1.18;
    animation-timing-function: cubic-bezier(0.2, 0.8, 0.3, 1);
  }
  20%,
  60% {
    translate: calc(var(--attack-lx, 1) * 8%) calc(var(--attack-ly, 0) * 8%);
    scale: 1.05;
    animation-timing-function: cubic-bezier(0.4, 0, 0.2, 1);
  }
  100% {
    translate: 0 0;
    scale: 1;
  }
}

/* 330 ms (33%) is the shot. */
@keyframes attack-cutin-recoil {
  0% {
    translate: 0 0;
    scale: 1;
  }
  20%,
  30% {
    translate: 0 0;
    scale: 1.04;
  }
  33% {
    translate: calc(var(--attack-lx, 1) * -10%) calc(var(--attack-ly, 0) * -10%);
    scale: 1.07;
  }
  50%,
  75% {
    translate: 0 0;
    scale: 1.04;
  }
  100% {
    translate: 0 0;
    scale: 1;
  }
}

@keyframes attack-cutin-brace {
  0%, 100% { translate: 0 0; }
  20% { translate: calc(var(--attack-lx, 1) * 5px) calc(var(--attack-ly, 0) * 5px); }
  45% { translate: calc(var(--attack-lx, 1) * -3px) calc(var(--attack-ly, 0) * -3px); }
  70% { translate: calc(var(--attack-lx, 1) * 2px) calc(var(--attack-ly, 0) * 2px); }
}

@media (prefers-reduced-motion: reduce) {
  [data-attack-cutin~="lunge"],
  [data-attack-cutin~="ready"],
  [data-attack-cutin~="strike"],
  [data-attack-cutin~="recoil"],
  [data-attack-cutin~="brace"] {
    animation: none;
  }
}
</style>
