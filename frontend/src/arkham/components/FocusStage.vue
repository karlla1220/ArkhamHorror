<script lang="ts" setup>
/* The shell every focus screen stands on: the backdrop, the heading's type, the
 * buttons, one minimise button, one pill, and one rule for when a minimised stage
 * opens again. What sits in it is each screen's own.
 *  - 'scene' is for the scenario's own moments (a card revealed, an agenda or act
 *    turning): it covers the board and floats the card, heading and text on it.
 *  - 'modal' is for the player's choices: the board stays live around a parchment
 *    panel, clear of the HUD columns, since it is what the choice is about.
 * A minimised stage opens again when `question` changes (the backend question it
 * answers) or when it is hidden, since then its state goes with it. */
import { computed, watch, type CSSProperties } from 'vue'
import { useI18n } from 'vue-i18n'
import MinimizedPill from '@/arkham/components/MinimizedPill.vue'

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
    variant?: 'scene' | 'modal'
    tone?: 'default' | 'threat' | 'act'
    z?: number
    question?: unknown
    // Stand beside a board element as a small panel instead.
    anchor?: CSSProperties | null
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
  },
)
const minimized = defineModel<boolean>('minimized', { default: false })
const { t } = useI18n()

const questionKey = computed(() => JSON.stringify(props.question ?? null))
watch(questionKey, () => {
  minimized.value = false
})

const anchored = computed(() => Boolean(props.anchor?.left))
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
      :class="[`fs--${anchored ? 'anchored' : variant}`, `fs--${tone}`, { 'fs-backdrop': !anchored && variant === 'scene' }]"
      :style="{ zIndex: z }"
      role="dialog"
      :aria-modal="variant === 'scene'"
      :aria-label="label"
    >
      <div class="fs-stage" :style="anchored ? anchor! : undefined" data-game-actionable="true">
        <div v-if="$slots.card && !anchored" class="fs-card"><slot name="card" /></div>

        <div class="fs-column" :class="{ 'fs-column--ruled': $slots.card && !anchored }">
          <header class="fs-heading">
            <slot name="lead" />
            <div class="fs-titles">
              <span v-if="eyebrow" class="fs-eyebrow">{{ eyebrow }}</span>
              <h2 v-if="title" class="fs-title"><slot name="title-icon" />{{ title }}</h2>
              <slot name="heading" />
            </div>
            <div class="fs-tools">
              <slot name="tools" />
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

          <div class="fs-body"><slot /></div>

          <div v-if="$slots.actions" class="fs-actions"><slot name="actions" /></div>
        </div>
      </div>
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
  background: var(--gothic-parchment-bg);
  color: var(--gothic-parchment-ink);
  box-shadow: var(--gothic-parchment-shadow);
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
  border-bottom: 2px solid var(--gothic-parchment-rule);
  background: var(--gothic-parchment-header);
}
.fs--modal .fs-eyebrow,
.fs--anchored .fs-eyebrow {
  color: var(--gothic-parchment-muted);
}
.fs--modal .fs-title,
.fs--anchored .fs-title {
  font-size: 1.2rem;
  letter-spacing: 0.02em;
  color: var(--gothic-parchment-ink);
}
.fs--modal .fs-dismiss,
.fs--anchored .fs-dismiss {
  background: rgba(255, 250, 238, 0.72);
  border-color: var(--gothic-parchment-rule);
  color: var(--gothic-parchment-ink);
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
  border-top: 1px solid var(--gothic-parchment-rule);
}

.fs--anchored .fs-stage {
  position: fixed;
  width: 380px;
  max-height: min(420px, 80vh);
}
.fs--anchored .fs-column {
  min-width: 0;
}

@keyframes fs-fade-in {
  from { opacity: 0; }
  to { opacity: 1; }
}

@media (prefers-reduced-motion: reduce) {
  .fs--scene { animation: none; }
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
}
/* A phone's width: no room for the card beside the column, so it stands above it. */
@media (max-width: 640px) {
  .fs-stage {
    flex-direction: column;
  }
  .fs-column--ruled {
    padding-left: 0;
    border-left: 0;
  }
  .fs-column--ruled::before { display: none; }
}
</style>
