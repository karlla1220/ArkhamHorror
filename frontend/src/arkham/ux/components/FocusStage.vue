<script lang="ts" setup>
/* The shell every focus screen stands on: the backdrop, the heading's type, the
 * buttons, one minimise button, one pill, and one rule for when a minimised stage
 * opens again. What sits in it is each screen's own.
 *  - 'scene' is for the scenario's own moments (a card revealed, an agenda or act
 *    turning): it covers the board and floats the card, heading and text on it.
 *  - 'modal' is for the player's choices: the board stays live around a dark
 *    panel, clear of the HUD columns, since it is what the choice is about.
 *  - 'full' is the 전체 선택 화면 (AGENTS.md, Screen rules): the choices are the point.
 *    The whole screen under the game bar on a phone, a large centred panel on PC; the
 *    head and the foot stay put and only the choices scroll. Its eye (👁, drawn as a line) steps the stage aside
 *    to show the board and brings it back; nothing is answered by it.
 * A minimised stage opens again when `question` changes (the backend question it
 * answers) or when it is hidden, since then its state goes with it. */
import { computed, onBeforeUnmount, onMounted, ref, watch, type CSSProperties } from 'vue'
import { useI18n } from 'vue-i18n'
import MinimizedPill from '@/arkham/ux/components/MinimizedPill.vue'
import CardSheet from '@/arkham/ux/components/CardSheet.vue'
import LineIcon from '@/arkham/ux/components/LineIcon.vue'
import { useFinePointer } from '@/arkham/composables/useLayout'
import type { Game } from '@/arkham/types/Game'

defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    label: string
    eyebrow?: string
    title?: string
    // What the pill says when minimised; the title by default.
    pillTitle?: string
    // The pill's badge; the eyebrow by default, '' for none.
    pillBadge?: string
    variant?: 'scene' | 'modal' | 'full'
    tone?: 'default' | 'threat' | 'act'
    z?: number
    question?: unknown
    // Stand beside a board element as a small panel instead.
    anchor?: CSSProperties | null
    // The card the `card` slot shows: with a finger, a press on it opens its card view (the
    // slot's card is small on a phone; the view shows it whole). Needs the game.
    cardCode?: string | null
    game?: Game | null
  }>(),
  {
    eyebrow: undefined,
    title: undefined,
    pillTitle: undefined,
    pillBadge: undefined,
    variant: 'scene',
    tone: 'default',
    z: 930,
    question: undefined,
    anchor: null,
    cardCode: null,
    game: null,
  },
)
const minimized = defineModel<boolean>('minimized', { default: false })
const { t } = useI18n()

const questionKey = computed(() => JSON.stringify(props.question ?? null))
watch(questionKey, () => {
  minimized.value = false
})

const anchored = computed(() => Boolean(props.anchor?.left))

// The source card: a mouse reads it at size (and its hover overlay); a finger presses it for
// its card view, and the card says so (a magnifier and 카드 보기) so it is clear where to press.
const finePointer = useFinePointer()
const cardSheetable = computed(() => Boolean(props.cardCode && props.game && !finePointer.value))
const cardSheetOpen = ref(false)
function pressCard() {
  if (cardSheetable.value) cardSheetOpen.value = true
}
watch(questionKey, () => {
  cardSheetOpen.value = false
})

// A long title shrinks to stay on one line (down to 60% of its size), and wraps only past that.
const titleEl = ref<HTMLElement | null>(null)
function fitTitle() {
  const el = titleEl.value
  if (!el) return
  el.style.fontSize = ''
  el.style.whiteSpace = 'nowrap'
  if (el.scrollWidth <= el.clientWidth) return
  const full = parseFloat(getComputedStyle(el).fontSize)
  el.style.fontSize = `${Math.max(full * 0.6, Math.floor((full * el.clientWidth) / el.scrollWidth))}px`
  if (el.scrollWidth > el.clientWidth) el.style.whiteSpace = ''
}
// Made on mount: SSR (the unit tests) has no ResizeObserver or document.
let titleObserver: ResizeObserver | null = null
watch(titleEl, (el, old) => {
  if (old) titleObserver?.unobserve(old)
  if (el) titleObserver?.observe(el)
})
watch(() => props.title, fitTitle, { flush: 'post' })
onMounted(() => {
  // In a frame of its own: the fit changes the title's height, which would otherwise re-enter the observer.
  titleObserver = new ResizeObserver(() => requestAnimationFrame(fitTitle))
  if (titleEl.value) titleObserver.observe(titleEl.value)
  // The serif loads late and is wider than its fallback.
  void document.fonts?.ready.then(fitTitle)
})
onBeforeUnmount(() => titleObserver?.disconnect())

// The eye: the board for a look, the choice back on the next press. A new question shows the choice again.
const peeking = ref(false)
watch(questionKey, () => {
  peeking.value = false
})
</script>

<template>
  <MinimizedPill
    v-if="minimized"
    :title="pillTitle ?? title ?? label"
    :badge="pillBadge ?? eyebrow"
    :expand-label="t('hud.genericChoice.expand')"
    :tone="tone === 'threat' ? 'danger' : tone"
    :order="z"
    @expand="minimized = false"
  >
    <slot name="pill" />
  </MinimizedPill>

  <Teleport v-else to="body">
    <div
      v-bind="$attrs"
      class="fs"
      :class="[`fs--${anchored ? 'anchored' : variant}`, `fs--${tone}`, { 'fs-backdrop': !anchored && variant === 'scene', 'fs--peeking': peeking }]"
      :style="{ zIndex: z }"
      role="dialog"
      :aria-modal="variant === 'scene'"
      :aria-label="label"
    >
      <div class="fs-stage" :style="anchored ? anchor! : undefined" data-game-actionable="true">
        <div
          v-if="$slots.card && !anchored && variant !== 'full'"
          class="fs-card"
          :class="{ 'fs-card--sheet': cardSheetable }"
          @click="pressCard"
        >
          <slot name="card" />
          <span v-if="cardSheetable" class="fs-card-zoom"><LineIcon name="zoom" /> {{ t('hud.cardSheet.view') }}</span>
        </div>

        <div class="fs-column" :class="{ 'fs-column--ruled': $slots.card && !anchored }">
          <header class="fs-heading">
            <slot name="lead" />
            <div class="fs-titles">
              <span v-if="eyebrow" class="fs-eyebrow">{{ eyebrow }}</span>
              <h2 v-if="title" ref="titleEl" class="fs-title"><slot name="title-icon" />{{ title }}</h2>
              <slot name="heading" />
            </div>
            <div class="fs-tools">
              <slot name="tools" />
              <button
                v-if="variant === 'full' && !anchored"
                type="button"
                class="fs-dismiss fs-peek"
                :title="t('hud.genericChoice.peek')"
                :aria-label="t('hud.genericChoice.peek')"
                @click="peeking = true"
              >
                <LineIcon name="eye" />
              </button>
              <button
                type="button"
                class="fs-dismiss"
                :title="t('hud.genericChoice.minimize')"
                :aria-label="t('hud.genericChoice.minimize')"
                @click="minimized = true"
              >
                —
              </button>
            </div>
          </header>

          <div class="fs-body">
            <!-- On the 전체 선택 화면 the card heads the choices and scrolls with them: the head and foot stay put. -->
            <div
              v-if="$slots.card && variant === 'full'"
              class="fs-card fs-card--inline"
              :class="{ 'fs-card--sheet': cardSheetable }"
              @click="pressCard"
            >
              <slot name="card" />
              <span v-if="cardSheetable" class="fs-card-zoom"><LineIcon name="zoom" /> {{ t('hud.cardSheet.view') }}</span>
            </div>
            <slot />
          </div>

          <div v-if="$slots.actions" class="fs-actions"><slot name="actions" /></div>
        </div>
      </div>
      <!-- Pressable whatever the shell lets through (a sheet's backdrop passes presses to the board). -->
      <div v-if="cardSheetOpen && cardCode && game" class="fs-card-sheet-host">
        <CardSheet :game="game" :code="cardCode" @close="cardSheetOpen = false" />
      </div>
      <button v-if="peeking" type="button" class="fs-peek-return" @click="peeking = false">
        <LineIcon name="eye" /> {{ t('hud.genericChoice.peekReturn') }}
      </button>
    </div>
  </Teleport>
</template>

<style scoped>
.fs {
  --fs-accent: var(--usable);
  position: fixed;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: opacity 0.25s ease;
}
/* The panels the player chooses on (sheet, 전체 선택 화면): dark, as the table is, lit at the
   top as by a candle. Parchment is for what is lit on them (the choice rows, the cards), not
   the panel itself: a bright panel broke the candlelit-in-the-dark look. */
.fs--modal,
.fs--anchored,
.fs--full {
  --fs-panel-bg:
    radial-gradient(ellipse 90% 60% at 50% 0%, rgba(255, 186, 104, 0.1), transparent 70%),
    linear-gradient(180deg, var(--gothic-obsidian-top), var(--gothic-obsidian-bottom));
  --fs-panel-header: linear-gradient(180deg, rgba(255, 214, 150, 0.07), rgba(0, 0, 0, 0));
  --fs-panel-ink: #eadfc6;
  --fs-panel-muted: var(--gothic-brass);
  --fs-panel-rule: var(--gothic-brass-subtle);
  --fs-panel-shadow: var(--gothic-frame-shadow);
}
.fs--act { --fs-accent: var(--outcome-won); }
.fs--threat {
  --fs-accent: var(--threat);
  /* #b3302f is already deep: the old agenda button's #9c302a -> #681b18 */
  --fs-btn-top: 88%;
  --fs-btn-bottom: 60%;
}

/* ---- scene: the scenario speaks (a reveal, an agenda or act turning); the board steps back ---- */
.fs--scene {
  /* Clear of the game bar, which stays above overlays. */
  padding: 74px 24px 28px;
  /* Its backdrop is .fs-backdrop (components.css). */
  animation: fs-fade-in 0.2s ease-out;
}

.fs-stage {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 28px;
  max-width: min(1080px, 96vw);
  max-height: 100%;
}

.fs-card {
  flex: 0 0 auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  position: relative;
  isolation: isolate;
}
/* A static halo, not filter: drop-shadow, so a flipping or animating card never re-rasterizes it. */
.fs-card::before {
  content: '';
  position: absolute;
  inset: -28px -32px;
  z-index: -1;
  background: radial-gradient(
    closest-side,
    color-mix(in srgb, var(--fs-accent) 22%, rgba(0, 0, 0, 0.72)) 50%,
    transparent 100%
  );
  pointer-events: none;
}

.fs-column {
  position: relative;
  min-width: min(320px, 90vw);
  max-width: var(--fs-column-max, min(620px, 92vw));
  /* dvh, not vh: a phone browser's vh is its height with the address bar hidden, which put
     the buttons under the bar's edge while it shows. */
  max-height: calc(100dvh - 102px);
  display: flex;
  flex-direction: column;
  gap: 12px;
  color: var(--gothic-gold-bright);
}

.fs--scene .fs-column {
  text-shadow: 0 2px 8px rgba(0, 0, 0, 0.9);
}

/* A card beside it: a thin rule in the tone with a diamond at its head. */
.fs-column--ruled {
  padding-left: 20px;
  border-left: 1px solid color-mix(in srgb, var(--fs-accent) 45%, transparent);
}
.fs-column--ruled::before {
  content: '';
  position: absolute;
  left: -5px;
  top: -3px;
  width: 9px;
  height: 9px;
  transform: rotate(45deg);
  background: var(--fs-accent);
}

.fs-heading {
  display: flex;
  align-items: flex-start;
  gap: 12px;
}

.fs-titles {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

/* .fs-eyebrow and .fs-title are in components.css: the playback scene shares them. */

.fs-tools {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.fs-dismiss {
  width: 30px;
  height: 30px;
  border-radius: 50%;
  border: 1px solid color-mix(in srgb, var(--fs-accent) 50%, transparent);
  background: rgba(10, 12, 18, 0.72);
  color: var(--gothic-gold-bright);
  font-weight: 800;
  cursor: pointer;
  text-shadow: none;
}
.fs-dismiss:hover {
  border-color: var(--fs-accent);
}

/* Ten choices or forty: the list scrolls, the heading and the buttons stay. */
.fs-body {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
  overscroll-behavior: contain;
}

.fs-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

/* Buttons opt in: fs-btn for the rest, fs-primary for the one that moves the game on. */
.fs :slotted(.fs-btn),
.fs :slotted(.fs-primary) {
  padding: 9px 22px;
  border-radius: 8px;
  border: 1px solid color-mix(in srgb, var(--fs-accent) 55%, transparent);
  background: rgba(10, 12, 18, 0.78);
  color: var(--gothic-gold-bright);
  font-weight: 800;
  cursor: pointer;
  text-shadow: none;
  transition: border-color 0.14s ease, filter 0.14s ease;
}
.fs :slotted(.fs-btn:hover) {
  border-color: var(--fs-accent);
}
/* Raised like the old resolve button: cream text on the tone deepened toward black,
 * a gold rim, a lit top edge, a drop shadow and the tone's glow. */
.fs :slotted(.fs-primary) {
  padding: 11px 32px;
  font-size: 0.96rem;
  border-color: color-mix(in oklch, var(--usable) 80%, white);
  background: linear-gradient(
    180deg,
    color-mix(in oklch, var(--fs-accent) var(--fs-btn-top, 55%), black),
    color-mix(in oklch, var(--fs-accent) var(--fs-btn-bottom, 38%), black)
  );
  color: var(--gothic-gold-bright);
  box-shadow:
    inset 0 1px 0 color-mix(in oklch, white 25%, transparent),
    0 8px 24px rgba(0, 0, 0, 0.55),
    0 0 18px color-mix(in oklch, var(--fs-accent) 45%, transparent);
  transition: transform 0.14s ease, filter 0.14s ease;
}
.fs :slotted(.fs-primary:hover) {
  transform: translateY(-1px);
  filter: brightness(1.1);
}
.fs--modal :slotted(.fs-btn),
.fs--anchored :slotted(.fs-btn) {
  background: var(--gothic-btn-bg);
}

/* ---- modal: the player chooses; the board stays live as the context of the choice ---- */
.fs--modal {
  pointer-events: none;
}
.fs--modal {
  /* Starts below the game bar and keeps clear of both HUD columns. */
  padding: 74px 290px 90px calc(var(--hud-left-width) + 6px);
}
.fs--modal .fs-stage,
.fs--anchored .fs-stage {
  pointer-events: auto;
  align-items: flex-start;
  gap: 16px;
  max-width: 820px;
  /* Sized by what it holds; a screen that wants the full width sets it. */
  width: var(--fs-modal-width, auto);
  max-height: calc(100dvh - 166px);
}
.fs--modal .fs-column,
.fs--anchored .fs-column {
  flex: 1;
  min-width: min(420px, 90vw);
  max-width: none;
  max-height: calc(100dvh - 166px);
  gap: 0;
  padding: 0;
  border: 2px solid var(--gothic-brass-strong);
  border-top: 3px solid var(--fs-accent);
  border-radius: 10px;
  background: var(--fs-panel-bg);
  color: var(--fs-panel-ink);
  box-shadow: var(--fs-panel-shadow);
  overflow: hidden;
}
.fs--modal .fs-column::before,
.fs--anchored .fs-column::before {
  display: none;
}
.fs--modal .fs-heading,
.fs--anchored .fs-heading {
  align-items: center;
  padding: 11px 12px 10px 16px;
  border-bottom: 2px solid var(--fs-panel-rule);
  background: var(--fs-panel-header);
}
.fs--modal .fs-eyebrow,
.fs--anchored .fs-eyebrow {
  color: var(--fs-panel-muted);
}
.fs--modal .fs-title,
.fs--anchored .fs-title {
  font-size: 1.2rem;
  letter-spacing: 0.02em;
  color: var(--gothic-gold-bright);
}
.fs--modal .fs-dismiss,
.fs--anchored .fs-dismiss {
  background: rgba(10, 12, 18, 0.72);
  border-color: var(--fs-panel-rule);
  color: var(--gothic-gold-bright);
}
.fs--modal .fs-body,
.fs--anchored .fs-body {
  gap: 10px;
  /* A screen whose sections run edge to edge sets the gutter to 0. */
  padding: 12px var(--fs-gutter, 16px);
}
.fs--modal .fs-actions,
.fs--anchored .fs-actions {
  justify-content: center;
  padding: 10px 16px 12px;
  border-top: 1px solid var(--fs-panel-rule);
}

.fs--anchored .fs-stage {
  position: fixed;
  width: 380px;
  max-height: min(420px, 80vh);
}
.fs--anchored .fs-column {
  min-width: 0;
}

/* ---- full: the 전체 선택 화면. The choices are the point; the board waits behind a dim. ---- */
.fs--full {
  padding: 74px 24px 24px;
  background: rgba(5, 7, 11, 0.72);
  animation: fs-fade-in 0.2s ease-out;
}
.fs--full .fs-stage {
  align-items: stretch;
  /* PC: a large panel as tall as its choices up to the screen; a screen of cards sets it wider. */
  width: min(var(--fs-full-width, 760px), 100%);
  max-width: none;
  max-height: 100%;
}
.fs--full .fs-column {
  flex: 1;
  min-width: 0;
  max-width: none;
  max-height: 100%;
  gap: 0;
  border: 2px solid var(--gothic-brass-strong);
  border-top: 3px solid var(--fs-accent);
  border-radius: 10px;
  background: var(--fs-panel-bg);
  color: var(--fs-panel-ink);
  box-shadow: var(--fs-panel-shadow);
  overflow: hidden;
}
.fs--full .fs-column::before {
  display: none;
}
.fs--full .fs-heading {
  flex: none;
  align-items: center;
  padding: 11px 12px 10px 16px;
  border-bottom: 2px solid var(--fs-panel-rule);
  background: var(--fs-panel-header);
}
.fs--full .fs-eyebrow {
  color: var(--fs-panel-muted);
}
.fs--full .fs-title {
  font-size: 1.2rem;
  letter-spacing: 0.02em;
  color: var(--gothic-gold-bright);
}
.fs--full .fs-dismiss {
  background: rgba(10, 12, 18, 0.72);
  border-color: var(--fs-panel-rule);
  color: var(--gothic-gold-bright);
}
.fs--full .fs-body {
  gap: 10px;
  padding: 12px var(--fs-gutter, 16px);
}
.fs--full .fs-actions {
  flex: none;
  justify-content: center;
  padding: 10px 16px 12px;
  border-top: 1px solid var(--fs-panel-rule);
}
/* A card a finger opens: it says so under it. (.fs-card-zoom is components.css: the skill
   test's own cards wear the same label.) */
.fs-card--sheet {
  cursor: pointer;
}
.fs-card-sheet-host {
  pointer-events: auto;
}

.fs-card--inline {
  align-self: center;
  max-width: min(220px, 60%);
}
.fs-card--inline::before {
  display: none;
}
.fs-card--inline :slotted(img) {
  max-width: 100%;
  height: auto;
}
.fs-peek {
  display: inline-grid;
  place-items: center;
  /* No button padding: in a 30px circle it squeezed the eye to 6px wide. */
  padding: 0;
}
.fs-peek .line-icon {
  width: 62%;
  height: 62%;
}
/* The eye: the stage and its dim step aside; only the way back stays. */
.fs--peeking {
  background: transparent;
  pointer-events: none;
}
.fs--peeking .fs-stage {
  visibility: hidden;
}
.fs-peek-return {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  position: fixed;
  left: 50%;
  bottom: 24px;
  transform: translateX(-50%);
  pointer-events: auto;
  padding: 10px 22px;
  min-height: 44px;
  border-radius: 999px;
  border: 1px solid var(--gothic-brass-strong);
  background: linear-gradient(180deg, var(--gothic-obsidian-top), var(--gothic-obsidian-bottom));
  color: var(--gothic-gold-bright);
  font-weight: 800;
  box-shadow: var(--fs-panel-shadow);
  cursor: pointer;
}

@keyframes fs-fade-in {
  from { opacity: 0; }
  to { opacity: 1; }
}

@media (prefers-reduced-motion: reduce) {
  .fs--scene,
  .fs--full { animation: none; }
}

@media (max-width: 1400px) {
  .fs--modal { padding: 54px 16px 80px; }
}

@media (max-width: 1100px) {
  /* The card stands left of the column, as on a desktop, while both fit; the column gives
     way first. Only a phone's width stacks them (below). */
  .fs-stage {
    gap: 16px;
  }
  .fs-column {
    min-width: 0;
    flex: 1 1 auto;
  }
  /* A finger's size. */
  .fs-dismiss {
    width: 40px;
    height: 40px;
  }
  .fs :slotted(.fs-btn),
  .fs :slotted(.fs-primary) {
    min-height: 40px;
  }
  /* The 대상 시트 (the action menu: 'modal', or 'anchored' beside its target on PC) comes up
     from the bottom on a phone, its card above the rows (AGENTS.md, Screen rules). */
  .fs--modal,
  .fs--anchored {
    padding: 40px 0 0;
    align-items: flex-end;
  }
  .fs--modal .fs-stage,
  .fs--anchored .fs-stage {
    position: relative;
    inset: auto !important;
    width: 100% !important;
    max-width: none;
    max-height: 82dvh;
    flex-direction: column;
    align-items: stretch;
    gap: 0;
  }
  .fs--modal .fs-card,
  .fs--anchored .fs-card {
    align-self: center;
    max-height: 26dvh;
    margin-bottom: 8px;
  }
  .fs--modal .fs-card :slotted(img) {
    max-height: 26dvh;
    width: auto;
  }
  .fs--modal .fs-column,
  .fs--anchored .fs-column {
    min-width: 0;
    max-height: 82dvh;
    border-radius: 14px 14px 0 0;
    border-bottom: 0;
  }
  /* The phone layout: the whole screen under the game bar's 40px row, edge to edge. */
  .fs--full {
    padding: 40px 0 0;
  }
  /* A fixed size on a phone: the foot stays at the screen's bottom whatever the choices do. */
  .fs--full .fs-stage {
    width: 100%;
    height: 100%;
  }
  /* A phone: the card heads the choices as a small press-to-read card, not a big one. */
  .fs-card--inline {
    max-width: 120px;
  }
  .fs--full .fs-column {
    height: 100%;
    border-radius: 0;
    border-left: 0;
    border-right: 0;
    border-bottom: 0;
  }
}
/* A phone's width: no room for the card beside the column, so it stands above it. */
@media (max-width: 640px) {
  .fs-stage {
    flex-direction: column;
  }
  /* The card above takes its height, so the column gives way and its body scrolls: on a short
     phone a scene's choices (a damage assignment's buttons) ran off the screen, unscrollable. */
  .fs-column {
    flex: 1 1 auto;
    min-height: 0;
  }
  .fs-column--ruled {
    padding-left: 0;
    border-left: 0;
  }
  .fs-column--ruled::before { display: none; }
}
</style>
