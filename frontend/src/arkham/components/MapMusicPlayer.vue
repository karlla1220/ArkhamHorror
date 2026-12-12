<script lang="ts" setup>
/* The scenario soundtrack's player, on the map's bottom-right corner as a card of its own,
 * the way a location sits on the map: the chapter's name on top, the YouTube player as
 * its art (16:9, 200px high, as YouTube's embed rules ask it to be seen), and the
 * viewer's play/pause and volume under it, with the artist's credit.
 *
 * It is always rendered while the map is (hidden when nothing plays) so the iframe made
 * in `host` is never moved or remade by a re-render; what it plays comes from music.ts. */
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
      <a class="map-music__credit" :href="link" target="_blank" rel="noopener" :title="t('hud.music.credit', { artist: 'Romain Giovanni' })">
        Romain Giovanni
      </a>
    </div>
  </section>
</template>

<style scoped>
/* 356x200 player + a 24px title band + a 36px control row + the frame: 272px high, which
   Scenario.vue's tray clears. */
.map-music {
  position: absolute;
  right: 12px;
  bottom: 12px;
  z-index: 25;
  width: 364px;
  padding: 4px;
  border-radius: 6px;
  background: linear-gradient(180deg, color-mix(in srgb, var(--usable) 22%, var(--background-dark)), var(--background-dark) 40%);
  border: 1px solid color-mix(in srgb, var(--usable) 45%, transparent);
  box-shadow: 0 6px 18px rgb(0 0 0 / 0.55);
  color: var(--title);
}
.map-music:not(.map-music--shown) {
  display: none;
}
.map-music__title {
  display: flex;
  align-items: center;
  gap: 6px;
  height: 24px;
  padding: 0 6px;
  font-family: Teutonic, serif;
  font-size: 15px;
  color: var(--usable);
}
.map-music__name {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.map-music__art {
  width: 356px;
  height: 200px;
  border-radius: 3px;
  overflow: hidden;
  background: #000;
}
.map-music__art :deep(iframe) {
  display: block;
  width: 356px;
  height: 200px;
  border: 0;
}
.map-music__controls {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 36px;
  padding: 0 4px;
}
.map-music__toggle {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 1px solid color-mix(in srgb, var(--usable) 50%, transparent);
  border-radius: 50%;
  background: transparent;
  color: var(--usable);
  cursor: pointer;
}
.map-music__toggle:hover {
  color: var(--hovered);
  border-color: var(--hovered);
}
.map-music__toggle svg {
  width: 12px;
  height: 12px;
  fill: currentColor;
}
.map-music__volume {
  flex: 1;
  min-width: 0;
  accent-color: var(--usable);
}
.map-music__credit {
  font-size: 11px;
  color: var(--title);
  opacity: 0.7;
  text-decoration: none;
  white-space: nowrap;
}
.map-music__credit:hover {
  opacity: 1;
  text-decoration: underline;
}
</style>
