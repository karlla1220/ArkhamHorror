<script lang="ts" setup>
/* The toast a muted-card pass (🔕) leaves: what was passed, and a way straight back to it.
 * 되돌리기 is the ordinary undo, shown only while a pass is the last answer (Game.vue hides it
 * on any other answer); the window it brings back waits for the player while the redo is on
 * offer. */
import { useI18n } from 'vue-i18n'
import { BellSlashIcon } from '@heroicons/vue/20/solid'

defineProps<{ state: { cards: string[]; undoable: boolean }; onUndo: () => void }>()
const { t } = useI18n()
</script>

<template>
  <div class="muted-skip-toast">
    <BellSlashIcon class="muted-skip-toast__icon" aria-hidden="true" />
    <span class="muted-skip-toast__text">{{ t('hud.dock.mutedSkipped', { cards: state.cards.join(', ') }) }}</span>
    <button v-if="state.undoable" type="button" class="muted-skip-toast__undo" @click.stop="onUndo()">{{ t('hud.dock.mutedSkippedUndo') }}</button>
  </div>
</template>

<style scoped>
.muted-skip-toast {
  display: flex;
  align-items: center;
  gap: 8px;
}
.muted-skip-toast__icon {
  flex: 0 0 16px;
  width: 16px;
  height: 16px;
  color: var(--usable);
}
.muted-skip-toast__text {
  flex: 1;
  min-width: 0;
}
.muted-skip-toast__undo {
  flex-shrink: 0;
  padding: 5px 12px;
  border-radius: 6px;
  border: 1px solid color-mix(in oklch, var(--usable) 70%, transparent);
  background: rgba(0, 0, 0, 0.35);
  color: var(--usable);
  font-weight: 700;
  cursor: pointer;
}
.muted-skip-toast__undo:hover {
  background: rgba(0, 0, 0, 0.55);
}
</style>
