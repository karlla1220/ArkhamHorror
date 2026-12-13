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
  formatChoiceDescriptionHtml,
  formatChoiceTitle,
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

const { t } = useI18n()
const dbCards = useDbCardStore()
const highlight = useBoardHighlight()
const minimized = ref(false)
const uiLock = inject<Ref<boolean>>('uiLock', ref(false))
const { hub } = useActionHub(() => props.game, () => props.playerId)

const visible = computed(() => !uiLock.value && hub.value.surface === 'forcedTriggers')
const items = computed(() => (visible.value ? choicesOf(hub.value, 'trigger') : []))
const single = computed(() => (items.value.length === 1 ? items.value[0] : null))

function title(item: InterpretedChoice): string {
  return formatChoiceTitle(item, props.game, dbCards, t)
}
function descHtml(item: InterpretedChoice): string | null {
  return formatChoiceDescriptionHtml(item, t, dbCards)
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
    variant="modal"
    tone="threat"
    :label="t('hud.dock.forcedHeader')"
    :eyebrow="t('hud.dock.forcedBadge')"
    :title="single ? title(single) : t('hud.dock.forcedHeader')"
    :question="hub.envelope?.rawQuestion"
  >
    <template v-if="single && image(single)" #card>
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
    </template>

    <template v-if="single">
      <p v-if="descHtml(single)" class="ftf-desc" v-html="descHtml(single)" />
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
      <button type="button" class="fs-primary" @click="choose(single.index)">
        {{ t('hud.revealModal.continue') }}
      </button>
    </template>
  </FocusStage>
</template>

<style scoped>
.ftf-card {
  display: block;
  width: 224px;
  height: auto;
  border-radius: 10px;
}
@media (max-width: 760px) {
  .ftf-card { width: 140px; }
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
