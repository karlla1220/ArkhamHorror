<script lang="ts" setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useActionHub } from '@/arkham/composables/useActionHub'
import { useBoardHighlight } from '@/arkham/composables/useBoardHighlight'
import {
  actionCategoryLabel,
  formatChoiceDescriptionHtml,
  formatChoiceTitle,
  resolveEntityDisplayName,
  resolveEntityOverlayImageId,
  resolveEntityThumbnailUrl,
} from '@/arkham/interpreter/choiceDisplay'
import type { EntityRef, InterpretedChoice } from '@/arkham/interpreter'
import { cardArt, cardImage } from '@/arkham/cardImages'
import { formatContent } from '@/arkham/helpers'
import { iconClasses } from '@/arkham/icons'
import { localizedInvestigatorName } from '@/arkham/investigatorName'
import type { Game } from '@/arkham/types/Game'
import { useCardStore } from '@/stores/cards'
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
const cardStore = useCardStore()
const activeInvestigator = computed(() => {
  const id = hub.value.investigatorId
  return id ? props.game.investigators?.[id] ?? null : null
})
const {
  hub,
  activePickerCategory,
  activePickerEnemyId,
  activePickerEntityId,
  closePicker,
  choicesForCategory,
  choicesForEnemy,
  choicesForEntity,
  rememberActionSource,
} = useActionHub(() => props.game, () => props.playerId)
const highlight = useBoardHighlight()

const isOpen = computed(
  () =>
    activePickerCategory.value !== null ||
    activePickerEnemyId.value !== null ||
    activePickerEntityId.value !== null,
)

const pickerChoices = computed<InterpretedChoice[]>(() => {
  if (activePickerEnemyId.value) return choicesForEnemy(activePickerEnemyId.value)
  if (activePickerEntityId.value) return choicesForEntity(activePickerEntityId.value)
  if (activePickerCategory.value) return choicesForCategory(activePickerCategory.value)
  return []
})

const hoveredOption = ref<InterpretedChoice | null>(null)

watch(isOpen, () => {
  hoveredOption.value = null
})

const spotlightEnemy = computed(() => {
  if (activePickerEnemyId.value) return props.game.enemies?.[activePickerEnemyId.value] ?? null
  const hoveredEnemyId =
    hoveredOption.value?.targetRef?.kind === 'enemy'
      ? hoveredOption.value.targetRef.id
      : hoveredOption.value?.sourceRef?.kind === 'enemy'
        ? hoveredOption.value.sourceRef.id
        : null
  if (hoveredEnemyId && props.game.enemies?.[hoveredEnemyId]) {
    return props.game.enemies[hoveredEnemyId]
  }
  const firstEnemyChoice = pickerChoices.value.find(
    (c) => c.targetRef?.kind === 'enemy' || c.sourceRef?.kind === 'enemy',
  )
  const firstEnemyId =
    firstEnemyChoice?.targetRef?.kind === 'enemy'
      ? firstEnemyChoice.targetRef.id
      : firstEnemyChoice?.sourceRef?.kind === 'enemy'
        ? firstEnemyChoice.sourceRef.id
        : null
  return firstEnemyId ? props.game.enemies?.[firstEnemyId] ?? null : null
})

const spotlightRef = computed<EntityRef | null>(() => {
  if (spotlightEnemy.value) {
    return {
      kind: 'enemy',
      id: spotlightEnemy.value.id,
      cardCode: spotlightEnemy.value.cardCode,
      cardId: spotlightEnemy.value.cardId,
      locationId: null,
      ownerInvestigatorId: null,
      engagedInvestigatorIds: spotlightEnemy.value.engagedInvestigators ?? [],
      inPlay: true,
      inHand: false,
      isGhost: false,
    }
  }
  const active = hoveredOption.value ?? pickerChoices.value[0]
  if (!active) return null
  return active.targetRef ?? active.sourceRef ?? null
})

const spotlightImage = computed(() => {
  if (spotlightEnemy.value) return cardImage(spotlightEnemy.value.cardCode)
  return resolveEntityThumbnailUrl(props.game, spotlightRef.value)
})

const spotlightOverlayId = computed(() => {
  if (spotlightEnemy.value) return cardArt(spotlightEnemy.value.cardCode)
  return resolveEntityOverlayImageId(props.game, spotlightRef.value)
})

const modalTitle = computed(() => {
  if (spotlightEnemy.value && activePickerEnemyId.value) {
    return resolveEntityDisplayName(props.game, dbCards, spotlightRef.value)
  }
  if (activePickerEntityId.value && spotlightRef.value) {
    return resolveEntityDisplayName(props.game, dbCards, spotlightRef.value)
  }
  if (activePickerCategory.value) {
    return actionCategoryLabel(activePickerCategory.value, t)
  }
  return t('hud.picker.title')
})

const modalSubtitle = computed(() => {
  if (spotlightEnemy.value) {
    const parts: string[] = []
    if (spotlightEnemy.value.modifiedFight !== null) {
      parts.push(t('hud.picker.enemyFight', { value: spotlightEnemy.value.modifiedFight }))
    }
    if (spotlightEnemy.value.modifiedHealth !== null) {
      const dmg = spotlightEnemy.value.tokens?.Damage ?? 0
      parts.push(
        t('hud.picker.enemyHealth', {
          current: Math.max(0, spotlightEnemy.value.modifiedHealth - dmg),
          max: spotlightEnemy.value.modifiedHealth,
        }),
      )
    }
    if (spotlightEnemy.value.modifiedEvade !== null) {
      parts.push(t('hud.picker.enemyEvade', { value: spotlightEnemy.value.modifiedEvade }))
    }
    if (parts.length > 0) return parts.join(' · ')
  }
  return t('hud.picker.subtitle')
})

function itemThumb(item: InterpretedChoice): string | null {
  return (
    resolveEntityThumbnailUrl(props.game, item.sourceRef) ??
    resolveEntityThumbnailUrl(props.game, item.targetRef)
  )
}

function itemOverlayId(item: InterpretedChoice): string | undefined {
  return (
    resolveEntityOverlayImageId(props.game, item.sourceRef) ??
    resolveEntityOverlayImageId(props.game, item.targetRef)
  )
}

function itemTitle(item: InterpretedChoice): string {
  return formatChoiceTitle(item, props.game, dbCards, t)
}

const ARKHAMDB_ICON_ALIASES: Record<string, string> = {
  free: 'fast',
  elder_sign: 'elderSign',
  auto_fail: 'autoFail',
  elder_thing: 'elderThing',
  per_investigator: 'perPlayer',
}

function formatArkhamDbText(raw: string): string {
  const normalized = raw
    .replace(/\n+/g, ' · ')
    .replace(/\[([a-z_]+)\]/gi, (match, rawKey: string) => {
      const lower = rawKey.toLowerCase()
      const mapped = ARKHAMDB_ICON_ALIASES[lower] ?? lower
      return mapped in iconClasses ? `{${mapped}}` : match
    })
  return formatContent(normalized.slice(0, 180))
}

function itemDescHtml(item: InterpretedChoice): string | null {
  const explicit = formatChoiceDescriptionHtml(item, t)
  if (explicit) return explicit
  // Fallback to card text from ArkhamDB when an asset ability has no custom tooltip,
  // converting ArkhamDB [action]/[combat] tokens into icon spans via formatContent.
  if (item.sourceRef?.kind === 'asset' && item.sourceRef.cardCode) {
    const rec = dbCards.getDbCard(item.sourceRef.cardCode.replace(/^c/, ''))
    if (rec?.text) {
      return formatArkhamDbText(rec.text)
    }
  }
  return null
}

function itemStatHints(item: InterpretedChoice): string[] {
  const hints: string[] = []
  const inv = activeInvestigator.value

  // Explicit enemy target or enemy-source basic action vs untargeted weapon/asset ability
  const explicitEnemyId =
    item.targetRef?.kind === 'enemy'
      ? item.targetRef.id
      : item.sourceRef?.kind === 'enemy'
        ? item.sourceRef.id
        : null
  const isUntargetedWeaponAbility =
    item.sourceRef?.kind === 'asset' && !item.isBasic && explicitEnemyId === null
  const enemy = explicitEnemyId ? props.game.enemies?.[explicitEnemyId] ?? null : null

  // Asset weapon / tool uses (Ammo, Charge, Secret, Supply)
  if (item.sourceRef?.kind === 'asset') {
    const asset = props.game.assets?.[item.sourceRef.id]
    if (asset?.tokens) {
      const tokenKeys: Array<keyof typeof asset.tokens> = [
        'Ammo',
        'Charge',
        'Secret',
        'Supply',
      ]
      for (const key of tokenKeys) {
        const count = asset.tokens[key]
        if (typeof count === 'number' && count > 0) {
          hints.push(t('hud.picker.tokenCount', { label: t(`token.${key}`), count }))
        }
      }
    }
  }

  if (isUntargetedWeaponAbility && inv && (item.actionCategory === 'fight' || item.actionCategory === 'evade')) {
    const candidateEnemies = pickerChoices.value
      .map((opt) =>
        opt.targetRef?.kind === 'enemy'
          ? props.game.enemies?.[opt.targetRef.id]
          : opt.sourceRef?.kind === 'enemy'
            ? props.game.enemies?.[opt.sourceRef.id]
            : null,
      )
      .filter((e): e is NonNullable<typeof e> => Boolean(e))
    const uniqueEnemies = Array.from(new Map(candidateEnemies.map((e) => [e.id, e])).values())
    if (item.actionCategory === 'fight') {
      const combatVal = inv.modifiedCombat ?? inv.combat
      const fights = uniqueEnemies
        .map((e) => e.modifiedFight)
        .filter((v): v is number => v !== null && v !== undefined)
      if (fights.length > 0) {
        const minF = Math.min(...fights)
        const maxF = Math.max(...fights)
        const range = minF === maxF ? `${minF}` : `${minF}~${maxF}`
        hints.push(t('hud.picker.baseCombatBonusVsRange', { skillValue: combatVal, range }))
      } else {
        hints.push(t('hud.picker.baseCombatBonus', { skillValue: combatVal }))
      }
    } else if (item.actionCategory === 'evade') {
      const agilityVal = inv.modifiedAgility ?? inv.agility
      const evades = uniqueEnemies
        .map((e) => e.modifiedEvade)
        .filter((v): v is number => v !== null && v !== undefined)
      if (evades.length > 0) {
        const minE = Math.min(...evades)
        const maxE = Math.max(...evades)
        const range = minE === maxE ? `${minE}` : `${minE}~${maxE}`
        hints.push(t('hud.picker.baseAgilityBonusVsRange', { skillValue: agilityVal, range }))
      }
    }
  } else if (enemy) {
    if (item.actionCategory === 'fight' && enemy.modifiedFight !== null && inv) {
      const combatVal = inv.modifiedCombat ?? inv.combat
      if (item.sourceRef?.kind === 'asset' && !item.isBasic) {
        hints.push(t('hud.picker.baseCombatBonusVsEnemy', { skillValue: combatVal, fight: enemy.modifiedFight }))
      } else {
        const base = t('hud.picker.combatVsEnemy', { skillValue: combatVal, fight: enemy.modifiedFight })
        hints.push(item.isBasic ? `${base} · ${t('hud.picker.basicDeal1')}` : base)
      }
    } else if (item.actionCategory === 'evade' && enemy.modifiedEvade !== null && inv) {
      const agilityVal = inv.modifiedAgility ?? inv.agility
      if (item.sourceRef?.kind === 'asset' && !item.isBasic) {
        hints.push(t('hud.picker.baseAgilityBonusVsEnemy', { skillValue: agilityVal, evade: enemy.modifiedEvade }))
      } else {
        hints.push(t('hud.picker.agilityVsEnemy', { skillValue: agilityVal, evade: enemy.modifiedEvade }))
      }
    }

    const engagedIds = enemy.engagedInvestigators ?? []
    if (engagedIds.length > 0) {
      const names = engagedIds
        .map((id) => props.game.investigators?.[id]?.name?.title)
        .filter((n): n is string => Boolean(n))
        .map(localizedInvestigatorName)
      if (names.length > 0) {
        hints.push(t('hud.picker.engagedWith', { names: names.join(', ') }))
      }
    } else if (item.actionCategory === 'engage') {
      hints.push(t('hud.picker.currentlyUnengaged'))
    }
  }

  // Location investigate context
  const loc =
    item.actionCategory === 'investigate' && inv?.location
      ? props.game.locations?.[inv.location] ?? null
      : null
  if (loc && inv && loc.shroud !== null && loc.shroud !== undefined) {
    const intVal = inv.modifiedIntellect ?? inv.intellect
    hints.push(
      t('hud.picker.investigateHint', {
        skillValue: intVal,
        shroud: loc.shroud,
        clues: loc.tokens?.Clue ?? 0,
      }),
    )
  }

  // Play card resource cost hint
  if (item.actionCategory === 'playCard' && item.targetRef?.cardCode) {
    const code = item.targetRef.cardCode
    const def = cardStore.cards.find((c) => c.cardCode === code || c.cardCode === code.replace(/^c/, ''))
    if (def?.cost?.tag === 'StaticCost') {
      hints.push(t('hud.picker.costHint', { cost: def.cost.contents }))
    } else if (def?.cost?.tag === 'DynamicCost') {
      hints.push(t('hud.picker.costHint', { cost: 'X' }))
    }
  }

  return hints
}

function selectOption(item: InterpretedChoice) {
  rememberActionSource(item.sourceRef)
  highlight.clearHover()
  closePicker()
  emit('choose', item.index)
}

function onKeydown(e: KeyboardEvent) {
  if (!isOpen.value) return
  if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    closePicker()
  } else if (e.key === ' ' || e.code === 'Space') {
    // Prevent Space from firing background skip/continue shortcuts while the picker is open.
    e.preventDefault()
    e.stopPropagation()
  }
}

onMounted(() => window.addEventListener('keydown', onKeydown, true))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown, true))
</script>

<template>
  <Teleport to="body">
    <div
      v-if="isOpen && pickerChoices.length > 0"
      class="action-picker-backdrop"
      @click.self="closePicker"
    >
      <div class="action-picker-stage" data-game-actionable="true">
        <div v-if="spotlightImage" class="stage-card-pane">
          <img
            :src="spotlightImage"
            :data-image-id="spotlightOverlayId"
            data-card-overlay-above="true"
            alt=""
            class="stage-card-pane__img"
            draggable="false"
          />
        </div>

        <div class="stage-parchment-pane">
          <header class="parchment-header">
            <h2 class="parchment-title">{{ modalTitle }}</h2>
            <p class="parchment-subtitle">{{ modalSubtitle }}</p>
            <button
              type="button"
              class="parchment-close"
              :aria-label="t('close')"
              @click="closePicker"
            >
              ✕
            </button>
          </header>

          <div class="option-list">
            <button
              v-for="item in pickerChoices"
              :key="item.index"
              type="button"
              class="option-card"
              :data-image-id="itemOverlayId(item)"
              data-card-overlay-above="true"
              @mouseenter="hoveredOption = item; highlight.setHoverIds(item.highlightIds)"
              @mouseleave="hoveredOption = null; highlight.clearHover()"
              @click="selectOption(item)"
            >
              <img
                v-if="itemThumb(item)"
                :src="itemThumb(item)!"
                alt=""
                class="option-card__thumb"
                draggable="false"
              />
              <div class="option-card__body">
                <div class="option-card__title">
                  {{ itemTitle(item) }}
                  <span v-if="item.actionCategory" class="option-card__tag">
                    {{ actionCategoryLabel(item.actionCategory, t) }}
                  </span>
                </div>
                <div v-if="itemStatHints(item).length > 0" class="option-card__hints">
                  <span v-for="(hint, hi) in itemStatHints(item)" :key="hi" class="option-card__hint">
                    {{ hint }}
                  </span>
                </div>
                <div
                  v-if="itemDescHtml(item)"
                  class="option-card__desc"
                  v-html="itemDescHtml(item)"
                />
              </div>
            </button>
          </div>

          <div class="parchment-footer">
            <button type="button" class="cancel-btn" @click="closePicker">
              {{ t('cancel') }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.action-picker-backdrop {
  position: fixed;
  inset: 0;
  z-index: 1200;
  background: rgba(6, 10, 16, 0.72);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
}

.action-picker-stage {
  display: flex;
  align-items: stretch;
  gap: 18px;
  max-width: 820px;
  width: 100%;
  max-height: 82vh;
}

.stage-card-pane {
  flex: 0 0 240px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.stage-card-pane__img {
  width: 240px;
  height: auto;
  border-radius: 10px;
  border: 2px solid rgba(214, 184, 122, 0.75);
  box-shadow: 0 14px 36px rgba(0, 0, 0, 0.78);
}

.stage-parchment-pane {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  border-radius: 10px;
  border: 2px solid var(--gothic-brass-strong, rgba(214, 184, 122, 0.86));
  background: var(--gothic-parchment-bg, linear-gradient(160deg, #efe7d6 0%, #dfd4bc 55%, #cfc1a3 100%));
  color: var(--gothic-parchment-ink, #1e1811);
  box-shadow: var(--gothic-parchment-shadow, 0 20px 50px rgba(0, 0, 0, 0.82));
  overflow: hidden;
}

.parchment-header {
  position: relative;
  padding: 14px 42px 12px 20px;
  border-bottom: 2px solid var(--gothic-parchment-rule, rgba(46, 36, 24, 0.4));
  background: var(--gothic-parchment-header, linear-gradient(180deg, rgba(255, 252, 244, 0.62), rgba(198, 182, 150, 0.24)));
  box-shadow: inset 0 -1px 0 rgba(255, 252, 242, 0.55);
  text-align: center;
}

.parchment-title {
  margin: 0;
  font-family: var(--gothic-serif, Georgia, serif);
  font-size: 1.24rem;
  font-weight: 800;
  color: #19130c;
}

.parchment-subtitle {
  margin: 4px 0 0;
  font-size: 0.8rem;
  color: var(--gothic-parchment-muted, #4c3e2b);
}

.parchment-close {
  position: absolute;
  top: 10px;
  right: 10px;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  border: 1px solid rgba(46, 36, 24, 0.35);
  background: rgba(255, 250, 238, 0.65);
  color: #2c2419;
  font-weight: 700;
  cursor: pointer;
}

.option-list {
  flex: 1;
  overflow-y: auto;
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.option-card {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 10px 12px;
  border-radius: 6px;
  border: 1px solid rgba(72, 58, 38, 0.42);
  background: rgba(255, 251, 240, 0.82);
  color: #1c1710;
  text-align: left;
  cursor: pointer;
  transition: all 0.14s ease;
}

.option-card:hover {
  border-color: #7c5820;
  background: #fffdf5;
  box-shadow: 0 3px 12px rgba(92, 66, 24, 0.24);
  transform: translateY(-1px);
}

.option-card__thumb {
  width: 40px;
  height: 54px;
  object-fit: cover;
  border-radius: 4px;
  border: 1px solid rgba(60, 48, 32, 0.35);
  flex-shrink: 0;
}

.option-card__body {
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.option-card__title {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  font-size: 0.92rem;
  font-weight: 700;
  color: #19140d;
}

.option-card__tag {
  font-size: 0.68rem;
  font-weight: 700;
  padding: 1px 6px;
  border-radius: 3px;
  background: rgba(114, 82, 34, 0.16);
  color: #5c4014;
}

.option-card__hints {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin-top: 2px;
}

.option-card__hint {
  font-size: 0.74rem;
  font-weight: 700;
  padding: 1px 6px;
  border-radius: 4px;
  background: rgba(34, 62, 92, 0.12);
  border: 1px solid rgba(34, 62, 92, 0.24);
  color: #1f3954;
}

.option-card__desc {
  font-size: 0.8rem;
  color: #3f3528;
  line-height: 1.35;
}

.parchment-footer {
  padding: 10px 16px 12px;
  border-top: 1px solid rgba(46, 36, 24, 0.2);
  display: flex;
  justify-content: flex-end;
}

.cancel-btn {
  padding: 7px 18px;
  border-radius: 6px;
  border: 1.5px solid var(--gothic-brass, rgba(196, 169, 118, 0.72));
  background: var(--gothic-btn-bg, linear-gradient(180deg, #32394a 0%, #1d222e 100%));
  color: #f7ebd0;
  font-family: var(--gothic-serif, Georgia, serif);
  font-size: 0.86rem;
  font-weight: 700;
  letter-spacing: 0.03em;
  cursor: pointer;
  transition: border-color 0.14s ease, background 0.14s ease, box-shadow 0.14s ease;
}

.cancel-btn:hover {
  border-color: var(--gothic-gold, #f3d999);
  background: var(--gothic-btn-hover, linear-gradient(180deg, #3e475c 0%, #262c3b 100%));
  box-shadow: 0 0 10px rgba(243, 217, 153, 0.28);
}

@media (max-width: 720px) {
  .action-picker-stage {
    flex-direction: column;
    align-items: center;
  }
  .stage-card-pane {
    flex: none;
  }
  .stage-card-pane__img {
    width: 150px;
  }
}
</style>
