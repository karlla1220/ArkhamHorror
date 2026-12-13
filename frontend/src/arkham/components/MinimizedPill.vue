<script lang="ts" setup>
/* The pill a focus modal shrinks to so the player can look at the board. Every pill
 * goes into Scenario's one stack at the board's top-right, so pills never overlap. */
import { inject } from 'vue'

withDefaults(
  defineProps<{
    title: string
    badge?: string
    expandLabel?: string
    tone?: 'default' | 'danger' | 'muted' | 'agenda' | 'act'
    // Place in the stack, top first; screens pass their stage z so the order is fixed.
    order?: number
  }>(),
  { badge: undefined, expandLabel: undefined, tone: 'default', order: 0 },
)
const emit = defineEmits<{ expand: [] }>()

// Inside Scenario the stack exists (its element may not be in the DOM yet on the first
// render, hence `defer`); a reveal outside a scenario has no board, so it floats alone.
const onBoard =
  inject('focusPillStack', false) ||
  (typeof document !== 'undefined' && document.getElementById('focus-pill-stack') !== null)
</script>

<template>
  <Teleport defer :to="onBoard ? '#focus-pill-stack' : 'body'">
  <div
    class="minimized-pill"
    :class="[`minimized-pill--${tone}`, { 'minimized-pill--loose': !onBoard }]"
    :style="{ order }"
    role="status"
    data-game-actionable="true"
  >
    <span v-if="badge" class="minimized-pill__badge">{{ badge }}</span>
    <span class="minimized-pill__title">{{ title }}</span>
    <button v-if="expandLabel" type="button" class="minimized-pill__btn" @click="emit('expand')">
      {{ expandLabel }}
    </button>
    <slot />
  </div>
  </Teleport>
</template>

<style scoped>
.minimized-pill {
  display: inline-flex;
  max-width: 100%;
  pointer-events: auto;
  align-items: center;
  gap: 10px;
  padding: 7px 14px;
  border-radius: 999px;
  border: 1px solid var(--gothic-brass-strong);
  background: linear-gradient(180deg, var(--gothic-obsidian-top), var(--gothic-obsidian-bottom));
  color: #f6ebd2;
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.7);
}

.minimized-pill--loose {
  position: fixed;
  top: 72px;
  right: 16px;
  max-width: min(420px, calc(100vw - 32px));
  z-index: 945;
}

.minimized-pill--danger {
  border-color: rgba(235, 110, 96, 0.8);
  background: rgba(52, 16, 18, 0.94);
}

.minimized-pill--muted {
  border-color: rgba(212, 168, 79, 0.55);
  color: #e9d9b4;
}

.minimized-pill--agenda {
  border-color: rgba(226, 108, 96, 0.85);
}

.minimized-pill--act {
  border-color: rgba(96, 214, 166, 0.85);
}

.minimized-pill__badge,
.minimized-pill__title {
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.minimized-pill__badge {
  font-size: 0.72rem;
  font-weight: 800;
  color: #ffe28a;
}

.minimized-pill__badge {
  flex-shrink: 4;
}

.minimized-pill__title {
  /* A long eyebrow gives way before the title does, then the title ellipsizes. */
  flex-shrink: 1;
  max-width: 70%;
  font-size: 0.84rem;
  font-weight: 700;
}

.minimized-pill__btn,
.minimized-pill :slotted(button) {
  flex-shrink: 0;
  padding: 4px 11px;
  border-radius: 999px;
  border: 1px solid color-mix(in oklch, var(--usable) 70%, transparent);
  background: linear-gradient(180deg, #4b3d24, #2d2415);
  color: var(--gothic-gold-bright);
  font-size: 0.76rem;
  font-weight: 700;
  cursor: pointer;
}
/* A finger's size (27px tall was a miss on a phone). */
@media (max-width: 1100px) {
  .minimized-pill__btn,
  .minimized-pill :slotted(button) {
    min-height: 36px;
  }
}
</style>
