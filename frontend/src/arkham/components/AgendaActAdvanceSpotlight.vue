<script lang="ts" setup>
import FocusStage from '@/arkham/components/FocusStage.vue'
import { computed, inject, ref, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { findAgendaActAdvance, interpretGameChoices } from '@/arkham/interpreter'
import { formatChoiceTitle } from '@/arkham/interpreter/choiceDisplay'
import { agendaActChoice } from '@/arkham/leadChoice'
import { lookupCardName } from '@/arkham/interpreter/choiceDisplay'
import { localizedInvestigatorName } from '@/arkham/investigatorName'
import type { Game } from '@/arkham/types/Game'
import { replaceArkhamDbText } from '@/arkham/helpers'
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
const uiLock = inject<Ref<boolean>>('uiLock', ref(false))


const solo = inject<Ref<boolean>>('solo', ref(false))
const ownAdvance = computed(() => findAgendaActAdvance(props.game, props.playerId))
// Only the lead is asked to resolve the flip; every other seat gets the same card
// read-only (the question map holds all seats' questions), so the table reads it together.
const resolvingPlayerId = computed(() => {
  if (ownAdvance.value || solo.value) return null
  return Object.keys(props.game.question ?? {}).find(
    (pid) => pid !== props.playerId && findAgendaActAdvance(props.game, pid) !== null,
  ) ?? null
})
// The choice the card's back side puts to the lead, read off the state at hand (see
// agendaActChoice): same card, its options below.
const backChoice = computed(() => agendaActChoice(props.game, props.playerId))
const backChoices = computed(() => {
  const c = backChoice.value
  if (!c) return []
  return interpretGameChoices(props.game, c.lead).allChoices.map((choice) => ({
    index: choice.index,
    title: formatChoiceTitle(choice, props.game, dbCards, t),
  }))
})
const advance = computed(
  () =>
    ownAdvance.value ??
    (resolvingPlayerId.value ? findAgendaActAdvance(props.game, resolvingPlayerId.value) : null) ??
    backChoice.value?.card ??
    null,
)
const readOnly = computed(() =>
  backChoice.value ? backChoice.value.lead !== props.playerId : ownAdvance.value === null,
)
const resolverName = computed(() => {
  const resolver = backChoice.value?.lead ?? resolvingPlayerId.value
  const inv = Object.values(props.game.investigators).find((i) => i.playerId === resolver)
  return inv?.name?.title ? localizedInvestigatorName(inv.name.title) : ''
})
const visible = computed(() => !uiLock.value && advance.value !== null)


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
    :question="game.question?.[backChoice?.lead ?? resolvingPlayerId ?? playerId]"
  >
    <div class="aas-spread" :class="{ 'aas-spread--with-text': showTextPanel }">
      <div class="aas-card-frame">
        <img
          :src="advance.backImageUrl"
          :alt="cardDisplayTitle"
          class="aas-card-img no-overlay"
          draggable="false"
        />
      </div>

      <div v-if="showTextPanel" class="aas-text-panel">
        <div v-if="backFlavorHtml" class="aas-text-panel__flavor" v-html="backFlavorHtml" />
        <div v-if="backTextHtml" class="aas-text-panel__rules" v-html="backTextHtml" />
      </div>
    </div>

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
  width: min(560px, 82vw);
  border-radius: 12px;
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
  max-height: calc(100vh - 260px);
  object-fit: contain;
}

/* The translated back floats beside the card, like the rest of the scene. */
.aas-text-panel {
  width: min(380px, 34vw);
  max-height: calc(100vh - 260px);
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
  }
  .aas-text-panel {
    width: min(520px, 90vw);
    max-height: 36vh;
  }
}
</style>
