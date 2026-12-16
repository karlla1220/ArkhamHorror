<script setup lang="ts">
import { computed, watch } from 'vue'
import CardSheet from '@/arkham/components/CardSheet.vue'
import { useActionHub } from '@/arkham/composables/useActionHub'
import { useCardView, type CardViewPage } from '@/arkham/composables/useCardView'
import type { EntityRef } from '@/arkham/interpreter/types'
import type { Game } from '@/arkham/types/Game'

/* The board's card view (useCardView): one, whichever card asked. Opened on a card a target
 * question offers, it pages through the board's other such cards, in the question's order;
 * opened anywhere else (an action window, to read), it shows that card alone. */
const props = defineProps<{ game: Game; playerId: string }>()
const emit = defineEmits<{ choose: [index: number] }>()
const { hub, choicesForEntity } = useActionHub(() => props.game, () => props.playerId)
const view = useCardView()

const BOARD_KINDS = new Set(['enemy', 'location', 'asset', 'event', 'treachery', 'story'])
function pageOf(ref: EntityRef): CardViewPage | null {
  if (!ref.cardCode) return null
  const flipped =
    ref.kind === 'enemy' ? Boolean(props.game.enemies?.[ref.id]?.flipped)
    : ref.kind === 'location' ? props.game.locations?.[ref.id] ? !props.game.locations[ref.id].revealed : false
    : ref.kind === 'asset' ? Boolean(props.game.assets?.[ref.id]?.flipped)
    : false
  return { entityId: ref.id, code: ref.cardCode, flipped }
}
// The board's cards this question lets be chosen, once each, in the question's order -- only
// when the question is a pick among them (a target to choose: targetPrompt). In an action
// window or a reaction window nearly every card can be chosen and each view already lists its
// own choices, so a view there shows its card alone.
const choosable = computed(() => {
  if (hub.value.surface !== 'targetPrompt') return []
  const seen = new Map<string, CardViewPage>()
  for (const c of hub.value.allChoices) {
    if (c.isSkipOrDone) continue
    for (const ref of [c.targetRef, c.sourceRef]) {
      if (!ref || !BOARD_KINDS.has(ref.kind) || !ref.inPlay || seen.has(ref.id)) continue
      const page = pageOf(ref)
      if (page) seen.set(ref.id, page)
    }
  }
  return [...seen.values()]
})
const pages = computed(() => {
  const p = view.state.page
  if (!p) return []
  // The asking card's own art, not the one read off its reference.
  return choosable.value.some((c) => c.entityId === p.entityId)
    ? choosable.value.map((c) => (c.entityId === p.entityId ? p : c))
    : [p]
})
const at = computed(() => pages.value.findIndex((p) => p.entityId === view.state.page?.entityId))
const neighbour = (step: 1 | -1) => {
  const n = pages.value.length
  return n > 1 && at.value !== -1 ? pages.value[(at.value + step + n) % n] : null
}
const choices = computed(() => (view.state.page ? choicesForEntity(view.state.page.entityId) : []))
function choose(index: number) {
  view.close()
  emit('choose', index)
}
// A new question closes a view opened for the last one.
watch(() => JSON.stringify(props.game.question?.[props.playerId] ?? null), () => view.close())
</script>

<template>
  <CardSheet
    v-if="view.state.page"
    :game="game"
    :code="view.state.page.code"
    :flipped="view.state.page.flipped"
    :choices="choices"
    :pos="pages.length > 1 ? `${at + 1} / ${pages.length}` : ''"
    :prev-code="neighbour(-1)?.code ?? null"
    :next-code="neighbour(1)?.code ?? null"
    @prev="view.state.page = neighbour(-1) ?? view.state.page"
    @next="view.state.page = neighbour(1) ?? view.state.page"
    @choose="choose"
    @close="view.close()"
  />
</template>
