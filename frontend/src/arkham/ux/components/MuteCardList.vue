<script lang="ts" setup>
/* Rows of cards, each with its bell as its checkbox: 🔕 lit, the card is not asked about; a dim
 * 🔔, it is. The one look for muting, so the window's 🔕▾ and the 🔕 list read the same without
 * words. A row with no image (a setting, not a card) keeps the thumbnail's slot empty.
 * A card's row ends in "only during skill tests" (testsOnly: null for a row that has none): the
 * bell says whether the card is asked, this says when it is passed. Off while the bell is, never
 * hidden, so marking a row moves nothing. */
import { useI18n } from 'vue-i18n'
import { BellIcon, BellSlashIcon } from '@heroicons/vue/20/solid'
import { imgsrc } from '@/arkham/helpers'

defineProps<{ title: string; cards: { code: string; name: string; image: string | null; muted: boolean; testsOnly?: boolean | null }[]; readonly?: boolean }>()
const emit = defineEmits<{ toggle: [code: string, muted: boolean]; testsOnly: [code: string, on: boolean] }>()
const token = imgsrc('chaos-tokens/ct-eldersign.png')
const { t } = useI18n()
</script>

<template>
  <div class="mute-list">
    <div class="mute-list__title"><BellSlashIcon class="mute-list__title-icon" aria-hidden="true" />{{ title }}</div>
    <label v-for="c in cards" :key="c.code" class="mute-row" :class="{ 'mute-row--on': c.muted }">
      <input
        type="checkbox"
        class="mute-row__input"
        :checked="c.muted"
        :disabled="readonly"
        :aria-label="t('hud.mute.badge')"
        @change="emit('toggle', c.code, ($event.target as HTMLInputElement).checked)"
      />
      <span class="mute-row__check" aria-hidden="true">
        <BellSlashIcon v-if="c.muted" class="mute-row__bell" />
        <BellIcon v-else class="mute-row__bell" />
      </span>
      <img v-if="c.image" :src="c.image" alt="" class="mute-row__thumb" draggable="false" />
      <span v-else class="mute-row__thumb" />
      <span class="mute-row__name">{{ c.name }}</span>
      <button
        v-if="c.testsOnly !== undefined && c.testsOnly !== null"
        type="button"
        class="mute-row__tests"
        :class="{ 'mute-row__tests--on': c.testsOnly }"
        :disabled="readonly || !c.muted"
        :aria-pressed="c.testsOnly"
        :title="t('hud.mute.testsOnlyHint')"
        @click.prevent.stop="emit('testsOnly', c.code, !c.testsOnly)"
      ><img :src="token" alt="" class="mute-row__token" draggable="false" />{{ t('hud.mute.testsOnly') }}</button>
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
  position: relative;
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
/* The bell is the checkbox: the input stays for the keyboard and a screen reader, out of sight. */
.mute-row__input {
  position: absolute;
  opacity: 0;
  width: 1px;
  height: 1px;
  pointer-events: none;
}
.mute-row__check {
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  border-radius: 6px;
  border: 1px solid rgba(255, 255, 255, 0.3);
  color: rgba(255, 255, 255, 0.45);
  transition: background-color 0.12s ease, color 0.12s ease, border-color 0.12s ease;
}
.mute-row--on .mute-row__check {
  border-color: var(--usable);
  background: var(--usable);
  color: rgb(18, 21, 28);
}
.mute-row__input:focus-visible + .mute-row__check {
  outline: 2px solid var(--usable);
  outline-offset: 2px;
}
.mute-row__bell {
  width: 16px;
  height: 16px;
}
.mute-row__thumb {
  width: 30px;
  border-radius: 3px;
}
.mute-row__tests {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 5px 9px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.25);
  background: none;
  color: rgba(255, 255, 255, 0.65);
  font-size: 0.72rem;
  font-weight: 700;
  white-space: nowrap;
  cursor: pointer;
}
.mute-row__tests--on {
  border-color: var(--usable);
  background: var(--usable);
  color: rgb(18, 21, 28);
}
/* The bell is off: when to pass means nothing yet. A press there is the row's, which mutes. */
.mute-row__tests:disabled {
  opacity: 0.35;
  pointer-events: none;
}
.mute-row__token {
  width: 15px;
  height: 15px;
}
.mute-row__name {
  font-size: 0.85rem;
  font-weight: 600;
}
</style>
