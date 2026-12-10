<script lang="ts" setup>
/* A target / trigger choice drawn like a HUD tile: the card art crop on the
 * left (same 1.9 box as HudCardTile), the translated name and a status line on
 * the right. Shared by every "pick a target" surface. */
withDefaults(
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
</script>

<template>
  <button
    type="button"
    class="wide-tile"
    :class="[kind && `wide-tile--${kind}`, tone && `wide-tile--tone-${tone}`, { 'wide-tile--dashed': dashed }]"
    :data-image-id="overlayId"
    :data-sideways="sideways ? 'true' : undefined"
    :data-card-overlay-above="overlayId ? 'true' : undefined"
    data-delay="600"
  >
    <span class="wide-tile__art">
      <img v-if="image" :src="image" alt="" draggable="false" />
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
  border-radius: 7px;
  border: 1px solid rgba(196, 169, 118, 0.45);
  background: linear-gradient(90deg, #141924, #1b2130);
  color: #f2e8d2;
  text-align: left;
  overflow: hidden;
  cursor: pointer;
  transition: border-color 0.14s ease, box-shadow 0.14s ease;
}

.wide-tile:hover,
.wide-tile:focus-visible {
  border-color: var(--usable);
  box-shadow: 0 0 12px color-mix(in oklch, var(--usable) 30%, transparent);
}

.wide-tile--enemy {
  border-color: rgba(214, 104, 96, 0.6);
}

.wide-tile--tone-forced {
  border-color: rgba(235, 102, 84, 0.72);
}

.wide-tile--tone-reaction {
  border-color: rgba(186, 134, 252, 0.72);
}

.wide-tile--tone-fast {
  border-color: rgba(102, 194, 164, 0.65);
}

.wide-tile--tone-objective {
  border-color: rgba(242, 204, 102, 0.85);
}

.wide-tile--dashed {
  border-style: dashed;
  border-color: rgba(242, 178, 92, 0.75);
}

/* No aspect-ratio here: with a tall text column it would widen the art past its
   grid column and over the text. min-height keeps the one-line tile at 1.9. */
.wide-tile__art {
  position: relative;
  min-width: 0;
  min-height: 57px;
  overflow: hidden;
  background: #0e121a;
}

.wide-tile__art img {
  position: absolute;
  inset: 0 0 0 -14%;
  width: 114%;
  height: 100%;
  object-fit: cover;
  object-position: center 22%;
}

.wide-tile--enemy .wide-tile__art img {
  object-position: center 84%;
}

.wide-tile__art::after {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(90deg, rgba(20, 25, 36, 0) 60%, #141924);
}

.wide-tile__body {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 2px;
  min-width: 0;
  padding: 5px 10px 5px 6px;
}

.wide-tile__title {
  font-size: 0.82rem;
  font-weight: 700;
  line-height: 1.2;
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
  background: rgba(255, 255, 255, 0.14);
  font-size: 0.6rem;
  font-weight: 800;
  line-height: 1.5;
}

.wide-tile--tone-forced .wide-tile__badge {
  background: rgba(235, 86, 68, 0.4);
  color: #ffd3cc;
}

.wide-tile--tone-reaction .wide-tile__badge {
  background: rgba(186, 134, 252, 0.36);
  color: #ebd9ff;
}

.wide-tile--tone-fast .wide-tile__badge {
  background: rgba(102, 194, 164, 0.32);
  color: #c8f7e6;
}

.wide-tile--tone-objective .wide-tile__badge {
  background: rgba(242, 204, 102, 0.34);
  color: #fff0c2;
}

.wide-tile__note {
  font-size: 0.6rem;
  color: rgba(240, 220, 175, 0.78);
}

.wide-tile__desc {
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
  font-size: 0.68rem;
  line-height: 1.3;
  color: rgba(234, 226, 208, 0.86);
  word-break: keep-all;
}

.wide-tile__meta {
  font-size: 0.68rem;
  color: #d8c8a2;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
