<script lang="ts" setup>
/* ▾ beside a window's skip: "don't ask me about this card again", one checkbox per card of the
 * window's optional triggers. It only sets the mute, from the next window on: the one on screen
 * stays for the player to answer (muteCard.ts holds it), so nothing moves under the click.
 * Unchecking turns the card back on. */
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Dropdown } from 'floating-vue'
import { ChevronDownIcon, BellSlashIcon } from '@heroicons/vue/20/solid'
import { useActionHub } from '@/arkham/composables/useActionHub'
import { lookupCardName } from '@/arkham/interpreter/choiceDisplay'
import { cardImage, thumbOf } from '@/arkham/cardImages'
import { isMuted, muteCodesOf, setMuted } from '@/arkham/muteCard'
import type { Game } from '@/arkham/types/Game'
import { useDbCardStore } from '@/stores/dbCards'

const props = withDefaults(defineProps<{ game: Game; playerId: string; placement?: 'top' | 'bottom' }>(), { placement: 'top' })
const { t } = useI18n()
const dbCards = useDbCardStore()
const { hub } = useActionHub(() => props.game, () => props.playerId)
const open = ref(false)

const investigatorId = computed(
  () => Object.values(props.game.investigators).find((i) => i.playerId === props.playerId)?.id ?? null,
)
const cards = computed(() => {
  const iid = investigatorId.value
  if (!iid) return []
  return muteCodesOf(hub.value.allChoices).map((code) => ({
    code,
    name: lookupCardName(dbCards, code, code),
    image: thumbOf(cardImage(code), 60),
    muted: isMuted(props.game, iid, code),
  }))
})
const anyMuted = computed(() => cards.value.some((c) => c.muted))

function toggle(code: string, muted: boolean) {
  const iid = investigatorId.value
  if (iid) setMuted(props.game, iid, code, muted)
}
</script>

<template>
  <Dropdown v-if="cards.length > 0" v-model:shown="open" :placement="placement" :distance="6" :triggers="['click']" :auto-hide="true" theme="cards-under-popover">
    <button
      type="button"
      class="mute-skip-btn"
      :class="{ 'mute-skip-btn--on': anyMuted }"
      :title="t('hud.mute.menu')"
      :aria-label="t('hud.mute.menu')"
    >
      <BellSlashIcon class="mute-skip-btn__icon" aria-hidden="true" />
      <ChevronDownIcon class="mute-skip-btn__caret" aria-hidden="true" />
    </button>
    <template #popper>
      <div class="mute-menu">
        <div class="mute-menu__title">{{ t('hud.mute.menuTitle') }}</div>
        <label v-for="c in cards" :key="c.code" class="mute-menu__row" :class="{ 'mute-menu__row--on': c.muted }">
          <input type="checkbox" class="mute-menu__check" :checked="c.muted" @change="toggle(c.code, ($event.target as HTMLInputElement).checked)" />
          <img :src="c.image" alt="" class="mute-menu__thumb" draggable="false" />
          <span class="mute-menu__name">{{ c.name }}</span>
          <BellSlashIcon v-if="c.muted" class="mute-menu__mark" aria-hidden="true" />
        </label>
        <p class="mute-menu__note">{{ t('hud.mute.menuNote') }}</p>
      </div>
    </template>
  </Dropdown>
</template>

<style scoped>
.mute-skip-btn {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 1px;
  min-width: 40px;
  min-height: 30px;
  height: 100%;
  padding: 0 6px;
  border-radius: 5px;
  border: 1px solid rgba(196, 169, 118, 0.6);
  background: linear-gradient(180deg, #323c4a, #212833);
  color: #f3e6c8;
  cursor: pointer;
}
.mute-skip-btn:hover {
  border-color: var(--usable);
}
.mute-skip-btn__icon {
  width: 15px;
  height: 15px;
}
.mute-skip-btn__caret {
  width: 12px;
  height: 12px;
  opacity: 0.8;
}
.mute-skip-btn--on {
  border-color: color-mix(in oklch, var(--usable) 70%, transparent);
  color: var(--usable);
}
.mute-menu {
  /* Solid: the popover's theme lets the board show through, which a list of names cannot afford. */
  background: rgb(18, 21, 28);
  border-radius: 8px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px;
  max-width: min(320px, 90vw);
  color: #fff;
}
.mute-menu__title {
  margin: 0 2px 4px;
  font-size: 0.82rem;
  font-weight: 700;
}
.mute-menu__row {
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
.mute-menu__row:hover {
  border-color: var(--usable);
  background: rgba(255, 255, 255, 0.1);
}
.mute-menu__row--on {
  border-color: color-mix(in oklch, var(--usable) 60%, transparent);
}
.mute-menu__check {
  width: 16px;
  height: 16px;
  accent-color: var(--usable);
  cursor: pointer;
}
.mute-menu__thumb {
  width: 30px;
  border-radius: 3px;
}
.mute-menu__name {
  font-size: 0.85rem;
  font-weight: 600;
}
.mute-menu__mark {
  width: 14px;
  height: 14px;
  color: var(--usable);
}
.mute-menu__note {
  margin: 4px 2px 0;
  font-size: 0.72rem;
  color: rgba(255, 255, 255, 0.65);
}
</style>
