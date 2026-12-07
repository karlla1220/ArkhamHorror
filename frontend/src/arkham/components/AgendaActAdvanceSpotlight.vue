<script lang="ts" setup>
import { computed, inject, onBeforeUnmount, ref, watch, watchEffect, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useActionHub } from '@/arkham/composables/useActionHub'
import { findAgendaActAdvance } from '@/arkham/interpreter'
import { lookupCardName } from '@/arkham/interpreter/choiceDisplay'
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
const uiLock = inject<Ref<boolean>>('uiLock', ref(false))
const { registerRenderedIndices, unregisterRenderedSurface } = useActionHub(
  () => props.game,
  () => props.playerId,
)

const minimized = ref(false)

const advance = computed(() => findAgendaActAdvance(props.game, props.playerId))
const visible = computed(() => !uiLock.value && advance.value !== null)

watch(
  () => [advance.value?.entityId, advance.value?.stepLabel],
  () => {
    minimized.value = false
  },
)

watchEffect(() => {
  if (!visible.value || !advance.value) {
    registerRenderedIndices('agendaActAdvanceSpotlight', [])
    return
  }
  registerRenderedIndices('agendaActAdvanceSpotlight', [advance.value.choiceIndex])
})

onBeforeUnmount(() => unregisterRenderedSurface('agendaActAdvanceSpotlight'))

const TOKEN_MAP: Record<string, string> = {
  '[action]': '<span class="action-icon"></span>',
  '[fast]': '<span class="fast-icon"></span>',
  '[free]': '<span class="free-icon"></span>',
  '[reaction]': '<span class="reaction-icon"></span>',
  '[willpower]': '<span class="willpower-icon"></span>',
  '[intellect]': '<span class="intellect-icon"></span>',
  '[combat]': '<span class="combat-icon"></span>',
  '[agility]': '<span class="agility-icon"></span>',
  '[wild]': '<span class="wild-icon"></span>',
  '[guardian]': '<span class="guardian-icon"></span>',
  '[seeker]': '<span class="seeker-icon"></span>',
  '[rogue]': '<span class="rogue-icon"></span>',
  '[mystic]': '<span class="mystic-icon"></span>',
  '[survivor]': '<span class="survivor-icon"></span>',
  '[elder_sign]': '<span class="elder-sign"></span>',
  '[auto_fail]': '<span class="auto-fail"></span>',
  '[skull]': '<span class="skull-icon"></span>',
  '[cultist]': '<span class="cultist-icon"></span>',
  '[tablet]': '<span class="tablet-icon"></span>',
  '[elder_thing]': '<span class="elder-thing-icon"></span>',
  '[bless]': '<span class="bless-icon"></span>',
  '[curse]': '<span class="curse-icon"></span>',
  '[frost]': '<span class="frost-icon"></span>',
  '[blood]': '<span class="blood-icon"></span>',
  '[per_investigator]': '<span class="per-player"></span>',
  '[day]': '<span class="day-icon"></span>',
  '[night]': '<span class="night-icon"></span>',
  '[codex]': '<span class="codex-icon"></span>',
}

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const tokenRE = new RegExp(Object.keys(TOKEN_MAP).map(escapeRegExp).join('|'), 'g')

function formatCardHtml(raw: string | null | undefined): string | null {
  if (!raw) return null
  return raw
    .replaceAll('[[', '<span class="aas-trait">')
    .replaceAll(']]', '</span>')
    .replaceAll('\n', '<br />')
    .replace(tokenRE, (m) => TOKEN_MAP[m] ?? m)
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
  if (!advance.value) return
  emit('choose', advance.value.choiceIndex)
}
</script>

<template>
  <Teleport to="body">
    <template v-if="visible && advance">
      <!-- Minimized pill for peeking at the board -->
      <div
        v-if="minimized"
        class="aas-minimized-pill"
        :class="`aas-minimized-pill--${advance.kind}`"
        data-game-actionable="true"
      >
        <span class="aas-minimized-pill__badge">{{ headerLabel }} {{ advance.stepLabel }}</span>
        <span class="aas-minimized-pill__title">{{ cardDisplayTitle }}</span>
        <button type="button" class="aas-minimized-pill__btn" @click="minimized = false">
          {{ t('hud.advanceSpotlight.restore') }}
        </button>
      </div>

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

          <div class="aas-actions">
            <button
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
.aas-minimized-pill {
  position: fixed;
  top: 74px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 975;
  display: inline-flex;
  align-items: center;
  gap: 10px;
  padding: 7px 14px;
  border-radius: 999px;
  background: rgba(16, 20, 28, 0.96);
  border: 1px solid rgba(243, 217, 153, 0.78);
  color: #f8efd8;
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.7);
}

.aas-minimized-pill--agenda {
  border-color: rgba(226, 108, 96, 0.85);
}

.aas-minimized-pill--act {
  border-color: rgba(96, 214, 166, 0.85);
}

.aas-minimized-pill__badge {
  font-size: 0.72rem;
  font-weight: 800;
  color: #ffe28a;
}

.aas-minimized-pill__title {
  font-size: 0.82rem;
  font-weight: 700;
}

.aas-minimized-pill__btn {
  padding: 4px 12px;
  border-radius: 999px;
  border: 1px solid rgba(243, 217, 153, 0.75);
  background: linear-gradient(180deg, #544224, #322614);
  color: #fff3cc;
  font-size: 0.74rem;
  font-weight: 700;
  cursor: pointer;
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

.aas-text-panel__rules :deep(.aas-trait) {
  font-style: italic;
  font-weight: 700;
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
