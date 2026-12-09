<script lang="ts" setup>
import MinimizedPill from '@/arkham/components/MinimizedPill.vue'
import { computed, inject, ref, watch, type Ref } from 'vue'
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

const minimized = ref(false)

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

watch(
  () => [advance.value?.entityId, advance.value?.stepLabel],
  () => {
    minimized.value = false
  },
)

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
  <Teleport to="body">
    <template v-if="visible && advance">
      <!-- Minimized pill for peeking at the board -->
      <MinimizedPill
        v-if="minimized"
        :badge="`${headerLabel} ${advance.stepLabel}`"
        :title="cardDisplayTitle"
        :expand-label="t('hud.advanceSpotlight.restore')"
        :tone="advance.kind"
        :z-index="975"
        @expand="minimized = false"
      />

      <!-- Full dramatic landscape spotlight -->
      <div
        v-else
        class="aas-backdrop"
        :class="`aas-backdrop--${advance.kind}`"
        role="dialog"
        aria-modal="true"
        :aria-label="`${headerLabel} — ${cardDisplayTitle}`"
        data-game-actionable="true"
      >
        <div class="aas-stage">
          <div class="aas-top-bar">
            <div class="aas-heading">
              <span class="aas-kind-badge" :class="`aas-kind-badge--${advance.kind}`">
                {{ headerLabel }} · {{ advance.stepLabel }}
              </span>
              <h2 class="aas-title">{{ cardDisplayTitle }}</h2>
            </div>
            <button
              type="button"
              class="aas-minimize-btn"
              @click="minimized = true"
            >
              {{ t('hud.advanceSpotlight.minimize') }}
            </button>
          </div>

          <div class="aas-spread" :class="{ 'aas-spread--with-text': showTextPanel }">
            <div class="aas-card-frame" :class="`aas-card-frame--${advance.kind}`">
              <img
                :src="advance.backImageUrl"
                :alt="cardDisplayTitle"
                class="aas-card-img no-overlay"
                draggable="false"
              />
            </div>

            <div v-if="showTextPanel" class="aas-text-panel">
              <div class="aas-text-panel__header">
                <span class="aas-text-panel__title">{{ cardDisplayTitle }}</span>
                <span class="aas-text-panel__step">{{ advance.stepLabel }}</span>
              </div>
              <div
                v-if="backFlavorHtml"
                class="aas-text-panel__flavor"
                v-html="backFlavorHtml"
              />
              <div
                v-if="backTextHtml"
                class="aas-text-panel__rules"
                v-html="backTextHtml"
              />
            </div>
          </div>

          <div v-if="backChoices.length > 0" class="aas-actions aas-actions--choices">
            <button
              v-for="c in backChoices"
              :key="c.index"
              type="button"
              class="aas-resolve-btn aas-choice-btn"
              :class="`aas-resolve-btn--${advance.kind}`"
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
            <button
              v-else
              type="button"
              class="aas-resolve-btn"
              :class="`aas-resolve-btn--${advance.kind}`"
              @click="confirmAdvance"
            >
              <span aria-hidden="true">✦</span>
              <span>{{ resolveLabel }}</span>
            </button>
          </div>
        </div>
      </div>
    </template>
  </Teleport>
</template>

<style scoped>
.aas-actions--choices {
  flex-wrap: wrap;
  gap: 10px;
}
/* Someone else's choice: shown as what is on the table, not as something to press. */
.aas-choice-btn:disabled {
  cursor: default;
  background: rgba(20, 24, 32, 0.55);
  border: 1px dashed rgba(243, 217, 153, 0.45);
  color: #e9dcc0;
  box-shadow: none;
  filter: none;
}
.aas-actions--choices .aas-waiting {
  flex-basis: 100%;
  text-align: center;
}
.aas-waiting {
  padding: 8px 16px;
  border-radius: 6px;
  border: 1px dashed rgba(243, 217, 153, 0.55);
  color: #f3e6c4;
  font-size: 0.85rem;
  font-weight: 600;
}

.aas-backdrop {
  position: fixed;
  inset: 0;
  z-index: 970;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 28px 24px;
  background: radial-gradient(circle at center, rgba(16, 18, 26, 0.72), rgba(6, 8, 12, 0.88));
  backdrop-filter: blur(4px);
}

.aas-stage {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16px;
  max-width: min(1040px, 94vw);
  max-height: calc(100vh - 56px);
  width: fit-content;
}

.aas-top-bar {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.aas-heading {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.aas-kind-badge {
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 0.76rem;
  font-weight: 800;
  letter-spacing: 0.03em;
  flex-shrink: 0;
}

.aas-kind-badge--agenda {
  background: linear-gradient(180deg, rgba(168, 46, 40, 0.92), rgba(112, 26, 24, 0.96));
  border: 1px solid rgba(255, 168, 156, 0.65);
  color: #fff0ec;
}

.aas-kind-badge--act {
  background: linear-gradient(180deg, rgba(32, 122, 88, 0.92), rgba(20, 82, 58, 0.96));
  border: 1px solid rgba(144, 242, 202, 0.65);
  color: #ebfff6;
}

.aas-title {
  margin: 0;
  font-size: 1.24rem;
  font-weight: 800;
  color: #fbf2dd;
  text-shadow: 0 2px 10px rgba(0, 0, 0, 0.8);
}

.aas-minimize-btn {
  padding: 6px 12px;
  border-radius: 6px;
  border: 1px solid rgba(212, 192, 148, 0.48);
  background: rgba(20, 25, 36, 0.88);
  color: #eadec6;
  font-size: 0.76rem;
  font-weight: 700;
  cursor: pointer;
  flex-shrink: 0;
}

.aas-minimize-btn:hover {
  border-color: rgba(243, 217, 153, 0.85);
  color: #fff7e0;
}

.aas-spread {
  display: flex;
  align-items: stretch;
  justify-content: center;
  gap: 18px;
  max-height: calc(100vh - 190px);
}

.aas-card-frame {
  flex: 0 0 auto;
  width: min(560px, 82vw);
  max-height: calc(100vh - 200px);
  border-radius: 12px;
  overflow: hidden;
  border: 2px solid rgba(226, 194, 128, 0.82);
  background: #12100d;
  animation: aasCardReveal 0.32s cubic-bezier(0.2, 0.8, 0.2, 1);
}

.aas-spread--with-text .aas-card-frame {
  width: min(520px, 52vw);
}

.aas-card-frame--agenda {
  box-shadow: 0 20px 54px rgba(0, 0, 0, 0.82), 0 0 38px rgba(196, 62, 54, 0.42);
}

.aas-card-frame--act {
  box-shadow: 0 20px 54px rgba(0, 0, 0, 0.82), 0 0 38px rgba(58, 178, 132, 0.42);
}

.aas-card-img {
  display: block;
  width: 100%;
  height: auto;
  max-height: calc(100vh - 204px);
  object-fit: contain;
}

.aas-text-panel {
  width: min(380px, 38vw);
  max-height: calc(100vh - 204px);
  overflow-y: auto;
  padding: 18px 20px;
  border-radius: 12px;
  border: 1px solid rgba(212, 182, 122, 0.72);
  background: linear-gradient(170deg, #f3ecdc 0%, #e5dac2 100%);
  color: #1f1912;
  box-shadow: 0 18px 46px rgba(0, 0, 0, 0.72);
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.aas-text-panel__header {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  padding-bottom: 8px;
  border-bottom: 1px solid rgba(56, 42, 24, 0.25);
}

.aas-text-panel__title {
  font-size: 1.06rem;
  font-weight: 800;
  color: #1a130c;
}

.aas-text-panel__step {
  font-size: 0.76rem;
  font-weight: 700;
  color: rgba(46, 36, 24, 0.7);
}

.aas-text-panel__flavor {
  font-size: 0.86rem;
  line-height: 1.58;
  font-style: italic;
  color: #3a2e20;
  padding-left: 10px;
  border-left: 3px solid rgba(138, 104, 52, 0.55);
}

.aas-text-panel__rules {
  font-size: 0.9rem;
  line-height: 1.62;
  color: #1c1610;
}

.aas-actions {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
}

.aas-resolve-btn {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 11px 32px;
  border-radius: 8px;
  border: 1px solid #ffe49b;
  font-size: 0.96rem;
  font-weight: 800;
  color: #fff9e6;
  cursor: pointer;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.55);
  transition: transform 0.14s ease, filter 0.14s ease, box-shadow 0.14s ease;
}

.aas-resolve-btn--agenda {
  background: linear-gradient(180deg, #9c302a, #681b18);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.55), 0 0 18px rgba(214, 78, 68, 0.45);
}

.aas-resolve-btn--act {
  background: linear-gradient(180deg, #278a62, #175c40);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.55), 0 0 18px rgba(72, 198, 146, 0.45);
}

.aas-resolve-btn:hover {
  transform: translateY(-1px);
  filter: brightness(1.1);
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
