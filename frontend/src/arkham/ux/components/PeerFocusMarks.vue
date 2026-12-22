<script lang="ts" setup>
import { entityElements } from '@/arkham/boardAnchor'
/* What the other seats are looking at (shared focus). Each seat's card stands right above
 * its own tab as a low HUD tile (the HUD's own component, called compact), so several can
 * be shown at once and each always in the same place; the tab's colour and a small
 * portrait say whose. When the thing is on this screen too, a ring in their class colour
 * says where. Both fade in and out. My own hover dims the tiles meanwhile. Whatever a seat
 * looks at while it resolves a Peril card is an encounter back here, with no ring. */
import { inject, onBeforeUnmount, ref, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { encounterBack } from '@/arkham/cardArt'
import { hiddenPerils, resolvesHiddenPeril } from '@/arkham/interpreter'
import { useSharedFocus } from '@/arkham/composables/useSharedFocus'
import { portraitThumb } from '@/arkham/cardImages'
import { lookupCardName } from '@/arkham/interpreter/choiceDisplay'
import HudCardTile from '@/arkham/ux/components/HudCardTile.vue'
import { useDbCardStore } from '@/stores/dbCards'
import type { Game } from '@/arkham/types/Game'

const props = defineProps<{ game: Game; playerId: string }>()
const focus = useSharedFocus()
const dbCards = useDbCardStore()
const { t } = useI18n()
const solo = inject<Ref<boolean>>('solo', ref(false))

// scale: how much the element is drawn larger than it is laid out (the board's zoom).
type Box = { left: number; top: number; width: number; height: number; scale: number }
interface Mark {
  playerId: string
  color: string
  portrait: string
  image: string
  /** For the card overlay when the tile is hovered. */
  art: string | null
  name: string
  ring: Box | null
  tab: Box | null
}

const marks = ref<Mark[]>([])

const box = (el: Element): Box => {
  const r = el.getBoundingClientRect()
  const laidOut = el instanceof HTMLElement ? el.offsetWidth : 0
  const scale = laidOut > 0 ? Math.round((r.width / laidOut) * 100) / 100 : 1
  return { left: Math.round(r.left), top: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height), scale }
}

// Where the card is drawn (entityElements), the first one seen.
function onScreen(entityId: string | null): Box | null {
  const el = entityElements(entityId).find((e) => {
    // Seen, not merely laid out: a location zoomed out under the HUD or past the board's
    // edge is not on this screen.
    const r = e.getBoundingClientRect()
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
    return !!hit && (hit === e || e.contains(hit))
  })
  return el ? box(el) : null
}

function measure() {
  const peers = focus?.peers.value ?? {}
  const perils = hiddenPerils(props.game, props.playerId, solo.value)
  const next: Mark[] = Object.entries(peers).flatMap(([playerId, target]) => {
    const inv = Object.values(props.game.investigators).find((i) => i.playerId === playerId)
    if (!inv) return []
    const tab = document.querySelector(`.tabs__header li[data-player-id="${CSS.escape(playerId)}"]`)
    const hidden = resolvesHiddenPeril(perils, props.game, playerId)
    return [{
      playerId,
      color: `var(--${inv.class.toLowerCase()})`,
      portrait: portraitThumb(inv.cardCode, '', 37),
      image: hidden ? encounterBack() : target.image,
      art: hidden ? null : target.art ?? target.code,
      name: hidden ? t('hud.peril.card') : target.code ? lookupCardName(dbCards, target.code) : '',
      ring: hidden ? null : onScreen(target.entityId),
      tab: tab ? box(tab) : null,
    }]
  })
  // Only a change re-renders; most frames nothing moved.
  if (JSON.stringify(next) !== JSON.stringify(marks.value)) marks.value = next
}

// Followed every frame while anyone is looking at something: the board pans and scrolls.
let frame: number | null = null
function loop() {
  measure()
  frame = marks.value.length > 0 ? requestAnimationFrame(loop) : null
}
watch(() => focus?.peers.value, () => {
  if (frame === null) loop()
}, { immediate: true })
onBeforeUnmount(() => {
  if (frame !== null) cancelAnimationFrame(frame)
})
</script>

<template>
  <div class="peer-focus" :class="{ 'peer-focus--under': focus?.local.value }" aria-hidden="true">
    <TransitionGroup name="peer-fade">
      <div
        v-for="m in marks.filter((m) => m.ring)"
        :key="`ring-${m.playerId}`"
        class="peer-focus__ring"
        :style="{ left: `${m.ring!.left - 3 * m.ring!.scale}px`, top: `${m.ring!.top - 3 * m.ring!.scale}px`, width: `${m.ring!.width + 6 * m.ring!.scale}px`, height: `${m.ring!.height + 6 * m.ring!.scale}px`, '--peer': m.color, '--s': m.ring!.scale }"
      >
        <img :src="m.portrait" alt="" class="peer-focus__badge" />
      </div>
      <div
        v-for="m in marks.filter((m) => m.tab)"
        :key="`card-${m.playerId}`"
        class="peer-focus__card"
        :style="{ left: `${m.tab!.left}px`, top: `${m.tab!.top - 6}px`, width: `${m.tab!.width}px` }"
      >
        <HudCardTile :tile="{ key: m.playerId, image: m.image, name: m.name, tag: '', artId: m.art ?? undefined }" :game="game" :playerId="playerId" compact />
        <img :src="m.portrait" alt="" class="peer-focus__portrait" />
      </div>
    </TransitionGroup>
  </div>
</template>

<style scoped>
.peer-focus {
  pointer-events: none;
}
.peer-focus__ring {
  position: fixed;
  z-index: 30;
  /* Drawn at the board's zoom, like the card it surrounds. */
  border: calc(2.5px * var(--s, 1)) solid var(--peer);
  border-radius: calc(7px * var(--s, 1));
  box-shadow: 0 0 calc(12px * var(--s, 1)) color-mix(in srgb, var(--peer) 55%, transparent);
}
.peer-focus__ring .peer-focus__badge {
  left: calc(-10px * var(--s, 1));
  top: calc(-10px * var(--s, 1));
  width: calc(22px * var(--s, 1));
  height: calc(22px * var(--s, 1));
}
.peer-focus__card {
  position: fixed;
  z-index: 30;
  /* Grows upward from just above the tab. */
  transform: translateY(-100%);
  transition: opacity 0.25s;
}
.peer-focus__card {
  /* Hovered like any HUD tile, to read the card in the overlay. */
  pointer-events: auto;
}
.peer-focus--under .peer-focus__card:not(:hover) {
  opacity: 0.35;
}
.peer-focus__card :deep(.hud-tile) {
  box-shadow: 0 6px 16px rgba(0, 0, 0, 0.6);
}
.peer-focus__portrait {
  position: absolute;
  right: -10px;
  top: -10px;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  object-fit: cover;
  object-position: 50% 20%;
  box-shadow: 0 0 0 1.5px rgba(0, 0, 0, 0.6);
}
.peer-focus__badge {
  position: absolute;
  left: -10px;
  top: -10px;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  object-fit: cover;
  object-position: 50% 20%;
  border: 2px solid var(--peer);
}
.peer-fade-enter-active,
.peer-fade-leave-active {
  transition: opacity 0.25s ease;
}
.peer-fade-enter-from,
.peer-fade-leave-to {
  opacity: 0;
}
@media (prefers-reduced-motion: reduce) {
  .peer-fade-enter-active,
  .peer-fade-leave-active { transition: none; }
}
</style>
