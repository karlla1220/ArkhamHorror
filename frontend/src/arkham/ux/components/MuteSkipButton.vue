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
import MuteCardList from '@/arkham/ux/components/MuteCardList.vue'
import { lookupCardName } from '@/arkham/interpreter/choiceDisplay'
import { cardImage, thumbOf } from '@/arkham/cardImages'
import { isMuted, isTestsOnly, muteCodesOf, setMuted, setTestsOnly } from '@/arkham/muteCard'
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
    testsOnly: isTestsOnly(props.game, iid, code),
  }))
})
const anyMuted = computed(() => cards.value.some((c) => c.muted))

function testsOnly(code: string, on: boolean) {
  const iid = investigatorId.value
  if (iid) setTestsOnly(props.game, iid, code, on)
}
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
      <MuteCardList :title="t('hud.mute.menuTitle')" :cards="cards" @toggle="toggle" @tests-only="testsOnly" />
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
</style>
