<script lang="ts" setup>
/* The triggers that hold the game until they are answered, in the centre.
 *  - 'triggers': a timing window (Lone Wolf as the turn begins). A sheet over the board, which
 *    stays lit and live, with a row per choice and the skip at its foot. What an action window
 *    offers beside everything else stays in the reaction dock (PhaseAndReactionDock).
 *  - 'forcedTriggers': only forced abilities. By the rules there is nothing to decide but, with
 *    several, which resolves first; the backend still asks (one button for one), so the centre
 *    shows what is about to happen. One: its card, its text and 계속. Several: one tile each,
 *    picked in the order they resolve.
 *  With something face up (a token revealed outside a test, cards shown) the reveal is what
 *  happened and the triggers may answer it: it stands on the 전체 선택 화면 as the 선택 창 does,
 *  under its own name, the triggers below it, as in the skill test screen. */
import { ForwardIcon } from '@heroicons/vue/20/solid'
import MuteSkipButton from '@/arkham/ux/components/MuteSkipButton.vue'
import FocusStage from '@/arkham/ux/components/FocusStage.vue'
import Question from '@/arkham/ux/components/Question.vue'
import WideCardTile from '@/arkham/ux/components/WideCardTile.vue'
import { computed, inject, ref, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useActionHub } from '@/arkham/composables/useActionHub'
import { useBoardHighlight } from '@/arkham/composables/useBoardHighlight'
import {
  forcedParagraphsHtml,
  formatChoiceDescriptionHtml,
  choiceRowTitle,
  resolveEntityOverlayImageId,
  resolveEntityThumbnailUrl,
} from '@/arkham/interpreter/choiceDisplay'
import { faceUpTitleKey } from '@/arkham/interpreter/promptHeader'
import { choicesOf, faceUp, questionScreen, reactionStackOf, stackHeaderKey, triggerBadgeKey, type InterpretedChoice } from '@/arkham/interpreter'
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

const skipAllTriggers = inject<(() => void)>('skipAllTriggers')
const skipAllAvailable = inject<Ref<boolean>>('skipAllAvailable')
const skipAllInProgress = inject<Ref<boolean>>('skipAllInProgress')

const isWindow = computed(() => hub.value.surface === 'triggers')
const visible = computed(() => !uiLock.value && questionScreen(props.game, props.playerId, hub.value) === 'triggers')
const revealed = computed(() => (visible.value ? faceUp(props.game, props.playerId) : null))
// Every choice of the window, a muted card's too: it is the only screen that answers it.
const stack = computed(() => reactionStackOf(hub.value))
const items = computed(() => {
  const { forced, objectives, reactions, fasts, other } = stack.value
  return visible.value ? [...choicesOf(hub.value, 'action'), ...forced, ...objectives, ...reactions, ...fasts, ...other] : []
})
const skip = computed(() => (isWindow.value ? stack.value.skipChoice : null))
const single = computed(() => (!isWindow.value && !revealed.value && items.value.length === 1 ? items.value[0] : null))
const header = computed(() => t(stackHeaderKey(stack.value)))
const heading = computed(() => {
  if (revealed.value) return t(faceUpTitleKey(revealed.value))
  return single.value ? title(single.value) : header.value
})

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
  return forcedParagraphsHtml(html, [t('Forced'), 'Forced'])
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
    v-if="visible && (items.length > 0 || skip)"
    v-model:minimized="minimized"
    :class="isWindow ? 'trigger-window-stage' : 'forced-trigger-stage'"
    :variant="revealed ? 'full' : isWindow ? 'modal' : single ? 'scene' : 'full'"
    :tone="isWindow ? 'default' : 'threat'"
    :style="revealed ? { '--fs-full-width': '980px' } : undefined"
    :label="heading"
    :eyebrow="isWindow || revealed ? undefined : t('hud.dock.forcedBadge')"
    :title="heading"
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
      <template v-if="revealed">
        <Question :game="game" :playerId="playerId" faceUpOnly @choose="choose" />
        <h3 class="ftf-subhead">{{ header }}</h3>
      </template>
      <p v-if="!isWindow && items.length > 1" class="ftf-desc">{{ t('hud.dock.forcedOrder') }}</p>
      <div v-if="items.length > 0" class="ftf-list">
        <WideCardTile
          v-for="item in items"
          :key="item.index"
          :title="title(item)"
          :image="image(item, 130)"
          :overlay-id="overlayId(item)"
          :badge="item.kind === 'trigger' ? t(triggerBadgeKey(item)) : null"
          :tone="item.triggerKind"
          :kind="(item.sourceRef ?? item.targetRef)?.kind"
          :note="item.sourceRef?.isGhost ? t('hud.dock.resolving') : null"
          :desc-html="descHtml(item)"
          @mouseenter="highlight.setHoverIds(item.highlightIds)"
          @mouseleave="highlight.clearHover()"
          @click="choose(item.index)"
        />
      </div>
    </template>

    <template v-if="skip" #actions>
      <button type="button" class="fs-btn skip-trigger-btn" :disabled="Boolean(skipAllInProgress)" @click="choose(skip.index)">
        {{ skip.message.tag === 'SkipTriggersButton' ? t('investigator.skipTriggers') : title(skip) }}
      </button>
      <button
        v-if="skipAllAvailable && !skipAllInProgress && skipAllTriggers"
        type="button"
        class="fs-btn ftf-skip-all"
        v-tooltip="t('investigator.skipAllTriggers')"
        :aria-label="t('investigator.skipAllTriggers')"
        @click="skipAllTriggers()"
      >
        <ForwardIcon aria-hidden="true" />
      </button>
      <MuteSkipButton :game="game" :playerId="playerId" />
    </template>
    <template v-else-if="single" #actions>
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
.ftf-subhead {
  margin: 0;
  font-size: 0.95rem;
  color: var(--gothic-gold-bright);
}
.ftf-skip-all {
  padding-inline: 12px;
}
.ftf-skip-all svg {
  display: block;
  width: 18px;
  height: 18px;
}
.ftf-desc {
  margin: 0;
  line-height: 1.5;
}
.ftf-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
</style>
