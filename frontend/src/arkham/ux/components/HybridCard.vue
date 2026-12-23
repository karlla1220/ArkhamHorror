<script lang="ts" setup>
/* A pickable card: the printed image (any language) under a translated name /
 * traits ribbon, with the translated rules text on hover. Shared by every
 * "choose a card" surface so they all look and read the same. */
import { computed } from 'vue'
import { cardArt, cardImage, thumbOf } from '@/arkham/cardImages'
import { replaceArkhamDbText } from '@/arkham/helpers'
import { lookupCardName } from '@/arkham/interpreter/choiceDisplay'
import { useDbCardStore } from '@/stores/dbCards'

const props = withDefaults(defineProps<{ code: string; image?: string; name?: string; selected?: boolean }>(), {
  image: undefined,
  name: undefined,
  selected: false,
})

const dbCards = useDbCardStore()
const rec = computed(() => dbCards.getDbCard(props.code.replace(/^c/, '')))
const title = computed(() => props.name ?? lookupCardName(dbCards, props.code, props.code))
const xp = computed(() => rec.value?.xp ?? 0)
const textHtml = computed(() => (rec.value?.text ? replaceArkhamDbText(rec.value.text) : null))
</script>

<template>
  <button
    type="button"
    class="hybrid-card"
    :class="{ 'hybrid-card--selected': selected }"
    :aria-label="title"
    :data-image-id="cardArt(code)"
    data-card-overlay-above="true"
    data-delay="600"
  >
    <img :src="thumbOf(image ?? cardImage(code), 300)" alt="" class="hybrid-card__img" loading="lazy" draggable="false" />
    <span class="hybrid-card__ribbon">
      <b>{{ title }}<template v-if="xp"> ({{ xp }})</template></b>
      <span v-if="rec?.traits || rec?.type_name">{{ rec?.traits || rec?.type_name }}</span>
    </span>
    <span v-if="textHtml" class="hybrid-card__text" aria-hidden="true">
      <b>{{ title }}</b>
      <span v-html="textHtml" />
    </span>
    <span v-if="selected" class="hybrid-card__check" aria-hidden="true">✓</span>
  </button>
</template>

<style scoped>
.hybrid-card {
  position: relative;
  display: block;
  width: 100%;
  padding: 0;
  border: 1px solid rgba(196, 169, 118, 0.35);
  border-radius: 9px;
  overflow: hidden;
  background: #000;
  cursor: pointer;
  transition: transform 0.12s ease, border-color 0.12s ease, box-shadow 0.12s ease;
}

:where(html:not(.finger-input)) .hybrid-card:hover,
.hybrid-card:focus-visible {
  transform: translateY(-2px);
  border-color: var(--usable);
  box-shadow: 0 4px 14px color-mix(in oklch, var(--usable) 25%, transparent);
}

.hybrid-card--selected {
  outline: 2px solid #5ad1a8;
  outline-offset: 1px;
}

.hybrid-card__img {
  display: block;
  width: 100%;
  aspect-ratio: 0.716;
  object-fit: cover;
}

.hybrid-card__ribbon {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  padding: 14px 7px 6px;
  background: linear-gradient(transparent, rgba(8, 10, 12, 0.9) 34%);
  text-align: left;
}

.hybrid-card__ribbon b {
  display: block;
  font-size: 0.82rem;
  line-height: 1.15;
  color: #fff;
}

.hybrid-card__ribbon span {
  display: block;
  font-size: 0.64rem;
  color: #c9c2ae;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* Translated rules text on hover; the full card overlay follows after data-delay. */
.hybrid-card__text {
  position: absolute;
  inset: 0;
  padding: 9px;
  overflow: hidden;
  background: rgba(10, 13, 15, 0.94);
  color: #ece6d6;
  font-size: 0.7rem;
  line-height: 1.45;
  text-align: left;
  word-break: keep-all;
  opacity: 0;
  transition: opacity 0.15s ease;
  pointer-events: none;
}

.hybrid-card__text b {
  display: block;
  margin-bottom: 3px;
  color: #e8d6a3;
}

:where(html:not(.finger-input)) .hybrid-card:hover .hybrid-card__text,
.hybrid-card:focus-visible .hybrid-card__text {
  opacity: 1;
}

.hybrid-card__check {
  position: absolute;
  top: 6px;
  right: 6px;
  display: grid;
  place-items: center;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: #5ad1a8;
  color: #08241a;
  font-size: 0.75rem;
  font-weight: 900;
}
</style>
