<script lang="ts" setup>
/* The card view: a card's whole face and the buttons of the choices it is part of.
 * Touch has no hover, so a tap opens this where a mouse gets the hover overlay. It
 * looks like the reveal screen (CardRevealFocusModal): the card over a dark halo,
 * a thin gold rule, whose card it is, the name, type and traits, rules, flavour,
 * then the buttons and Close.
 *
 * Opening it is screen state only: it asks nothing and shows nothing the backend
 * has not said. Its buttons are the seat's own choices on this card
 * (choicesForEntity), so pressing one is the same answer as pressing the card. */
import { computed, toRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { cardImage } from '@/arkham/cardImages'
import { useCardText } from '@/arkham/composables/useCardText'
import { formatChoiceTitle } from '@/arkham/interpreter/choiceDisplay'
import type { InterpretedChoice } from '@/arkham/interpreter'
import type { Game } from '@/arkham/types/Game'
import { useDbCardStore } from '@/stores/dbCards'

const props = withDefaults(
  defineProps<{
    game: Game
    code: string
    eyebrow?: string
    choices?: InterpretedChoice[]
    flipped?: boolean
  }>(),
  { eyebrow: '', choices: () => [], flipped: false },
)
const emit = defineEmits<{ choose: [index: number]; close: [] }>()

const { t } = useI18n()
const dbCards = useDbCardStore()
const text = useCardText(toRef(props, 'code'), toRef(props, 'flipped'))
const image = computed(() => cardImage(text.cleanCode.value))
const meta = computed(() => [text.typeLabel.value, text.traits.value].filter(Boolean).join(' · '))
// A commit names its verb: the choice's own title is the card's name, already the heading.
const labelOf = (c: InterpretedChoice) =>
  c.kind === 'commit' ? t('hud.skillTest.commit') : c.kind === 'uncommit' ? t('hud.skillTest.uncommit') : formatChoiceTitle(c, props.game, dbCards, t)
const buttons = computed(() => props.choices.map((c) => ({ index: c.index, label: labelOf(c) })))

function choose(index: number) {
  emit('choose', index)
  emit('close')
}
</script>

<template>
  <Teleport to="body">
    <div class="card-sheet" role="dialog" aria-modal="true" :aria-label="text.title.value" data-card-sheet>
      <button type="button" class="card-sheet__backdrop" :aria-label="t('hud.cardSheet.close')" @click="emit('close')" />
      <div class="card-sheet__body">
        <div class="card-sheet__art">
          <slot name="art"><img :src="image" :alt="text.title.value" class="card-sheet__img" draggable="false" /></slot>
        </div>
        <div class="card-sheet__text">
          <span v-if="eyebrow" class="card-sheet__eyebrow">{{ eyebrow }}</span>
          <h2 class="card-sheet__title">{{ text.title.value }}</h2>
          <span v-if="text.subname.value" class="card-sheet__subname">{{ text.subname.value }}</span>
          <span v-if="meta" class="card-sheet__meta">{{ meta }}</span>
          <div v-if="text.textHtml.value" class="card-sheet__rules" v-html="text.textHtml.value" />
          <blockquote v-if="text.flavor.value" class="card-sheet__flavor">{{ text.flavor.value }}</blockquote>
        </div>
        <div class="card-sheet__actions">
          <button
            v-for="b in buttons"
            :key="b.index"
            type="button"
            class="card-sheet__action"
            :data-choice-index="b.index"
            @click="choose(b.index)"
          >
            {{ b.label }}
          </button>
          <button type="button" class="card-sheet__close" @click="emit('close')">{{ t('hud.cardSheet.close') }}</button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.card-sheet {
  position: fixed;
  inset: 0;
  z-index: 1300;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--gothic-gold-bright);
}
.card-sheet__backdrop {
  position: absolute;
  inset: 0;
  border: 0;
  padding: 0;
  background: rgba(4, 6, 10, 0.88);
  cursor: default;
}
.card-sheet__body {
  position: relative;
  display: grid;
  grid-template-columns: auto minmax(0, 340px);
  grid-template-areas: 'art text' 'art actions';
  gap: 16px 28px;
  max-width: min(760px, 94vw);
  max-height: 92vh;
  pointer-events: none;
  text-shadow: 0 2px 8px rgba(0, 0, 0, 0.9);
}
.card-sheet__art,
.card-sheet__actions {
  pointer-events: auto;
}
.card-sheet__art {
  grid-area: art;
  position: relative;
  isolation: isolate;
  align-self: center;
}
/* The reveal screen's static halo: a gradient, not a filter, so nothing re-rasterises. */
.card-sheet__art::before {
  content: '';
  position: absolute;
  inset: -24px -30px;
  z-index: -1;
  background: radial-gradient(closest-side, rgba(0, 0, 0, 0.78) 45%, transparent 100%);
}
.card-sheet__img {
  display: block;
  width: 280px;
  aspect-ratio: var(--card-aspect, 0.705);
  object-fit: cover;
  border-radius: 10px;
  box-shadow: 0 14px 36px rgba(0, 0, 0, 0.75);
}
.card-sheet__text {
  grid-area: text;
  align-self: end;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding-left: 14px;
  border-left: 1px solid color-mix(in srgb, var(--usable) 45%, transparent);
  overflow-y: auto;
  pointer-events: auto;
}
.card-sheet__eyebrow {
  font-size: 0.78rem;
  font-weight: 700;
  color: #e7c6a0;
}
.card-sheet__title {
  margin: 0;
  font-family: var(--gothic-serif);
  font-size: 1.5rem;
  line-height: 1.15;
}
.card-sheet__subname,
.card-sheet__meta {
  font-size: 0.78rem;
  opacity: 0.8;
}
.card-sheet__rules {
  font-size: 0.85rem;
  line-height: 1.55;
}
.card-sheet__flavor {
  margin: 0;
  font-size: 0.78rem;
  font-style: italic;
  opacity: 0.7;
}
.card-sheet__actions {
  grid-area: actions;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.card-sheet__action,
.card-sheet__close {
  min-height: 44px;
  padding: 0 16px;
  border-radius: 8px;
  font-size: 1rem;
  font-weight: 800;
  color: var(--gothic-gold-bright);
  cursor: pointer;
}
.card-sheet__action {
  border: 1px solid color-mix(in oklch, var(--usable) 80%, white);
  background: linear-gradient(180deg, color-mix(in oklch, var(--usable) 55%, black), color-mix(in oklch, var(--usable) 38%, black));
  box-shadow: inset 0 1px 0 color-mix(in oklch, white 25%, transparent), 0 8px 24px rgba(0, 0, 0, 0.55);
}
.card-sheet__close {
  border: 1px solid var(--gothic-brass);
  background: var(--gothic-btn-bg);
}

/* Phone: stacked, the card on top and the buttons at the foot of the screen. */
@media (max-width: 800px) {
  .card-sheet {
    align-items: stretch;
  }
  .card-sheet__body {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto minmax(0, 1fr) auto;
    grid-template-areas: 'art' 'text' 'actions';
    gap: 14px;
    width: 100%;
    max-width: none;
    max-height: none;
    padding: 56px 22px 18px;
    box-sizing: border-box;
  }
  .card-sheet__art {
    justify-self: center;
  }
  .card-sheet__img {
    width: 196px;
  }
  .card-sheet__text {
    align-self: start;
  }
}
</style>
