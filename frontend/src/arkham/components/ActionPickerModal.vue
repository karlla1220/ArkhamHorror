<script lang="ts" setup>
import { entityElements, mapFirst } from '@/arkham/boardAnchor'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { enemyOfChoice, useActionHub } from '@/arkham/composables/useActionHub'
import { useBoardHighlight } from '@/arkham/composables/useBoardHighlight'
import { fightTargetOf, questionChoices, useEnemyFirstFight, type AttackMode } from '@/arkham/composables/useEnemyFirstFight'
import { handleEmbeddedI18n } from '@/arkham/i18n'
import { formatCost } from '@/arkham/cost'
import { previewAnswers, type PreviewRun } from '@/arkham/api'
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
import { isTypingTarget } from '@/arkham/helpers'
import FocusStage from '@/arkham/components/FocusStage.vue'
import WideCardTile from '@/arkham/components/WideCardTile.vue'
import { localizedInvestigatorName } from '@/arkham/investigatorName'
import type { Game } from '@/arkham/types/Game'
import { useCardStore } from '@/stores/cards'
import { useDbCardStore } from '@/stores/dbCards'
import { enemyHealthReading } from '@/arkham/enemyHealth'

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
  if (activePickerEnemyId.value) {
    const choices = choicesForEnemy(activePickerEnemyId.value)
    // Picked from the fight focus: only the ways to attack it.
    // Picked from the fight or evade focus: only the ways to do that to it.
    const focus = highlight.activeCategory.value
    return focus === 'fight' || focus === 'evade' ? choices.filter((c) => c.actionCategory === focus) : choices
  }
  if (activePickerEntityId.value) return choicesForEntity(activePickerEntityId.value)
  if (activePickerCategory.value) return choicesForCategory(activePickerCategory.value)
  return []
})

const hoveredOption = ref<InterpretedChoice | null>(null)

/* Enemy first: the enemy's own choices (basic fight, evade, engage...) plus every weapon
 * attack, one row per attack (and per mode, e.g. Cookie's Custom .32), checked against
 * the server preview of which enemies that attack's target question would offer. */
const enemyFirst = useEnemyFirstFight()
// What the enemy-first list is about: evading when the evade focus is on, else fighting.
const enemyAction = computed<'fight' | 'evade'>(() => (highlight.activeCategory.value === 'evade' ? 'evade' : 'fight'))
const isUntargetedFight = (c: InterpretedChoice) =>
  c.actionCategory === enemyAction.value && enemyOfChoice(c) === null
const weaponChoices = computed(() => hub.value.allChoices.filter(isUntargetedFight))

interface AttackRow {
  key: string
  choice: InterpretedChoice
  mode: AttackMode | null
  state: 'ok' | 'unknown' | 'blocked' | 'checking'
}

const attackRows = computed<AttackRow[]>(() => {
  const enemyId = activePickerEnemyId.value
  if (!enemyId || !enemyFirst) return []
  return weaponChoices.value.flatMap<AttackRow>((choice) => {
    const preview = enemyFirst.previews.value.get(choice.index)
    if (!preview) return [{ key: `${choice.index}`, choice, mode: null, state: enemyFirst.loading.value ? 'checking' : 'unknown' }]
    if (!preview.modes) return [{ key: `${choice.index}`, choice, mode: null, state: 'unknown' }]
    const fits = preview.modes.filter((m) => m.enemyIds.has(enemyId))
    if (fits.length === 0) return [{ key: `${choice.index}`, choice, mode: null, state: 'blocked' }]
    return fits.map((mode) => ({ key: `${choice.index}:${mode.optionIndex}`, choice, mode, state: 'ok' }))
  })
})

/* Location first, the same idea for investigating: an asset's investigate (Flashlight)
 * names no location, so a location's own list would miss it. The server preview of
 * answering it shows the skill test it starts, and that test's target is the location
 * it investigates; when it asks which location first (Local Map), its choices say.
 * Anything else: listed, and the engine asks. */
interface InvestigateRow {
  choice: InterpretedChoice
  state: 'ok' | 'unknown' | 'checking'
  // The engine will ask which location: answered with this one (as a weapon's enemy is).
  asksLocation: boolean
}
const investigatePreviews = ref<Map<number, PreviewRun>>(new Map())
const investigateLoading = ref(false)
let investigatePreviewKey = ''
const pickerLocationId = computed(() => {
  const id = activePickerEntityId.value
  return id && props.game.locations?.[id] ? id : null
})
const investigateAbilities = computed(() =>
  hub.value.allChoices.filter(
    (c) => c.actionCategory === 'investigate' && c.sourceRef?.kind !== 'location' && c.targetRef?.kind !== 'location',
  ),
)

async function previewInvestigates(choices: InterpretedChoice[]) {
  const g = props.game
  const key = `${g.id}:${g.scenarioSteps}:${choices.map((c) => c.index).join(',')}`
  if (key === investigatePreviewKey) return
  investigatePreviewKey = key
  investigatePreviews.value = new Map()
  investigateLoading.value = true
  try {
    const answer = (choice: number) => ({
      tag: 'Answer',
      contents: { choice, playerId: props.playerId, questionVersion: g.scenarioSteps },
    })
    const runs = await previewAnswers(g.id, choices.map((c) => [answer(c.index)]))
    if (key === investigatePreviewKey) investigatePreviews.value = new Map(choices.map((c, i) => [c.index, runs[i]]))
  } catch {
    // No preview: the rows stay, unchecked.
  } finally {
    investigateLoading.value = false
  }
}

const investigateRows = computed<InvestigateRow[]>(() => {
  const locationId = pickerLocationId.value
  if (!locationId) return []
  return investigateAbilities.value.flatMap<InvestigateRow>((choice) => {
    const run = investigatePreviews.value.get(choice.index)
    if (!run) return [{ choice, state: investigateLoading.value ? 'checking' : 'unknown', asksLocation: false }]
    if (run.status !== 'ok') return [{ choice, state: 'unknown', asksLocation: false }]
    const target = (run.skillTest as { target?: { tag?: string; contents?: unknown } } | null)?.target
    if (target?.tag === 'LocationTarget') return target.contents === locationId ? [{ choice, state: 'ok', asksLocation: false }] : []
    const offered = (questionChoices(run.question) ?? []).map(fightTargetOf)
    if (offered.length === 0 || offered.includes(null)) return [{ choice, state: 'unknown', asksLocation: false }]
    return offered.includes(locationId) ? [{ choice, state: 'ok', asksLocation: true }] : []
  })
})

watch(pickerLocationId, (locationId) => {
  if (locationId && investigateAbilities.value.length > 0) void previewInvestigates(investigateAbilities.value)
})

function investigateNote(row: InvestigateRow): string | null {
  if (row.state === 'checking') return t('hud.picker.investigateChecking')
  if (row.state === 'unknown') return t('hud.picker.investigateUnknown')
  return attackCost({ key: '', choice: row.choice, mode: null, state: 'ok' })
}

function selectInvestigate(row: InvestigateRow) {
  const locationId = pickerLocationId.value
  if (row.state === 'checking') return
  if (!row.asksLocation || !enemyFirst || !locationId) {
    selectOption(row.choice)
    return
  }
  rememberActionSource(row.choice.sourceRef)
  highlight.clearHover()
  highlight.clearFocusedTargets()
  closePicker()
  enemyFirst.attack(row.choice.index, [{ kind: 'fightTarget', enemyId: locationId }])
}

// Opened straight from an enemy (no board focus running): mark that enemy as the lit
// target so it stays above the shade, and take the mark off again on close.
let markedEnemy = false
// Answers to a question the engine is already asking about this enemy (a weapon's
// "which enemy?", an evade target...). Clicking the enemy IS the answer: no list.
const TARGET_ANSWERS = new Set(['FightLabel', 'FightLabelWithSkill', 'EvadeLabel', 'EvadeLabelWithSkill', 'EngageLabel', 'TargetLabel'])
watch(activePickerEnemyId, (enemyId) => {
  if (enemyId) {
    const direct = pickerChoices.value
    if (direct.length === 1 && weaponChoices.value.length === 0 && TARGET_ANSWERS.has(direct[0].message.tag)) {
      selectOption(direct[0])
      return
    }
  }
  if (enemyId && enemyFirst && weaponChoices.value.length > 0) void enemyFirst.ensurePreviews(weaponChoices.value)
  if (enemyId && highlight.activeCategory.value === null) {
    highlight.setFocusedTargets(null, [enemyId])
    markedEnemy = true
  } else if (!enemyId && markedEnemy) {
    markedEnemy = false
    if (highlight.activeCategory.value === null) highlight.clearFocusedTargets()
  }
})

// "{combat}" and friends are icon tokens in card text; a row title is plain text.
function withSkillNames(text: string): string {
  return text.replace(/\{(willpower|intellect|combat|agility|wild)\}/g, (_, skill) => t(`log.icon.${skill}`))
}

function attackTitle(row: AttackRow): string {
  const base = itemTitle(row.choice)
  const label = row.mode?.label
  return label ? `${base} · ${withSkillNames(label.startsWith('$') ? handleEmbeddedI18n(label, t) : label)}` : base
}

// What the attack costs (one action / one ammo / discard this...): what tells a
// weapon's two attacks apart, e.g. Knife's plain stab and its discard-for-+2.
function attackCost(row: AttackRow): string | null {
  const message = row.choice.message as { ability?: { type?: { cost?: Parameters<typeof formatCost>[0] } } }
  const cost = message.ability?.type?.cost
  const sourceId = row.choice.sourceRef?.id
  return cost ? formatCost(discardingSelf(cost, sourceId), t) || null : null
}

// Discarding the weapon itself (Knife's second attack) reads "discard this card",
// not the generic "discard a target".
function discardingSelf(cost: Parameters<typeof formatCost>[0], sourceId: string | undefined): Parameters<typeof formatCost>[0] {
  const node = cost as { tag?: string; contents?: unknown }
  if (node.tag === 'Costs' && Array.isArray(node.contents)) {
    return { ...node, contents: node.contents.map((c) => discardingSelf(c as typeof cost, sourceId)) } as typeof cost
  }
  if (node.tag === 'DiscardCost' && sourceId && JSON.stringify(node.contents ?? null).includes(`"${sourceId}"`)) {
    return { tag: 'LabeledCost', contents: ['$hud.picker.discardThis', node] } as unknown as typeof cost
  }
  return cost
}

function attackNote(row: AttackRow): string | null {
  if (row.state === 'checking') return t('hud.picker.attackChecking')
  if (row.state === 'unknown') return t('hud.picker.attackUnknown')
  if (row.state === 'blocked') return t('hud.picker.attackBlocked')
  return [attackCost(row), ...itemStatHints(row.choice)].filter(Boolean).join(' · ') || null
}

function selectAttack(row: AttackRow) {
  const enemyId = activePickerEnemyId.value
  if (row.state === 'blocked' || row.state === 'checking' || !enemyId) return
  rememberActionSource(row.choice.sourceRef)
  highlight.clearHover()
  highlight.clearFocusedTargets()
  closePicker()
  if (!enemyFirst) {
    emit('choose', row.choice.index)
    return
  }
  // Known mode first (Cookie's .32), then the enemy; anything else the engine asks on
  // the way (ammo to spend...) is the player's to answer.
  const before = row.mode && row.mode.optionIndex !== null ? [{ kind: 'option' as const, index: row.mode.optionIndex }] : []
  enemyFirst.attack(row.choice.index, [...before, { kind: 'fightTarget', enemyId }])
}

/* A compact panel beside what the action is about, instead of the centred modal, so
 * the board, the hand and the other targets stay in view (A): the enemy it was
 * opened from, the location an investigate / resign / explore happens at, the one
 * enemy an engage or parley is for. Card plays and abilities have no single target
 * on the board, so their list sits above the dock button that opened it (B). */
type Anchor = { kind: 'enemy' | 'location' | 'entity'; id: string } | { kind: 'dock'; category: string }
const LOCATION_CATEGORIES = new Set(['investigate', 'resign', 'explore'])
const ENEMY_CATEGORIES = new Set(['engage', 'parley'])
const DOCK_CATEGORIES = new Set(['playCard', 'cardAbility'])
const anchor = computed<Anchor | null>(() => {
  if (activePickerEnemyId.value) return { kind: 'enemy', id: activePickerEnemyId.value }
  // A card's own action list (an agenda's resign, a location's abilities): beside that card.
  if (activePickerEntityId.value) return { kind: 'entity', id: activePickerEntityId.value }
  const category = activePickerCategory.value
  if (!category) return null
  const refs = pickerChoices.value.flatMap((c) => [c.targetRef, c.sourceRef])
  const only = (kind: string) => {
    const ids = new Set(refs.filter((r) => r?.kind === kind).map((r) => r!.id))
    return ids.size === 1 ? [...ids][0] : null
  }
  if (LOCATION_CATEGORIES.has(category)) {
    const id = only('location') ?? activeInvestigator.value?.location ?? null
    return id ? { kind: 'location', id } : null
  }
  if (ENEMY_CATEGORIES.has(category)) {
    const id = only('enemy')
    return id ? { kind: 'enemy', id } : null
  }
  if (DOCK_CATEGORIES.has(category)) return { kind: 'dock', category }
  return null
})
const anchored = computed(() => anchor.value !== null)
const anchorStyle = ref<Record<string, string>>({})
const PANEL_WIDTH = 380
const GAP = 14

function anchorElement(a: Anchor): Element | null {
  const visible = (el: Element) => {
    const r = el.getBoundingClientRect()
    return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < window.innerHeight
  }
  const all = (selector: string) => [...document.querySelectorAll(selector)]
  if (a.kind === 'dock') return all(`[data-dock-category="${a.category}"]`).find(visible) ?? null
  if (a.kind === 'location') return all(`.card--locations[data-id="${a.id}"]`).find(visible) ?? null
  if (a.kind === 'entity') return entityElements(a.id)[0] ?? null
  // The map copy first (that is where the eye is on the board), the threat-area tile last.
  return mapFirst(entityElements(a.id))[0] ?? null
}

function placeAnchoredPanel() {
  const a = anchor.value
  if (!a) return
  const el = anchorElement(a)
  if (!el) {
    anchorStyle.value = {}
    return
  }
  // A hovered card's big overlay would sit on top of the panel.
  document.dispatchEvent(new CustomEvent('arkham:clear-card-overlay'))
  const r = el.getBoundingClientRect()
  if (a.kind === 'dock') {
    // Grows upward from just above the button.
    const left = Math.min(Math.max(GAP, r.left), window.innerWidth - GAP - PANEL_WIDTH)
    anchorStyle.value = { left: `${left}px`, bottom: `${window.innerHeight - r.top + GAP}px` }
    return
  }
  const left = r.right + GAP + PANEL_WIDTH <= window.innerWidth ? r.right + GAP : Math.max(GAP, r.left - GAP - PANEL_WIDTH)
  let top = Math.min(Math.max(GAP, r.top - 20), Math.max(GAP, window.innerHeight - 420))
  // Keep clear of the board focus tab, which says what is being picked.
  const tab = document.querySelector('.target-focus-tab')?.getBoundingClientRect()
  if (tab && left < tab.right && left + PANEL_WIDTH > tab.left && top < tab.bottom + GAP) top = tab.bottom + GAP
  anchorStyle.value = { left: `${left}px`, top: `${top}px` }
}

watch(anchor, async (on, before) => {
  if (JSON.stringify(on) === JSON.stringify(before)) return
  anchorStyle.value = {}
  if (!on) return
  await nextTick()
  placeAnchoredPanel()
})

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
    return resolveEntityDisplayName(props.game, dbCards, spotlightRef.value, t)
  }
  if (activePickerEntityId.value && spotlightRef.value) {
    return resolveEntityDisplayName(props.game, dbCards, spotlightRef.value, t)
  }
  if (activePickerCategory.value) {
    return actionCategoryLabel(activePickerCategory.value, t)
  }
  return t('hud.picker.title')
})

// The enemy's numbers, short enough for the pill too.
const enemyStats = computed<string | null>(() => {
  if (spotlightEnemy.value) {
    const parts: string[] = []
    if (spotlightEnemy.value.modifiedFight !== null) {
      parts.push(t('hud.picker.enemyFight', { value: spotlightEnemy.value.modifiedFight }))
    }
    const health = enemyHealthReading(spotlightEnemy.value)
    if (health.max !== null) {
      parts.push(t('hud.picker.enemyHealth', { current: health.left, max: health.max }))
    }
    if (spotlightEnemy.value.modifiedEvade !== null) {
      parts.push(t('hud.picker.enemyEvade', { value: spotlightEnemy.value.modifiedEvade }))
    }
    if (parts.length > 0) return parts.join(' · ')
  }
  return null
})
// The instruction stays in the open panel; the pill says only what it is.
const modalSubtitle = computed(() => enemyStats.value ?? t('hud.picker.subtitle'))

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
  // From the fight focus, the enemy is already the header: name the attack, not the enemy again.
  if (activePickerEnemyId.value && item.isBasic && item.actionCategory === 'fight') return t('hud.picker.basicFight')
  if (activePickerEnemyId.value && item.isBasic && item.actionCategory === 'evade') return t('hud.picker.basicEvade')
  return formatChoiceTitle(item, props.game, dbCards, t)
}

function itemDescHtml(item: InterpretedChoice): string | null {
  return formatChoiceDescriptionHtml(item, t, dbCards)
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
  const shroud = loc ? (loc.modifiedShroud ?? loc.shroud) : null
  if (loc && inv && shroud !== null && shroud !== undefined) {
    const intVal = inv.modifiedIntellect ?? inv.intellect
    hints.push(
      t('hud.picker.investigateHint', {
        skillValue: intVal,
        shroud,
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
  highlight.clearFocusedTargets()
  closePicker()
  emit('choose', item.index)
}

function onKeydown(e: KeyboardEvent) {
  if (isTypingTarget(e.target)) return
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

// A click outside the list cancels it, as the old ability menu did; nothing is paid
// before a pick. Not while minimised: the pill and the board are then what you use.
const minimized = ref(false)
watch(isOpen, (open) => { if (!open) minimized.value = false })
function onPointerDownOutside(e: PointerEvent) {
  if (!isOpen.value || minimized.value) return
  if (e.target instanceof Element && e.target.closest('.action-picker-backdrop .fs-stage')) return
  closePicker()
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown, true)
  window.addEventListener('pointerdown', onPointerDownOutside, true)
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown, true)
  window.removeEventListener('pointerdown', onPointerDownOutside, true)
})
</script>

<template>
  <FocusStage
    v-if="isOpen && (pickerChoices.length > 0 || attackRows.length > 0 || investigateRows.length > 0)"
    class="action-picker-backdrop"
    :class="{ 'action-picker-backdrop--anchored': anchored && anchorStyle.left }"
    variant="modal"
    :z="1200"
    :anchor="anchored ? anchorStyle : null"
    :label="modalTitle"
    :title="modalTitle"
    :eyebrow="modalSubtitle"
    :pill-badge="enemyStats ?? ''"
    v-model:minimized="minimized"
  >
    <template v-if="spotlightImage" #card>
      <img
        :src="spotlightImage"
        :data-image-id="spotlightOverlayId"
        data-card-overlay-above="true"
        alt=""
        class="stage-card-pane__img"
        draggable="false"
      />
    </template>

    <div class="option-list">
      <WideCardTile
        v-for="item in pickerChoices"
        :key="item.index"
        :title="itemTitle(item)"
        :image="itemThumb(item)"
        :overlay-id="itemOverlayId(item)"
        :badge="item.actionCategory ? actionCategoryLabel(item.actionCategory, t) : null"
        :meta="itemStatHints(item).join(' · ') || null"
        :desc-html="itemDescHtml(item)"
        @mouseenter="hoveredOption = item; highlight.setHoverIds(item.highlightIds)"
        @mouseleave="hoveredOption = null; highlight.clearHover()"
        @click="selectOption(item)"
      />
      <WideCardTile
        v-for="row in attackRows"
        :key="`attack-${row.key}`"
        :title="attackTitle(row)"
        :image="itemThumb(row.choice)"
        :overlay-id="itemOverlayId(row.choice)"
        :badge="actionCategoryLabel(enemyAction, t)"
        :meta="attackNote(row)"
        :dashed="row.state !== 'ok'"
        :class="{ 'attack-row--blocked': row.state === 'blocked' }"
        @mouseenter="highlight.setHoverIds(row.choice.highlightIds)"
        @mouseleave="highlight.clearHover()"
        @click="selectAttack(row)"
      />
      <WideCardTile
        v-for="row in investigateRows"
        :key="`investigate-${row.choice.index}`"
        :title="itemTitle(row.choice)"
        :image="itemThumb(row.choice)"
        :overlay-id="itemOverlayId(row.choice)"
        :badge="actionCategoryLabel('investigate', t)"
        :meta="investigateNote(row)"
        :desc-html="itemDescHtml(row.choice)"
        :dashed="row.state !== 'ok'"
        @mouseenter="highlight.setHoverIds(row.choice.highlightIds)"
        @mouseleave="highlight.clearHover()"
        @click="selectInvestigate(row)"
      />
    </div>

    <template #actions>
      <div class="parchment-footer">
        <button type="button" class="fs-btn cancel-btn" @click="closePicker">
          {{ t('cancel') }}
        </button>
      </div>
    </template>
  </FocusStage>
</template>

<style scoped>
/* Rows keep their own height (cost and stats line included); the list scrolls. */
.option-list > * {
  flex-shrink: 0;
}

.attack-row--blocked {
  opacity: 0.55;
  cursor: not-allowed;
}

.stage-card-pane__img {
  display: block;
  width: 240px;
  height: auto;
  border-radius: 10px;
}

.option-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: min(380px, 88vw);
}

.action-picker-backdrop--anchored .option-list {
  min-width: 0;
}

@media (max-width: 720px) {
  .stage-card-pane__img {
    width: 150px;
  }
}
</style>
