<script setup lang="ts">
/* The map's zoom slider. It reads the zoom in its own render, not its parent's: the zoom changes
 * every frame of a pinch or an ease, and a read in Scenario's template -- or in the PlayerTabs slot
 * the docked one sits in -- re-rendered the board, the hand and every tab on each of those frames.
 * Styled by Scenario.vue's .zoom-slider (a child's root takes the parent's scoped styles). */
defineProps<{ zoom: { get: () => number, set: (z: number) => void } }>()
</script>

<template>
  <input
    :value="zoom.get()"
    type="range"
    min="0.25"
    max="6"
    step="0.05"
    class="zoom-slider"
    @input="zoom.set(parseFloat(($event.target as HTMLInputElement).value))"
  />
</template>
