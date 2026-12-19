<script lang="ts" setup>
/* An enemy card's art under the scene card's bar frame: the card's own image, its art box (x 15..735,
 * y from 600 of a 750x1050 card) at 1.597 frame units a card pixel, its centre at the frame's x 382,
 * its top at the frame's top (765x655). Lays itself over the box it is put in (absolute, inset 0);
 * sizes are in frame widths (cqw, 1 frame unit = 100/765 cqw). Card images come at two aspects (ko
 * scans 750x1050, the others 423x600), so the vertical cut follows the image loaded. A landscape
 * enemy (Subject 8L-08, The Blob That Ate Everything) is nearly all art: wider than the frame, its
 * title banner cut off above, its middle in view. One with its art at the top (enemyArt.ts) is cut
 * from there. */
import { ref } from 'vue'
import { enemyArtImage, enemyArtPlace } from '@/arkham/enemyArt'

defineProps<{ image: string }>()

const ratio = ref(1050 / 750)
function onLoad(e: Event) {
  const img = e.target as HTMLImageElement
  if (img.naturalWidth) ratio.value = img.naturalHeight / img.naturalWidth
}
</script>

<template>
  <span class="scene-art" :class="{ 'scene-art--landscape': ratio < 1, 'scene-art--top': enemyArtPlace(image) === 'top' }" :style="{ '--card-ratio': ratio }">
    <span class="scene-art__box">
      <img :src="enemyArtImage(image)" alt="" draggable="false" @load="onLoad" />
    </span>
  </span>
</template>

<style scoped>
.scene-art {
  position: absolute;
  inset: 0;
  container-type: inline-size;
  overflow: hidden;
  border-radius: inherit;
  pointer-events: none;
}

.scene-art__box {
  position: absolute;
  inset: 0;
  overflow: hidden;
}

/* the card 1198 frame units wide (156.57cqw), its art's top (600/1050 of its height) at the box's top */
.scene-art__box img {
  position: absolute;
  left: -28.35cqw;
  top: calc(-89.47cqw * var(--card-ratio));
  width: 156.57cqw;
  max-width: none;
}

.scene-art--top .scene-art__box img {
  top: 0;
}

/* landscape: 140% of the frame wide, centred, its top 12% (the title banner) above the box */
.scene-art--landscape .scene-art__box img {
  left: -20cqw;
  top: calc(-140cqw * var(--card-ratio) * 0.12);
  width: 140cqw;
}
</style>
