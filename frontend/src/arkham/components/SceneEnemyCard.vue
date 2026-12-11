<script lang="ts" setup>
/* An enemy as a wide scene card in the focus stage: the same face as on the map (SceneEnemyFace), at
 * the pane's width. Without the frame (a local-only asset) this tells its parent, which then shows
 * the ordinary card. */
import { computed, watch } from 'vue'
import SceneEnemyFace from '@/arkham/components/SceneEnemyFace.vue'
import { cardImage } from '@/arkham/cardImages'
import { sceneEnemyFrame } from '@/arkham/sceneEnemy'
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
const frame = computed(() => (dbCard.value?.type_code === 'enemy' ? sceneEnemyFrame() : null))
watch(frame, (ok) => { if (!ok) emit('missing') }, { immediate: true })
</script>

<template>
  <!-- data-image-id: hovering opens the card overlay with the whole card; it shows above the focus
       screen this sits in (data-card-overlay-above), as the thumbnail it replaces did -->
  <SceneEnemyFace
    v-if="frame"
    class="scene-enemy"
    focus
    :frame="frame"
    :image="cardImage(artId)"
    :enemy="enemy"
    :attacking="threat"
    :data-image-id="artId"
    data-card-overlay-above="true"
  />
</template>

<style scoped>
/* the focus stage sizes it: as wide as its pane */
.scene-enemy {
  --scene-face-width: 100%;
}
</style>
