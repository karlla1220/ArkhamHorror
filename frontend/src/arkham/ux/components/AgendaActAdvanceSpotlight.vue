<script lang="ts" setup>
import FocusStage from '@/arkham/ux/components/FocusStage.vue'
import { computed, inject, ref, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useActionHub } from '@/arkham/composables/useActionHub'
import { formatChoiceTitle } from '@/arkham/interpreter/choiceDisplay'
import { lookupCardName } from '@/arkham/interpreter/choiceDisplay'
import { localizedInvestigatorName } from '@/arkham/investigatorName'
import type { Game } from '@/arkham/types/Game'
import { replaceArkhamDbText } from '@/arkham/helpers'
import { useDbCardStore } from '@/stores/dbCards'
import { useNarration } from '@/arkham/composables/useNarration'
import { useFinePointer } from '@/arkham/composables/useLayout'
import { cardArt, cardImage } from '@/arkham/cardImages'
import { handleEmbeddedI18n } from '@/arkham/i18n'
import CardSheet from '@/arkham/ux/components/CardSheet.vue'
import LineIcon from '@/arkham/ux/components/LineIcon.vue'

const props = defineProps<{
  game: Game
  playerId: string
}>()

const emit = defineEmits<{
  choose: [index: number]
}>()

const { t } = useI18n()
const dbCards = useDbCardStore()
const uiLock = inject<Ref<boolean>>('uiLock', ref(false))


// Which card, whose to press, and its back side's choice: decided by the interpreter (hub.agendaAct).
const { hub } = useActionHub(() => props.game, () => props.playerId)
const spotlight = computed(() => hub.value.agendaAct)
const advance = computed(() => spotlight.value?.card ?? null)
const readOnly = computed(() => spotlight.value?.readOnly ?? true)
const backChoices = computed(() =>
  (spotlight.value?.choices ?? []).map((choice) => ({
    index: choice.index,
    title: formatChoiceTitle(choice, props.game, dbCards, t),
  })),
)
const resolverName = computed(() => {
  const resolver = spotlight.value?.resolver
  const inv = Object.values(props.game.investigators).find((i) => i.playerId === resolver)
  return inv?.name?.title ? localizedInvestigatorName(inv.name.title) : ''
})
const visible = computed(() => !uiLock.value && advance.value !== null)

// What the back side's choice is about: its own words (a QuestionLabel's label) and the cards
// it names (labelCards: the card to add to a deck), shown beside the card as the generic
// choice screen would. A finger presses a card for its card view (AGENTS.md, Screen rules).
const promptText = computed(() => {
  const raw = spotlight.value?.prompt
  return raw ? handleEmbeddedI18n(raw, t) : null
})
const promptCards = computed(() => (spotlight.value?.cards ?? []).map((code) => ({ code, image: cardImage(code), art: cardArt(code), name: lookupCardName(dbCards, code, code) })))
const finePointer = useFinePointer()
const sheetCode = ref<string | null>(null)
function pressPromptCard(code: string) {
  if (!finePointer.value) sheetCode.value = code
}


function formatCardHtml(raw: string | null | undefined): string | null {
  if (!raw) return null
  return replaceArkhamDbText(raw).replaceAll('\n', '<br />')
}

const dbCard = computed(() => {
  if (!advance.value) return null
  const clean = advance.value.cardCode.replace(/^c/, '')
  return (
    dbCards.getDbCard(clean) ??
    dbCards.getDbCard(clean.replace(/[a-z]$/i, '')) ??
    null
  )
})

const cardDisplayTitle = computed(() => {
  if (!advance.value) return ''
  const card = dbCard.value
  if (card) {
    const back = advance.value.flipped ? (card.back_name || card.name) : card.name
    if (back) return back
  }
  return lookupCardName(dbCards, advance.value.cardCode, advance.value.cardCode)
})

const backFlavorHtml = computed(() => {
  const card = dbCard.value
  if (!card || !advance.value) return null
  const raw = advance.value.flipped ? card.back_flavor : card.flavor
  return formatCardHtml(raw)
})

const backTextHtml = computed(() => {
  const card = dbCard.value
  if (!card || !advance.value) return null
  const raw = advance.value.flipped ? card.back_text : card.text
  return formatCardHtml(raw)
})

// Show the right-hand localized reading sheet whenever we have translated rules or flavor text.
const showTextPanel = computed(() => {
  const card = dbCard.value
  if (!card) return false
  if (card.name === card.real_name) return false
  return Boolean(backFlavorHtml.value || backTextHtml.value)
})

// The back's story and rules read aloud while it is shown, as a story passage is (useNarration).
const textEl = ref<HTMLElement | null>(null)
useNarration(textEl, () => (visible.value && showTextPanel.value ? [backFlavorHtml.value, cardDisplayTitle.value] : null))

const headerLabel = computed(() =>
  advance.value?.kind === 'agenda'
    ? t('hud.advanceSpotlight.agendaTitle')
    : t('hud.advanceSpotlight.actTitle'),
)

const resolveLabel = computed(() =>
  advance.value?.kind === 'agenda'
    ? t('hud.advanceSpotlight.resolveAgenda')
    : t('hud.advanceSpotlight.resolveAct'),
)

function confirmAdvance() {
  if (!advance.value || readOnly.value) return
  emit('choose', advance.value.choiceIndex)
}
</script>

<template>
  <!-- Its own layout on the shared stage: the card is the header, text only when translated. -->
  <FocusStage
    v-if="visible && advance"
    class="aas-backdrop"
    :class="`aas-backdrop--${advance.kind}`"
    :style="{ '--fs-column-max': 'min(1040px, 94vw)' }"
    :tone="advance.kind === 'agenda' ? 'threat' : 'act'"
    :z="970"
    :label="`${headerLabel} — ${cardDisplayTitle}`"
    :eyebrow="`${headerLabel} · ${advance.stepLabel}`"
    :title="cardDisplayTitle"
    :question="game.question?.[spotlight?.resolver ?? playerId]"
  >
    <div class="aas-spread" :class="{ 'aas-spread--with-text': showTextPanel, 'aas-spread--with-prompt': promptText || promptCards.length }">
      <div class="aas-card-frame">
        <img
          :src="advance.backImageUrl"
          :alt="cardDisplayTitle"
          class="aas-card-img no-overlay"
          draggable="false"
        />
      </div>

      <div v-if="showTextPanel" ref="textEl" class="aas-text-panel">
        <div v-if="backFlavorHtml" class="aas-text-panel__flavor" v-html="backFlavorHtml" />
        <div v-if="backTextHtml" class="aas-text-panel__rules" v-html="backTextHtml" />
      </div>

      <!-- The choice's own question and the cards it is about. -->
      <div v-if="promptText || promptCards.length" class="aas-prompt">
        <p v-if="promptText" class="aas-prompt__text">{{ promptText }}</p>
        <button
          v-for="c in promptCards"
          :key="c.code"
          type="button"
          class="aas-prompt__card"
          :class="{ 'aas-prompt__card--sheet': !finePointer }"
          :data-image-id="c.art"
          data-card-overlay-above="true"
          :aria-label="c.name"
          @click="pressPromptCard(c.code)"
        >
          <img :src="c.image" :alt="c.name" draggable="false" />
          <span v-if="!finePointer" class="fs-card-zoom"><LineIcon name="zoom" /> {{ t('hud.cardSheet.view') }}</span>
        </button>
      </div>
    </div>
    <CardSheet v-if="sheetCode" :game="game" :code="sheetCode" @close="sheetCode = null" />

    <template #actions>
      <div v-if="backChoices.length > 0" class="aas-actions aas-actions--choices">
        <button
          v-for="c in backChoices"
          :key="c.index"
          type="button"
          class="fs-btn aas-choice-btn"
          :disabled="readOnly"
          @click="emit('choose', c.index)"
          v-html="c.title"
        />
        <span v-if="readOnly" class="aas-waiting">
          {{ t('hud.advanceSpotlight.waitingFor', { name: resolverName }) }}
        </span>
      </div>
      <div v-else class="aas-actions">
        <span v-if="readOnly" class="aas-waiting">
          {{ t('hud.advanceSpotlight.waitingFor', { name: resolverName }) }}
        </span>
        <button v-else type="button" class="fs-primary aas-resolve-btn" @click="confirmAdvance">
          <span aria-hidden="true">✦</span>
          {{ resolveLabel }}
        </button>
      </div>
    </template>
  </FocusStage>
</template>

<style scoped>
.aas-actions {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
}
.aas-actions--choices {
  flex-wrap: wrap;
  gap: 10px;
}
/* Someone else's choice: shown as what is on the table, not as something to press. */
.aas-choice-btn:disabled {
  cursor: default;
  border-style: dashed;
  opacity: 0.8;
}
.aas-actions--choices .aas-waiting {
  flex-basis: 100%;
  text-align: center;
}
.aas-waiting {
  padding: 8px 16px;
  border-radius: 6px;
  border: 1px dashed var(--gothic-brass);
  font-size: 0.85rem;
  font-weight: 600;
}

.aas-spread {
  display: flex;
  align-items: stretch;
  justify-content: center;
  gap: 22px;
}

.aas-card-frame {
  flex: 0 0 auto;
  /* The frame hugs the card: stretched to a longer text panel beside it, it showed its dark fill under the card. */
  align-self: flex-start;
  width: min(560px, 82vw);
  /* Korean scans print white rounded corners about 3.1% of the short side: a 560px act's are
     12.4px, so the clip inside the 2px border has to be at least 13px. */
  border-radius: 15px;
  overflow: hidden;
  border: 2px solid var(--gothic-brass-strong);
  background: #12100d;
  box-shadow: 0 20px 54px rgba(0, 0, 0, 0.82);
  animation: aasCardReveal 0.32s cubic-bezier(0.2, 0.8, 0.2, 1);
}

.aas-spread--with-text .aas-card-frame {
  width: min(520px, 52vw);
}

.aas-card-img {
  display: block;
  width: 100%;
  height: auto;
  max-height: calc(100dvh - 260px);
  object-fit: contain;
}

/* The translated back floats beside the card, like the rest of the scene. */
.aas-text-panel {
  width: min(380px, 34vw);
  max-height: calc(100dvh - 260px);
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.aas-text-panel__flavor {
  font-size: 0.9rem;
  line-height: 1.6;
  font-style: italic;
  opacity: 0.8;
  padding-left: 10px;
  border-left: 2px solid var(--gothic-brass);
}

.aas-text-panel__rules {
  font-size: 0.96rem;
  line-height: 1.64;
}

.aas-spread--with-prompt .aas-card-frame {
  width: min(440px, 40vw);
}
.aas-spread--with-prompt .aas-text-panel {
  width: min(320px, 28vw);
}
.aas-prompt {
  flex: 0 0 auto;
  width: min(220px, 22vw);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}
.aas-prompt__text {
  margin: 0;
  font-size: 1rem;
  font-weight: 800;
  line-height: 1.4;
  text-align: center;
  word-break: keep-all;
}
.aas-prompt__card {
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 100%;
  padding: 0;
  border: 0;
  background: none;
  cursor: default;
}
.aas-prompt__card--sheet {
  cursor: pointer;
}
.aas-prompt__card img {
  display: block;
  width: 100%;
  height: auto;
  border-radius: 10px;
  border: 2px solid var(--gothic-brass-strong);
  box-shadow: 0 14px 34px rgba(0, 0, 0, 0.75);
}

@keyframes aasCardReveal {
  from {
    opacity: 0;
    transform: perspective(1200px) rotateY(-18deg) scale(0.94);
  }
  to {
    opacity: 1;
    transform: perspective(1200px) rotateY(0deg) scale(1);
  }
}

@media (max-width: 960px) {
  .aas-spread {
    flex-direction: column;
    align-items: center;
  }
  .aas-spread--with-text .aas-card-frame,
  .aas-card-frame {
    width: min(520px, 90vw);
    align-self: center;
  }
  /* Under the card the text takes the column's whole width (a narrow panel wrapped every few
     words on a phone) and scrolls with the card as one page, not in a box of its own. */
  .aas-text-panel,
  .aas-spread--with-prompt .aas-text-panel {
    width: 100%;
    max-height: none;
    overflow-y: visible;
  }
  .aas-spread--with-prompt .aas-card-frame {
    width: min(520px, 90vw);
  }
  /* A phone: what is asked comes right under the act's card, before its text (the card
     already prints it): the question and its card, small and pressable for its card view. */
  .aas-prompt {
    order: 1;
    width: min(160px, 46vw);
  }
  .aas-text-panel {
    order: 2;
  }
}
</style>
