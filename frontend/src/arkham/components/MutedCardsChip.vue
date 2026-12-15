<script lang="ts" setup>
/* The list of an investigator's muted cards (🔕): every one, wherever it is (hand, play, its
 * investigator card, or gone from the table), read off the backend's setting, so it works
 * where the card itself is out of sight (the skill-test screen covers the hand). The one place
 * a muted card is turned back on: muting itself is done where the card is asked, from the
 * window's 🔕▾ (MuteSkipButton). One way in, one way out. */
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Dropdown } from 'floating-vue'
import MuteCardList from '@/arkham/components/MuteCardList.vue'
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
// While open, a card unchecked stays in the list (unchecked) so it can be checked again.
const opened = ref<string[]>([])
watch(open, (o) => (opened.value = o ? [...codes.value] : []))
const rows = computed(() =>
  [...new Set([...opened.value, ...codes.value])].map((code) => ({
    code,
    name: lookupCardName(dbCards, code, code),
    image: thumbOf(cardImage(code), 80),
    muted: codes.value.includes(code),
  })),
)
</script>

<template>
  <Dropdown v-if="codes.length > 0 || open" v-model:shown="open" :placement="placement" :distance="8" :triggers="['click']" :auto-hide="true" theme="cards-under-popover">
    <button type="button" class="muted-chip" :title="t('hud.mute.listTitle', { count: codes.length })" :aria-label="t('hud.mute.listTitle', { count: codes.length })">
      <BellSlashIcon class="muted-chip__icon" aria-hidden="true" />
      <span class="muted-chip__count">{{ codes.length }}</span>
    </button>
    <template #popper>
      <MuteCardList
        :title="t('hud.mute.listTitle', { count: codes.length })"
        :cards="rows"
        :readonly="!owner"
        @toggle="(code, muted) => setMuted(game, investigatorId, code, muted)"
      />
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
</style>
