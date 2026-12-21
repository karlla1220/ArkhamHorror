<script lang="ts" setup>
/* The list of what an investigator is not asked about (🔕): the engine's "skip triggers that
 * can't change a test" first, then every muted card, wherever it is (hand, play, its
 * investigator card, or gone from the table), read off the backend's settings, so it works
 * where the card itself is out of sight (the skill-test screen covers the hand). The one place
 * a muted card is turned back on: muting itself is done where the card is asked, from the
 * window's 🔕▾ (MuteSkipButton). One way in, one way out. The chip shows while any row is on; its
 * number counts cards only (the setting is on by default, so it would always be there). */
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Dropdown } from 'floating-vue'
import MuteCardList from '@/arkham/ux/components/MuteCardList.vue'
import { BellSlashIcon } from '@heroicons/vue/20/solid'
import { cardImage, thumbOf } from '@/arkham/cardImages'
import { lookupCardName } from '@/arkham/interpreter/choiceDisplay'
import { isTestsOnly, mutedCodesOf, setMuted, setSkipsUnrelated, setTestsOnly, skipsUnrelated } from '@/arkham/muteCard'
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
const unrelated = computed(() => skipsUnrelated(props.game, props.investigatorId))
const UNRELATED = '*unrelated'
const owner = computed(() => props.game.investigators[props.investigatorId]?.playerId === props.playerId)
// While open, a card unchecked stays in the list (unchecked) so it can be checked again.
const opened = ref<string[]>([])
watch(open, (o) => (opened.value = o ? [...codes.value] : []))
const rows = computed(() => [
  { code: UNRELATED, name: t('hud.mute.unrelated'), image: null, muted: unrelated.value },
  ...[...new Set([...opened.value, ...codes.value])].map((code) => ({
    code,
    name: lookupCardName(dbCards, code, code),
    image: thumbOf(cardImage(code), 80),
    muted: codes.value.includes(code),
    testsOnly: isTestsOnly(props.game, props.investigatorId, code),
  })),
])
const toggle = (code: string, on: boolean) =>
  code === UNRELATED ? setSkipsUnrelated(props.game, props.investigatorId, on) : setMuted(props.game, props.investigatorId, code, on)
</script>

<template>
  <Dropdown v-if="codes.length > 0 || unrelated || open" v-model:shown="open" :placement="placement" :distance="8" :triggers="['click']" :auto-hide="true" theme="cards-under-popover">
    <button type="button" class="muted-chip" :title="t('hud.mute.listTitle')" :aria-label="t('hud.mute.listTitle')">
      <BellSlashIcon class="muted-chip__icon" aria-hidden="true" />
      <span v-if="codes.length > 0" class="muted-chip__count">{{ codes.length }}</span>
    </button>
    <template #popper>
      <MuteCardList
        :title="t('hud.mute.listTitle')"
        :cards="rows"
        :readonly="!owner"
        @toggle="toggle"
        @tests-only="(code: string, on: boolean) => setTestsOnly(game, investigatorId, code, on)"
      />
    </template>
  </Dropdown>
</template>

<style scoped>
.muted-chip {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  /* A finger's size: 36px is the least a press lands on reliably. */
  min-width: 36px;
  height: 36px;
  padding: 0 11px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(0, 0, 0, 0.46);
  color: #fff;
  font-size: 14px;
  font-weight: 700;
  line-height: 1;
  cursor: pointer;
}
.muted-chip:hover {
  border-color: var(--usable);
}
.muted-chip__icon {
  width: 18px;
  height: 18px;
}
</style>
