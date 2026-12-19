<script lang="ts" setup>
/* A press that does nothing because a question of this seat's comes first: a line where it was
 * pressed says what, and the screen that asks (or its pill) lights once, so the player sees both
 * why nothing happened and where to answer. Read off the question alone (answerFirstKey). */
import { inject, onBeforeUnmount, onMounted, ref, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useActionHub } from '@/arkham/composables/useActionHub'
import { useFinePointer } from '@/arkham/composables/useLayout'
import { answerFirstKey } from '@/arkham/interpreter'
import type { Game } from '@/arkham/types/Game'

const props = defineProps<{ game: Game; playerId: string }>()

const { t } = useI18n()
const { hub } = useActionHub(() => props.game, () => props.playerId)
const finePointer = useFinePointer()
const uiLock = inject<Ref<boolean>>('uiLock', ref(false))
const processing = inject<Ref<boolean>>('processing', ref(false))

const hint = ref<{ id: number; text: string; x: number; y: number } | null>(null)

// What asks: an open stage, its pill or its way back from the eye, the bar of a pick on the map.
const ASKING = '.fs-column, .minimized-pill, .fs-peek-return, .target-prompt-bar'
// (A place's cell is marked too, but it is the box around the card, mostly bare map.)
const CONTROL =
  'button, a, input, select, textarea, label, summary, [role="button"], [role="tab"], [data-game-actionable="true"], [class*="--can-interact"]:not(.location-cell)'

/* Whether the press was on something that answers it: a control, or whatever shows the hand
 * cursor. A finger's press on a card opens its card view. */
function doesSomething(el: Element): boolean {
  return (
    el.closest(CONTROL) !== null ||
    getComputedStyle(el).cursor === 'pointer' ||
    (!finePointer.value && el.closest('img, [data-image-id]') !== null)
  )
}

let down = { x: 0, y: 0 }
const onDown = (e: PointerEvent) => (down = { x: e.clientX, y: e.clientY })

function onClick(e: MouseEvent) {
  const el = e.target
  if (!(el instanceof Element) || uiLock.value || processing.value) return
  // The board, or the dim a stage lays over it; not what stands on them.
  if (!el.closest('#scenario') && !el.matches('.fs')) return
  // The end of a drag of the map is no press.
  if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) return
  const key = answerFirstKey(hub.value)
  if (!key || doesSomething(el)) return
  hint.value = { id: (hint.value?.id ?? 0) + 1, text: t(key), x: e.clientX, y: e.clientY }
  for (const asking of document.querySelectorAll(ASKING)) {
    asking.animate(
      [
        {},
        {
          borderColor: 'var(--usable)',
          boxShadow: '0 0 0 2px color-mix(in oklch, var(--usable) 55%, transparent), 0 0 44px 10px color-mix(in oklch, var(--usable) 50%, transparent)',
          offset: 0.25,
        },
        {},
      ],
      { duration: 1100, easing: 'ease-in-out' },
    )
  }
}

// Capture: a card that stops its click still was pressed.
onMounted(() => {
  document.addEventListener('pointerdown', onDown, true)
  document.addEventListener('click', onClick, true)
})
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDown, true)
  document.removeEventListener('click', onClick, true)
})
</script>

<template>
  <Teleport to="body">
    <div
      v-if="hint"
      :key="hint.id"
      class="press-hint"
      role="status"
      :style="{ '--x': `${hint.x}px`, '--y': `${hint.y}px` }"
      @animationend="hint = null"
    >
      {{ hint.text }}
    </div>
  </Teleport>
</template>

<style scoped>
/* Above the pointer, clear of a finger, and whole in the window at its edges. */
.press-hint {
  --w: 250px;
  position: fixed;
  left: clamp(8px, calc(var(--x) + 14px), calc(100vw - var(--w) - 8px));
  top: max(8px, calc(var(--y) - 48px));
  /* Over the card's hover preview, which opens right where a card is pressed. */
  z-index: var(--z-index-30000);
  max-width: var(--w);
  padding: 7px 13px;
  border: 1px solid var(--gothic-brass-strong);
  border-radius: 6px;
  background: linear-gradient(180deg, var(--gothic-obsidian-top), var(--gothic-obsidian-bottom));
  color: var(--gothic-gold-bright);
  font-size: 14px;
  font-weight: 700;
  line-height: 1.4;
  word-break: keep-all;
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.65);
  pointer-events: none;
  animation: press-hint 1.8s ease-out forwards;
}
@keyframes press-hint {
  0% { opacity: 0; }
  8%, 75% { opacity: 1; }
  100% { opacity: 0; }
}
</style>
