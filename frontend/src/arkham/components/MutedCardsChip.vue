<script lang="ts" setup>
/* The list of an investigator's muted cards (🔕): every one, wherever it is (hand, play, its
 * investigator card, or gone from the table), read off the backend's setting, so it works
 * where the card itself is out of sight (the skill-test screen covers the hand). The one place
 * a muted card is turned back on: muting itself is done where the card is asked, from the
 * window's 🔕▾ (MuteSkipButton). One way in, one way out. */
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Dropdown } from 'floating-vue'
import { BellSlashIcon } from '@heroicons/vue/20/solid'
import { cardImage, thumbOf } from '@/arkham/cardImages'
import { lookupCardName } from '@/arkham/interpreter/choiceDisplay'
import { mutedCodesOf, setMuted } from '@/arkham/muteCard'
import type { Game } from '@/arkham/types/Game'
import { useDbCardStore } from '@/stores/dbCards'

const props = withDefaults(
  defineProps<{ game: Game; playerId: string; investigatorId: string; placement?: 'top' | 'bottom' | 'left' | 'right' }>(),
  { placement: 'right' },
)
const { t } = useI18n()
const dbCards = useDbCardStore()

const open = ref(false)
const codes = computed(() => mutedCodesOf(props.game, props.investigatorId))
const owner = computed(() => props.game.investigators[props.investigatorId]?.playerId === props.playerId)
const rows = computed(() =>
  codes.value.map((code) => ({
    code,
    name: lookupCardName(dbCards, code, code),
    image: thumbOf(cardImage(code), 80),
  })),
)
</script>

<template>
  <Dropdown v-if="codes.length > 0" v-model:shown="open" :placement="placement" :distance="8" :triggers="['click']" :auto-hide="true" theme="cards-under-popover">
    <button type="button" class="muted-chip" :title="t('hud.mute.listTitle', { count: codes.length })" :aria-label="t('hud.mute.listTitle', { count: codes.length })">
      <BellSlashIcon class="muted-chip__icon" aria-hidden="true" />
      <span class="muted-chip__count">{{ codes.length }}</span>
    </button>
    <template #popper>
      <div class="muted-list">
        <div class="muted-list__header">{{ t('hud.mute.listTitle', { count: codes.length }) }}</div>
        <p class="muted-list__note">{{ t('hud.mute.listNote') }}</p>
        <div v-for="r in rows" :key="r.code" class="muted-list__row">
          <img :src="r.image" alt="" class="muted-list__thumb" draggable="false" />
          <span class="muted-list__name">{{ r.name }}</span>
          <button v-if="owner" type="button" class="muted-list__unmute" @click="setMuted(game, investigatorId, r.code, false)">
            {{ t('hud.mute.unmute') }}
          </button>
        </div>
      </div>
    </template>
  </Dropdown>
</template>

<style scoped>
.muted-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 22px;
  padding: 0 7px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(0, 0, 0, 0.46);
  color: #fff;
  font-size: 11px;
  line-height: 1;
  cursor: pointer;
}
.muted-chip:hover {
  border-color: var(--usable);
}
.muted-chip__icon {
  width: 14px;
  height: 14px;
}
.muted-list {
  /* Solid: the popover's theme lets the board show through, which a list of names cannot afford. */
  background: rgb(18, 21, 28);
  border-radius: 8px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px;
  max-width: min(320px, 90vw);
  color: #fff;
}
.muted-list__header {
  font-size: 0.85rem;
  font-weight: 700;
}
.muted-list__note {
  margin: 0;
  font-size: 0.72rem;
  color: rgba(255, 255, 255, 0.7);
}
.muted-list__row {
  display: grid;
  grid-template-columns: 36px 1fr auto;
  align-items: center;
  gap: 8px;
}
.muted-list__thumb {
  width: 36px;
  border-radius: 3px;
}
.muted-list__name {
  font-size: 0.8rem;
}
.muted-list__unmute {
  padding: 3px 8px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.3);
  background: rgba(0, 0, 0, 0.5);
  color: #fff;
  font-size: 11px;
  white-space: nowrap;
  cursor: pointer;
}
.muted-list__unmute:hover {
  border-color: var(--usable);
}
</style>
