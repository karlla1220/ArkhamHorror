<script lang="ts" setup>
/* One trigger (or a window's action) as a 선택지 줄. The trigger window, the reveal, the skill
 * test's reaction box and the reaction dock all draw their rows here, so a row reads the same
 * on each: `동사 · 대상`, its badge, a ghost's 처리 중 note, a forced ability's own paragraph. */
import { useI18n } from 'vue-i18n'
import WideCardTile from '@/arkham/ux/components/WideCardTile.vue'
import { useBoardHighlight } from '@/arkham/composables/useBoardHighlight'
import { useTriggerRow } from '@/arkham/composables/useTriggerRow'
import { triggerBadgeKey, type InterpretedChoice } from '@/arkham/interpreter'
import type { Game } from '@/arkham/types/Game'

const props = defineProps<{ game: Game; item: InterpretedChoice }>()
const emit = defineEmits<{ choose: [index: number] }>()
const { t } = useI18n()
const highlight = useBoardHighlight()
const row = useTriggerRow(() => props.game)

function choose() {
  highlight.clearHover()
  emit('choose', props.item.index)
}
</script>

<template>
  <WideCardTile
    :title="row.title(item)"
    :image="row.image(item, 130)"
    :overlay-id="row.overlayId(item)"
    :badge="item.kind === 'trigger' ? t(triggerBadgeKey(item)) : null"
    :tone="item.triggerKind"
    :kind="(item.sourceRef ?? item.targetRef)?.kind"
    :note="item.sourceRef?.isGhost ? t('hud.dock.resolving') : null"
    :desc-html="row.descHtml(item)"
    @mouseenter="highlight.setHoverIds(item.highlightIds)"
    @mouseleave="highlight.clearHover()"
    @click="choose"
  />
</template>
