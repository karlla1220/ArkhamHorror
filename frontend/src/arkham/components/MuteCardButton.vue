<script lang="ts" setup>
/* A card view's (CardSheet) mute toggle: "don't ask me about this card" and back. Only the
 * investigator's own player sees it, and only on a card with something to mute (or one
 * already muted, so it can be turned back on). */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { isMuted, mutableText, setMuted } from '@/arkham/muteCard'
import type { Game } from '@/arkham/types/Game'
import { useDbCardStore } from '@/stores/dbCards'

const props = defineProps<{ game: Game; playerId: string; investigatorId: string; cardCode: string }>()
const { t } = useI18n()
const dbCards = useDbCardStore()

const muted = computed(() => isMuted(props.game, props.investigatorId, props.cardCode))
const shown = computed(
  () =>
    props.game.investigators[props.investigatorId]?.playerId === props.playerId &&
    (muted.value || mutableText(dbCards.getDbCard(props.cardCode.replace(/^c/, ''))?.real_text)),
)
</script>

<template>
  <button
    v-if="shown"
    type="button"
    class="card-sheet__action"
    @click="setMuted(game, investigatorId, cardCode, !muted)"
  >
    {{ muted ? t('hud.mute.unmute') : t('hud.mute.mute') }}
  </button>
</template>
