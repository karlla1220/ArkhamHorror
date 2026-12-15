<script lang="ts" setup>
/* Beside a window's skip: "skip, and don't ask me about these cards again". It mutes every
 * card the window's optional triggers come from; the window then holds nothing but muted
 * cards and is passed like any other (Game.vue), so this button sends no answer itself.
 * Shown only when muting them would pass the window: a forced ability, an objective or
 * anything else to decide keeps it away. */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { SpeakerXMarkIcon } from '@heroicons/vue/20/solid'
import { useActionHub } from '@/arkham/composables/useActionHub'
import { mutedSkip } from '@/arkham/interpreter'
import { isMuted, muteCodesOf, setMuted } from '@/arkham/muteCard'
import type { Game } from '@/arkham/types/Game'

const props = defineProps<{ game: Game; playerId: string }>()
const { t } = useI18n()
const { hub } = useActionHub(() => props.game, () => props.playerId)

const investigatorId = computed(
  () => Object.values(props.game.investigators).find((i) => i.playerId === props.playerId)?.id ?? null,
)
const codes = computed(() => muteCodesOf(hub.value.allChoices))
// Not on a window already all muted: that one came back by an undo, to be answered by hand.
const shown = computed(
  () =>
    investigatorId.value !== null &&
    codes.value.some((code) => !isMuted(props.game, investigatorId.value!, code)) &&
    mutedSkip(hub.value, new Set(codes.value)) !== null,
)

function muteAll() {
  const iid = investigatorId.value
  if (!iid) return
  for (const code of codes.value) setMuted(props.game, iid, code, true)
}
</script>

<template>
  <button
    v-if="shown"
    type="button"
    class="mute-skip-btn"
    v-tooltip="t('hud.mute.skipAndMute')"
    :aria-label="t('hud.mute.skipAndMute')"
    @click="muteAll"
  >
    <SpeakerXMarkIcon class="mute-skip-btn__icon" aria-hidden="true" />
  </button>
</template>

<style scoped>
.mute-skip-btn {
  flex-shrink: 0;
  width: 34px;
  min-height: 30px;
  border-radius: 5px;
  border: 1px solid rgba(196, 169, 118, 0.6);
  background: linear-gradient(180deg, #323c4a, #212833);
  color: #f3e6c8;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}
.mute-skip-btn:hover {
  border-color: var(--usable);
}
.mute-skip-btn__icon {
  width: 15px;
  height: 15px;
}
</style>
