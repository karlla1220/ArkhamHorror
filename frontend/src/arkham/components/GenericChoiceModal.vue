<script lang="ts" setup>
import { computed, inject, onBeforeUnmount, onMounted, ref, watch, watchEffect, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import AbilityButton from '@/arkham/components/AbilityButton.vue'
import FormattedEntry from '@/arkham/components/FormattedEntry.vue'
import { cardArt, cardImage, investigatorPortrait } from '@/arkham/cardImages'
import { useActionHub } from '@/arkham/composables/useActionHub'
import { useBoardHighlight } from '@/arkham/composables/useBoardHighlight'
import { costSkill, formatCost } from '@/arkham/cost'
import { formatContent, imgsrc, isTypingTarget } from '@/arkham/helpers'
import { handleEmbeddedI18n, parseInput } from '@/arkham/i18n'
import {
  isGenericChoiceModalQuestion,
  resolvePromptHeader,
  type InterpretedChoice,
} from '@/arkham/interpreter'
import {
  formatChoiceTitle,
  lookupCardName,
  resolveEntityDisplayName,
  resolveEntityOverlayImageId,
  resolveEntityThumbnailUrl,
} from '@/arkham/interpreter/choiceDisplay'
import { localizedInvestigatorName } from '@/arkham/investigatorName'
import { chaosTokenImage } from '@/arkham/types/ChaosToken'
import type { Game } from '@/arkham/types/Game'
import { MessageType, type CardLabel, type ChaosTokenLabel, type ConnectionLabel, type PortraitLabel, type TarotLabel } from '@/arkham/types/Message'
import { tarotCardImage } from '@/arkham/types/TarotCard'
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
const {
  hub,
  registerRenderedIndices,
  unregisterRenderedSurface,
} = useActionHub(() => props.game, () => props.playerId)

const minimized = ref(false)
const uiLock = inject<Ref<boolean>>('uiLock', ref(false))

const visible = computed(() =>
  !uiLock.value && isGenericChoiceModalQuestion(props.game, props.playerId, hub.value),
)

// Reset minimize state whenever the active question changes
watch(
  () => [props.game.scenarioSteps, hub.value.envelope?.rawQuestion],
  () => {
    minimized.value = false
  },
)

// Deduplicated union of focusChoices + any mixed targetChoices/fallbackChoices
// so every backend choice index in this modal's window is rendered (Choice Conservation Law).
const allModalChoices = computed<InterpretedChoice[]>(() => {
  if (!visible.value) return []
  const byIndex = new Map<number, InterpretedChoice>()
  for (const item of hub.value.focusChoices) byIndex.set(item.index, item)
  for (const item of hub.value.targetChoices) {
    if (!byIndex.has(item.index)) byIndex.set(item.index, item)
  }
  for (const item of hub.value.fallbackChoices) {
    if (!byIndex.has(item.index)) byIndex.set(item.index, item)
  }
  return Array.from(byIndex.values()).sort((a, b) => a.index - b.index)
})

const infoChoices = computed(() =>
  allModalChoices.value.filter((c) => c.message.tag === MessageType.INFO),
)

const cardChoices = computed(() =>
  allModalChoices.value.filter(
    (c): c is InterpretedChoice & { message: CardLabel } =>
      c.message.tag === MessageType.CARD_LABEL,
  ),
)

const portraitChoices = computed(() =>
  allModalChoices.value.filter(
    (c): c is InterpretedChoice & { message: PortraitLabel } =>
      c.message.tag === MessageType.PORTRAIT_LABEL,
  ),
)

const chaosTokenChoices = computed(() =>
  allModalChoices.value.filter(
    (c): c is InterpretedChoice & { message: ChaosTokenLabel } =>
      c.message.tag === MessageType.CHAOS_TOKEN_LABEL,
  ),
)

const tarotChoices = computed(() =>
  allModalChoices.value.filter(
    (c): c is InterpretedChoice & { message: TarotLabel } =>
      c.message.tag === MessageType.TAROT_LABEL,
  ),
)

const connectionChoices = computed(() =>
  allModalChoices.value.filter(
    (c): c is InterpretedChoice & { message: ConnectionLabel } =>
      c.message.tag === MessageType.CONNECTION_LABEL,
  ),
)

const doneChoices = computed(() =>
  allModalChoices.value.filter((c) => c.message.tag === MessageType.DONE),
)

const handledVisualIndices = computed(() => {
  const s = new Set<number>()
  for (const c of infoChoices.value) s.add(c.index)
  for (const c of cardChoices.value) s.add(c.index)
  for (const c of portraitChoices.value) s.add(c.index)
  for (const c of chaosTokenChoices.value) s.add(c.index)
  for (const c of tarotChoices.value) s.add(c.index)
  for (const c of connectionChoices.value) s.add(c.index)
  for (const c of doneChoices.value) s.add(c.index)
  return s
})

const buttonChoices = computed(() =>
  allModalChoices.value.filter((c) => !handledVisualIndices.value.has(c.index)),
)

function formatRichLabel(body: string): string {
  return formatContent(handleEmbeddedI18n(body, t))
}

const rawPromptLabel = computed<string | null>(() => {
  const first = hub.value.envelope?.labels[0]
  if (first && first !== '@none') return first
  return null
})

const siblingTitleKey = computed<string | null>(() => {
  const body = rawPromptLabel.value
  if (!body?.startsWith('$')) return null
  const titleKey = body.replace('.label.', '.title.')
  const bareKey = titleKey.slice(1).split(' ')[0]
  if (titleKey !== body && te(bareKey)) return titleKey
  return null
})

const resolvedBodyText = computed<string | null>(() => {
  const body = rawPromptLabel.value
  if (!body) return null
  return handleEmbeddedI18n(body, t)
})

const promotePromptToTitle = computed<boolean>(() => {
  if (siblingTitleKey.value) return false
  if (hub.value.promptSourceRef) return false
  const text = resolvedBodyText.value
  if (!text) return false
  return text.length <= 90 && !text.includes('\n')
})

const modalTitle = computed(() => {
  if (siblingTitleKey.value) {
    return handleEmbeddedI18n(siblingTitleKey.value, t)
  }
  if (hub.value.promptSourceRef) {
    const name = resolveEntityDisplayName(props.game, dbCards, hub.value.promptSourceRef, t)
    if (name) return name
  }
  if (promotePromptToTitle.value && resolvedBodyText.value) {
    return resolvedBodyText.value
  }
  return resolvePromptHeader(hub.value, props.game, dbCards, t, {
    choices: allModalChoices.value,
    defaultStyle: 'choice',
  })
})

const modalBodyHtml = computed<string | null>(() => {
  if (promotePromptToTitle.value) return null
  const body = rawPromptLabel.value
  if (!body) return null
  return formatRichLabel(body)
})

const selectionAmount = computed<number | null>(() => {
  const amt = hub.value.envelope?.selectionAmount
  return typeof amt === 'number' && amt > 0 ? amt : null
})

// Left card spotlight pane (source card or envelope prompt card)
const spotlightCardCode = computed<string | null>(() => {
  const promptCard = hub.value.envelope?.promptCards?.[0]
  if (promptCard) return promptCard
  if (hub.value.promptSourceRef?.cardCode) return hub.value.promptSourceRef.cardCode
  return null
})

const spotlightImage = computed<string | null>(() => {
  if (spotlightCardCode.value) return cardImage(spotlightCardCode.value)
  if (hub.value.promptSourceRef) {
    return resolveEntityThumbnailUrl(props.game, hub.value.promptSourceRef)
  }
  return null
})

const spotlightOverlayId = computed<string | undefined>(() => {
  if (spotlightCardCode.value) return cardArt(spotlightCardCode.value)
  if (hub.value.promptSourceRef) {
    return resolveEntityOverlayImageId(props.game, hub.value.promptSourceRef)
  }
  return undefined
})

function skillCostClass(cost: Parameters<typeof formatCost>[0]): string[] {
  const skill = costSkill(cost)
  return skill ? ['gc-skill-tint', `gc-skill-tint--${skill}`] : []
}

function skillLabelClass(body: string): string[] {
  if (!body.startsWith('$')) return []
  const match = parseInput(body).key.match(/(?:^|\.)test(Willpower|Intellect|Combat|Agility)$/)
  return match ? ['gc-skill-tint', `gc-skill-tint--${match[1].toLowerCase()}`] : []
}

function connectionImage(connection: string): string {
  const filename = connection === 'Equals' ? 'slash' : connection.toLowerCase()
  return `/img/arkham/connections/${filename}.svg`
}

function portraitName(investigatorId: string): string {
  const inv = props.game.investigators?.[investigatorId] ?? props.game.otherInvestigators?.[investigatorId]
  return inv ? localizedInvestigatorName(inv.name.title) : investigatorId
}

function portraitSrc(investigatorId: string): string {
  return investigatorPortrait(props.game, investigatorId)
}

function cardChoiceName(cardCode: string): string {
  return lookupCardName(dbCards, cardCode, cardCode)
}

function entityThumb(item: InterpretedChoice): string | null {
  return (
    resolveEntityThumbnailUrl(props.game, item.targetRef) ??
    resolveEntityThumbnailUrl(props.game, item.sourceRef)
  )
}

function entityOverlayId(item: InterpretedChoice): string | undefined {
  return (
    resolveEntityOverlayImageId(props.game, item.targetRef) ??
    resolveEntityOverlayImageId(props.game, item.sourceRef)
  )
}

function selectIndex(index: number) {
  highlight.clearHover()
  emit('choose', index)
}

function onKeydown(e: KeyboardEvent) {
  if (isTypingTarget(e.target)) return
  if (!visible.value || minimized.value) return
  if (e.key === ' ' || e.code === 'Space') {
    e.preventDefault()
    e.stopPropagation()
  }
}

onMounted(() => window.addEventListener('keydown', onKeydown, true))
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown, true)
  unregisterRenderedSurface('genericChoiceModal')
})

// Keep registerRenderedIndices watchEffect at the bottom of <script setup> (zero TDZ risk)
watchEffect(() => {
  if (!visible.value) {
    registerRenderedIndices('genericChoiceModal', [])
    return
  }
  registerRenderedIndices(
    'genericChoiceModal',
    allModalChoices.value.map((c) => c.index),
  )
})
</script>

<template>
  <Teleport to="body">
    <div
      v-if="visible && minimized"
      class="gc-minimized-pill"
      data-game-actionable="true"
    >
      <span class="gc-minimized-pill__title">{{ modalTitle }}</span>
      <button
        type="button"
        class="gc-minimized-pill__btn"
        @click="minimized = false"
      >
        {{ t('hud.genericChoice.expand') }}
      </button>
    </div>

    <div
      v-else-if="visible"
      class="gc-backdrop"
      role="dialog"
      aria-modal="true"
      :aria-label="t('hud.genericChoice.ariaLabel')"
    >
      <div class="gc-stage" data-game-actionable="true">
        <div v-if="spotlightImage" class="gc-card-pane">
          <img
            :src="spotlightImage"
            :data-image-id="spotlightOverlayId"
            data-card-overlay-above="true"
            alt=""
            class="gc-card-pane__img"
            draggable="false"
          />
        </div>

        <div class="gc-parchment">
          <header class="gc-header">
            <div class="gc-header__left">
              <h2 class="gc-title">{{ modalTitle }}</h2>
              <span v-if="selectionAmount" class="gc-count-badge">
                {{ t('hud.genericChoice.selectCount', { count: selectionAmount }) }}
              </span>
            </div>
            <button
              type="button"
              class="gc-min-btn"
              :title="t('hud.genericChoice.minimize')"
              @click="minimized = true"
            >
              —
            </button>
          </header>

          <p v-if="modalBodyHtml" class="gc-prompt-body" v-html="modalBodyHtml" />

          <!-- Non-interactive Info blocks -->
          <div v-if="infoChoices.length > 0" class="gc-info-list">
            <div
              v-for="item in infoChoices"
              :key="item.index"
              class="gc-info-block"
            >
              <template v-if="item.message.tag === MessageType.INFO">
                <FormattedEntry
                  v-for="(entry, entryIdx) in item.message.flavor.body"
                  :key="entryIdx"
                  :entry="entry"
                />
              </template>
            </div>
          </div>

          <!-- Compact CardLabel grid (<= 10 non-flippable cards) -->
          <div v-if="cardChoices.length > 0" class="gc-card-grid">
            <button
              v-for="item in cardChoices"
              :key="item.index"
              type="button"
              class="gc-card-tile"
              :data-image-id="cardArt(item.message.cardCode)"
              data-card-overlay-above="true"
              @click="selectIndex(item.index)"
            >
              <img
                :src="cardImage(item.message.cardCode)"
                alt=""
                class="gc-card-tile__img"
                draggable="false"
              />
              <span class="gc-card-tile__name">{{ cardChoiceName(item.message.cardCode) }}</span>
            </button>
          </div>

          <!-- Investigator PortraitLabel grid -->
          <div v-if="portraitChoices.length > 0" class="gc-portrait-grid">
            <button
              v-for="item in portraitChoices"
              :key="item.index"
              type="button"
              class="gc-portrait-tile"
              @mouseenter="highlight.setHoverIds(item.highlightIds)"
              @mouseleave="highlight.clearHover()"
              @click="selectIndex(item.index)"
            >
              <img
                :src="portraitSrc(item.message.investigatorId)"
                alt=""
                class="gc-portrait-tile__img"
                draggable="false"
              />
              <span class="gc-portrait-tile__name">{{ portraitName(item.message.investigatorId) }}</span>
            </button>
          </div>

          <!-- ChaosTokenLabel grid -->
          <div v-if="chaosTokenChoices.length > 0" class="gc-token-grid">
            <button
              v-for="item in chaosTokenChoices"
              :key="item.index"
              type="button"
              class="gc-token-btn"
              @click="selectIndex(item.index)"
            >
              <img
                :src="chaosTokenImage(item.message.face)"
                :alt="item.message.face"
                class="gc-token-btn__img"
                draggable="false"
              />
            </button>
          </div>

          <!-- TarotLabel grid -->
          <div v-if="tarotChoices.length > 0" class="gc-card-grid">
            <button
              v-for="item in tarotChoices"
              :key="item.index"
              type="button"
              class="gc-card-tile"
              @click="selectIndex(item.index)"
            >
              <img
                :src="imgsrc(`tarot/${tarotCardImage(item.message.tarotCard)}`)"
                alt=""
                class="gc-card-tile__img"
                :class="item.message.tarotCard.facing"
                draggable="false"
              />
              <span class="gc-card-tile__name">{{ item.message.tarotCard.arcana }}</span>
            </button>
          </div>

          <!-- ConnectionLabel row -->
          <div v-if="connectionChoices.length > 0" class="gc-connection-row">
            <button
              v-for="item in connectionChoices"
              :key="item.index"
              type="button"
              class="gc-connection-btn"
              :aria-label="item.message.connection"
              @click="selectIndex(item.index)"
            >
              <img :src="connectionImage(item.message.connection)" alt="" />
            </button>
          </div>

          <!-- Button / Label / Skill / Cost / Ability / Mixed Target / Fallback choices -->
          <div v-if="buttonChoices.length > 0" class="gc-option-list">
            <template v-for="item in buttonChoices" :key="item.index">
              <!-- LABEL -->
              <button
                v-if="item.message.tag === MessageType.LABEL"
                type="button"
                class="gc-option-btn"
                :class="skillLabelClass(item.message.label)"
                @click="selectIndex(item.index)"
              >
                <span v-if="item.message.label === 'Choose {skull}'">
                  {{ t('gameUi.choose') }} <i class="iconSkull" />
                </span>
                <span v-else-if="item.message.label === 'Choose {cultist}'">
                  {{ t('gameUi.choose') }} <i class="iconCultist" />
                </span>
                <span v-else-if="item.message.label === 'Choose {tablet}'">
                  {{ t('gameUi.choose') }} <i class="iconTablet" />
                </span>
                <span v-else-if="item.message.label === 'Choose {elderThing}'">
                  {{ t('gameUi.choose') }} <i class="iconElderThing" />
                </span>
                <span v-else v-html="formatRichLabel(item.message.label)" />
              </button>

              <!-- TOOLTIP_LABEL -->
              <button
                v-else-if="item.message.tag === MessageType.TOOLTIP_LABEL"
                type="button"
                class="gc-option-btn"
                :class="skillLabelClass(item.message.label)"
                v-tooltip="item.message.tooltip"
                @click="selectIndex(item.index)"
              >
                <span v-html="formatRichLabel(item.message.label)" />
              </button>

              <!-- COST_LABEL -->
              <button
                v-else-if="item.message.tag === MessageType.COST_LABEL"
                type="button"
                class="gc-option-btn"
                :class="skillCostClass(item.message.cost)"
                @click="selectIndex(item.index)"
              >
                <span v-html="formatRichLabel(formatCost(item.message.cost, t))" />
              </button>

              <!-- INVALID_LABEL -->
              <button
                v-else-if="item.message.tag === MessageType.INVALID_LABEL"
                type="button"
                class="gc-option-btn gc-option-btn--invalid"
                :class="skillLabelClass(item.message.label)"
                disabled
              >
                <span v-html="formatRichLabel(item.message.label)" />
              </button>

              <!-- SKILL_LABEL -->
              <button
                v-else-if="item.message.tag === MessageType.SKILL_LABEL"
                type="button"
                class="gc-option-btn gc-option-btn--skill"
                @click="selectIndex(item.index)"
              >
                <i :class="`icon${item.message.skillType}`" />
                <span>{{ t('gameUi.use') }} {{ t(`log.icon.${item.message.skillType.replace(/^Skill/, '').toLowerCase()}`) }}</span>
              </button>

              <!-- SKILL_LABEL_WITH_LABEL -->
              <button
                v-else-if="item.message.tag === MessageType.SKILL_LABEL_WITH_LABEL"
                type="button"
                class="gc-option-btn gc-option-btn--skill"
                @click="selectIndex(item.index)"
              >
                <i :class="`icon${item.message.skillType}`" />
                <span v-html="formatRichLabel(item.message.label)" />
              </button>

              <!-- ABILITY_LABEL -->
              <div
                v-else-if="item.message.tag === MessageType.ABILITY_LABEL"
                class="gc-ability-row"
                @mouseenter="highlight.setHoverIds(item.highlightIds)"
                @mouseleave="highlight.clearHover()"
              >
                <AbilityButton
                  :ability="item.message"
                  :game="game"
                  @click="selectIndex(item.index)"
                />
              </div>

              <!-- Mixed TargetLabel / Fallback choice -->
              <button
                v-else
                type="button"
                class="gc-option-btn gc-option-btn--entity"
                :class="{ 'gc-option-btn--fallback': item.isFallback }"
                :data-image-id="entityOverlayId(item)"
                data-card-overlay-above="true"
                @mouseenter="highlight.setHoverIds(item.highlightIds)"
                @mouseleave="highlight.clearHover()"
                @click="selectIndex(item.index)"
              >
                <img
                  v-if="entityThumb(item)"
                  :src="entityThumb(item)!"
                  alt=""
                  class="gc-option-thumb"
                  draggable="false"
                />
                <span class="gc-option-text">{{ formatChoiceTitle(item, game, dbCards, t) }}</span>
                <span v-if="item.isFallback" class="gc-fallback-tag">
                  {{ t('hud.genericChoice.fallbackBadge') }}
                </span>
              </button>
            </template>
          </div>

          <!-- Footer: Done buttons (div instead of global fixed footer element) -->
          <div v-if="doneChoices.length > 0" class="gc-footer">
            <button
              v-for="item in doneChoices"
              :key="item.index"
              type="button"
              class="gc-done-btn"
              @click="selectIndex(item.index)"
            >
              <span
                v-if="item.message.tag === MessageType.DONE"
                v-html="formatRichLabel(item.message.label)"
              />
            </button>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.gc-minimized-pill {
  position: fixed;
  top: 72px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 935;
  display: inline-flex;
  align-items: center;
  gap: 10px;
  padding: 6px 12px;
  border-radius: 999px;
  background: linear-gradient(180deg, rgba(24, 30, 42, 0.96), rgba(14, 18, 26, 0.96));
  border: 1px solid rgba(212, 182, 126, 0.65);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.65);
  color: #f4ebd6;
}

.gc-minimized-pill__title {
  font-size: 0.82rem;
  font-weight: 700;
}

.gc-minimized-pill__btn {
  padding: 3px 10px;
  border-radius: 999px;
  border: 1px solid rgba(243, 217, 153, 0.7);
  background: rgba(74, 58, 24, 0.9);
  color: #fff3c4;
  font-size: 0.76rem;
  font-weight: 700;
  cursor: pointer;
}

.gc-backdrop {
  position: fixed;
  inset: 0;
  z-index: 930;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  background: rgba(6, 9, 14, 0.62);
  backdrop-filter: blur(2px);
}

.gc-stage {
  display: flex;
  align-items: flex-start;
  gap: 16px;
  max-width: min(920px, 94vw);
  max-height: 86vh;
}

.gc-card-pane {
  flex-shrink: 0;
  width: 224px;
  border-radius: 10px;
  overflow: hidden;
  border: 2px solid var(--gothic-brass-strong, rgba(214, 184, 122, 0.86));
  box-shadow: var(--gothic-frame-shadow, 0 18px 46px rgba(0, 0, 0, 0.78));
  background: var(--gothic-obsidian-bottom, rgba(10, 13, 20, 0.98));
}

.gc-card-pane__img {
  width: 100%;
  height: auto;
  display: block;
}

.gc-parchment {
  min-width: min(460px, 88vw);
  max-width: 640px;
  max-height: 86vh;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 18px 22px;
  border-radius: 10px;
  background: linear-gradient(
    180deg,
    var(--gothic-obsidian-top, rgba(16, 20, 30, 0.96)),
    var(--gothic-obsidian-bottom, rgba(10, 13, 20, 0.98))
  );
  border: 2px solid var(--gothic-brass-strong, rgba(214, 184, 122, 0.86));
  box-shadow: var(--gothic-frame-shadow, 0 20px 50px rgba(0, 0, 0, 0.82));
  color: #f4ebd6;
}

.gc-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding-bottom: 10px;
  border-bottom: 1.5px solid var(--gothic-brass-subtle, rgba(196, 169, 118, 0.34));
}

.gc-header__left {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.gc-title {
  margin: 0;
  font-family: var(--gothic-serif, Georgia, serif);
  font-size: 1.16rem;
  font-weight: 800;
  letter-spacing: 0.02em;
  color: var(--gothic-gold-bright, #fff2cc);
}

.gc-count-badge {
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 0.74rem;
  font-weight: 700;
  background: rgba(243, 217, 153, 0.2);
  border: 1px solid rgba(243, 217, 153, 0.55);
  color: #ffefb8;
  flex-shrink: 0;
}

.gc-min-btn {
  width: 28px;
  height: 28px;
  border-radius: 6px;
  border: 1px solid rgba(196, 169, 118, 0.4);
  background: rgba(255, 255, 255, 0.06);
  color: #e8dec8;
  font-weight: 700;
  cursor: pointer;
  flex-shrink: 0;
}

.gc-min-btn:hover {
  background: rgba(243, 217, 153, 0.16);
}

.gc-prompt-body {
  margin: 0;
  font-size: 0.92rem;
  line-height: 1.5;
  color: #e9dfc8;
}

.gc-info-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.gc-info-block {
  padding: 10px 12px;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(196, 169, 118, 0.22);
  font-size: 0.88rem;
  line-height: 1.45;
}

.gc-card-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(110px, 1fr));
  gap: 10px;
}

.gc-card-tile {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  padding: 6px;
  border-radius: 8px;
  border: 1px solid rgba(196, 169, 118, 0.42);
  background: rgba(20, 25, 36, 0.92);
  color: #f4ebd6;
  cursor: pointer;
  transition: transform 0.12s ease, border-color 0.12s ease;
}

.gc-card-tile:hover {
  transform: translateY(-2px);
  border-color: #f3d999;
  box-shadow: 0 4px 14px rgba(243, 217, 153, 0.25);
}

.gc-card-tile__img {
  width: 100%;
  border-radius: 5px;
  display: block;
}

.gc-card-tile__name {
  font-size: 0.74rem;
  font-weight: 700;
  text-align: center;
}

.gc-portrait-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.gc-portrait-tile {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 12px 6px 6px;
  border-radius: 8px;
  border: 1px solid rgba(196, 169, 118, 0.45);
  background: rgba(24, 30, 42, 0.92);
  color: #f4ebd6;
  cursor: pointer;
}

.gc-portrait-tile:hover {
  border-color: #f3d999;
  background: rgba(48, 42, 28, 0.92);
}

.gc-portrait-tile__img {
  width: 44px;
  height: 44px;
  border-radius: 6px;
  object-fit: cover;
}

.gc-portrait-tile__name {
  font-size: 0.88rem;
  font-weight: 700;
}

.gc-token-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.gc-token-btn {
  padding: 6px;
  border-radius: 50%;
  border: 2px solid rgba(196, 169, 118, 0.5);
  background: rgba(16, 20, 28, 0.9);
  cursor: pointer;
}

.gc-token-btn:hover {
  border-color: #ffe28a;
  transform: scale(1.06);
}

.gc-token-btn__img {
  width: 48px;
  height: 48px;
  display: block;
}

.gc-connection-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.gc-connection-btn {
  padding: 8px;
  border-radius: 8px;
  border: 1px solid rgba(196, 169, 118, 0.45);
  background: rgba(24, 30, 42, 0.92);
  cursor: pointer;
}

.gc-connection-btn img {
  width: 32px;
  height: 32px;
  display: block;
}

.gc-option-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.gc-option-btn {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 11px 14px;
  border-radius: 7px;
  border: 1px solid rgba(196, 169, 118, 0.42);
  background: linear-gradient(180deg, rgba(34, 41, 56, 0.94), rgba(24, 30, 42, 0.96));
  color: #f5ecd8;
  font-size: 0.9rem;
  font-weight: 600;
  text-align: left;
  cursor: pointer;
  transition: all 0.12s ease;
}

.gc-option-btn:hover:not(:disabled) {
  border-color: #f3d999;
  background: linear-gradient(180deg, rgba(64, 54, 34, 0.95), rgba(44, 37, 24, 0.96));
  color: #fff6d6;
}

.gc-option-btn--invalid {
  opacity: 0.48;
  cursor: not-allowed;
}

.gc-option-btn--fallback {
  border-style: dashed;
}

.gc-skill-tint--willpower {
  border-left: 4px solid #7aa6f0;
}

.gc-skill-tint--intellect {
  border-left: 4px solid #e6a944;
}

.gc-skill-tint--combat {
  border-left: 4px solid #d95b54;
}

.gc-skill-tint--agility {
  border-left: 4px solid #4ebd84;
}

.gc-option-thumb {
  width: 28px;
  height: 38px;
  border-radius: 4px;
  object-fit: cover;
  flex-shrink: 0;
}

.gc-option-text {
  flex: 1;
  min-width: 0;
}

.gc-fallback-tag {
  font-size: 0.68rem;
  padding: 1px 6px;
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.12);
  color: #d6cbb4;
}

.gc-ability-row {
  display: flex;
}

.gc-footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding-top: 8px;
  border-top: 1px solid rgba(196, 169, 118, 0.24);
}

.gc-done-btn {
  padding: 9px 18px;
  border-radius: 7px;
  border: 1px solid rgba(243, 217, 153, 0.72);
  background: linear-gradient(180deg, rgba(94, 72, 32, 0.96), rgba(66, 50, 22, 0.96));
  color: #fff5cf;
  font-size: 0.9rem;
  font-weight: 700;
  cursor: pointer;
}

.gc-done-btn:hover {
  border-color: #ffe699;
  filter: brightness(1.08);
}

@media (max-width: 760px) {
  .gc-stage {
    flex-direction: column;
    align-items: center;
  }

  .gc-card-pane {
    width: 140px;
  }
}
</style>
