<script lang="ts" setup>
/* A target / trigger choice drawn like a HUD tile: the card art crop on the
 * left (same 1.9 box as HudCardTile), the translated name and a status line on
 * the right. Shared by every "pick a target" surface. */
import { computed } from 'vue'
import { artCrop } from '@/arkham/cardImages'

const props = withDefaults(
  defineProps<{
    title: string
    image?: string | null
    meta?: string | null
    kind?: string | null
    overlayId?: string
    sideways?: boolean
    dashed?: boolean
    /** Trigger badge (반응 / 강제 / 신속 …) and its colour family. */
    badge?: string | null
    tone?: string | null
    note?: string | null
    descHtml?: string | null
  }>(),
  {
    image: null,
    meta: null,
    kind: null,
    overlayId: undefined,
    sideways: false,
    dashed: false,
    badge: null,
    tone: null,
    note: null,
    descHtml: null,
  },
)

// Every tile shares one stain texture; shifting it by the title keeps neighbours from showing the same blots.
const paperStyle = computed(() => {
  let h = 0
  for (const c of props.title) h = (h * 31 + c.charCodeAt(0)) | 0
  return { '--paper-x': `${h & 0x1ff}px`, '--paper-y': `${(h >>> 9) & 0x9f}px` }
})
</script>

<template>
  <button
    type="button"
    class="wide-tile"
    :class="[
      kind && `wide-tile--${kind}`,
      tone && `wide-tile--tone-${tone}`,
      { 'wide-tile--dashed': dashed, 'wide-tile--desc': descHtml, 'wide-tile--meta': meta },
    ]"
    :data-image-id="overlayId"
    :data-sideways="sideways ? 'true' : undefined"
    :data-card-overlay-above="overlayId ? 'true' : undefined"
    data-delay="600"
    :style="paperStyle"
  >
    <span class="wide-tile__art">
      <img v-if="image" :src="image" alt="" draggable="false" :style="{ objectPosition: artCrop(kind) }" />
    </span>
    <span class="wide-tile__body">
      <span v-if="badge || note" class="wide-tile__badges">
        <span v-if="badge" class="wide-tile__badge">{{ badge }}</span>
        <span v-if="note" class="wide-tile__note">{{ note }}</span>
      </span>
      <span class="wide-tile__title">{{ title }}</span>
      <span v-if="meta" class="wide-tile__meta">{{ meta }}</span>
      <span v-if="descHtml" class="wide-tile__desc" v-html="descHtml" />
      <slot />
    </span>
  </button>
</template>

<style scoped>
.wide-tile {
  display: grid;
  grid-template-columns: min(40%, 108px) 1fr;
  align-items: stretch;
  min-width: 0;
  padding: 0;
  border-radius: 5px;
  border: 1px solid rgba(60, 32, 10, 0.6);
  background:
    var(--paper-candle-light),
    var(--paper-candle-dark),
    var(--paper-grain) var(--paper-x, 0) var(--paper-y, 0),
    var(--paper-stains) var(--paper-x, 0) var(--paper-y, 0),
    var(--paper-base);
  box-shadow: inset 0 0 14px rgba(50, 24, 6, 0.7), 0 3px 10px rgba(0, 0, 0, 0.8);
  color: var(--paper-ink);
  text-align: left;
  overflow: hidden;
  cursor: pointer;
  transition: border-color 0.14s ease, box-shadow 0.14s ease;
  /* A few fixed heights, not the content's: the target list and the action picker can be
     open together (a target question while an engaged enemy's picker is open), and their
     rows must line up. A longer description is cut; the hover overlay shows the card. */
  height: 3.9rem;
}

.wide-tile--desc {
  height: 5rem;
}

.wide-tile--desc.wide-tile--meta {
  height: 6rem;
}

.wide-tile:hover,
.wide-tile:focus-visible {
  border-color: var(--usable);
  box-shadow: inset 0 0 14px rgba(50, 24, 6, 0.7), 0 0 14px color-mix(in oklch, var(--usable) 45%, transparent);
}

.wide-tile--enemy {
  border-color: rgba(180, 60, 50, 0.75);
}

.wide-tile--tone-forced {
  border-color: rgba(190, 70, 52, 0.85);
}

.wide-tile--tone-reaction {
  border-color: rgba(120, 78, 190, 0.8);
}

.wide-tile--tone-fast {
  border-color: rgba(44, 130, 104, 0.8);
}

.wide-tile--tone-objective {
  border-color: rgba(176, 132, 34, 0.9);
}

.wide-tile--dashed {
  border-style: dashed;
  border-color: rgba(150, 90, 20, 0.85);
}

/* No aspect-ratio here: with a tall text column it would widen the art past its
   grid column and over the text. min-height keeps the one-line tile at 1.9. */
.wide-tile__art {
  position: relative;
  min-width: 0;
  min-height: 57px;
  overflow: hidden;
  /* the art fades into the paper instead of ending at a hard edge */
  -webkit-mask-image: linear-gradient(90deg, #000 0%, #000 55%, transparent 100%);
  mask-image: linear-gradient(90deg, #000 0%, #000 55%, transparent 100%);
}

.wide-tile__art img {
  position: absolute;
  inset: 0 0 0 -14%;
  width: 114%;
  /* the global img reset caps it at 100%, which left the art ending at 86% of its column,
     before the fade reached zero: a hard edge */
  max-width: none;
  height: 100%;
  object-fit: cover;
}

.wide-tile__body {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 2px;
  min-width: 0;
  padding: 5px 10px 5px 26px;
}

.wide-tile__title {
  font-size: 0.86rem;
  font-weight: 700;
  line-height: 1.2;
  color: var(--paper-ink);
  text-shadow: var(--paper-press);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.wide-tile__badges {
  display: flex;
  align-items: center;
  gap: 5px;
}

.wide-tile__badge {
  padding: 0 6px;
  border-radius: 999px;
  background: rgba(36, 20, 6, 0.78);
  color: #f6e3b8;
  font-size: 0.6rem;
  font-weight: 800;
  line-height: 1.5;
}

.wide-tile--tone-forced .wide-tile__badge {
  background: rgba(150, 40, 28, 0.88);
  color: #ffe6e0;
}

.wide-tile--tone-reaction .wide-tile__badge {
  background: rgba(96, 58, 160, 0.88);
  color: #f1e6ff;
}

.wide-tile--tone-fast .wide-tile__badge {
  background: rgba(30, 104, 82, 0.88);
  color: #e0fbf1;
}

.wide-tile--tone-objective .wide-tile__badge {
  background: rgba(140, 100, 20, 0.9);
  color: #fff4d6;
}

.wide-tile__note {
  font-size: 0.6rem;
  font-weight: 600;
  color: #5a4020;
}

.wide-tile__desc {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  font-size: 0.7rem;
  font-weight: 500;
  line-height: 1.3;
  color: var(--paper-ink-soft);
  word-break: keep-all;
}

.wide-tile__meta {
  font-size: 0.7rem;
  font-weight: 500;
  color: var(--paper-ink-soft);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
