<script lang="ts" setup>
/* The scenario soundtrack's player, on the map like a card of its own: Scenario.vue puts it
 * in the stage past the map's right edge at its middle, where it moves and zooms with the
 * map like the cards beside it. The YouTube player is the card (16:9, 200px high at zoom
 * 1), with the chapter's name laid over its top and the viewer's play/pause, volume and
 * the artist's credit over its bottom.
 *
 * It is always rendered while the map is (hidden when nothing plays) so the iframe made
 * in `host` is never moved or remade by a re-render; what it plays comes from music.ts.
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { setMusicHost } from '@/arkham/music'
import { nowPlaying, setUserVolume, togglePause } from '@/arkham/youtubeMusic'

const { t } = useI18n()
const host = ref<HTMLElement | null>(null)
onMounted(() => setMusicHost(host.value))
onBeforeUnmount(() => setMusicHost(null))

const link = computed(() => (nowPlaying.cue ? `https://www.youtube.com/watch?v=${nowPlaying.cue.video}&t=${nowPlaying.cue.start}s` : undefined))
</script>

<template>
  <section
    class="map-music"
    :class="{ 'map-music--shown': nowPlaying.cue }"
    :aria-label="nowPlaying.cue?.title"
    @pointerdown.stop
    @dblclick.stop
    @wheel.stop
  >
    <div class="map-music__title">
      <span class="map-music__note" aria-hidden="true">♪</span>
      <span class="map-music__name">{{ nowPlaying.cue?.title }}</span>
    </div>
    <div ref="host" class="map-music__art"></div>
    <div class="map-music__controls">
      <button
        type="button"
        class="map-music__toggle"
        :aria-label="nowPlaying.paused ? t('hud.music.play') : t('hud.music.pause')"
        :title="nowPlaying.paused ? t('hud.music.play') : t('hud.music.pause')"
        @click="togglePause"
      >
        <svg v-if="nowPlaying.paused" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.5v11l9-5.5z" /></svg>
        <svg v-else viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.5h3v11H4zM9 2.5h3v11H9z" /></svg>
      </button>
      <input
        class="map-music__volume"
        type="range"
        min="0"
        max="100"
        :value="nowPlaying.volume"
        :aria-label="t('hud.music.volume')"
        @input="setUserVolume(Number(($event.target as HTMLInputElement).value))"
      />
      <a class="map-music__credit" :href="link" target="_blank" rel="noopener" :title="t('hud.music.credit', { artist: nowPlaying.cue?.artist })">
        {{ nowPlaying.cue?.artist }}
      </a>
    </div>
  </section>
</template>

<style scoped>
/* The player itself is the card, in the map stage's right padding, at its middle: as wide as
   about three location tiles (--map-music-width, Scenario.vue), 16:9, and at the map's zoom
   like the cards beside it. Everything inside is in em of a font that follows that width, so a
   phone's smaller tiles give a smaller player with the same look. */
.map-music {
  position: absolute;
  right: calc(var(--card-width) / 2);
  top: 50%;
  translate: 0 -50%;
  /* At the map's zoom, like the cards beside it (Scenario.vue sets it on the stage; during a pinch or an
     ease it holds the zoom the gesture started from, setMusicZoom). */
  scale: var(--map-music-zoom, var(--map-zoom, 1));
  transform-origin: right center;
  width: var(--map-music-width);
  height: calc(var(--map-music-width) * 9 / 16);
  font-size: calc(var(--map-music-width) / 22.25);
  border-radius: 6px;
  overflow: hidden;
  background: #000;
  border: 1px solid color-mix(in srgb, var(--usable) 45%, transparent);
  box-shadow: 0 6px 18px rgb(0 0 0 / 0.55);
  color: var(--title);
}
.map-music:not(.map-music--shown) {
  display: none;
}
.map-music__art,
.map-music__art :deep(iframe) {
  display: block;
  width: 100%;
  height: 100%;
  border: 0;
}
/* The overlays: a band of shade at the top and the bottom, the video between them clear. */
.map-music__title,
.map-music__controls {
  position: absolute;
  inset-inline: 0;
  display: flex;
  align-items: center;
  gap: 0.5em;
  padding: 0 0.625em;
  transition: opacity 0.2s;
}
.map-music__title {
  top: 0;
  height: 1.875em;
  background: linear-gradient(180deg, rgb(0 0 0 / 0.8), transparent);
  font-family: Teutonic, serif;
  font-size: 0.94em;
  color: var(--usable);
  pointer-events: none;
}
.map-music__controls {
  bottom: 0;
  height: 2.375em;
  background: linear-gradient(0deg, rgb(0 0 0 / 0.85), transparent);
  opacity: 0.75;
}
.map-music:hover .map-music__controls,
.map-music:focus-within .map-music__controls {
  opacity: 1;
}
.map-music__name {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  text-shadow: 0 1px 2px #000;
}
.map-music__toggle {
  display: grid;
  place-items: center;
  flex: none;
  width: 1.625em;
  height: 1.625em;
  padding: 0;
  border: 1px solid color-mix(in srgb, var(--usable) 60%, transparent);
  border-radius: 50%;
  background: rgb(0 0 0 / 0.4);
  color: var(--usable);
  cursor: pointer;
}
.map-music__toggle:hover {
  color: var(--hovered);
  border-color: var(--hovered);
}
.map-music__toggle svg {
  width: 0.7em;
  height: 0.7em;
  fill: currentColor;
}
.map-music__volume {
  flex: 1;
  min-width: 0;
  accent-color: var(--usable);
}
.map-music__credit {
  font-size: 0.69em;
  color: var(--title);
  opacity: 0.8;
  text-decoration: none;
  white-space: nowrap;
  text-shadow: 0 1px 2px #000;
}
.map-music__credit:hover {
  opacity: 1;
  text-decoration: underline;
}
</style>
