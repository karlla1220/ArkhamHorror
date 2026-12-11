<script lang="ts" setup>
/* An enemy as a wide scene card: a baked image (frame, name, fight/health/evade, art) with the
 * damage and horror of its attack as parchment discs (SceneEnemyDiscs), and the subtitle as a ribbon
 * the frame has no strip for. Where the image lives and when it is used is sceneEnemy.ts; when it is
 * not there this tells its parent, which then shows the ordinary card. */
import { computed, watch } from 'vue'
import SceneEnemyDiscs from '@/arkham/components/SceneEnemyDiscs.vue'
import { markSceneEnemyMissing, sceneEnemySrc } from '@/arkham/sceneEnemy'
import { useDbCardStore } from '@/stores/dbCards'

const props = defineProps<{
  /** The art id of the side showing, as cardArt / resolveEntityArtId give it (e.g. 01121b). */
  artId: string
  /** The in-play enemy's healthDamage / sanityDamage from the game state; 0 or absent draws no disc. */
  damage?: number | null
  horror?: number | null
  /** The scenario acting on you through this enemy: the --threat ring breathes on the discs. */
  threat?: boolean
}>()

const emit = defineEmits<{ missing: [] }>()

const dbCards = useDbCardStore()
const dbCard = computed(() => dbCards.getDbCard(props.artId) ?? null)
const subname = computed(() => dbCard.value?.subname ?? null)

// Only baked for cards the bake knew as enemies.
const src = computed(() => (dbCard.value?.type_code === 'enemy' ? sceneEnemySrc(props.artId) : null))
watch(src, (ok) => { if (!ok) emit('missing') }, { immediate: true })
</script>

<template>
  <!-- data-image-id: hovering opens the card overlay with the whole card; it shows above the focus
       screen this sits in (data-card-overlay-above), as the thumbnail it replaces did -->
  <div
    v-if="src"
    class="scene-enemy"
    :data-image-id="artId"
    data-card-overlay-above="true"
  >
    <!-- data-fallback-chain: this image handles its own failure (the parent falls back to the card),
         so the global localized-image fallback must not swap in an English path that does not exist. -->
    <img
      class="scene-enemy__art"
      :src="src"
      :alt="dbCard?.name ?? ''"
      data-fallback-chain=""
      @error="markSceneEnemyMissing(artId)"
    />
    <span v-if="subname" class="scene-enemy__sub">{{ subname }}</span>
    <SceneEnemyDiscs :damage="damage" :horror="horror" :threat="threat" />
  </div>
</template>

<style scoped>
/* Sizes are in card widths (cqw) so one rule fits the focus card and anything smaller. */
.scene-enemy {
  --paper:
    radial-gradient(circle at 32% 26%, rgba(255, 236, 190, 0.35) 0%, rgba(255, 226, 170, 0) 60%),
    url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='120' height='120'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='4' seed='14' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0.3  0 0 0 0 0.2  0 0 0 0 0.1  0 0 0 0.6 -0.24'/></filter><rect width='100%25' height='100%25' filter='url(%23n)'/></svg>"),
    url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='200' height='200'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.03' numOctaves='4' seed='3' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0.42  0 0 0 0 0.25  0 0 0 0 0.08  0 0 0 1 -0.6'/></filter><rect width='100%25' height='100%25' filter='url(%23n)'/></svg>"),
    radial-gradient(circle at 40% 35%, #d8b987 0%, #bc9861 100%);
  --ink: var(--gothic-parchment-ink);
  position: relative;
  container-type: inline-size;
  width: 100%;
}

.scene-enemy__art {
  display: block;
  width: 100%;
  height: auto;
  border-radius: 10px;
}

/* The frame has no subtitle strip: a paper ribbon hangs under the name, over the star medallion. */
.scene-enemy__sub {
  position: absolute;
  top: 8cqw;
  left: 50%;
  transform: translateX(-50%);
  max-width: 60%;
  padding: 0.5cqw 3cqw 0.6cqw;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font: 700 3.5cqw / 1.2 var(--gothic-serif);
  color: var(--ink);
  background: var(--paper);
  border-radius: 0.8cqw;
  box-shadow:
    inset 0 0 0 0.3cqw color-mix(in srgb, var(--ink) 80%, transparent),
    inset 0 0 0 0.6cqw rgba(255, 240, 210, 0.35),
    0 0.5cqw 1.2cqw rgba(0, 0, 0, 0.6);
}

</style>
