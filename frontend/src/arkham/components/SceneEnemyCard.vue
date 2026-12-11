<script lang="ts" setup>
/* An enemy as a wide scene card: a baked image (frame, name, fight/health/evade, art) with the
 * damage and horror of its attack drawn here as parchment discs, and the subtitle as a ribbon the frame
 * has no strip for. The baked images are local Korean assets (public/img/arkham/ko/scene/enemy/<art>.webp,
 * gitignored, baked outside this repo), so this only shows in Korean and tells its parent when the image is not there; the
 * parent then shows the ordinary card. */
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { imgsrc } from '@/arkham/helpers'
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

const { t } = useI18n()
const dbCards = useDbCardStore()

const dbCard = computed(() => dbCards.getDbCard(props.artId) ?? null)
const damage = computed(() => props.damage ?? 0)
const horror = computed(() => props.horror ?? 0)
const subname = computed(() => dbCard.value?.subname ?? null)

const failed = ref(false)
watch(() => props.artId, () => { failed.value = false })
// Local-only files sit in this app's own public folder, never on the asset host (CDN), so the path is same-origin.
const src = computed(() => `${import.meta.env.BASE_URL}img/arkham/ko/scene/enemy/${props.artId}.webp`)
const stamps = {
  '--stamp-damage': `url(${imgsrc('icons/health-icon.png')})`,
  '--stamp-horror': `url(${imgsrc('icons/horror-icon.png')})`,
}

// Only baked for Korean, and only for cards the bake knew as enemies.
const usable = computed(
  () => !failed.value && (localStorage.getItem('language') || 'en') === 'ko' && dbCard.value?.type_code === 'enemy',
)
watch(usable, (ok) => { if (!ok) emit('missing') }, { immediate: true })

function onError() {
  failed.value = true
}
</script>

<template>
  <!-- data-image-id: hovering opens the card overlay with the whole card; it shows above the focus
       screen this sits in (data-card-overlay-above), as the thumbnail it replaces did -->
  <div
    v-if="usable"
    class="scene-enemy"
    :class="{ 'scene-enemy--threat': threat }"
    :style="stamps"
    :data-image-id="artId"
    data-card-overlay-above="true"
  >
    <!-- data-fallback-chain: this image handles its own failure (the parent falls back to the card),
         so the global localized-image fallback must not swap in an English path that does not exist. -->
    <img class="scene-enemy__art" :src="src" :alt="dbCard?.name ?? ''" data-fallback-chain="" @error="onError" />
    <span v-if="subname" class="scene-enemy__sub">{{ subname }}</span>
    <span
      v-if="damage > 0"
      class="scene-enemy__disc scene-enemy__disc--damage"
      :aria-label="`${t('hud.damage.addDamage')} ${damage}`"
    ><i aria-hidden="true" /><b>{{ damage }}</b></span>
    <span
      v-if="horror > 0"
      class="scene-enemy__disc scene-enemy__disc--horror"
      :aria-label="`${t('hud.damage.addHorror')} ${horror}`"
    ><i aria-hidden="true" /><b>{{ horror }}</b></span>
  </div>
</template>

<style scoped>
/* Sizes are in card widths (cqw) so one rule fits the focus card and anything smaller.
 * Values come from the tuning bench the user settled on (disc, ink stamp, white number with an ink outline). */
.scene-enemy {
  --disc: 14.5cqw;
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

.scene-enemy__disc {
  --kind: color-mix(in oklch, var(--health) 72%, var(--ink));
  position: absolute;
  bottom: 3cqw;
  left: 3cqw;
  display: grid;
  place-items: center;
  width: var(--disc);
  height: var(--disc);
  border-radius: 50%;
  background: var(--paper);
  box-shadow:
    inset 0 0 0 0.4cqw color-mix(in srgb, var(--kind) 45%, var(--ink)),
    inset 0 0 0 0.75cqw rgba(255, 240, 210, 0.21),
    inset 0.18cqw 0.24cqw 0.42cqw rgba(255, 246, 222, 0.17),
    inset -0.24cqw -0.3cqw 0.54cqw rgba(70, 36, 8, 0.17),
    0 0.3cqw 0.8cqw rgba(0, 0, 0, 0.53);
}

.scene-enemy__disc--horror {
  --kind: color-mix(in oklch, var(--sanity) 62%, var(--ink));
  left: auto;
  right: 3cqw;
}

/* The kind's icon as an ink stamp under the number. */
.scene-enemy__disc i {
  grid-area: 1 / 1;
  width: 78%;
  height: 78%;
  background: var(--kind);
  opacity: 0.82;
  mask: var(--stamp-damage) center / contain no-repeat;
}

.scene-enemy__disc--horror i {
  mask-image: var(--stamp-horror);
}

/* Like the card's own fight/health/evade numbers: white with an ink outline. */
.scene-enemy__disc b {
  grid-area: 1 / 1;
  /* The stamp's opacity and mask make it a stacking context, painted after in-flow content: without
     a position of its own the number would sit under the stamp. */
  position: relative;
  /* The app's Typewriter face, as on the location discs (one weight: no synthesized bold). */
  font: 400 calc(var(--disc) * 0.53) / 1 Typewriter, 'Times New Roman', serif;
  color: #fbf3e2;
  -webkit-text-stroke: 1cqw var(--ink);
  paint-order: stroke fill;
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

/* The app's threat language (tokens.css --threat, the reveal's red-into-black halo): a dark-red
 * ring, a low ember, darkness seeping out, one slow breath. No bounce: ominous, not loud. */
.scene-enemy__disc::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.6s;
}

.scene-enemy--threat .scene-enemy__disc::after {
  opacity: 1;
  animation: scene-enemy-breathe 3.6s ease-in-out infinite;
  box-shadow:
    inset 0 0 0 0.45cqw var(--threat),
    inset 0 0 2.4cqw color-mix(in oklch, var(--threat) 38%, transparent),
    0 0 0 0.45cqw color-mix(in oklch, var(--threat) 55%, black),
    0 0 2.85cqw 0.76cqw color-mix(in oklch, var(--threat) 60%, transparent),
    0 0 7.6cqw 2.85cqw rgba(0, 0, 0, 0.52);
}

@keyframes scene-enemy-breathe {
  50% { opacity: 0.55; }
}

@media (prefers-reduced-motion: reduce) {
  .scene-enemy--threat .scene-enemy__disc::after { animation: none; }
  .scene-enemy__disc::after { transition: none; }
}
</style>
