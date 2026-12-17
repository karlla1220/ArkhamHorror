<script lang="ts" setup>
/* The debug window of any in-play entity, by id: its kind is the game map that holds the id.
 * Locations, enemies, assets and concealed cards have windows of their own; treacheries, events,
 * skills and stories share the generic card window. One path for every caller (the Entities
 * browser, a HUD card's DBG), so a card in the HUD opens the same window as its row in the list. */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Game } from '@/arkham/types/Game'
import type { ChaosToken } from '@/arkham/types/ChaosToken'
import type { SealableTarget } from '@/arkham/debugSeals'
import { cardImage } from '@/arkham/cardImages'
import DebugLocation from '@/arkham/ux/components/debug/Location.vue'
import DebugEnemy from '@/arkham/ux/components/debug/Enemy.vue'
import DebugAsset from '@/arkham/ux/components/debug/Asset.vue'
import DebugConcealedCard from '@/arkham/components/debug/ConcealedCard.vue'
import CardDebugWindow from '@/arkham/components/debug/CardDebugWindow.vue'

const props = defineProps<{ game: Game; playerId: string; id: string }>()
const emit = defineEmits<{ close: [] }>()
const { t } = useI18n()

const location = computed(() => props.game.locations[props.id] ?? null)
const enemy = computed(() => props.game.enemies[props.id] ?? null)
const asset = computed(() => props.game.assets[props.id] ?? null)
const concealed = computed(() => props.game.concealed?.[props.id] ?? null)

function cardWindow(titleKey: string, image: string, sealedTokens: ChaosToken[], target: SealableTarget) {
  return { title: t(titleKey), image, sealedTokens, target }
}
const card = computed(() => {
  const id = props.id
  const tr = props.game.treacheries[id]
  if (tr) return cardWindow('debug.card.treacheryTitle', cardImage(tr.cardCode), tr.sealedChaosTokens, { tag: 'TreacheryTarget', contents: id })
  const ev = props.game.events[id]
  if (ev) return cardWindow('debug.card.eventTitle', cardImage(ev.cardCode), ev.sealedChaosTokens, { tag: 'EventTarget', contents: id })
  const sk = props.game.skills[id]
  if (sk) return cardWindow('debug.card.skillTitle', cardImage(sk.cardCode), sk.sealedChaosTokens, { tag: 'SkillTarget', contents: id })
  const st = props.game.stories[id]
  if (st) return cardWindow('debug.story.title', cardImage(st.flipped ? st.flippedArt : st.art), st.sealedChaosTokens ?? [], { tag: 'StoryTarget', contents: id })
  return null
})
</script>

<template>
  <DebugLocation v-if="location" :game="game" :location="location" :playerId="playerId" @close="emit('close')" />
  <DebugEnemy v-else-if="enemy" :game="game" :enemy="enemy" :playerId="playerId" @close="emit('close')" />
  <DebugAsset v-else-if="asset" :game="game" :asset="asset" :playerId="playerId" @close="emit('close')" />
  <DebugConcealedCard v-else-if="concealed" :game="game" :card="concealed" :playerId="playerId" @close="emit('close')" />
  <CardDebugWindow
    v-else-if="card"
    :game="game"
    :title="card.title"
    :image="card.image"
    :sealedTokens="card.sealedTokens"
    :target="card.target"
    @close="emit('close')"
  />
</template>
