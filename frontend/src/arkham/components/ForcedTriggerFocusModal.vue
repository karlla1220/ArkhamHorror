<script lang="ts" setup>
/* The surface 'forcedTriggers': a question holding only forced abilities. By the rules
 * there is nothing to decide but, with several, which resolves first; the backend still
 * asks (one button for one), so the centre shows what is about to happen. One: its card,
 * its text and 계속. Several: one tile each, picked in the order they resolve. */
import FocusStage from '@/arkham/components/FocusStage.vue'
import WideCardTile from '@/arkham/components/WideCardTile.vue'
import { computed, inject, ref, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useActionHub } from '@/arkham/composables/useActionHub'
import { useBoardHighlight } from '@/arkham/composables/useBoardHighlight'
import {
  forcedFaceHtml,
  forcedParagraphsHtml,
  formatChoiceDescriptionHtml,
  choiceRowTitle,
  resolveEntityOverlayImageId,
  resolveEntityThumbnailUrl,
} from '@/arkham/interpreter/choiceDisplay'
import { choicesOf, type InterpretedChoice } from '@/arkham/interpreter'
import type { Game } from '@/arkham/types/Game'
import { useDbCardStore } from '@/stores/dbCards'

const props = defineProps<{
  game: Game
  playerId: string
}>()

const emit = defineEmits<{
  choose: [index: number]
}>()

const { t, te } = useI18n()
const dbCards = useDbCardStore()
const highlight = useBoardHighlight()
const minimized = ref(false)
const uiLock = inject<Ref<boolean>>('uiLock', ref(false))
const { hub } = useActionHub(() => props.game, () => props.playerId)

const visible = computed(() => !uiLock.value && hub.value.surface === 'forcedTriggers')
const items = computed(() => (visible.value ? choicesOf(hub.value, 'trigger') : []))
const single = computed(() => (items.value.length === 1 ? items.value[0] : null))

function title(item: InterpretedChoice): string {
  return choiceRowTitle(item, props.game, dbCards, t, te)
}
// Most forced abilities come with no engine tooltip, so the description is the source card's
// whole text, its paragraphs joined by ' · ' (spawn, forced, ...). Here it is the forced
// ability that fires: keep what follows the forced keyword ('강제 -', which the eyebrow
// already says) in the paragraphs that open with it, or all of the text when none do.
function descHtml(item: InterpretedChoice): string | null {
  const html = formatChoiceDescriptionHtml(item, t, dbCards)
  if (!html || item.ability?.tooltip) return html
  const words = [t('Forced'), 'Forced']
  return forcedFaceHtml(props.game, dbCards, item.sourceRef, words) ?? forcedParagraphsHtml(html, words)
}
function image(item: InterpretedChoice, width?: number): string | null {
  return (
    resolveEntityThumbnailUrl(props.game, item.sourceRef, width) ??
    resolveEntityThumbnailUrl(props.game, item.targetRef, width)
  )
}
function overlayId(item: InterpretedChoice): string | undefined {
  return resolveEntityOverlayImageId(props.game, item.sourceRef) ?? resolveEntityOverlayImageId(props.game, item.targetRef)
}

function choose(index: number) {
  highlight.clearHover()
  emit('choose', index)
}
</script>

<template>
  <FocusStage
    v-if="visible && items.length > 0"
    v-model:minimized="minimized"
    class="forced-trigger-stage"
    :variant="single ? 'scene' : 'full'"
    tone="threat"
    :label="t('hud.dock.forcedHeader')"
    :eyebrow="t('hud.dock.forcedBadge')"
    :title="single ? title(single) : t('hud.dock.forcedHeader')"
    :question="hub.envelope?.rawQuestion"
  >
    <!-- One forced trigger is the scenario acting on you, as a reveal is: drawn the same way
         (the board steps back, the card in a red halo on the left, its text, 계속 →).
         Several are a choice of order, so they keep the choice modal. -->
    <template v-if="single && image(single)" #card>
      <div class="ftf-card-pane">
        <img
          :src="image(single)!"
          :data-image-id="overlayId(single)"
          data-card-overlay-above="true"
          alt=""
          class="ftf-card"
          draggable="false"
          @mouseenter="highlight.setHoverIds(single.highlightIds)"
          @mouseleave="highlight.clearHover()"
        />
      </div>
    </template>

    <template v-if="single">
      <div v-if="descHtml(single)" class="ftf-rules" v-html="descHtml(single)" />
    </template>
    <template v-else>
      <p class="ftf-desc">{{ t('hud.dock.forcedOrder') }}</p>
      <div class="ftf-list">
        <WideCardTile
          v-for="item in items"
          :key="item.index"
          :title="title(item)"
          :image="image(item, 130)"
          :overlay-id="overlayId(item)"
          :badge="t('hud.dock.forcedBadge')"
          tone="forced"
          :note="item.sourceRef?.isGhost ? t('hud.dock.resolving') : null"
          :desc-html="descHtml(item)"
          @mouseenter="highlight.setHoverIds(item.highlightIds)"
          @mouseleave="highlight.clearHover()"
          @click="choose(item.index)"
        />
      </div>
    </template>

    <template v-if="single" #actions>
      <button type="button" class="fs-primary ftf-continue-btn" @click="choose(single.index)">
        {{ t('hud.revealModal.continue') }} →
      </button>
    </template>
  </FocusStage>
</template>

<style scoped>
/* As CardRevealFocusModal's threat card: a static red halo (a gradient, not a filter) and a
   red ring, at the reveal's sizes. */
.ftf-card-pane {
  position: relative;
  isolation: isolate;
  display: flex;
  align-items: center;
  justify-content: center;
}
.ftf-card-pane::before {
  content: '';
  position: absolute;
  inset: -44px -48px;
  z-index: -1;
  background: radial-gradient(
    closest-side,
    color-mix(in oklch, var(--threat) 55%, transparent) 30%,
    rgba(0, 0, 0, 0.74) 64%,
    transparent 100%
  );
  pointer-events: none;
}
.ftf-card {
  display: block;
  width: 280px;
  height: auto;
  border-radius: 14px;
  border: 2px solid var(--threat);
  box-shadow: 0 6px 14px rgba(0, 0, 0, 0.55);
}
@media (max-width: 1100px) {
  .ftf-card { width: 200px; }
}
.ftf-rules {
  font-size: 0.98rem;
  line-height: 1.62;
  word-break: keep-all;
}
.ftf-continue-btn {
  min-width: 170px;
}
.ftf-desc {
  margin: 0;
  line-height: 1.5;
}
.ftf-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 10px;
}
</style>
