<script lang="ts" setup>
/* ▾ beside a window's skip: "don't ask me about this card again", per card of the window's
 * optional triggers, or all of them at once. It only mutes; it sends no answer. A window left
 * with nothing but muted cards is passed like any other (Game.vue); one that still offers an
 * unmuted card stays for the player to decide. Shown while a card in the window is not yet
 * muted (a window an undo brought back is all muted, and the player is answering it by hand). */
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Dropdown } from 'floating-vue'
import { ChevronDownIcon, SpeakerXMarkIcon } from '@heroicons/vue/20/solid'
import { useActionHub } from '@/arkham/composables/useActionHub'
import { lookupCardName } from '@/arkham/interpreter/choiceDisplay'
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
const unmuted = computed(() => {
  const iid = investigatorId.value
  if (!iid) return []
  return muteCodesOf(hub.value.allChoices)
    .filter((code) => !isMuted(props.game, iid, code))
    .map((code) => ({ code, name: lookupCardName(dbCards, code, code) }))
})

function mute(codes: string[]) {
  open.value = false
  const iid = investigatorId.value
  if (!iid) return
  for (const code of codes) setMuted(props.game, iid, code, true)
}
</script>

<template>
  <Dropdown v-if="unmuted.length > 0" v-model:shown="open" :placement="placement" :distance="6" :triggers="['click']" :auto-hide="true" theme="cards-under-popover">
    <button type="button" class="mute-skip-btn" :title="t('hud.mute.menu')" :aria-label="t('hud.mute.menu')">
      <SpeakerXMarkIcon class="mute-skip-btn__icon" aria-hidden="true" />
      <ChevronDownIcon class="mute-skip-btn__caret" aria-hidden="true" />
    </button>
    <template #popper>
      <div class="mute-menu" role="menu">
        <button v-for="c in unmuted" :key="c.code" type="button" role="menuitem" class="mute-menu__item" @click="mute([c.code])">
          {{ t('hud.mute.menuOne', { card: c.name }) }}
        </button>
        <button v-if="unmuted.length > 1" type="button" role="menuitem" class="mute-menu__item" @click="mute(unmuted.map((c) => c.code))">
          {{ t('hud.mute.menuAll') }}
        </button>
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
.mute-menu {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 8px;
  max-width: min(300px, 90vw);
}
.mute-menu__item {
  padding: 7px 10px;
  border-radius: 5px;
  border: 1px solid rgba(255, 255, 255, 0.18);
  background: rgba(0, 0, 0, 0.4);
  color: #fff;
  font-size: 0.82rem;
  text-align: left;
  cursor: pointer;
}
.mute-menu__item:hover {
  border-color: var(--usable);
}
.mute-menu__note {
  margin: 2px 2px 0;
  font-size: 0.7rem;
  color: rgba(255, 255, 255, 0.65);
}
</style>
