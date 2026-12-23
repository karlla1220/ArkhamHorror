<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import Draggable from '@/components/Draggable.vue'
import SegmentedToggle from '@/components/SegmentedToggle.vue'
import { chaosTokenImage, compareTokenFaces } from '@/arkham/types/ChaosToken'
import { readTokenBag } from '@/arkham/types/TokenBag'
import type { Game } from '@/arkham/types/Game'
import { fullName } from '@/arkham/types/Name'
import { asCardCode } from '@/arkham/types/Card'
import { useCardStore } from '@/stores/cards'
import { scenarioTokenBagsFor, useDebug } from '@/arkham/debug'
import { buildScenarioSymbolTokenReference } from '@/arkham/interpreter'
import TokenBagDebug from '@/arkham/components/debug/TokenBag.vue'
import { useDbCardStore } from '@/stores/dbCards'

const props = defineProps<{ game: Game }>()
const emit = defineEmits<{ close: [] }>()
const { t, te } = useI18n()
const cards = useCardStore()
const dbCards = useDbCardStore()
const debug = useDebug()
const symbolTokenReference = computed(() =>
  buildScenarioSymbolTokenReference(props.game, props.game.scenario, dbCards, t, te).filter(
    (entry) => entry.effectHtml || entry.liveEffects.length > 0,
  ),
)
const selected = ref('chaos')
const bags = computed(() => [
  ...(props.game.scenario ? scenarioTokenBagsFor(props.game.scenario).map(entry => ({
    id: `scenario:${entry.key}`, label: entry.label, bag: entry.bag, bagKey: entry.key, storyId: undefined,
  })) : []),
  ...Object.values(props.game.stories).flatMap(story => {
    const bag = readTokenBag(story.meta)
    if (!bag) return []
    const instance = props.game.cards[story.cardId]
    const code = instance ? asCardCode(instance) : story.art
    const card = cards.cards.find(card => card.cardCode === code)
    const bagNames: Record<string, string> = { '06078': t('gameUi.infestationBag'), '10524': t('gameUi.predationBag') }
    const label = bagNames[code.replace(/^c(?=\d)/, '')] ?? (card ? fullName(card.name) : code)
    return [{ id: `story:${story.id}`, label, bag, bagKey: undefined, storyId: story.id }]
  }),
])
const active = computed(() => bags.value.find(bag => bag.id === selected.value))
const displayedTokens = computed(() => [...(active.value?.bag.tokens ?? [])].sort((a, b) => compareTokenFaces(a.face, b.face)))
const regularCount = computed(() => props.game.scenario?.chaosBag.chaosTokens.length ?? 0)
const sandboxOut = computed(() => props.game.scenario?.chaosBag.debugRevealedChaosTokens.length ?? 0)
const count = computed(() => active.value?.bag.tokens.length ?? regularCount.value)
const title = computed(() => active.value?.label ?? t('gameBar.chaosBag'))
const bagOptions = computed(() => [
  { value: 'chaos', label: t('gameBar.chaosBag'), count: regularCount.value },
  ...bags.value.map(entry => ({ value: entry.id, label: entry.label, count: entry.bag.tokens.length })),
])
// A bag can disappear during play or undo; never leave an orphaned selection.
watch(bags, entries => {
  if (selected.value !== 'chaos' && !entries.some(entry => entry.id === selected.value)) selected.value = 'chaos'
})
watch(() => props.game.id, () => { selected.value = 'chaos' })
</script>

<template>
  <Draggable preserve-width preserve-position>
    <template #handle><header><h2>{{ title }} <span class="count-pill">{{ count }}</span> <span v-if="sandboxOut > 0" class="count-pill">{{ t('debug.sandbox.out', { count: sandboxOut }) }}</span></h2></header></template>
    <div class="bag-window">
      <div v-if="bagOptions.length > 1" class="bag-switcher">
        <SegmentedToggle v-model="selected" :options="bagOptions" :label="t('gameBar.chaosBag')" />
      </div>
      <div v-if="active" class="custom-bag">
        <img v-for="token in displayedTokens" :key="token.id" class="bag-token"
          :src="chaosTokenImage(token.face)" :alt="token.face" :title="token.face" />
      </div>
      <slot v-else />
      <section
        v-if="!active && symbolTokenReference.length > 0"
        class="bag-symbol-reference"
      >
        <h3>{{ t('hud.skillTest.symbolEffectsHeader') }}</h3>
        <div
          v-for="sym in symbolTokenReference"
          :key="sym.face"
          class="bag-symbol-row"
        >
          <div class="bag-symbol-row__head">
            <img :src="sym.image" :alt="sym.face" class="bag-symbol-row__img" />
            <span v-if="sym.count > 0" class="bag-symbol-row__count">×{{ sym.count }}</span>
          </div>
          <div class="bag-symbol-row__text" v-html="sym.effectHtml" />
        </div>
      </section>
      <section v-if="active && debug.active" :key="active.id" class="bag-debug">
        <h3>{{ $t('debugUi.debugBagControls') }}</h3>
        <TokenBagDebug :game-id="game.id" :bag="active.bag" :bag-key="active.bagKey" :story-id="active.storyId" />
      </section>
    </div>
    <button class="button close-button" @click="emit('close')">{{ t('close') }}</button>
  </Draggable>
</template>

<style scoped>
.bag-window { max-height: 70dvh; overflow-y: auto; scrollbar-gutter: stable; background: rgba(11, 15, 23, 0.96); }
.bag-debug { padding: 12px; background: rgba(15, 19, 29, 0.94); border-top: 1px solid rgba(196, 169, 118, 0.28); }
.bag-debug h3 { margin: 0 0 14px; color: var(--usable); font-size: .8rem; font-weight: 700; }
.bag-switcher { padding: 10px; background: rgba(10, 13, 21, 0.96); border-bottom: 1px solid rgba(196, 169, 118, 0.28); }
.custom-bag { display: flex; justify-content: center; align-items: center; flex-wrap: wrap; gap: 6px; padding: 12px; min-height: 70px; background: rgba(8, 11, 18, 0.78); }
.bag-token { width: 50px; height: 50px; margin-bottom: 6px; border: 1px solid color-mix(in oklch, var(--usable) 45%, transparent); border-radius: 50%; box-shadow: 0 4px 8px rgba(0, 0, 0, .55); transition: transform .18s; }
:where(html:not(.finger-input)) .bag-token:hover { transform: scale(1.16); }
.bag-symbol-reference { padding: 10px 14px; background: linear-gradient(180deg, rgba(16, 20, 30, 0.96), rgba(11, 14, 22, 0.98)); border-top: 1px solid rgba(196, 169, 118, 0.36); display: flex; flex-direction: column; gap: 7px; }
.bag-symbol-reference h3 { margin: 0 0 2px; font-size: 0.78rem; font-weight: 700; color: var(--usable); letter-spacing: 0.03em; }
.bag-symbol-row { display: flex; align-items: flex-start; gap: 8px; padding: 5px 8px; border-radius: 6px; border: 1px solid rgba(196, 169, 118, 0.16); background: rgba(20, 26, 38, 0.72); font-size: 0.78rem; line-height: 1.42; color: #ece2cc; }
.bag-symbol-row__head { display: inline-flex; align-items: center; gap: 4px; flex-shrink: 0; min-width: 46px; }
.bag-symbol-row__img { width: 22px; height: 22px; display: block; }
.bag-symbol-row__count { font-size: 0.72rem; font-weight: 700; color: var(--usable); font-variant-numeric: tabular-nums; }
.bag-symbol-row__text { flex: 1; min-width: 0; }
.close-button { display: block; width: 100%; min-height: 42px; padding: 10px 20px; margin: 0; border: 0; border-top: 1px solid rgba(196, 169, 118, 0.35); border-radius: 0; background: linear-gradient(180deg, #2a2417, #1c1810); color: #f6e7c1; font: inherit; font-size: .84rem; font-weight: 700; text-transform: uppercase; letter-spacing: .06em; cursor: pointer; transition: background .15s, color .15s; }
.close-button:hover { background: linear-gradient(180deg, #3c321e, #282114); color: #fff5d9; }
.close-button:focus-visible { outline: 2px solid var(--usable); outline-offset: -3px; }
</style>
