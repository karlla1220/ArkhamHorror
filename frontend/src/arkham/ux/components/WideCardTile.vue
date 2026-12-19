<script lang="ts" setup>
/* A choice row (AGENTS.md, Screen rules: text choices): the card art crop on the
 * left (same 1.9 box as HudCardTile), or an icon where the choice has no card, then
 * the title and one line under it. One height for every row whatever it holds, so
 * lists line up and a row never grows: the title takes two lines when nothing is
 * under it, one when something is; the line under it is cut, the hover overlay
 * shows the card. Shared by every list of choices. */
import { computed } from 'vue'
import { artCrop } from '@/arkham/cardImages'
import LineIcon from '@/arkham/ux/components/LineIcon.vue'

const props = withDefaults(
  defineProps<{
    title: string
    /** The title as rich text (icons, a label's markup); `title` still names the row. */
    titleHtml?: string | null
    image?: string | null
    /** A glyph in the art slot when there is no image: every row keeps the slot. */
    icon?: string | null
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
    /** The title's `(비용)`, HTML (action and use icons). After the title; cut first when the line is full. */
    costHtml?: string | null
    /** Short facts beside the title (차례당 1회, a use's icon and count), HTML; on a narrow row they are cut. */
    tags?: string[] | null
    /** The art wears a magnifier, and a press on it opens the card view (emit 'zoom'), not the row. */
    zoom?: boolean
  }>(),
  {
    titleHtml: null,
    image: null,
    icon: null,
    meta: null,
    kind: null,
    overlayId: undefined,
    sideways: false,
    dashed: false,
    badge: null,
    tone: null,
    note: null,
    descHtml: null,
    costHtml: null,
    tags: null,
    zoom: false,
  },
)
const emit = defineEmits<{ zoom: [] }>()
function onArt(e: MouseEvent) {
  if (!props.zoom) return
  e.stopPropagation()
  emit('zoom')
}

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
      { 'wide-tile--dashed': dashed, 'wide-tile--sub': meta || descHtml, 'wide-tile--icon': !image },
    ]"
    :data-image-id="overlayId"
    :data-sideways="sideways ? 'true' : undefined"
    :data-card-overlay-above="overlayId ? 'true' : undefined"
    data-delay="600"
    :style="paperStyle"
  >
    <span class="wide-tile__art" :class="{ 'wide-tile__art--zoom': zoom && image }" @click="onArt">
      <img v-if="image" :src="image" alt="" draggable="false" :style="{ objectPosition: artCrop(kind, image) }" />
      <span v-if="zoom && image" class="wide-tile__zoom" aria-hidden="true"><LineIcon name="zoom" /></span>
      <span v-else-if="!image" class="wide-tile__icon" aria-hidden="true">{{ icon ?? '◆' }}</span>
    </span>
    <span class="wide-tile__body">
      <span class="wide-tile__head">
        <span v-if="badge" class="wide-tile__badge">{{ badge }}</span>
        <span v-if="titleHtml" class="wide-tile__title" v-html="titleHtml" />
        <span v-else class="wide-tile__title">{{ title }}</span>
        <span v-if="costHtml" class="wide-tile__cost">(<span v-html="costHtml" />)</span>
        <span v-for="tag in tags ?? []" :key="tag" class="wide-tile__tag" v-html="tag" />
      </span>
      <span v-if="meta || descHtml || note" class="wide-tile__sub">
        <span v-if="note" class="wide-tile__note">{{ note }}</span>
        <span v-if="meta">{{ meta }}</span>
        <span v-if="meta && descHtml"> · </span>
        <span v-if="descHtml" v-html="descHtml" />
      </span>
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
  /* One height, not the content's: lists line up and a row never grows. */
  flex-shrink: 0;
  height: 4.25rem;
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

/* A press on the art reads the card (CardViewHost) instead of choosing it; the magnifier sits
   at the art's left, where the fade into the paper has not begun. */
.wide-tile__art--zoom {
  cursor: zoom-in;
}
.wide-tile__zoom {
  position: absolute;
  left: 5px;
  bottom: 5px;
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: #0b0e15;
  border: 1px solid rgba(243, 217, 153, 0.6);
  color: var(--gothic-gold-bright);
  font-size: 12px;
}

/* No card: a narrow slot for the icon, not the art's width left empty, so the words start
   where a reader looks for them. */
.wide-tile--icon {
  grid-template-columns: 3rem 1fr;
}
.wide-tile--icon .wide-tile__art {
  min-height: 0;
  -webkit-mask-image: none;
  mask-image: none;
  border-right: 1px solid rgba(60, 32, 10, 0.28);
}
.wide-tile--icon .wide-tile__icon {
  padding-right: 0;
  font-size: 1rem;
}
.wide-tile--icon .wide-tile__body {
  padding-left: 12px;
}

.wide-tile__icon {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  padding-right: 18%;
  font-size: 1.3rem;
  color: color-mix(in srgb, var(--paper-ink) 55%, transparent);
}

.wide-tile__body {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 2px;
  min-width: 0;
  padding: 5px 10px 5px 26px;
}

.wide-tile__head {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  overflow: hidden;
}
/* Beside a badge a long name ("Use · Trapped" in a phone's dock) has no room: it takes the next line whole. */
.wide-tile__head:has(> .wide-tile__badge) {
  flex-wrap: wrap;
  row-gap: 2px;
}
/* One line: the name stays whole; the cost and tags after it are pushed out and cut at the row's edge. */
.wide-tile__head .wide-tile__title {
  flex: 0 0 auto;
  max-width: 100%;
}
.wide-tile__head :deep(.use-icon) {
  vertical-align: -0.2em;
  margin-right: 1px;
}

/* Two lines when nothing is under it, one when something is. */
.wide-tile__title {
  min-width: 0;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  font-size: 0.86rem;
  font-weight: 700;
  line-height: 1.2;
  color: var(--paper-ink);
  text-shadow: var(--paper-press);
  word-break: keep-all;
}
.wide-tile--sub .wide-tile__title {
  -webkit-line-clamp: 1;
}

.wide-tile__cost {
  flex: none;
  font-size: 0.76rem;
  font-weight: 400;
  color: var(--paper-ink);
  white-space: nowrap;
}
.wide-tile__cost :deep(.action-icon::before) {
  margin-right: 0;
}

.wide-tile__tag {
  flex: none;
  padding: 0 6px;
  border-radius: 999px;
  border: 1px solid rgba(60, 32, 10, 0.45);
  color: var(--paper-ink);
  font-size: 0.66rem;
  font-weight: 500;
  line-height: 1.5;
  white-space: nowrap;
}

.wide-tile__badge {
  flex: none;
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
  margin-right: 5px;
  font-weight: 700;
  color: #5a4020;
}

/* One line under the title: a status, a cost, the rules text; cut where it runs out. */
.wide-tile__sub {
  font-size: 0.72rem;
  font-weight: 500;
  line-height: 1.3;
  color: var(--paper-ink-soft);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.wide-tile__sub :deep(p),
.wide-tile__sub :deep(br) {
  display: inline;
}
</style>
