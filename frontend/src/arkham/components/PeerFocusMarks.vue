<script lang="ts" setup>
/* What the other seats are looking at (shared focus), in their investigator's class
 * colour: a ring around the thing on this board, or -- when it is not on this screen
 * (a card in their hand) -- a small copy of the card. The seat the waiting mirror is
 * standing beside already has its card shown there. */
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useSharedFocus } from '@/arkham/composables/useSharedFocus'
import { portraitImage } from '@/arkham/cardImages'
import { localizedInvestigatorName } from '@/arkham/investigatorName'
import type { Game } from '@/arkham/types/Game'

const props = defineProps<{ game: Game }>()
const { t } = useI18n()
const focus = useSharedFocus()

interface Mark {
  playerId: string
  color: string
  portrait: string
  name: string
  image: string
  rect: { left: number; top: number; width: number; height: number } | null
}

const marks = ref<Mark[]>([])
// The board's top-right corner, where cards not on this screen are shown: inside the board,
// never over the log beside it.
const corner = ref<{ top: number; right: number } | null>(null)

// The same places a test's cause is looked for: its HUD tile, a hand, then the board.
function onScreen(entityId: string | null) {
  if (!entityId) return null
  const id = CSS.escape(entityId)
  const el = [
    ...document.querySelectorAll(`.hud-tile[data-entity-id="${id}"]`),
    ...document.querySelectorAll(`.card-container[data-index="${id}"]`),
    ...document.querySelectorAll(`[data-enemy-id="${id}"], [data-engaged-enemy-id="${id}"]`),
    ...document.querySelectorAll(`img.card--locations[data-id="${id}"]`),
    ...document.querySelectorAll(`[data-entity-id="${id}"], [data-id="${id}"]`),
  ].find((e) => {
    // Seen, not merely laid out: a location zoomed out under the HUD or past the board's
    // edge is not on this screen, and its card is shown instead.
    const r = e.getBoundingClientRect()
    if (r.width === 0 || r.height === 0) return false
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
    return !!hit && (hit === e || e.contains(hit))
  })
  if (!el) return null
  const r = el.getBoundingClientRect()
  return { left: r.left, top: r.top, width: r.width, height: r.height }
}

function measure() {
  const peers = focus?.peers.value ?? {}
  const next: Mark[] = Object.entries(peers).flatMap(([playerId, target]) => {
    const inv = Object.values(props.game.investigators).find((i) => i.playerId === playerId)
    if (!inv) return []
    return [{
      playerId,
      color: `var(--${inv.class.toLowerCase()})`,
      portrait: portraitImage(inv.cardCode),
      name: localizedInvestigatorName(inv.name.title),
      image: target.image,
      rect: onScreen(target.entityId),
    }]
  })
  // Only a change re-renders; most frames nothing moved.
  if (JSON.stringify(next) !== JSON.stringify(marks.value)) marks.value = next
  const board = document.querySelector('.location-cards-container')?.getBoundingClientRect()
  const at = board ? { top: Math.round(board.top + 12), right: Math.round(window.innerWidth - board.right + 12) } : null
  if (JSON.stringify(at) !== JSON.stringify(corner.value)) corner.value = at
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

const rings = computed(() => marks.value.filter((m) => m.rect))
const cards = computed(() => marks.value.filter((m) => !m.rect && m.playerId !== focus?.mirrored.value))
</script>

<template>
  <div class="peer-focus" aria-hidden="true">
    <div
      v-for="m in rings"
      :key="`ring-${m.playerId}`"
      class="peer-focus__ring"
      :style="{ left: `${m.rect!.left - 3}px`, top: `${m.rect!.top - 3}px`, width: `${m.rect!.width + 6}px`, height: `${m.rect!.height + 6}px`, '--peer': m.color }"
    >
      <img :src="m.portrait" alt="" class="peer-focus__badge" />
    </div>
    <div class="peer-focus__cards" :style="corner ? { top: `${corner.top}px`, right: `${corner.right}px` } : undefined">
      <div v-for="m in cards" :key="`card-${m.playerId}`" class="peer-focus__card" :style="{ '--peer': m.color }">
        <img :src="m.image" alt="" class="peer-focus__art" />
        <span class="peer-focus__who">
          <img :src="m.portrait" alt="" />
          {{ t('hud.turn.peerLooking', { name: m.name }) }}
        </span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.peer-focus {
  pointer-events: none;
}
.peer-focus__ring {
  position: fixed;
  z-index: 30;
  border: 2.5px solid var(--peer);
  border-radius: 7px;
  box-shadow: 0 0 12px color-mix(in srgb, var(--peer) 55%, transparent);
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
.peer-focus__cards {
  position: fixed;
  z-index: 30;
  right: 12px;
  top: 40%;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.peer-focus__card {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 4px;
}
.peer-focus__art {
  width: 110px;
  border-radius: 7px;
  border: 2px solid var(--peer);
  box-shadow: 0 8px 22px rgba(0, 0, 0, 0.7);
}
.peer-focus__who {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 0.68rem;
  font-weight: 700;
  color: #ece0c6;
  background: rgba(18, 24, 34, 0.92);
  border: 1px solid var(--peer);
  border-radius: 999px;
  padding: 1px 8px 1px 2px;
  white-space: nowrap;
}
.peer-focus__who img {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  object-fit: cover;
  object-position: 50% 20%;
}
</style>
