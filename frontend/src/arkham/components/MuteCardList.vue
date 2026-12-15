<script lang="ts" setup>
/* Rows of cards with a checkbox each: checked, the card is not asked about (🔕). The one look
 * for muting, so the window's 🔕▾ and the 🔕 list read the same without words: check to mute,
 * uncheck to ask again. */
import { useI18n } from 'vue-i18n'
import { BellSlashIcon } from '@heroicons/vue/20/solid'

defineProps<{ title: string; cards: { code: string; name: string; image: string; muted: boolean }[]; readonly?: boolean }>()
const emit = defineEmits<{ toggle: [code: string, muted: boolean] }>()
const { t } = useI18n()
</script>

<template>
  <div class="mute-list">
    <div class="mute-list__title"><BellSlashIcon class="mute-list__title-icon" aria-hidden="true" />{{ title }}</div>
    <label v-for="c in cards" :key="c.code" class="mute-row" :class="{ 'mute-row--on': c.muted }">
      <input
        type="checkbox"
        class="mute-row__check"
        :checked="c.muted"
        :disabled="readonly"
        :aria-label="t('hud.mute.badge')"
        @change="emit('toggle', c.code, ($event.target as HTMLInputElement).checked)"
      />
      <img :src="c.image" alt="" class="mute-row__thumb" draggable="false" />
      <span class="mute-row__name">{{ c.name }}</span>
      <BellSlashIcon v-if="c.muted" class="mute-row__mark" aria-hidden="true" />
    </label>
  </div>
</template>

<style scoped>
.mute-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px;
  max-width: min(320px, 90vw);
  /* Solid: the popover's theme lets the board show through, which a list of names cannot afford. */
  background: rgb(18, 21, 28);
  border-radius: 8px;
  color: #fff;
}
.mute-list__title {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0 2px 4px;
  font-size: 0.82rem;
  font-weight: 700;
}
.mute-list__title-icon {
  width: 14px;
  height: 14px;
  color: var(--usable);
}
.mute-row {
  display: grid;
  grid-template-columns: auto 30px 1fr auto;
  align-items: center;
  gap: 8px;
  padding: 7px 10px;
  border-radius: 6px;
  border: 1px solid rgba(255, 255, 255, 0.2);
  background: rgba(255, 255, 255, 0.06);
  cursor: pointer;
  transition: border-color 0.12s ease, background-color 0.12s ease;
}
.mute-row:hover {
  border-color: var(--usable);
  background: rgba(255, 255, 255, 0.1);
}
.mute-row--on {
  border-color: color-mix(in oklch, var(--usable) 60%, transparent);
}
.mute-row__check {
  width: 16px;
  height: 16px;
  accent-color: var(--usable);
  cursor: pointer;
}
.mute-row__thumb {
  width: 30px;
  border-radius: 3px;
}
.mute-row__name {
  font-size: 0.85rem;
  font-weight: 600;
}
.mute-row__mark {
  width: 14px;
  height: 14px;
  color: var(--usable);
}
</style>
