<script lang="ts" setup>
/* An enemy as a wide scene card in the focus stage: the same face as on the map (SceneEnemyFace), at
 * the pane's width. A card the data doesn't know as an enemy tells its parent, which then shows the
 * ordinary card. */
import { computed, watch } from 'vue'
import SceneEnemyFace from '@/arkham/ux/components/SceneEnemyFace.vue'
import { cardImage } from '@/arkham/cardImages'
import type { Enemy } from '@/arkham/types/Enemy'
import { useDbCardStore } from '@/stores/dbCards'

const props = defineProps<{
  /** The art id of the side showing, as cardArt / resolveEntityArtId give it (e.g. 01121b). */
  artId: string
  /** The enemy in play, for its stats and attack; without one the frame shows no numbers. */
  enemy?: Enemy | null
  /** The scenario acting on you through this enemy: the --threat ring. */
  threat?: boolean
}>()

const emit = defineEmits<{ missing: [] }>()

const dbCards = useDbCardStore()
const dbCard = computed(() => dbCards.getDbCard(props.artId) ?? null)

// Only for cards the data knows as enemies.
const isEnemy = computed(() => dbCard.value?.type_code === 'enemy')
watch(isEnemy, (ok) => { if (!ok) emit('missing') }, { immediate: true })
</script>

<template>
  <!-- data-image-id: hovering opens the card overlay with the whole card; it shows above the focus
       screen this sits in (data-card-overlay-above), as the thumbnail it replaces did -->
  <!-- The width goes on a wrapper: SceneEnemyFace hands its caller's attributes (class included) to
       its frame <img>, so a class here would size the image, not the face. -->
  <span v-if="isEnemy" class="scene-enemy">
  <SceneEnemyFace
    focus
    :image="cardImage(artId)"
    :enemy="enemy"
    :attacking="threat"
    :data-image-id="artId"
    data-card-overlay-above="true"
  />
  </span>
</template>

<style scoped>
/* the focus stage sizes it: as wide as its pane */
.scene-enemy {
  display: block;
  --scene-face-width: 100%;
}
</style>
