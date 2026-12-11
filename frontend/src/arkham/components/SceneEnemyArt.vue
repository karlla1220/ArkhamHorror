<script lang="ts" setup>
/* An enemy card's art under the scene frame: the card's own image, its art box (x 15..735, y from
 * 600 of a 750x1050 card) at 1.597 frame units a card pixel, its centre at the frame's x 382, its top
 * under the frame's bar (y 166 of the 765x657 frame). Lays itself over the box it is put in (absolute,
 * inset 0); sizes are in frame widths (cqw, 1 frame unit = 100/765 cqw). Card images come at two
 * aspects (ko scans 750x1050, the others 423x600), so the vertical cut follows the image loaded. */
import { ref } from 'vue'

defineProps<{ image: string }>()

const ratio = ref(1050 / 750)
function onLoad(e: Event) {
  const img = e.target as HTMLImageElement
  if (img.naturalWidth) ratio.value = img.naturalHeight / img.naturalWidth
}
</script>

<template>
  <span class="scene-art" :style="{ '--card-ratio': ratio }">
    <span class="scene-art__box">
      <img :src="image" alt="" draggable="false" @load="onLoad" />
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

/* under the bar: above it the frame is open around the diamonds, and that stays see-through */
.scene-art__box {
  position: absolute;
  inset: 21.7cqw 0 0;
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
</style>
