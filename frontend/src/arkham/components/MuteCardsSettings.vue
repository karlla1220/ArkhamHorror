<script lang="ts" setup>
/* Settings › Cards: "don't ask me" (🔇) for every card of this investigator worth it -- their
 * own investigator card and the deck's reactions and fast cards, wherever they are now (deck,
 * hand, discard, play) -- plus anything already muted. The place to mute ahead of a window,
 * which a mouse has nowhere else (a finger also has each card's view). Written to the backend's
 * own setting (cardSilenced), as every other mute control. */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { cardImage, thumbOf } from '@/arkham/cardImages'
import { lookupCardName } from '@/arkham/interpreter/choiceDisplay'
import { isMuted, mutableText, mutedCodesOf, setMuted } from '@/arkham/muteCard'
import { toCardContents } from '@/arkham/types/Card'
import type { Game } from '@/arkham/types/Game'
import { useDbCardStore } from '@/stores/dbCards'

const props = defineProps<{ game: Game; playerId: string }>()
const { t } = useI18n()
const dbCards = useDbCardStore()

const investigator = computed(() => Object.values(props.game.investigators).find((i) => i.playerId === props.playerId) ?? null)

const rows = computed(() => {
  const inv = investigator.value
  if (!inv) return []
  const codes = new Set<string>([
    inv.cardCode,
    ...inv.hand.map((c) => toCardContents(c).cardCode),
    ...(inv.deck ?? []).map((c) => c.cardCode),
    ...(inv.discard ?? []).map((c) => c.cardCode),
    ...inv.assets.map((id) => props.game.assets[id]?.cardCode).filter((c): c is string => !!c),
    ...inv.events.map((id) => props.game.events?.[id]?.cardCode).filter((c): c is string => !!c),
  ])
  const muted = new Set(mutedCodesOf(props.game, inv.id))
  return [...new Set([...codes, ...muted])]
    .filter((code) => muted.has(code) || mutableText(dbCards.getDbCard(code.replace(/^c/, ''))?.real_text))
    .map((code) => ({ code, name: lookupCardName(dbCards, code, code), image: thumbOf(cardImage(code), 80) }))
    .sort((a, b) => a.name.localeCompare(b.name))
})
</script>

<template>
  <section v-if="investigator && rows.length > 0" class="settings-section mute-settings">
    <h3 class="section-title">{{ t('hud.mute.settingsTitle') }}</h3>
    <p class="mute-settings__note">{{ t('hud.mute.settingsNote') }}</p>
    <div v-for="r in rows" :key="r.code" class="mute-settings__row">
      <img :src="r.image" alt="" class="mute-settings__thumb" draggable="false" />
      <span class="mute-settings__name">{{ r.name }}</span>
      <label class="mute-settings__toggle">
        <input
          type="checkbox"
          :checked="isMuted(game, investigator.id, r.code)"
          @change="setMuted(game, investigator.id, r.code, ($event.target as HTMLInputElement).checked)"
        />
        {{ t('hud.mute.mute') }}
      </label>
    </div>
  </section>
</template>

<style scoped>
.mute-settings__note {
  margin: 0 0 8px;
  font-size: 0.78rem;
  opacity: 0.75;
}
.mute-settings__row {
  display: grid;
  grid-template-columns: 32px 1fr auto;
  align-items: center;
  gap: 10px;
  padding: 4px 0;
}
.mute-settings__thumb {
  width: 32px;
  border-radius: 3px;
}
.mute-settings__name {
  font-size: 0.85rem;
}
.mute-settings__toggle {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 0.8rem;
  white-space: nowrap;
  cursor: pointer;
}
</style>
