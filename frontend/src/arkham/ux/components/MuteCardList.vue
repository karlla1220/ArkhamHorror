<script lang="ts" setup>
/* Rows of cards, each with its bell as its checkbox: 🔕 lit, the card is not asked about; a dim
 * 🔔, it is. The one look for muting, so the window's 🔕▾ and the 🔕 list read the same without
 * words. A row with no image (a setting, not a card) keeps the thumbnail's slot empty.
 * The window's 🔕▾ asks about the situation it is in, so its rows have the one bell. The 🔕 list
 * keeps both situations: its rows (with `scopes`) end in a bell each, named as the 🔕▾'s title
 * names it ("테스트 중", "테스트 밖"), both lit being "always". A setting with one situation
 * (`outside: null`) has the one. */
import { useI18n } from 'vue-i18n'
import { BellIcon, BellSlashIcon } from '@heroicons/vue/20/solid'

type Situation = 'test' | 'outside'
defineProps<{
  title: string
  cards: { code: string; name: string; image: string | null; muted: boolean; scopes?: { test: boolean; outside: boolean | null } }[]
  readonly?: boolean
}>()
const emit = defineEmits<{ toggle: [code: string, muted: boolean]; scope: [code: string, situation: Situation, on: boolean] }>()
const SITUATIONS: Situation[] = ['test', 'outside']
const { t } = useI18n()
</script>

<template>
  <div class="mute-list">
    <div class="mute-list__title"><BellSlashIcon class="mute-list__title-icon" aria-hidden="true" />{{ title }}</div>
    <template v-for="c in cards" :key="c.code">
      <div v-if="c.scopes" class="mute-row mute-row--scoped" :class="{ 'mute-row--on': c.muted }">
        <img v-if="c.image" :src="c.image" alt="" class="mute-row__thumb" draggable="false" />
        <span v-else class="mute-row__thumb" />
        <span class="mute-row__name">{{ c.name }}</span>
        <span class="mute-row__scopes">
          <template v-for="s in SITUATIONS" :key="s">
            <button
              v-if="c.scopes[s] !== null"
              type="button"
              class="mute-scope"
              :class="{ 'mute-scope--on': c.scopes[s] }"
              :data-situation="s"
              :disabled="readonly"
              :aria-pressed="!!c.scopes[s]"
              @click="emit('scope', c.code, s, !c.scopes[s])"
            >
              <BellSlashIcon v-if="c.scopes[s]" class="mute-scope__bell" aria-hidden="true" />
              <BellIcon v-else class="mute-scope__bell" aria-hidden="true" />{{ t(`hud.mute.scope.${s}`) }}
            </button>
          </template>
        </span>
      </div>
      <label v-else class="mute-row" :class="{ 'mute-row--on': c.muted }">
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
      </label>
    </template>
  </div>
</template>

<style scoped>
.mute-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px;
  max-width: min(400px, 92vw);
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
  grid-template-columns: auto 30px 1fr;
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
.mute-row--scoped {
  grid-template-columns: 30px 1fr auto;
  cursor: default;
}
.mute-row__scopes {
  display: inline-flex;
  gap: 6px;
}
/* One situation's bell, with its name: lit (🔕) while the card is not asked in it. */
.mute-scope {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 5px 9px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.25);
  background: none;
  color: rgba(255, 255, 255, 0.62);
  font-size: 0.72rem;
  font-weight: 700;
  white-space: nowrap;
  cursor: pointer;
}
.mute-scope--on {
  border-color: var(--usable);
  background: var(--usable);
  color: rgb(18, 21, 28);
}
.mute-scope:disabled {
  cursor: default;
}
.mute-scope:focus-visible {
  outline: 2px solid var(--usable);
  outline-offset: 2px;
}
.mute-scope__bell {
  width: 13px;
  height: 13px;
}
.mute-row__name {
  font-size: 0.85rem;
  font-weight: 600;
}
</style>
