<script setup lang="ts" generic="T">
import type { VNode } from 'vue'

/* One child of a TransitionGroup, drawn in its own render effect.
 *
 * TransitionGroup measures every child each time it re-renders (getBoundingClientRect
 * before and after the patch, and a cloned node's getComputedStyle) so it can animate
 * moves. A slot that reads the game re-renders the group on every update and forces
 * those reads in the middle of the patch: a style recalc of the board each time. With
 * each child behind this, the group's own slot reads only its key list (keep it a
 * computed that returns the old array while the keys are the same, `sameKeys` in groupKeys.ts), so it
 * re-renders when a child comes or goes, and each child updates on its own.
 *
 * `get` looks the child's data up by its key in here, so the group never reads it:
 * `<GroupItem v-for="id in keys" :key="id" :get="() => byId.get(id)" v-slot="{ value }">`.
 * The slot must render one root (an element or a component), as a TransitionGroup
 * child must. */
const props = defineProps<{ get?: () => T }>()
const slots = defineSlots<{ default(p: { value: T }): unknown }>()
// The slot runs in here, so what it reads updates this item and not the group.
const Item = () => (slots.default?.({ value: props.get?.() as T }) as VNode[] | undefined)?.[0]
</script>

<template><Item /></template>
