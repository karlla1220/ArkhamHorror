<script lang="ts" setup>
import Asset from '@/arkham/ux/components/Asset.vue'
import Event from '@/arkham/ux/components/Event.vue'
import ScarletKey from '@/arkham/ux/components/ScarletKey.vue'
import Skill from '@/arkham/ux/components/Skill.vue'
import Story from '@/arkham/ux/components/Story.vue'
import Treachery from '@/arkham/ux/components/Treachery.vue'
import type { Enemy } from '@/arkham/types/Enemy'
import type { Game } from '@/arkham/types/Game'

/* The cards attached to an enemy, as strips under it: the same wherever the map draws it. */
defineProps<{ enemy: Enemy; game: Game; playerId: string }>()
const emit = defineEmits<{ choose: [index: number] }>()
const choose = (index: number) => emit('choose', index)
</script>

<template>
  <template v-for="id in enemy.scarletKeys" :key="id">
    <ScarletKey v-if="game.scarletKeys[id]" :scarletKey="game.scarletKeys[id]" :game="game" :playerId="playerId" attached @choose="choose" />
  </template>
  <template v-for="id in enemy.treacheries" :key="id">
    <Treachery v-if="game.treacheries[id]" :treachery="game.treacheries[id]" :game="game" :playerId="playerId" attached @choose="choose" />
  </template>
  <template v-for="id in enemy.assets" :key="id">
    <Asset v-if="game.assets[id]" :asset="game.assets[id]" :game="game" :playerId="playerId" attached @choose="choose" />
  </template>
  <template v-for="id in enemy.events" :key="id">
    <Event v-if="game.events[id]" :event="game.events[id]" :game="game" :playerId="playerId" attached @choose="choose" />
  </template>
  <template v-for="id in enemy.stories" :key="id">
    <Story v-if="game.stories[id]" :story="game.stories[id]" :game="game" :playerId="playerId" attached @choose="choose" />
  </template>
  <template v-for="id in enemy.skills" :key="id">
    <Skill v-if="game.skills[id]" :skill="game.skills[id]" :game="game" :playerId="playerId" attached @choose="choose" />
  </template>
</template>
