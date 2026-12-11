<script lang="ts" setup>
/* An enemy as a wide scene card, composed (sceneEnemy.ts): the shared frame over the art cut from the
 * card's own image, the engine's fight/health/evade on it and the attack as discs. Without the frame
 * (a local-only asset) this tells its parent, which then shows the ordinary card. */
import { computed, watch } from 'vue'
import SceneEnemyArt from '@/arkham/components/SceneEnemyArt.vue'
import SceneEnemyDiscs from '@/arkham/components/SceneEnemyDiscs.vue'
import SceneEnemyStats from '@/arkham/components/SceneEnemyStats.vue'
import { cardImage } from '@/arkham/cardImages'
import { enemyHealthReading } from '@/arkham/enemyHealth'
import { markSceneEnemyFrameMissing, sceneEnemyFrame } from '@/arkham/sceneEnemy'
import type { Enemy } from '@/arkham/types/Enemy'
import { useDbCardStore } from '@/stores/dbCards'

const props = defineProps<{
  /** The art id of the side showing, as cardArt / resolveEntityArtId give it (e.g. 01121b). */
  artId: string
  /** The enemy in play, for its stats and attack; without one the frame shows no numbers. */
  enemy?: Enemy | null
  /** The scenario acting on you through this enemy: the --threat ring breathes on the discs. */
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
  <div
    v-if="frame"
    class="scene-enemy"
    :data-image-id="artId"
    data-card-overlay-above="true"
  >
    <SceneEnemyArt :image="cardImage(artId)" />
    <!-- data-fallback-chain: this image handles its own failure (the parent falls back to the card),
         so the global localized-image fallback must not swap in an English path that does not exist. -->
    <img class="scene-enemy__frame" :src="frame" alt="" data-fallback-chain="" @error="markSceneEnemyFrameMissing()" />
    <SceneEnemyStats
      :fight="enemy?.modifiedFight"
      :health="enemy?.modifiedHealth"
      :evade="enemy?.modifiedEvade"
      :printedFight="enemy?.printedFight"
      :printedEvade="enemy?.printedEvade"
      :reading="enemy ? enemyHealthReading(enemy) : undefined"
    />
    <SceneEnemyDiscs :damage="enemy?.healthDamage" :horror="enemy?.sanityDamage" :threat="threat" />
  </div>
</template>

<style scoped>
/* Sizes are in card widths (cqw) so one rule fits the focus card and anything smaller. */
.scene-enemy {
  position: relative;
  container-type: inline-size;
  width: 100%;
  border-radius: 10px;
}

/* the body: in flow, so it gives the card its height; above the art (later, both positioned) */
.scene-enemy__frame {
  position: relative;
  display: block;
  width: 100%;
  height: auto;
}
</style>
