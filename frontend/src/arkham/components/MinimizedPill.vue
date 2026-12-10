<script lang="ts" setup>
/* The floating pill a focus modal shrinks to so the player can look at the board. */
withDefaults(
  defineProps<{
    title: string
    badge?: string
    expandLabel?: string
    tone?: 'default' | 'danger' | 'muted' | 'agenda' | 'act'
    zIndex?: number | string
    // 'corner' keeps a pill that stays up for a whole test off the agenda strip.
    placement?: 'top' | 'corner'
  }>(),
  { badge: undefined, expandLabel: undefined, tone: 'default', zIndex: 945, placement: 'top' },
)
const emit = defineEmits<{ expand: [] }>()
</script>

<template>
  <div
    class="minimized-pill"
    :class="[`minimized-pill--${tone}`, { 'minimized-pill--corner': placement === 'corner' }]"
    :style="{ zIndex }"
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
</template>

<style scoped>
.minimized-pill {
  position: fixed;
  top: 72px;
  left: 50%;
  transform: translateX(-50%);
  display: inline-flex;
  align-items: center;
  gap: 10px;
  padding: 7px 14px;
  border-radius: 999px;
  border: 1px solid var(--gothic-brass-strong);
  background: linear-gradient(180deg, var(--gothic-obsidian-top), var(--gothic-obsidian-bottom));
  color: #f6ebd2;
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.7);
}

.minimized-pill--corner {
  left: auto;
  right: 16px;
  max-width: min(420px, calc(100vw - 32px));
  transform: none;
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

.minimized-pill__badge {
  font-size: 0.72rem;
  font-weight: 800;
  color: #ffe28a;
}

.minimized-pill__title {
  font-size: 0.84rem;
  font-weight: 700;
}

.minimized-pill__btn,
.minimized-pill :slotted(button) {
  padding: 4px 11px;
  border-radius: 999px;
  border: 1px solid color-mix(in oklch, var(--usable) 70%, transparent);
  background: linear-gradient(180deg, #4b3d24, #2d2415);
  color: var(--gothic-gold-bright);
  font-size: 0.76rem;
  font-weight: 700;
  cursor: pointer;
}
</style>
