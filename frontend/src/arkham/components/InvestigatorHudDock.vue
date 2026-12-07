<script lang="ts" setup>
import { computed, inject, onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { storeToRefs } from 'pinia'
import { PaperClipIcon } from '@heroicons/vue/20/solid'
import CardRow from '@/arkham/components/CardRow.vue'
import CardDebugWindow from '@/arkham/components/debug/CardDebugWindow.vue'
import DreamZone from '@/arkham/components/DreamZone.vue'
import ModifierPip from '@/arkham/components/ModifierPip.vue'
import PendingDamageTokens from '@/arkham/components/PendingDamageTokens.vue'
import SealedChaosTokens from '@/arkham/components/SealedChaosTokens.vue'
import {
  cardArt,
  cardImage,
  portraitImage,
} from '@/arkham/cardImages'
import { useActionHub } from '@/arkham/composables/useActionHub'
import { useBoardHighlight } from '@/arkham/composables/useBoardHighlight'
import { useDebug } from '@/arkham/debug'
import { cardDropHandlers, investigatorTarget } from '@/arkham/debugCardDrop'
import { imgsrc } from '@/arkham/helpers'
import { lookupCardName } from '@/arkham/interpreter/choiceDisplay'
import { localizedInvestigatorName } from '@/arkham/investigatorName'
import {
  investigatorSkillReadings,
  presentableModifiers,
  toWireModifiers,
  wireModifierRows,
} from '@/arkham/modifierDisplay'
import { usePendingDraws } from '@/arkham/pendingDraws'
import { isCthulhuBoardEnemy } from '@/arkham/components/TheDrownedCity/cthulhuBoard'
import type { Asset } from '@/arkham/types/Asset'
import { asCardCode, cardId, cardImage as cardModelImage, toCardContents, type Card, type CardContents } from '@/arkham/types/Card'
import type { ChaosToken } from '@/arkham/types/ChaosToken'
import * as ArkhamGame from '@/arkham/types/Game'
import type { Game } from '@/arkham/types/Game'
import type { Investigator, Slot } from '@/arkham/types/Investigator'
import type { ArkhamKey } from '@/arkham/types/Key'
import { MessageType, type Message } from '@/arkham/types/Message'
import { tarotCardImage, type TarotCard } from '@/arkham/types/TarotCard'
import { TokenType } from '@/arkham/types/Token'
import useEmitter from '@/composable/useEmitter'
import { useMenu } from '@/composable/menu'
import { useDbCardStore } from '@/stores/dbCards'
import { useSettings } from '@/stores/settings'

const props = defineProps<{
  game: Game
  playerId: string
}>()

const emit = defineEmits<{
  choose: [index: number]
}>()

const { t } = useI18n()
const dbCards = useDbCardStore()
const debug = useDebug()
const { addEntry, removeEntry } = useMenu()
const settingsStore = useSettings()
const { showBonded } = storeToRefs(settingsStore)
const { toggleShowBonded } = settingsStore
const emitter = useEmitter()

const { hub, openEnemyPicker, openEntityPicker } = useActionHub(() => props.game, () => props.playerId)
const highlight = useBoardHighlight()

const solo = inject<Ref<boolean>>('solo', ref(false))
const showOtherPlayersHands = inject<Ref<boolean>>('showOtherPlayersHands', ref(false))
const switchInvestigator = inject<((playerId: string) => void) | null>('switchInvestigator', null)
const selectedSeatPlayerId = inject<Ref<string> | null>('selectedSeatPlayerId', null)
const pendingDraws = usePendingDraws(() => props.game, () => props.playerId)
const ENCOUNTER_BACK = imgsrc('backs/back_encounter.jpg')
const realityAcid = ref<'89005' | '89005b'>('89005')
const showDebugSlotMenu = ref(false)
type DebugSlotType = 'HandSlot' | 'ArcaneSlot' | 'AllySlot' | 'BodySlot' | 'AccessorySlot' | 'TarotSlot' | 'HeadSlot'
const debugSlotTypes: Array<{ type: DebugSlotType; label: string; icon: string }> = [
  { type: 'HandSlot', label: 'Hand', icon: 'slots/hand.png' },
  { type: 'ArcaneSlot', label: 'Arcane', icon: 'slots/arcane.png' },
  { type: 'AllySlot', label: 'Ally', icon: 'slots/ally.png' },
  { type: 'BodySlot', label: 'Body', icon: 'slots/body.png' },
  { type: 'AccessorySlot', label: 'Accessory', icon: 'slots/accessory.png' },
  { type: 'TarotSlot', label: 'Tarot', icon: 'slots/tarot.png' },
  { type: 'HeadSlot', label: 'Head', icon: 'slots/head.png' },
]
function debugAddSlot(slotType: DebugSlotType) {
  const inv = investigator.value
  if (!inv) return
  debug.send(props.game.id, {
    tag: 'AddSlot',
    contents: [inv.id, slotType, { tag: 'Slot', source: { tag: 'GameSource' }, assets: [] }],
  })
}

// Seat list for multi-hand / multiplayer quick switching
const allInvestigators = computed<Investigator[]>(() => {
  const ordered = (props.game.playerOrder ?? [])
    .map((iid) => props.game.investigators?.[iid])
    .filter((i): i is Investigator => Boolean(i))
  if (ordered.length > 0) return ordered
  return Object.values(props.game.investigators ?? {})
})

const viewedPlayerId = computed(() => selectedSeatPlayerId?.value || props.playerId)

const investigator = computed<Investigator | null>(() => {
  const byViewed = Object.values(props.game.investigators ?? {}).find(
    (inv) => inv.playerId === viewedPlayerId.value,
  )
  if (byViewed) return byViewed
  const byCurrent = Object.values(props.game.investigators ?? {}).find(
    (inv) => inv.playerId === props.playerId,
  )
  return byCurrent ?? allInvestigators.value[0] ?? null
})

const isControllingViewed = computed(
  () => Boolean(investigator.value && investigator.value.playerId === props.playerId),
)

const choices = computed<readonly Message[]>(() =>
  ArkhamGame.choices(props.game, props.playerId),
)

function selectSeat(inv: Investigator) {
  if (selectedSeatPlayerId) {
    selectedSeatPlayerId.value = inv.playerId
  }
  if (solo?.value && switchInvestigator && inv.playerId !== props.playerId) {
    switchInvestigator(inv.playerId)
  }
}

function seatHasPendingQuestion(inv: Investigator): boolean {
  return (
    inv.playerId in (props.game.question ?? {}) &&
    ArkhamGame.choices(props.game, inv.playerId).length > 0
  )
}

function investigatorClassOf(inv: Investigator): string {
  return ['c03006', 'c90087'].includes(inv.cardCode) && inv.meta !== 'Neutral'
    ? (inv.meta ?? inv.class)
    : inv.class
}

const investigatorClass = computed(() =>
  investigator.value ? investigatorClassOf(investigator.value) : 'Neutral',
)

const investigatorName = computed(() =>
  investigator.value?.name?.title
    ? localizedInvestigatorName(investigator.value.name.title)
    : '',
)

const portraitUrl = computed(() => {
  const inv = investigator.value
  if (!inv) return null
  const suffix = inv.endedTurn ? 'b' : ''
  if (
    inv.form?.tag === 'YithianForm' ||
    inv.form?.tag === 'HomunculusForm' ||
    inv.form?.tag === 'ShatteredForm'
  ) {
    return portraitImage(inv.id, suffix)
  }
  return portraitImage(inv.cardCode, suffix)
})

const fullCardImageUrl = computed(() => {
  const inv = investigator.value
  if (!inv) return ''
  if (inv.form?.tag === 'YithianForm') return imgsrc('cards/04244.avif')
  if (inv.form?.tag === 'HomunculusForm') return imgsrc('cards/11068b.avif')
  if (inv.form?.tag === 'ShatteredForm') return imgsrc('cards/10661.avif')
  if (inv.form?.tag === 'TransfiguredForm') return cardImage(inv.form.contents)
  const mutated = inv.mutated ? `_${inv.mutated}` : ''
  const classVariant =
    ['c03006', 'c90087'].includes(inv.cardCode) && inv.meta !== 'Neutral'
      ? inv.meta
        ? `_${inv.meta}`
        : ''
      : ''
  return cardImage(inv.art || inv.cardCode, `${classVariant}${mutated}`)
})

const cardDrop = cardDropHandlers(
  props.game.id,
  () => investigatorTarget(investigator.value?.id ?? ''),
)

// Stats + drift
const skills = computed(() => {
  const inv = investigator.value
  if (!inv) {
    return {
      willpower: 0,
      intellect: 0,
      combat: 0,
      agility: 0,
      drift: { willpower: 0, intellect: 0, combat: 0, agility: 0 },
    }
  }
  const willpower = inv.modifiedWillpower ?? inv.willpower
  const intellect = inv.modifiedIntellect ?? inv.intellect
  const combat = inv.modifiedCombat ?? inv.combat
  const agility = inv.modifiedAgility ?? inv.agility
  return {
    willpower,
    intellect,
    combat,
    agility,
    drift: {
      willpower: willpower - inv.willpower,
      intellect: intellect - inv.intellect,
      combat: combat - inv.combat,
      agility: agility - inv.agility,
    },
  }
})

const statItems = computed(() => [
  {
    key: 'willpower' as const,
    icon: 'willpower-icon',
    label: t('log.icon.willpower'),
    value: skills.value.willpower,
    drift: skills.value.drift.willpower,
  },
  {
    key: 'intellect' as const,
    icon: 'intellect-icon',
    label: t('log.icon.intellect'),
    value: skills.value.intellect,
    drift: skills.value.drift.intellect,
  },
  {
    key: 'combat' as const,
    icon: 'combat-icon',
    label: t('log.icon.combat'),
    value: skills.value.combat,
    drift: skills.value.drift.combat,
  },
  {
    key: 'agility' as const,
    icon: 'agility-icon',
    label: t('log.icon.agility'),
    value: skills.value.agility,
    drift: skills.value.drift.agility,
  },
])

// Pools & status
const damageTotal = computed(() => {
  const inv = investigator.value
  if (!inv) return 0
  return (inv.tokens?.[TokenType.Damage] ?? 0) + (inv.assignedHealthDamage ?? 0)
})
const horrorTotal = computed(() => {
  const inv = investigator.value
  if (!inv) return 0
  return (inv.tokens?.[TokenType.Horror] ?? 0) + (inv.assignedSanityDamage ?? 0)
})
const resourcesCount = computed(() => investigator.value?.tokens?.[TokenType.Resource] ?? 0)
const cluesCount = computed(() => investigator.value?.tokens?.[TokenType.Clue] ?? 0)

const healthPct = computed(() => {
  const max = investigator.value?.health ?? 1
  return Math.max(0, Math.min(100, ((max - damageTotal.value) / Math.max(1, max)) * 100))
})
const sanityPct = computed(() => {
  const max = investigator.value?.sanity ?? 1
  return Math.max(0, Math.min(100, ((max - horrorTotal.value) / Math.max(1, max)) * 100))
})

// Modifiers & special states
const modifiers = computed(() => investigator.value?.modifiers ?? [])
const modifierWire = computed(() =>
  toWireModifiers(presentableModifiers(modifiers.value), props.game),
)
const modifierDisplayRows = computed(() => wireModifierRows(modifierWire.value))
const wireModifiers = computed(() =>
  modifierWire.value.length ? JSON.stringify(modifierWire.value) : undefined,
)
const statRows = computed(() =>
  investigator.value ? investigatorSkillReadings(investigator.value) : [],
)
const wireStats = computed(() =>
  statRows.value.length ? JSON.stringify(statRows.value) : undefined,
)

const blockedActions = computed(() =>
  modifiers.value.reduce(
    (total, m) =>
      total + (m.type.tag === 'CannotSpendLastActions' ? Math.max(0, m.type.contents) : 0),
    0,
  ),
)

const isBlanked = computed(() =>
  modifiers.value.some(
    (m) =>
      m.type.tag === 'Blank' ||
      (m.type.tag === 'OtherModifier' && m.type.contents === 'Blank'),
  ),
)
const isCaptured = computed(() =>
  modifiers.value.some(
    (m) => m.type.tag === 'ScenarioModifier' && m.type.contents === 'captured',
  ),
)
const isEthereal = computed(() =>
  modifiers.value.some(
    (m) => m.type.tag === 'UIModifier' && m.type.contents === 'Ethereal',
  ),
)
const isTakingImmediateAction = computed(() => {
  if (props.game.inAction) return false
  return modifiers.value.some(
    (m) => m.type.tag === 'OtherModifier' && m.type.contents === 'AsIfTurn',
  )
})

const cannotDiscoverClues = computed(
  () => (investigator.value?.cannotDiscoverClues?.length ?? 0) > 0,
)
const cannotSpendClues = computed(
  () => (investigator.value?.cannotSpendClues?.length ?? 0) > 0,
)

const isAttackTarget = computed(() =>
  Boolean(
    investigator.value &&
      (props.game.enemyAttackTargets ?? []).some(
        (e) => e.target?.contents === investigator.value?.id,
      ),
  ),
)

// Direct interactive choices on this investigator
const investigatorActionIndex = computed(() => {
  const inv = investigator.value
  if (!inv) return -1
  const targetIdx = choices.value.findIndex(
    (c) =>
      c.tag === MessageType.TARGET_LABEL &&
      c.target.tag === 'InvestigatorTarget' &&
      c.target.contents === inv.id,
  )
  if (targetIdx !== -1) return targetIdx
  return choices.value.findIndex(
    (c) =>
      c.tag === MessageType.ABILITY_LABEL &&
      'contents' in c.ability.source &&
      c.ability.source.contents === inv.id,
  )
})

function findComponentChoice(tokenType: string): number {
  const inv = investigator.value
  if (!inv) return -1
  return choices.value.findIndex(
    (c) =>
      c.tag === MessageType.COMPONENT_LABEL &&
      c.component.tag === 'InvestigatorComponent' &&
      c.component.investigatorId === inv.id &&
      c.component.tokenType === tokenType,
  )
}

const damageChoiceIndex = computed(() => findComponentChoice('DamageToken'))
const horrorChoiceIndex = computed(() => findComponentChoice('HorrorToken'))
const resourceChoiceIndex = computed(() => findComponentChoice('ResourceToken'))
const clueChoiceIndex = computed(() => findComponentChoice('ClueToken'))

function effectActionChoiceIndex(effectId: string): number {
  return choices.value.findIndex(
    (c) => c.tag === MessageType.EFFECT_ACTION_BUTTON && c.effectId === effectId,
  )
}

// Equipment & Asset unified 2-column grid + compact empty slot chips
const SLOT_META: Record<string, { key: string; icon: string }> = {
  HandSlot: { key: 'slot.hand', icon: 'slots/hand.png' },
  ArcaneSlot: { key: 'slot.arcane', icon: 'slots/arcane.png' },
  AccessorySlot: { key: 'slot.accessory', icon: 'slots/accessory.png' },
  BodySlot: { key: 'slot.body', icon: 'slots/body.png' },
  AllySlot: { key: 'slot.ally', icon: 'slots/ally.png' },
  TarotSlot: { key: 'slot.tarot', icon: 'slots/tarot.png' },
  HeadSlot: { key: 'slot.head', icon: 'slots/head.png' },
}

function slotLabel(slotTag: string): string {
  const meta = SLOT_META[slotTag]
  return meta ? t(meta.key) : slotTag.replace(/Slot$/, '')
}

function slotIcon(slotTag: string): string {
  return imgsrc(SLOT_META[slotTag]?.icon ?? 'slots/hand.png')
}

function describeSlotOccupancy(slotTags: string[]): {
  label: string
  icon: string | null
  isDoubleIcon: boolean
} {
  if (slotTags.length === 0) {
    return {
      label: t('hud.investigatorHud.slotlessTag'),
      icon: null,
      isDoubleIcon: false,
    }
  }
  const uniqueTags = Array.from(new Set(slotTags))
  if (uniqueTags.length === 1) {
    const tag = uniqueTags[0]
    if (slotTags.length === 2 && tag === 'HandSlot') {
      return {
        label: t('hud.investigatorHud.doubleHand'),
        icon: imgsrc('slots/double-hand.png'),
        isDoubleIcon: true,
      }
    }
    if (slotTags.length === 2 && tag === 'ArcaneSlot') {
      return {
        label: t('hud.investigatorHud.doubleArcane'),
        icon: imgsrc('slots/double-arcane.png'),
        isDoubleIcon: true,
      }
    }
    if (slotTags.length >= 2) {
      const isDoubleIcon = tag === 'HandSlot' || tag === 'ArcaneSlot'
      const icon =
        tag === 'HandSlot'
          ? imgsrc('slots/double-hand.png')
          : tag === 'ArcaneSlot'
            ? imgsrc('slots/double-arcane.png')
            : slotIcon(tag)
      return {
        label: `${slotLabel(tag)} ×${slotTags.length}`,
        icon,
        isDoubleIcon,
      }
    }
    return {
      label: slotLabel(tag),
      icon: slotIcon(tag),
      isDoubleIcon: false,
    }
  }
  return {
    label: uniqueTags.map(slotLabel).join(' · '),
    icon: slotIcon(uniqueTags[0]),
    isDoubleIcon: false,
  }
}

const pendingAssets = computed<Asset[]>(() => {
  const inv = investigator.value
  if (!inv) return []
  return Object.values(props.game.assets ?? {}).filter(
    (a) =>
      a.placement?.tag === 'OtherPlacement' &&
      a.placement?.contents === 'Unplaced' &&
      a.controller === inv.id &&
      (a.slots?.length ?? 0) > 0,
  )
})

interface HudAssetCard {
  key: string
  asset: Asset
  slotLabel: string
  slotIcon: string | null
  isDoubleIcon: boolean
  spanTwo: boolean
  isPending: boolean
  isSlotless: boolean
}

interface EmptySlotChip {
  slotTag: string
  label: string
  icon: string
  count: number
}

type HudSlotSection =
  | { kind: 'cards'; key: 'slotted' | 'slotless'; cards: HudAssetCard[] }
  | { kind: 'empty-chips'; key: 'empty-chips'; chips: EmptySlotChip[] }

const equipmentLayout = computed<{
  slottedCards: HudAssetCard[]
  slotlessCards: HudAssetCard[]
  emptyChips: EmptySlotChip[]
  sections: HudSlotSection[]
}>(() => {
  const inv = investigator.value
  if (!inv) return { slottedCards: [], slotlessCards: [], emptyChips: [], sections: [] }

  const slots: Slot[] = Array.isArray(inv.slots) ? inv.slots : []
  const occupiedMap = new Map<string, { asset: Asset; slotTags: string[] }>()
  const emptyCounts = new Map<string, number>()

  for (const slot of slots) {
    const assetIds = slot.assets ?? []
    if (assetIds.length === 0) {
      emptyCounts.set(slot.tag, (emptyCounts.get(slot.tag) ?? 0) + 1)
      continue
    }
    for (const aid of assetIds) {
      const asset = props.game.assets?.[aid]
      if (!asset) continue
      const existing = occupiedMap.get(aid)
      if (existing) {
        existing.slotTags.push(slot.tag)
      } else {
        occupiedMap.set(aid, { asset, slotTags: [slot.tag] })
      }
    }
  }

  const slottedCards: HudAssetCard[] = []
  const includedIds = new Set<string>()

  for (const [aid, entry] of occupiedMap.entries()) {
    includedIds.add(aid)
    const occ = describeSlotOccupancy(entry.slotTags)
    slottedCards.push({
      key: `slot-${aid}`,
      asset: entry.asset,
      slotLabel: occ.label,
      slotIcon: occ.icon,
      isDoubleIcon: occ.isDoubleIcon,
      spanTwo: entry.slotTags.length >= 2,
      isPending: false,
      isSlotless: false,
    })
  }

  for (const pAsset of pendingAssets.value) {
    if (includedIds.has(pAsset.id)) continue
    includedIds.add(pAsset.id)
    const pSlots = pAsset.slots?.length ? pAsset.slots : ['HandSlot']
    const occ = describeSlotOccupancy(pSlots)
    slottedCards.push({
      key: `pending-${pAsset.id}`,
      asset: pAsset,
      slotLabel: t('hud.investigatorHud.pendingSlot'),
      slotIcon: occ.icon,
      isDoubleIcon: occ.isDoubleIcon,
      spanTwo: pSlots.length >= 2,
      isPending: true,
      isSlotless: false,
    })
  }

  const slotlessCards: HudAssetCard[] = []
  for (const aid of inv.assets ?? []) {
    if (includedIds.has(aid)) continue
    const asset = props.game.assets?.[aid]
    if (!asset) continue
    includedIds.add(aid)
    slotlessCards.push({
      key: `slotless-${aid}`,
      asset,
      slotLabel: '',
      slotIcon: null,
      isDoubleIcon: false,
      spanTwo: false,
      isPending: false,
      isSlotless: true,
    })
  }

  const emptyChips: EmptySlotChip[] = Array.from(emptyCounts.entries()).map(([slotTag, count]) => ({
    slotTag,
    label: slotLabel(slotTag),
    icon: slotIcon(slotTag),
    count,
  }))

  // Order: slotted assets -> compact empty slot chips -> slotless assets
  const sections: HudSlotSection[] = []
  if (slottedCards.length > 0) {
    sections.push({ kind: 'cards', key: 'slotted', cards: slottedCards })
  }
  if (emptyChips.length > 0) {
    sections.push({ kind: 'empty-chips', key: 'empty-chips', chips: emptyChips })
  }
  if (slotlessCards.length > 0) {
    sections.push({ kind: 'cards', key: 'slotless', cards: slotlessCards })
  }

  return { slottedCards, slotlessCards, emptyChips, sections }
})

const assetGridSections = computed(() => equipmentLayout.value.sections)
const hasSlottedOrEmptySection = computed(
  () => equipmentLayout.value.slottedCards.length > 0 || equipmentLayout.value.emptyChips.length > 0,
)

function assetChoices(assetId: string) {
  return hub.value.allChoices.filter(
    (c) => c.sourceRef?.id === assetId || c.targetRef?.id === assetId,
  )
}

function assetPrimaryTokenBadge(asset: Asset): string | null {
  const tokens = asset.tokens ?? {}
  const keys: Array<{ key: (typeof TokenType)[keyof typeof TokenType]; labelKey: string }> = [
    { key: TokenType.Ammo, labelKey: 'hud.investigatorHud.tokenShort.Ammo' },
    { key: TokenType.Charge, labelKey: 'hud.investigatorHud.tokenShort.Charge' },
    { key: TokenType.Secret, labelKey: 'hud.investigatorHud.tokenShort.Secret' },
    { key: TokenType.Supply, labelKey: 'hud.investigatorHud.tokenShort.Supply' },
    { key: TokenType.Resource, labelKey: 'hud.investigatorHud.tokenShort.Resource' },
    { key: TokenType.Evidence, labelKey: 'hud.investigatorHud.tokenShort.Evidence' },
    { key: TokenType.Offering, labelKey: 'hud.investigatorHud.tokenShort.Offering' },
    { key: TokenType.Bounty, labelKey: 'hud.investigatorHud.tokenShort.Bounty' },
  ]
  for (const { key, labelKey } of keys) {
    const count = tokens[key]
    if (typeof count === 'number' && count > 0) return `${t(labelKey)}${count}`
  }
  return null
}

function assetSoakBadge(asset: Asset): string | null {
  const parts: string[] = []
  const hp = asset.modifiedHealth ?? asset.health
  if (hp !== null && hp !== undefined) {
    const dmg = (asset.tokens?.[TokenType.Damage] ?? 0) + (asset.assignedHealthDamage ?? 0)
    parts.push(`♥${Math.max(0, hp - dmg)}/${hp}`)
  }
  const san = asset.modifiedSanity ?? asset.sanity
  if (san !== null && san !== undefined) {
    const hor = (asset.tokens?.[TokenType.Horror] ?? 0) + (asset.assignedSanityDamage ?? 0)
    parts.push(`🧠${Math.max(0, san - hor)}/${san}`)
  }
  return parts.length > 0 ? parts.join(' ') : null
}

function eliminationLabel(inv: Investigator): string | null {
  if (inv.resigned) return t('hud.investigatorHud.resigned')
  if (inv.defeated) return t('hud.investigatorHud.defeated')
  if (inv.eliminated) return t('hud.investigatorHud.eliminated')
  return null
}

function assetDisplayName(asset: Asset): string {
  return lookupCardName(dbCards, asset.cardCode, asset.cardCode)
}

function onClickHudAsset(asset: Asset) {
  const list = assetChoices(asset.id)
  if (list.length === 1) {
    highlight.clearHover()
    emit('choose', list[0].index)
  } else if (list.length > 1) {
    highlight.clearHover()
    openEntityPicker(asset.id)
  }
}

const engagedEnemies = computed(() => {
  const inv = investigator.value
  if (!inv) return []
  return Object.values(props.game.enemies ?? {}).filter(
    (e) =>
      (e.engagedInvestigators ?? []).includes(inv.id) &&
      !isCthulhuBoardEnemy(e.cardCode),
  )
})

const threatTreacheries = computed(() => {
  const inv = investigator.value
  if (!inv) return []
  return (inv.treacheries ?? [])
    .map((tid) => props.game.treacheries?.[tid])
    .filter((tr): tr is NonNullable<typeof tr> => Boolean(tr))
})

// Ephemeral / resolving cards & threat-area gimmicks (migrated from desktop Player.vue .in-play)
const drawnCards = computed(() => {
  const inv = investigator.value
  if (!inv) return []
  return pendingDraws.value
    .filter((draw) => draw.investigatorId === inv.id)
    .map((draw) => draw.card)
})

const spawningEnemies = computed(() => {
  const inv = investigator.value
  if (!inv) return []
  const hasQuestion = Boolean(props.game.question[inv.playerId])
  const activeCardId = props.game.activeCard ? cardId(props.game.activeCard) : null
  const isResolvingActiveCard = props.game.activeInvestigatorId === inv.id && activeCardId !== null
  return Object.values(props.game.enemies ?? {}).filter(
    (e) =>
      e.placement?.tag === 'OtherPlacement' &&
      e.placement?.contents === 'Unplaced' &&
      (hasQuestion || (isResolvingActiveCard && activeCardId === e.cardId)),
  )
})

const revelationAssets = computed(() => {
  const inv = investigator.value
  if (!inv) return []
  const hasQuestion = Boolean(props.game.question[inv.playerId])
  const activeCardId = props.game.activeCard ? cardId(props.game.activeCard) : null
  const isResolvingActiveCard = props.game.activeInvestigatorId === inv.id && activeCardId !== null
  return Object.values(props.game.assets ?? {}).filter(
    (a) =>
      a.placement?.tag === 'OtherPlacement' &&
      a.placement?.contents === 'Unplaced' &&
      a.controller === null &&
      activeCardId === a.cardId &&
      (hasQuestion || isResolvingActiveCard),
  )
})

const currentTreacheries = computed(() => {
  const inv = investigator.value
  if (!inv) return []
  return Object.values(props.game.treacheries ?? {}).filter(
    (tr) =>
      tr.placement?.tag === 'Limbo' &&
      tr.drawnBy === inv.id &&
      (props.playerId === inv.playerId || !tr.peril),
  )
})

const storiesInThreatArea = computed(() => {
  const inv = investigator.value
  if (!inv) return []
  return Object.values(props.game.stories ?? {}).filter(
    (s) =>
      s.placement?.tag === 'InThreatArea' &&
      s.placement?.contents === inv.id &&
      s.otherSide === null,
  )
})

const facedownThreatCards = computed(() => {
  const inv = investigator.value
  if (!inv) return []
  return [
    ...Object.values(props.game.enemies ?? {}),
    ...Object.values(props.game.assets ?? {}),
    ...Object.values(props.game.treacheries ?? {}),
  ].filter(
    (e) => e.placement?.tag === 'FacedownInThreatArea' && e.placement?.contents === inv.id,
  )
})

function facedownThreatImage(cId: string): string {
  if (!debug.active) return ENCOUNTER_BACK
  const card = props.game.cards?.[cId]
  return card ? imgsrc(cardModelImage({ ...toCardContents(card), facedown: false })) : ENCOUNTER_BACK
}

const totalThreatCount = computed(
  () =>
    drawnCards.value.length +
    spawningEnemies.value.length +
    revelationAssets.value.length +
    currentTreacheries.value.length +
    engagedEnemies.value.length +
    threatTreacheries.value.length +
    storiesInThreatArea.value.length +
    facedownThreatCards.value.length,
)

// Investigator special in-play items (events, skills, tarot, scarlet keys, DreamZone, Reality Acid)
const inPlayEvents = computed(() => {
  const inv = investigator.value
  if (!inv) return []
  return (inv.events ?? [])
    .map((eid) => props.game.events?.[eid])
    .filter((ev): ev is NonNullable<typeof ev> => Boolean(ev))
})

const inPlaySkills = computed(() => {
  const inv = investigator.value
  if (!inv) return []
  return (inv.skills ?? [])
    .map((sid) => props.game.skills?.[sid])
    .filter((sk): sk is NonNullable<typeof sk> => Boolean(sk))
})

const investigatorTarotCards = computed<TarotCard[]>(() => {
  const inv = investigator.value
  if (!inv) return []
  return (props.game.scenario?.tarotCards ?? []).filter(
    (tc) => tc.scope.tag === 'InvestigatorTarot' && tc.scope.contents === inv.id,
  )
})

const investigatorScarletKeys = computed(() => {
  const inv = investigator.value
  if (!inv) return []
  return (inv.scarletKeys ?? [])
    .map((skId) => props.game.scarletKeys?.[skId])
    .filter((sk): sk is NonNullable<typeof sk> => Boolean(sk))
})

const hasDreamZone = computed(() => {
  const inv = investigator.value
  if (!inv) return false
  return (inv.dreamingCards?.length ?? 0) > 0 || (inv.dreamingCardLimit ?? 0) > 0
})

const hasSpecialInPlaySection = computed(() => {
  const inv = investigator.value
  if (!inv) return false
  return (
    inPlayEvents.value.length > 0 ||
    inPlaySkills.value.length > 0 ||
    investigatorTarotCards.value.length > 0 ||
    investigatorScarletKeys.value.length > 0 ||
    hasDreamZone.value ||
    inv.id === 'c89001'
  )
})

function tarotCardAbility(card: TarotCard): number {
  const inv = investigator.value
  if (!inv || props.playerId !== inv.playerId) return -1
  return choices.value.findIndex(
    (c) =>
      c.tag === MessageType.ABILITY_LABEL &&
      c.ability.source.sourceTag === 'TarotSource' &&
      c.ability.source.contents.arcana === card.arcana,
  )
}

function entityChoices(entityId: string) {
  return hub.value.allChoices.filter(
    (c) =>
      c.sourceRef?.id === entityId ||
      c.targetRef?.id === entityId ||
      c.sourceRef?.cardId === entityId ||
      c.targetRef?.cardId === entityId,
  )
}

function onClickEntity(entityId: string) {
  const list = entityChoices(entityId)
  if (list.length === 1) {
    highlight.clearHover()
    emit('choose', list[0].index)
  } else if (list.length > 1) {
    highlight.clearHover()
    openEntityPicker(entityId)
  }
}

function scarletKeyCode(skId: string): string {
  const sk = props.game.scarletKeys?.[skId]
  const card = sk ? props.game.cards?.[sk.cardId] : null
  if (card) return asCardCode(card)
  return skId
}

function keyLabel(key: ArkhamKey): string {
  if ('contents' in key && typeof key.contents === 'string') return key.contents
  return key.tag.replace(/Key$/, '')
}

interface HudAttachmentChip {
  key: string
  entityId: string
  name: string
  artId?: string
  thumbUrl?: string
  clickable: boolean
}

interface HudEntityAttachments {
  cards: HudAttachmentChip[]
  sealedTokens: ChaosToken[]
  keys: string[]
  piles: Array<{ key: string; label: string; cards: Card[]; title: string }>
}

function buildAttachmentChips(
  ids: {
    treacheries?: string[]
    events?: string[]
    enemies?: string[]
    assets?: string[]
    scarletKeys?: string[]
  },
  sealedTokens: ChaosToken[] = [],
  keys: ArkhamKey[] = [],
  piles: Array<{ key: string; label: string; cards: Card[]; title: string }> = [],
): HudEntityAttachments {
  const cards: HudAttachmentChip[] = []
  for (const tid of ids.treacheries ?? []) {
    const tr = props.game.treacheries?.[tid]
    if (!tr) continue
    cards.push({
      key: `att-tr-${tid}`,
      entityId: tid,
      name: lookupCardName(dbCards, tr.cardCode, tr.cardCode),
      artId: cardArt(tr.cardCode),
      thumbUrl: cardImage(tr.cardCode),
      clickable: entityChoices(tid).length > 0,
    })
  }
  for (const eid of ids.events ?? []) {
    const ev = props.game.events?.[eid]
    if (!ev) continue
    cards.push({
      key: `att-ev-${eid}`,
      entityId: eid,
      name: lookupCardName(dbCards, ev.cardCode, ev.cardCode),
      artId: cardArt(ev.cardCode),
      thumbUrl: cardImage(ev.cardCode),
      clickable: entityChoices(eid).length > 0,
    })
  }
  for (const enemyId of ids.enemies ?? []) {
    const en = props.game.enemies?.[enemyId]
    if (!en) continue
    cards.push({
      key: `att-en-${enemyId}`,
      entityId: enemyId,
      name: lookupCardName(dbCards, en.cardCode, en.cardCode),
      artId: cardArt(en.cardCode),
      thumbUrl: cardImage(en.cardCode),
      clickable: entityChoices(enemyId).length > 0,
    })
  }
  for (const aid of ids.assets ?? []) {
    const as = props.game.assets?.[aid]
    if (!as) continue
    cards.push({
      key: `att-as-${aid}`,
      entityId: aid,
      name: lookupCardName(dbCards, as.cardCode, as.cardCode),
      artId: cardArt(as.cardCode),
      thumbUrl: cardImage(as.cardCode),
      clickable: entityChoices(aid).length > 0,
    })
  }
  for (const skId of ids.scarletKeys ?? []) {
    const code = scarletKeyCode(skId)
    cards.push({
      key: `att-sk-${skId}`,
      entityId: skId,
      name: lookupCardName(dbCards, code, t('hud.investigatorHud.scarletKeyTag')),
      artId: cardArt(code),
      thumbUrl: cardImage(code),
      clickable: entityChoices(skId).length > 0,
    })
  }
  return {
    cards,
    sealedTokens,
    keys: keys.map(keyLabel),
    piles: piles.filter((p) => p.cards.length > 0),
  }
}

function hasAttachments(att: HudEntityAttachments): boolean {
  return (
    att.cards.length > 0 ||
    att.sealedTokens.length > 0 ||
    att.keys.length > 0 ||
    att.piles.length > 0
  )
}

function assetAttachments(asset: Asset): HudEntityAttachments {
  const piles: Array<{ key: string; label: string; cards: Card[]; title: string }> = []
  if ((asset.cardsUnderneath?.length ?? 0) > 0) {
    piles.push({
      key: `under-${asset.id}`,
      label: `${t('hud.investigatorHud.under')} ${asset.cardsUnderneath.length}`,
      cards: asset.cardsUnderneath,
      title: `${assetDisplayName(asset)} — ${t('gameUi.cardsUnderneath')}`,
    })
  }
  if ((asset.marketDeck?.length ?? 0) > 0) {
    piles.push({
      key: `market-${asset.id}`,
      label: `${t('hud.investigatorHud.marketDeck')} ${asset.marketDeck!.length}`,
      cards: asset.marketDeck!,
      title: `${assetDisplayName(asset)} — ${t('hud.investigatorHud.marketDeck')}`,
    })
  }
  if ((asset.spiritDeck?.length ?? 0) > 0) {
    piles.push({
      key: `spirit-${asset.id}`,
      label: `${t('hud.investigatorHud.spiritDeck')} ${asset.spiritDeck!.length}`,
      cards: asset.spiritDeck!,
      title: `${assetDisplayName(asset)} — ${t('hud.investigatorHud.spiritDeck')}`,
    })
  }
  return buildAttachmentChips(
    {
      treacheries: asset.treacheries,
      events: asset.events,
      enemies: asset.enemies,
      assets: asset.assets,
      scarletKeys: asset.scarletKeys,
    },
    asset.sealedChaosTokens ?? [],
    asset.keys ?? [],
    piles,
  )
}

function enemyAttachments(enemy: (typeof engagedEnemies.value)[number]): HudEntityAttachments {
  return buildAttachmentChips(
    {
      treacheries: enemy.treacheries,
      assets: enemy.assets,
      scarletKeys: enemy.scarletKeys,
    },
    enemy.sealedChaosTokens ?? [],
    enemy.keys ?? [],
  )
}

function treacheryAttachments(tr: (typeof threatTreacheries.value)[number]): HudEntityAttachments {
  return buildAttachmentChips(
    { treacheries: tr.treacheries },
    tr.sealedChaosTokens ?? [],
  )
}

function enemyRemainingHealth(enemy: (typeof engagedEnemies.value)[number]): string | null {
  const hp = enemy.modifiedHealth
  if (hp === null || hp === undefined) return null
  const dmg = (enemy.tokens?.[TokenType.Damage] ?? 0) + (enemy.assignedDamage ?? 0)
  return `${Math.max(0, hp - dmg)}/${hp}`
}

function enemyHasChoices(enemyId: string): boolean {
  return hub.value.allChoices.some(
    (c) => c.targetRef?.id === enemyId || c.sourceRef?.id === enemyId,
  )
}

function onClickThreatEnemy(enemyId: string) {
  if (!enemyHasChoices(enemyId)) return
  highlight.clearHover()
  openEnemyPicker(enemyId)
}

function treacheryChoices(treacheryId: string) {
  return hub.value.allChoices.filter(
    (c) => c.sourceRef?.id === treacheryId || c.targetRef?.id === treacheryId,
  )
}

function onClickThreatTreachery(treacheryId: string) {
  const list = treacheryChoices(treacheryId)
  if (list.length === 1) {
    highlight.clearHover()
    emit('choose', list[0].index)
  } else if (list.length > 1) {
    highlight.clearHover()
    openEntityPicker(treacheryId)
  }
}

function treacheryTokenBadge(tr: (typeof threatTreacheries.value)[number]): string | null {
  const tokens = tr.tokens ?? {}
  const parts: string[] = []
  const doom = tokens[TokenType.Doom] ?? 0
  const clue = tokens[TokenType.Clue] ?? 0
  const res = tokens[TokenType.Resource] ?? 0
  const horror = tokens[TokenType.Horror] ?? 0
  const dmg = tokens[TokenType.Damage] ?? 0
  if (doom > 0) parts.push(`${t('token.Doom')} ${doom}`)
  if (clue > 0) parts.push(`${t('token.Clue')} ${clue}`)
  if (res > 0) parts.push(`${t('hud.investigatorHud.tokenShort.Resource')}${res}`)
  if (dmg > 0) parts.push(`♥${dmg}`)
  if (horror > 0) parts.push(`🧠${horror}`)
  return parts.length > 0 ? parts.join(' · ') : null
}

// CardRow viewer for Deck (unordered) / Discard / Bonded / Underneath / Devoured / Asset Sub-Piles
type PileViewerKind = 'deck' | 'discard' | 'bonded' | 'under' | 'devoured' | 'custom'
const viewingKind = ref<PileViewerKind | null>(null)
const customPile = ref<{ cards: Card[]; title: string } | null>(null)
const forcedShowUnder = ref(false)

const sortedDeckCards = computed<CardContents[]>(() => {
  const deck = investigator.value?.deck ?? []
  return [...deck].sort((a, b) => {
    const nameA = lookupCardName(dbCards, a.cardCode, a.cardCode)
    const nameB = lookupCardName(dbCards, b.cardCode, b.cardCode)
    return nameA.localeCompare(nameB) || a.cardCode.localeCompare(b.cardCode)
  })
})

const viewingCards = computed<(Card | CardContents)[]>(() => {
  const inv = investigator.value
  if (!inv || !viewingKind.value) return []
  switch (viewingKind.value) {
    case 'deck':
      return sortedDeckCards.value
    case 'discard':
      return inv.discard ?? []
    case 'bonded':
      return inv.bondedCards ?? []
    case 'under':
      return inv.cardsUnderneath ?? []
    case 'devoured':
      return inv.devoured ?? []
    case 'custom':
      return customPile.value?.cards ?? []
  }
})

const viewingTitle = computed(() => {
  switch (viewingKind.value) {
    case 'deck':
      return t('hud.investigatorHud.deckTitle')
    case 'discard':
      return t('hud.investigatorHud.discardTitle')
    case 'bonded':
      return t('hud.investigatorHud.bondedTitle')
    case 'under':
      return t('gameUi.cardsUnderneath')
    case 'devoured':
      return t('hud.investigatorHud.devouredTitle')
    case 'custom':
      return customPile.value?.title ?? ''
    default:
      return ''
  }
})

const viewingDiscard = computed(() => viewingKind.value === 'discard')
const viewingRevealed = computed(() => viewingKind.value === 'deck')
const viewingReadOnly = computed(() => viewingKind.value === 'deck')

function toggleCardViewer(kind: Exclude<PileViewerKind, 'custom'>) {
  forcedShowUnder.value = false
  customPile.value = null
  viewingKind.value = viewingKind.value === kind ? null : kind
}

function openCustomCardPile(cards: Card[], title: string) {
  forcedShowUnder.value = false
  customPile.value = { cards, title }
  viewingKind.value = 'custom'
}

function closeCardViewer() {
  viewingKind.value = null
  customPile.value = null
  forcedShowUnder.value = false
}

const deckCount = computed(() => {
  const inv = investigator.value
  if (!inv) return 0
  return inv.deckSize ?? inv.deck?.length ?? 0
})
const discardCount = computed(() => investigator.value?.discard?.length ?? 0)
const bondedCount = computed(() => investigator.value?.bondedCards?.length ?? 0)
const underneathCount = computed(() => investigator.value?.cardsUnderneath?.length ?? 0)
const devouredCount = computed(() => investigator.value?.devoured?.length ?? 0)

// Auto-open cardsUnderneath when backend asks to target one of them (mirrors Investigator.vue)
watch(
  () => choices.value,
  () => {
    const inv = investigator.value
    if (!inv || inv.playerId !== props.playerId) return
    const under = inv.cardsUnderneath ?? []
    const needsUnder = choices.value.some(
      (c) =>
        c.tag === MessageType.TARGET_LABEL &&
        c.target.tag === 'CardIdTarget' &&
        under.some((card) => cardId(card) === c.target.contents),
    )
    if (needsUnder) {
      viewingKind.value = 'under'
      forcedShowUnder.value = true
    } else if (forcedShowUnder.value) {
      closeCardViewer()
    }
  },
)

// Bonded menu entry + showBonded toggle (mirrors Investigator.vue)
watch(
  () => [props.playerId, investigator.value?.playerId] as const,
  ([curPid, invPid]) => {
    if (invPid && curPid === invPid) {
      addEntry({
        id: `viewBonded-${invPid}`,
        icon: PaperClipIcon,
        content: t('gameBar.viewBonded'),
        binding: 'viewBonded',
        nested: 'view',
        section: 'panels',
        action: () => toggleShowBonded(),
      })
    }
  },
  { immediate: true },
)

const doShowBonded = computed(
  () => Boolean(showBonded.value && investigator.value && props.playerId === investigator.value.playerId),
)

// Debug window & action adjustments
const debugging = ref(false)
function debugGainActions(event: MouseEvent) {
  if (!investigator.value) return
  debug.send(props.game.id, {
    tag: 'GainActions',
    contents: [investigator.value.id, { tag: 'TestSource', contents: [] }, event.shiftKey ? 5 : 1],
  })
}
function debugLoseActions(event: MouseEvent) {
  if (!investigator.value) return
  const amount = Math.min(event.shiftKey ? 5 : 1, investigator.value.remainingActions)
  if (amount <= 0) return
  debug.send(props.game.id, {
    tag: 'GainActions',
    contents: [investigator.value.id, { tag: 'TestSource', contents: [] }, -amount],
  })
}

function onShowUnderEvent(targetId: string) {
  if (investigator.value && targetId === investigator.value.id) {
    viewingKind.value = 'under'
    forcedShowUnder.value = false
  }
}

onMounted(() => {
  emitter.on('showUnder', onShowUnderEvent)
})

onBeforeUnmount(() => {
  emitter.off('showUnder', onShowUnderEvent)
  if (investigator.value) {
    removeEntry(`viewBonded-${investigator.value.playerId}`)
  }
})
</script>

<template>
  <section
    v-if="investigator"
    class="investigator-hud-dock"
    :class="[
      `hud-class--${investigatorClass.toLowerCase()}`,
      {
        'hud--attack-target': isAttackTarget,
        'hud--ended-turn': investigator.endedTurn,
      },
    ]"
    :aria-label="t('hud.investigatorHud.ariaLabel')"
  >
    <!-- Multi-seat quick switcher strip -->
    <div v-if="allInvestigators.length > 1" class="hud-seats">
      <button
        v-for="seat in allInvestigators"
        :key="seat.id"
        type="button"
        class="hud-seat-pill"
        :class="[
          `hud-seat-pill--${investigatorClassOf(seat).toLowerCase()}`,
          {
            'hud-seat-pill--selected': seat.id === investigator.id,
            'hud-seat-pill--active': seat.id === game.activeInvestigatorId,
            'hud-seat-pill--waiting': seatHasPendingQuestion(seat),
            'hud-seat-pill--eliminated': seat.eliminated,
          },
        ]"
        :title="localizedInvestigatorName(seat.name.title)"
        @click="selectSeat(seat)"
      >
        <img
          :src="portraitImage(seat.cardCode, seat.endedTurn ? 'b' : '')"
          alt=""
          class="hud-seat-pill__img"
          draggable="false"
        />
        <span class="hud-seat-pill__name">
          {{ localizedInvestigatorName(seat.name.title).split(' ')[0] }}
        </span>
        <span v-if="eliminationLabel(seat)" class="hud-seat-pill__elim">
          {{ eliminationLabel(seat) }}
        </span>
        <span v-else-if="seat.id === game.leadInvestigatorId" class="hud-seat-pill__lead" title="Lead">★</span>
        <span v-if="seatHasPendingQuestion(seat)" class="hud-seat-pill__dot" />
      </button>
    </div>

    <!-- Investigator Identity Card -->
    <div
      class="hud-identity"
      :class="{
        'hud-identity--actionable': investigatorActionIndex !== -1,
        'hud-identity--eliminated': Boolean(eliminationLabel(investigator)),
      }"
      :data-id="investigator.id"
      :data-image="fullCardImageUrl"
      :data-modifiers="wireModifiers"
      :data-stats="wireStats"
      v-bind="cardDrop"
      @click="investigatorActionIndex !== -1 && emit('choose', investigatorActionIndex)"
    >
      <div class="hud-portrait-wrap">
        <img
          v-if="portraitUrl"
          :src="portraitUrl"
          alt=""
          class="hud-portrait"
          :class="{
            'hud-portrait--blanked': isBlanked,
            'hud-portrait--ethereal': isEthereal,
            'hud-portrait--captured': isCaptured,
            'hud-portrait--eliminated': Boolean(eliminationLabel(investigator)),
          }"
          draggable="false"
        />
        <ModifierPip
          v-if="modifierDisplayRows.length > 0"
          :rows="modifierDisplayRows"
          class="hud-modifier-pip"
        />
      </div>

      <div class="hud-identity-main">
        <div class="hud-name-row">
          <span class="hud-name">{{ investigatorName }}</span>
          <span v-if="eliminationLabel(investigator)" class="hud-badge hud-badge--elim">
            {{ eliminationLabel(investigator) }}
          </span>
          <span v-if="investigator.id === game.leadInvestigatorId" class="hud-badge hud-badge--lead">
            {{ t('hud.investigatorHud.lead') }}
          </span>
          <span v-if="investigator.endedTurn" class="hud-badge hud-badge--done">
            {{ t('hud.investigatorHud.done') }}
          </span>
          <span v-if="isBlanked" class="hud-badge hud-badge--warn">
            {{ t('hud.investigatorHud.blanked') }}
          </span>
          <button
            v-if="debug.active"
            type="button"
            class="hud-debug-btn"
            @click.stop="debugging = true"
          >
            DBG
          </button>
        </div>

        <!-- Actions Pips -->
        <div class="hud-actions-row">
          <span class="hud-actions-label">{{ t('hud.investigatorHud.act') }}</span>
          <div class="hud-action-pips">
            <span
              v-for="n in Math.max(3, investigator.remainingActions)"
              :key="n"
              class="hud-action-pip"
              :class="{
                'hud-action-pip--filled': n <= investigator.remainingActions,
                'hud-action-pip--blocked': n <= blockedActions,
              }"
              :title="n <= blockedActions ? t('gameUi.actionBlocked') : undefined"
            >
              ▸
            </span>
            <template v-for="(action, idx) in investigator.additionalActions ?? []" :key="`add-${idx}`">
              <button
                v-if="action.tag === 'EffectAction'"
                type="button"
                class="hud-extra-action-btn"
                :class="{ 'hud-extra-action-btn--ready': effectActionChoiceIndex(action.contents[1]) !== -1 }"
                v-tooltip="action.contents[0]"
                @click.stop="
                  effectActionChoiceIndex(action.contents[1]) !== -1 &&
                  emit('choose', effectActionChoiceIndex(action.contents[1]))
                "
              >
                +▸
              </button>
              <span v-else class="hud-action-pip hud-action-pip--extra">+▸</span>
            </template>
            <span
              v-if="isTakingImmediateAction"
              class="hud-badge hud-badge--warn"
              v-tooltip="t('investigator.freeAbilitiesUnavailable')"
            >
              {{ t('hud.investigatorHud.noFast') }}
            </span>
          </div>
          <div v-if="debug.active" class="hud-debug-actions">
            <button type="button" @click.stop="debugLoseActions">−</button>
            <button type="button" @click.stop="debugGainActions">+</button>
          </div>
        </div>

        <!-- 4 Stats -->
        <div class="hud-stats-row">
          <div
            v-for="st in statItems"
            :key="st.key"
            class="hud-stat-cell"
            :class="{
              'hud-stat-cell--raised': st.drift > 0,
              'hud-stat-cell--lowered': st.drift < 0,
            }"
            :title="
              st.drift !== 0
                ? `${st.label}: ${st.value - st.drift} → ${st.value}`
                : `${st.label}: ${st.value}`
            "
          >
            <!-- Arkham icon font, as Investigator.vue's stats: there are no
                 icons/<skill>.png images on the asset host. -->
            <i :class="['hud-stat-icon', `hud-stat-icon--${st.key}`, st.icon]" :aria-label="st.label" role="img" />
            <span class="hud-stat-val">{{ st.value }}</span>
          </div>
        </div>
      </div>
    </div>

    <!-- Pending damage/sealed chaos tokens -->
    <div
      v-if="
        (investigator.sealedChaosTokens?.length ?? 0) > 0 ||
        (investigator.assignedHealthDamage ?? 0) > 0 ||
        (investigator.assignedSanityDamage ?? 0) > 0
      "
      class="hud-special-tokens"
    >
      <PendingDamageTokens
        v-if="(investigator.assignedHealthDamage ?? 0) > 0 || (investigator.assignedSanityDamage ?? 0) > 0"
        :game="game"
        :playerId="investigator.playerId"
      />
      <SealedChaosTokens
        v-if="(investigator.sealedChaosTokens?.length ?? 0) > 0"
        :tokens="investigator.sealedChaosTokens"
        :game="game"
        :playerId="playerId"
        @choose="(idx) => emit('choose', idx)"
      />
    </div>

    <!-- Health / Sanity Bars + Resource / Clue Pools -->
    <div class="hud-vitals-grid">
      <button
        type="button"
        class="hud-vital hud-vital--health"
        :class="{ 'hud-vital--clickable': damageChoiceIndex !== -1 }"
        :disabled="damageChoiceIndex === -1"
        :title="`${t('token.Damage')}: ${damageTotal} / ${investigator.health}`"
        @click="damageChoiceIndex !== -1 && emit('choose', damageChoiceIndex)"
      >
        <div class="hud-vital__bar" :style="{ width: `${healthPct}%` }" />
        <span class="hud-vital__label">♥ {{ t('hud.investigatorHud.hpShort') }}</span>
        <span class="hud-vital__val">{{ Math.max(0, investigator.health - damageTotal) }}/{{ investigator.health }}</span>
      </button>

      <button
        type="button"
        class="hud-vital hud-vital--sanity"
        :class="{ 'hud-vital--clickable': horrorChoiceIndex !== -1 }"
        :disabled="horrorChoiceIndex === -1"
        :title="`${t('token.Horror')}: ${horrorTotal} / ${investigator.sanity}`"
        @click="horrorChoiceIndex !== -1 && emit('choose', horrorChoiceIndex)"
      >
        <div class="hud-vital__bar" :style="{ width: `${sanityPct}%` }" />
        <span class="hud-vital__label">🧠 {{ t('hud.investigatorHud.sanityShort') }}</span>
        <span class="hud-vital__val">{{ Math.max(0, investigator.sanity - horrorTotal) }}/{{ investigator.sanity }}</span>
      </button>

      <button
        type="button"
        class="hud-pool hud-pool--resource"
        :class="{ 'hud-pool--clickable': resourceChoiceIndex !== -1 }"
        :disabled="resourceChoiceIndex === -1"
        @click="resourceChoiceIndex !== -1 && emit('choose', resourceChoiceIndex)"
      >
        <span class="hud-pool__label">{{ t('hud.investigatorHud.resShort') }}</span>
        <span class="hud-pool__val">{{ resourcesCount }}</span>
      </button>

      <button
        type="button"
        class="hud-pool hud-pool--clue"
        :class="{ 'hud-pool--clickable': clueChoiceIndex !== -1 }"
        :disabled="clueChoiceIndex === -1"
        @click="clueChoiceIndex !== -1 && emit('choose', clueChoiceIndex)"
      >
        <span class="hud-pool__label">
          {{ t('hud.investigatorHud.clueShort') }}
          <span v-if="cannotDiscoverClues || cannotSpendClues" class="hud-clue-ban" title="Clue restriction">⊘</span>
        </span>
        <span class="hud-pool__val">{{ cluesCount }}</span>
      </button>
    </div>

    <!-- Unified 2-Column Equipment & Assets Grid (Order: Slotted -> Empty Chips -> Slotless) -->
    <div v-if="assetGridSections.length > 0 || debug.active" class="hud-slots-section">
      <div v-if="hasSlottedOrEmptySection || debug.active" class="hud-section-head">
        <span>{{ t('hud.investigatorHud.equipmentSlots') }}</span>
        <button
          v-if="debug.active"
          type="button"
          class="hud-debug-slot-toggle"
          @click="showDebugSlotMenu = !showDebugSlotMenu"
        >
          {{ t('debugUi.addSlot') }} {{ showDebugSlotMenu ? '−' : '+' }}
        </button>
      </div>

      <div v-if="debug.active && showDebugSlotMenu" class="hud-debug-slot-menu">
        <button
          v-for="slot in debugSlotTypes"
          :key="slot.type"
          type="button"
          class="hud-debug-slot-btn"
          @click="debugAddSlot(slot.type)"
        >
          <img :src="imgsrc(slot.icon)" alt="" class="hud-slot-icon" draggable="false" />
          <span>{{ t(`slot.${slot.label.toLowerCase()}`) }}</span>
        </button>
      </div>

      <template v-for="section in assetGridSections" :key="section.key">
        <div
          v-if="section.kind === 'cards' && section.key === 'slotless'"
          class="hud-section-head hud-section-head--assets"
        >
          <span>{{ t('hud.investigatorHud.assetsHeading') }}</span>
        </div>

        <div
          v-if="section.kind === 'cards'"
          class="hud-slots-grid"
          :class="{ 'hud-slots-grid--slotless': section.key === 'slotless' }"
        >
          <div
            v-for="card in section.cards"
            :key="card.key"
            class="hud-slot-wrap"
            :class="{ 'hud-slot-wrap--span2': card.spanTwo }"
          >
            <div
              :role="assetChoices(card.asset.id).length > 0 ? 'button' : undefined"
              :tabindex="assetChoices(card.asset.id).length > 0 ? 0 : undefined"
              class="hud-slot-cell hud-slot-cell--filled"
              :class="{
                'hud-slot-cell--span2': card.spanTwo,
                'hud-slot-cell--slotless': card.isSlotless,
                'hud-slot-cell--pending': card.isPending,
                'hud-slot-cell--exhausted': card.asset.exhausted,
                'hud-slot-cell--usable': assetChoices(card.asset.id).length > 0,
                'hud-slot-cell--clickable': assetChoices(card.asset.id).length > 0,
              }"
              :data-image-id="cardArt(card.asset.cardCode)"
              data-card-overlay-above="true"
              :title="card.slotLabel ? `${assetDisplayName(card.asset)} (${card.slotLabel})` : assetDisplayName(card.asset)"
              @mouseenter="highlight.setHoverIds([card.asset.id])"
              @mouseleave="highlight.clearHover()"
              @click="onClickHudAsset(card.asset)"
              @keydown.enter.prevent="onClickHudAsset(card.asset)"
            >
              <img
                :src="cardImage(card.asset.cardCode)"
                :alt="assetDisplayName(card.asset)"
                class="hud-slot-cell__thumb"
                draggable="false"
              />
              <div class="hud-slot-cell__scrim" aria-hidden="true" />
              <div class="hud-slot-cell__top">
                <span
                  v-if="card.slotLabel"
                  class="hud-slot-cell__slot-tag"
                >
                  <img
                    v-if="card.slotIcon"
                    :src="card.slotIcon"
                    alt=""
                    class="hud-slot-icon"
                    :class="{ 'hud-slot-icon--wide': card.isDoubleIcon }"
                    draggable="false"
                  />
                  <span>{{ card.slotLabel }}</span>
                </span>
                <span v-else aria-hidden="true" />
                <div class="hud-slot-cell__top-right">
                  <span
                    v-if="assetChoices(card.asset.id).length > 0"
                    class="hud-slot-cell__ready-dot"
                    :title="t('hud.investigatorHud.usable')"
                  />
                  <span v-if="assetPrimaryTokenBadge(card.asset)" class="hud-slot-cell__token">
                    {{ assetPrimaryTokenBadge(card.asset) }}
                  </span>
                </div>
              </div>
              <div class="hud-slot-cell__footer">
                <span class="hud-slot-cell__name">{{ assetDisplayName(card.asset) }}</span>
                <span v-if="assetSoakBadge(card.asset)" class="hud-slot-cell__soak">
                  {{ assetSoakBadge(card.asset) }}
                </span>
              </div>
            </div>

            <div v-if="hasAttachments(assetAttachments(card.asset))" class="hud-attach-strip">
              <button
                v-for="att in assetAttachments(card.asset).cards"
                :key="att.key"
                type="button"
                class="hud-attach-chip"
                :class="{ 'hud-attach-chip--clickable': att.clickable }"
                :disabled="!att.clickable"
                :data-image-id="att.artId"
                data-card-overlay-above="true"
                @mouseenter="highlight.setHoverIds([att.entityId])"
                @mouseleave="highlight.clearHover()"
                @click.stop="onClickEntity(att.entityId)"
              >
                <img v-if="att.thumbUrl" :src="att.thumbUrl" alt="" class="hud-attach-chip__thumb" draggable="false" />
                <span>{{ att.name }}</span>
              </button>
              <span
                v-for="(k, kIdx) in assetAttachments(card.asset).keys"
                :key="`key-${kIdx}`"
                class="hud-attach-chip hud-attach-chip--key"
              >
                🔑 {{ k }}
              </span>
              <button
                v-for="pile in assetAttachments(card.asset).piles"
                :key="pile.key"
                type="button"
                class="hud-attach-chip hud-attach-chip--clickable"
                @click.stop="openCustomCardPile(pile.cards, pile.title)"
              >
                {{ pile.label }}
              </button>
              <SealedChaosTokens
                v-if="assetAttachments(card.asset).sealedTokens.length > 0"
                :tokens="assetAttachments(card.asset).sealedTokens"
                :game="game"
                :playerId="playerId"
                @choose="(idx) => emit('choose', idx)"
              />
            </div>
          </div>
        </div>

        <div v-else class="hud-empty-slots">
          <span
            v-for="chip in section.chips"
            :key="chip.slotTag"
            class="hud-empty-chip"
            :title="chip.count > 1 ? `${chip.label} ×${chip.count}` : chip.label"
          >
            <img
              :src="chip.icon"
              :alt="chip.label"
              class="hud-slot-icon hud-slot-icon--muted"
              draggable="false"
            />
            <span>{{ chip.label }}</span>
            <span v-if="chip.count > 1" class="hud-empty-chip__count">×{{ chip.count }}</span>
          </span>
        </div>
      </template>
    </div>

    <!-- Special In-Play Items (Events / Skills / Tarot / Scarlet Keys / DreamZone / Reality Acid) -->
    <div v-if="hasSpecialInPlaySection" class="hud-specials-section">
      <div class="hud-section-head">
        <span>{{ t('hud.investigatorHud.specialInPlay') }}</span>
      </div>

      <DreamZone
        v-if="hasDreamZone"
        class="hud-dream-zone"
        :game="game"
        :investigator="investigator"
        :playerId="playerId"
        :revealable="Boolean(solo || showOtherPlayersHands || playerId === investigator.playerId)"
        @choose="(idx) => emit('choose', idx)"
      />

      <div v-if="inPlayEvents.length > 0 || inPlaySkills.length > 0 || investigatorScarletKeys.length > 0" class="hud-threats-list">
        <div
          v-for="ev in inPlayEvents"
          :key="ev.id"
          :role="entityChoices(ev.id).length > 0 ? 'button' : undefined"
          :tabindex="entityChoices(ev.id).length > 0 ? 0 : undefined"
          class="hud-slot-cell hud-slot-cell--span2 hud-threat-card"
          :class="{
            'hud-slot-cell--usable': entityChoices(ev.id).length > 0,
            'hud-slot-cell--clickable': entityChoices(ev.id).length > 0,
          }"
          :data-image-id="cardArt(ev.cardCode)"
          data-card-overlay-above="true"
          @mouseenter="highlight.setHoverIds([ev.id])"
          @mouseleave="highlight.clearHover()"
          @click="onClickEntity(ev.id)"
          @keydown.enter.prevent="onClickEntity(ev.id)"
        >
          <img :src="cardImage(ev.cardCode)" :alt="lookupCardName(dbCards, ev.cardCode, ev.cardCode)" class="hud-slot-cell__thumb" draggable="false" />
          <div class="hud-slot-cell__scrim" aria-hidden="true" />
          <div class="hud-slot-cell__top">
            <span class="hud-slot-cell__slot-tag">{{ t('hud.investigatorHud.eventTag') }}</span>
            <div class="hud-slot-cell__top-right">
              <span v-if="entityChoices(ev.id).length > 0" class="hud-slot-cell__ready-dot" />
            </div>
          </div>
          <div class="hud-slot-cell__footer">
            <span class="hud-slot-cell__name">{{ lookupCardName(dbCards, ev.cardCode, ev.cardCode) }}</span>
          </div>
        </div>

        <div
          v-for="sk in inPlaySkills"
          :key="sk.id"
          :role="entityChoices(sk.id).length > 0 ? 'button' : undefined"
          :tabindex="entityChoices(sk.id).length > 0 ? 0 : undefined"
          class="hud-slot-cell hud-slot-cell--span2 hud-threat-card"
          :class="{
            'hud-slot-cell--usable': entityChoices(sk.id).length > 0,
            'hud-slot-cell--clickable': entityChoices(sk.id).length > 0,
          }"
          :data-image-id="cardArt(sk.cardCode)"
          data-card-overlay-above="true"
          @mouseenter="highlight.setHoverIds([sk.id])"
          @mouseleave="highlight.clearHover()"
          @click="onClickEntity(sk.id)"
          @keydown.enter.prevent="onClickEntity(sk.id)"
        >
          <img :src="cardImage(sk.cardCode)" :alt="lookupCardName(dbCards, sk.cardCode, sk.cardCode)" class="hud-slot-cell__thumb" draggable="false" />
          <div class="hud-slot-cell__scrim" aria-hidden="true" />
          <div class="hud-slot-cell__top">
            <span class="hud-slot-cell__slot-tag">{{ t('hud.investigatorHud.skillTag') }}</span>
            <div class="hud-slot-cell__top-right">
              <span v-if="entityChoices(sk.id).length > 0" class="hud-slot-cell__ready-dot" />
            </div>
          </div>
          <div class="hud-slot-cell__footer">
            <span class="hud-slot-cell__name">{{ lookupCardName(dbCards, sk.cardCode, sk.cardCode) }}</span>
          </div>
        </div>

        <div
          v-for="sKey in investigatorScarletKeys"
          :key="sKey.id"
          :role="entityChoices(sKey.id).length > 0 ? 'button' : undefined"
          :tabindex="entityChoices(sKey.id).length > 0 ? 0 : undefined"
          class="hud-slot-cell hud-slot-cell--span2 hud-threat-card"
          :class="{
            'hud-slot-cell--usable': entityChoices(sKey.id).length > 0,
            'hud-slot-cell--clickable': entityChoices(sKey.id).length > 0,
          }"
          :data-image-id="cardArt(scarletKeyCode(sKey.id))"
          data-card-overlay-above="true"
          @click="onClickEntity(sKey.id)"
          @keydown.enter.prevent="onClickEntity(sKey.id)"
        >
          <img :src="cardImage(scarletKeyCode(sKey.id))" alt="" class="hud-slot-cell__thumb" draggable="false" />
          <div class="hud-slot-cell__scrim" aria-hidden="true" />
          <div class="hud-slot-cell__top">
            <span class="hud-slot-cell__slot-tag">{{ t('hud.investigatorHud.scarletKeyTag') }}</span>
            <div class="hud-slot-cell__top-right">
              <span v-if="entityChoices(sKey.id).length > 0" class="hud-slot-cell__ready-dot" />
            </div>
          </div>
          <div class="hud-slot-cell__footer">
            <span class="hud-slot-cell__name">{{ lookupCardName(dbCards, scarletKeyCode(sKey.id), t('hud.investigatorHud.scarletKeyTag')) }}</span>
          </div>
        </div>
      </div>

      <div v-if="investigatorTarotCards.length > 0 || investigator.id === 'c89001'" class="hud-special-thumbs">
        <button
          v-for="tc in investigatorTarotCards"
          :key="tc.arcana"
          type="button"
          class="hud-tarot-btn"
          :class="{
            'hud-tarot-btn--reversed': tc.facing === 'Reversed',
            'hud-tarot-btn--actionable': tarotCardAbility(tc) !== -1,
          }"
          :disabled="tarotCardAbility(tc) === -1"
          :data-image="imgsrc(`tarot/${tarotCardImage(tc)}`)"
          @click="tarotCardAbility(tc) !== -1 && emit('choose', tarotCardAbility(tc))"
        >
          <img :src="imgsrc(`tarot/${tarotCardImage(tc)}`)" :alt="t('hud.investigatorHud.tarotTag')" class="hud-tarot-btn__img" draggable="false" />
        </button>

        <button
          v-if="investigator.id === 'c89001'"
          type="button"
          class="hud-tarot-btn hud-tarot-btn--actionable"
          :data-image="imgsrc(`cards/${realityAcid}.avif`)"
          @click="realityAcid = realityAcid === '89005' ? '89005b' : '89005'"
        >
          <img :src="imgsrc(`cards/${realityAcid}.avif`)" alt="" class="hud-tarot-btn__img" draggable="false" />
        </button>
      </div>
    </div>

    <!-- Deck / Discard / Bonded / Underneath Quick Strip -->
    <div class="hud-piles-row">
      <button
        type="button"
        class="hud-pile-btn"
        :class="{ 'hud-pile-btn--open': viewingKind === 'deck' }"
        :disabled="deckCount === 0"
        :title="t('hud.investigatorHud.deckTitle')"
        @click="toggleCardViewer('deck')"
      >
        <span>{{ t('hud.investigatorHud.deck') }}</span>
        <strong>{{ deckCount }}</strong>
      </button>
      <button
        type="button"
        class="hud-pile-btn"
        :class="{ 'hud-pile-btn--open': viewingKind === 'discard' }"
        :disabled="discardCount === 0"
        @click="toggleCardViewer('discard')"
      >
        <span>{{ t('hud.investigatorHud.discard') }}</span>
        <strong>{{ discardCount }}</strong>
      </button>
      <button
        v-if="bondedCount > 0"
        type="button"
        class="hud-pile-btn"
        :class="{ 'hud-pile-btn--open': viewingKind === 'bonded' }"
        @click="toggleCardViewer('bonded')"
      >
        <span>{{ t('hud.investigatorHud.bonded') }}</span>
        <strong>{{ bondedCount }}</strong>
      </button>
      <button
        v-if="underneathCount > 0"
        type="button"
        class="hud-pile-btn"
        :class="{ 'hud-pile-btn--open': viewingKind === 'under' }"
        @click="toggleCardViewer('under')"
      >
        <span>{{ t('hud.investigatorHud.under') }}</span>
        <strong>{{ underneathCount }}</strong>
      </button>
      <button
        v-if="devouredCount > 0"
        type="button"
        class="hud-pile-btn"
        :class="{ 'hud-pile-btn--open': viewingKind === 'devoured' }"
        @click="toggleCardViewer('devoured')"
      >
        <span>{{ t('hud.investigatorHud.devoured') }}</span>
        <strong>{{ devouredCount }}</strong>
      </button>
    </div>

    <div v-if="!isControllingViewed" class="hud-spectating-banner">
      {{ t('hud.investigatorHud.viewingTeammate') }}
    </div>

    <!-- Active Threats & Resolving Cards (1-Column Full-Bleed Art Cards matching Two-Handed Asset style) -->
    <div v-if="totalThreatCount > 0" class="hud-threats-section">
      <div class="hud-section-head">
        <span>{{ t('hud.investigatorHud.activeThreats') }}</span>
        <span class="hud-threats-count">
          {{ totalThreatCount }}
        </span>
      </div>
      <div class="hud-threats-list">
        <!-- Pending Drawn Cards (cancel window) -->
        <div
          v-for="dCard in drawnCards"
          :key="`drawn-${cardId(dCard)}`"
          :role="entityChoices(cardId(dCard)).length > 0 ? 'button' : undefined"
          :tabindex="entityChoices(cardId(dCard)).length > 0 ? 0 : undefined"
          class="hud-slot-cell hud-slot-cell--span2 hud-threat-card hud-threat-card--resolving"
          :class="{
            'hud-slot-cell--usable': entityChoices(cardId(dCard)).length > 0,
            'hud-slot-cell--clickable': entityChoices(cardId(dCard)).length > 0,
          }"
          :data-image-id="cardArt(asCardCode(dCard))"
          data-card-overlay-above="true"
          @click="onClickEntity(cardId(dCard))"
          @keydown.enter.prevent="onClickEntity(cardId(dCard))"
        >
          <img :src="imgsrc(cardModelImage(dCard))" alt="" class="hud-slot-cell__thumb" draggable="false" />
          <div class="hud-slot-cell__scrim" aria-hidden="true" />
          <div class="hud-slot-cell__top">
            <span class="hud-slot-cell__slot-tag hud-slot-cell__slot-tag--resolving">
              {{ t('hud.investigatorHud.resolvingTag') }}
            </span>
            <div class="hud-slot-cell__top-right">
              <span v-if="entityChoices(cardId(dCard)).length > 0" class="hud-slot-cell__ready-dot" />
            </div>
          </div>
          <div class="hud-slot-cell__footer">
            <span class="hud-slot-cell__name">{{ lookupCardName(dbCards, asCardCode(dCard), asCardCode(dCard)) }}</span>
          </div>
        </div>

        <!-- Spawning Enemies (Unplaced mid-revelation, bottom artwork crop) -->
        <div
          v-for="sEnemy in spawningEnemies"
          :key="`spawn-${sEnemy.id}`"
          :role="entityChoices(sEnemy.id).length > 0 ? 'button' : undefined"
          :tabindex="entityChoices(sEnemy.id).length > 0 ? 0 : undefined"
          class="hud-slot-cell hud-slot-cell--span2 hud-threat-card hud-threat-card--enemy hud-threat-card--resolving"
          :class="{
            'hud-slot-cell--usable': entityChoices(sEnemy.id).length > 0,
            'hud-slot-cell--clickable': entityChoices(sEnemy.id).length > 0,
          }"
          :data-image-id="cardArt(sEnemy.cardCode)"
          data-card-overlay-above="true"
          @click="onClickEntity(sEnemy.id)"
          @keydown.enter.prevent="onClickEntity(sEnemy.id)"
        >
          <img :src="cardImage(sEnemy.cardCode)" alt="" class="hud-slot-cell__thumb" draggable="false" />
          <div class="hud-slot-cell__scrim" aria-hidden="true" />
          <div class="hud-slot-cell__top">
            <span class="hud-slot-cell__slot-tag hud-slot-cell__slot-tag--resolving">
              {{ t('hud.investigatorHud.spawningTag') }}
            </span>
            <div class="hud-slot-cell__top-right">
              <span v-if="entityChoices(sEnemy.id).length > 0" class="hud-slot-cell__ready-dot" />
            </div>
          </div>
          <div class="hud-slot-cell__footer">
            <span class="hud-slot-cell__name">{{ lookupCardName(dbCards, sEnemy.cardCode, sEnemy.cardCode) }}</span>
          </div>
        </div>

        <!-- Encounter Assets mid-revelation -->
        <div
          v-for="rAsset in revelationAssets"
          :key="`rev-asset-${rAsset.id}`"
          :role="entityChoices(rAsset.id).length > 0 ? 'button' : undefined"
          :tabindex="entityChoices(rAsset.id).length > 0 ? 0 : undefined"
          class="hud-slot-cell hud-slot-cell--span2 hud-threat-card hud-threat-card--resolving"
          :class="{
            'hud-slot-cell--usable': entityChoices(rAsset.id).length > 0,
            'hud-slot-cell--clickable': entityChoices(rAsset.id).length > 0,
          }"
          :data-image-id="cardArt(rAsset.cardCode)"
          data-card-overlay-above="true"
          @click="onClickEntity(rAsset.id)"
          @keydown.enter.prevent="onClickEntity(rAsset.id)"
        >
          <img :src="cardImage(rAsset.cardCode)" alt="" class="hud-slot-cell__thumb" draggable="false" />
          <div class="hud-slot-cell__scrim" aria-hidden="true" />
          <div class="hud-slot-cell__top">
            <span class="hud-slot-cell__slot-tag hud-slot-cell__slot-tag--resolving">
              {{ t('hud.investigatorHud.resolvingTag') }}
            </span>
            <div class="hud-slot-cell__top-right">
              <span v-if="entityChoices(rAsset.id).length > 0" class="hud-slot-cell__ready-dot" />
            </div>
          </div>
          <div class="hud-slot-cell__footer">
            <span class="hud-slot-cell__name">{{ lookupCardName(dbCards, rAsset.cardCode, rAsset.cardCode) }}</span>
          </div>
        </div>

        <!-- Limbo Treacheries currently resolving -->
        <div
          v-for="limboTr in currentTreacheries"
          :key="`limbo-${limboTr.id}`"
          :role="entityChoices(limboTr.id).length > 0 ? 'button' : undefined"
          :tabindex="entityChoices(limboTr.id).length > 0 ? 0 : undefined"
          class="hud-slot-cell hud-slot-cell--span2 hud-threat-card hud-threat-card--treachery hud-threat-card--resolving"
          :class="{
            'hud-slot-cell--usable': entityChoices(limboTr.id).length > 0,
            'hud-slot-cell--clickable': entityChoices(limboTr.id).length > 0,
          }"
          :data-image-id="cardArt(limboTr.cardCode)"
          data-card-overlay-above="true"
          @click="onClickEntity(limboTr.id)"
          @keydown.enter.prevent="onClickEntity(limboTr.id)"
        >
          <img :src="cardImage(limboTr.cardCode)" alt="" class="hud-slot-cell__thumb" draggable="false" />
          <div class="hud-slot-cell__scrim" aria-hidden="true" />
          <div class="hud-slot-cell__top">
            <span class="hud-slot-cell__slot-tag hud-slot-cell__slot-tag--resolving">
              {{ t('hud.investigatorHud.resolvingTag') }}
            </span>
            <div class="hud-slot-cell__top-right">
              <span v-if="entityChoices(limboTr.id).length > 0" class="hud-slot-cell__ready-dot" />
            </div>
          </div>
          <div class="hud-slot-cell__footer">
            <span class="hud-slot-cell__name">{{ lookupCardName(dbCards, limboTr.cardCode, limboTr.cardCode) }}</span>
          </div>
        </div>

        <!-- Engaged Enemies (bottom artwork crop + optional attachment chips) -->
        <div v-for="enemy in engagedEnemies" :key="enemy.id" class="hud-threat-wrap">
          <div
            :role="enemyHasChoices(enemy.id) ? 'button' : undefined"
            :tabindex="enemyHasChoices(enemy.id) ? 0 : undefined"
            class="hud-slot-cell hud-slot-cell--span2 hud-threat-card hud-threat-card--enemy"
            :class="{
              'hud-slot-cell--exhausted': enemy.exhausted,
              'hud-threat-card--exhausted': enemy.exhausted,
              'hud-slot-cell--usable': enemyHasChoices(enemy.id),
              'hud-slot-cell--clickable': enemyHasChoices(enemy.id),
              'hud-threat-card--actionable': enemyHasChoices(enemy.id),
            }"
            :data-image-id="cardArt(enemy.cardCode)"
            data-card-overlay-above="true"
            :title="lookupCardName(dbCards, enemy.cardCode, enemy.cardCode)"
            @mouseenter="highlight.setHoverIds([enemy.id])"
            @mouseleave="highlight.clearHover()"
            @click="onClickThreatEnemy(enemy.id)"
            @keydown.enter.prevent="onClickThreatEnemy(enemy.id)"
          >
            <img
              :src="cardImage(enemy.cardCode)"
              :alt="lookupCardName(dbCards, enemy.cardCode, enemy.cardCode)"
              class="hud-slot-cell__thumb"
              draggable="false"
            />
            <div class="hud-slot-cell__scrim" aria-hidden="true" />
            <div class="hud-slot-cell__top">
              <span class="hud-slot-cell__slot-tag hud-slot-cell__slot-tag--enemy">
                <span>{{ t('hud.investigatorHud.engagedTag') }}</span>
                <span v-if="enemy.exhausted" class="hud-threat-tag">· {{ t('hud.investigatorHud.exhaustedShort') }}</span>
              </span>
              <div class="hud-slot-cell__top-right">
                <span
                  v-if="enemyHasChoices(enemy.id)"
                  class="hud-slot-cell__ready-dot"
                  :title="t('hud.investigatorHud.usable')"
                />
                <span
                  v-if="enemy.modifiedFight !== null && enemy.modifiedFight !== undefined"
                  class="hud-slot-cell__token hud-threat-stat-chip"
                >
                  ⚔{{ enemy.modifiedFight }}
                </span>
                <span
                  v-if="enemy.modifiedEvade !== null && enemy.modifiedEvade !== undefined"
                  class="hud-slot-cell__token hud-threat-stat-chip"
                >
                  💨{{ enemy.modifiedEvade }}
                </span>
              </div>
            </div>
            <div class="hud-slot-cell__footer">
              <span class="hud-slot-cell__name">
                {{ lookupCardName(dbCards, enemy.cardCode, enemy.cardCode) }}
              </span>
              <div class="hud-threat-footer-badges">
                <span v-if="enemyRemainingHealth(enemy)" class="hud-slot-cell__soak">
                  ♥{{ enemyRemainingHealth(enemy) }}
                </span>
                <span
                  v-if="(enemy.healthDamage ?? 0) > 0 || (enemy.sanityDamage ?? 0) > 0"
                  class="hud-slot-cell__soak hud-threat-dmg"
                >
                  {{ t('hud.investigatorHud.attackShort') }} ♥{{ enemy.healthDamage ?? 0 }} 🧠{{ enemy.sanityDamage ?? 0 }}
                </span>
              </div>
            </div>
          </div>

          <div v-if="hasAttachments(enemyAttachments(enemy))" class="hud-attach-strip">
            <button
              v-for="att in enemyAttachments(enemy).cards"
              :key="att.key"
              type="button"
              class="hud-attach-chip"
              :class="{ 'hud-attach-chip--clickable': att.clickable }"
              :disabled="!att.clickable"
              :data-image-id="att.artId"
              data-card-overlay-above="true"
              @mouseenter="highlight.setHoverIds([att.entityId])"
              @mouseleave="highlight.clearHover()"
              @click.stop="onClickEntity(att.entityId)"
            >
              <img v-if="att.thumbUrl" :src="att.thumbUrl" alt="" class="hud-attach-chip__thumb" draggable="false" />
              <span>{{ att.name }}</span>
            </button>
            <span
              v-for="(k, kIdx) in enemyAttachments(enemy).keys"
              :key="`ekey-${kIdx}`"
              class="hud-attach-chip hud-attach-chip--key"
            >
              🔑 {{ k }}
            </span>
            <SealedChaosTokens
              v-if="enemyAttachments(enemy).sealedTokens.length > 0"
              :tokens="enemyAttachments(enemy).sealedTokens"
              :game="game"
              :playerId="playerId"
              @choose="(idx) => emit('choose', idx)"
            />
          </div>
        </div>

        <!-- Threat Area Treacheries (+ optional attachment chips) -->
        <div v-for="tr in threatTreacheries" :key="tr.id" class="hud-threat-wrap">
          <div
            :role="treacheryChoices(tr.id).length > 0 ? 'button' : undefined"
            :tabindex="treacheryChoices(tr.id).length > 0 ? 0 : undefined"
            class="hud-slot-cell hud-slot-cell--span2 hud-threat-card hud-threat-card--treachery"
            :class="{
              'hud-slot-cell--exhausted': tr.exhausted,
              'hud-slot-cell--usable': treacheryChoices(tr.id).length > 0,
              'hud-slot-cell--clickable': treacheryChoices(tr.id).length > 0,
              'hud-threat-card--actionable': treacheryChoices(tr.id).length > 0,
            }"
            :data-image-id="cardArt(tr.cardCode)"
            data-card-overlay-above="true"
            :title="lookupCardName(dbCards, tr.cardCode, tr.cardCode)"
            @mouseenter="highlight.setHoverIds([tr.id])"
            @mouseleave="highlight.clearHover()"
            @click="onClickThreatTreachery(tr.id)"
            @keydown.enter.prevent="onClickThreatTreachery(tr.id)"
          >
            <img
              :src="cardImage(tr.cardCode)"
              :alt="lookupCardName(dbCards, tr.cardCode, tr.cardCode)"
              class="hud-slot-cell__thumb"
              draggable="false"
            />
            <div class="hud-slot-cell__scrim" aria-hidden="true" />
            <div class="hud-slot-cell__top">
              <span class="hud-slot-cell__slot-tag hud-slot-cell__slot-tag--treachery">
                <span>{{ t('hud.investigatorHud.threatTreachery') }}</span>
              </span>
              <div class="hud-slot-cell__top-right">
                <span
                  v-if="treacheryChoices(tr.id).length > 0"
                  class="hud-slot-cell__ready-dot"
                  :title="t('hud.investigatorHud.usable')"
                />
                <span v-if="treacheryTokenBadge(tr)" class="hud-slot-cell__token">
                  {{ treacheryTokenBadge(tr) }}
                </span>
              </div>
            </div>
            <div class="hud-slot-cell__footer">
              <span class="hud-slot-cell__name">
                {{ lookupCardName(dbCards, tr.cardCode, tr.cardCode) }}
              </span>
            </div>
          </div>

          <div v-if="hasAttachments(treacheryAttachments(tr))" class="hud-attach-strip">
            <button
              v-for="att in treacheryAttachments(tr).cards"
              :key="att.key"
              type="button"
              class="hud-attach-chip"
              :class="{ 'hud-attach-chip--clickable': att.clickable }"
              :disabled="!att.clickable"
              :data-image-id="att.artId"
              data-card-overlay-above="true"
              @mouseenter="highlight.setHoverIds([att.entityId])"
              @mouseleave="highlight.clearHover()"
              @click.stop="onClickEntity(att.entityId)"
            >
              <img v-if="att.thumbUrl" :src="att.thumbUrl" alt="" class="hud-attach-chip__thumb" draggable="false" />
              <span>{{ att.name }}</span>
            </button>
            <SealedChaosTokens
              v-if="treacheryAttachments(tr).sealedTokens.length > 0"
              :tokens="treacheryAttachments(tr).sealedTokens"
              :game="game"
              :playerId="playerId"
              @choose="(idx) => emit('choose', idx)"
            />
          </div>
        </div>

        <!-- Threat Area Stories -->
        <div
          v-for="story in storiesInThreatArea"
          :key="story.id"
          :role="entityChoices(story.id).length > 0 ? 'button' : undefined"
          :tabindex="entityChoices(story.id).length > 0 ? 0 : undefined"
          class="hud-slot-cell hud-slot-cell--span2 hud-threat-card"
          :class="{
            'hud-slot-cell--usable': entityChoices(story.id).length > 0,
            'hud-slot-cell--clickable': entityChoices(story.id).length > 0,
          }"
          :data-image-id="cardArt(story.art)"
          data-card-overlay-above="true"
          @mouseenter="highlight.setHoverIds([story.id])"
          @mouseleave="highlight.clearHover()"
          @click="onClickEntity(story.id)"
          @keydown.enter.prevent="onClickEntity(story.id)"
        >
          <img :src="cardImage(story.art)" alt="" class="hud-slot-cell__thumb" draggable="false" />
          <div class="hud-slot-cell__scrim" aria-hidden="true" />
          <div class="hud-slot-cell__top">
            <span class="hud-slot-cell__slot-tag">{{ t('hud.investigatorHud.storyTag') }}</span>
            <div class="hud-slot-cell__top-right">
              <span v-if="entityChoices(story.id).length > 0" class="hud-slot-cell__ready-dot" />
            </div>
          </div>
          <div class="hud-slot-cell__footer">
            <span class="hud-slot-cell__name">{{ lookupCardName(dbCards, story.art, story.art) }}</span>
          </div>
        </div>

        <!-- Facedown Threat Cards (Lost Quantum etc.) -->
        <div
          v-for="fd in facedownThreatCards"
          :key="`fd-${fd.id}`"
          class="hud-slot-cell hud-slot-cell--span2 hud-threat-card hud-threat-card--treachery"
        >
          <img :src="facedownThreatImage(fd.cardId)" alt="" class="hud-slot-cell__thumb" draggable="false" />
          <div class="hud-slot-cell__scrim" aria-hidden="true" />
          <div class="hud-slot-cell__top">
            <span class="hud-slot-cell__slot-tag hud-slot-cell__slot-tag--treachery">
              {{ t('hud.investigatorHud.facedownThreat') }}
            </span>
          </div>
        </div>
      </div>
    </div>

    <!-- CardRow viewers (Deck / Discard / Underneath / Bonded / Devoured) -->
    <CardRow
      v-if="viewingCards.length > 0"
      :game="game"
      :cards="viewingCards"
      :isDiscards="viewingDiscard"
      :revealed="viewingRevealed"
      :readOnly="viewingReadOnly"
      :title="viewingTitle"
      :playerId="playerId"
      @choose="(idx) => emit('choose', idx)"
      @close="closeCardViewer"
    />
    <CardRow
      v-if="doShowBonded && bondedCount > 0"
      :game="game"
      :cards="investigator.bondedCards ?? []"
      :isDiscards="false"
      :title="t('gameBar.viewBonded')"
      :playerId="playerId"
      @choose="(idx) => emit('choose', idx)"
      @close="toggleShowBonded"
    />

    <CardDebugWindow
      v-if="debug.active && debugging"
      :game="game"
      :title="t('debug.card.investigatorTitle')"
      :image="fullCardImageUrl"
      :sealedTokens="investigator.sealedChaosTokens ?? []"
      :target="{ tag: 'InvestigatorTarget', contents: investigator.id }"
      @close="debugging = false"
    />
  </section>
</template>

<style scoped>
.investigator-hud-dock {
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding: 8px;
  color: #f3ead6;
  background: linear-gradient(180deg, rgba(16, 21, 30, 0.96), rgba(10, 14, 21, 0.97));
  border-bottom: 1px solid rgba(196, 169, 118, 0.32);
  --hud-accent: #9aa6b4;
}

.hud-class--guardian { --hud-accent: #4c8fd6; }
.hud-class--seeker { --hud-accent: #e5a535; }
.hud-class--rogue { --hud-accent: #4aa865; }
.hud-class--mystic { --hud-accent: #9b66cc; }
.hud-class--survivor { --hud-accent: #d4524c; }
.hud-class--neutral { --hud-accent: #9aa6b4; }

.hud--attack-target {
  box-shadow: inset 0 0 18px rgba(220, 48, 48, 0.45);
}

.hud-seats {
  display: flex;
  gap: 4px;
  flex-wrap: wrap;
}

.hud-seat-pill {
  position: relative;
  flex: 1 1 0;
  min-width: 0;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 6px;
  border-radius: 5px;
  border: 1px solid rgba(196, 169, 118, 0.25);
  background: rgba(24, 30, 42, 0.82);
  color: #d4cab4;
  font-size: 0.72rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.14s ease;
}

.hud-seat-pill--selected {
  border-color: #f3d999;
  background: rgba(54, 46, 28, 0.92);
  color: #fff4d6;
}

.hud-seat-pill--active {
  box-shadow: 0 0 0 1px rgba(243, 217, 153, 0.45);
}

.hud-seat-pill--eliminated {
  opacity: 0.65;
  border-color: rgba(212, 72, 66, 0.5);
}

.hud-seat-pill__elim {
  padding: 0 4px;
  border-radius: 3px;
  background: rgba(180, 40, 36, 0.85);
  color: #ffe3df;
  font-size: 0.58rem;
  font-weight: 800;
  flex-shrink: 0;
}

.hud-seat-pill__img {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  object-fit: cover;
  flex-shrink: 0;
}

.hud-seat-pill__name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.hud-seat-pill__lead {
  color: #f3d999;
  font-size: 0.68rem;
  flex-shrink: 0;
}

.hud-seat-pill__dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #67e89d;
  box-shadow: 0 0 6px #67e89d;
  flex-shrink: 0;
  margin-left: auto;
}

.hud-identity {
  display: flex;
  gap: 8px;
  padding: 6px;
  border-radius: 7px;
  border: 1px solid color-mix(in srgb, var(--hud-accent) 55%, rgba(196, 169, 118, 0.35));
  background: linear-gradient(
    135deg,
    color-mix(in srgb, var(--hud-accent) 18%, rgba(20, 26, 36, 0.94)),
    rgba(16, 21, 30, 0.96)
  );
}

.hud-identity--actionable {
  cursor: pointer;
  border-color: #ff6be6;
  box-shadow: 0 0 10px rgba(255, 80, 230, 0.45);
}

.hud-portrait-wrap {
  position: relative;
  flex-shrink: 0;
}

.hud-portrait {
  width: 54px;
  height: 68px;
  border-radius: 6px;
  object-fit: cover;
  border: 1.5px solid var(--hud-accent);
  display: block;
}

.hud-portrait--blanked {
  filter: grayscale(0.85) contrast(0.8);
}

.hud-portrait--ethereal {
  opacity: 0.72;
}

.hud-portrait--captured {
  filter: sepia(0.6) brightness(0.75);
}

.hud-portrait--eliminated {
  filter: grayscale(1) brightness(0.55);
}

.hud-identity--eliminated {
  border-color: rgba(212, 72, 66, 0.6);
}

.hud-badge--elim {
  background: rgba(186, 38, 34, 0.9);
  color: #fff0ed;
  border: 1px solid rgba(255, 140, 128, 0.65);
}

.hud-modifier-pip {
  position: absolute;
  top: -4px;
  right: -4px;
}

.hud-identity-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 4px;
}

.hud-name-row {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
}

.hud-name {
  font-size: 0.84rem;
  font-weight: 700;
  color: #f8efd8;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.hud-badge {
  font-size: 0.62rem;
  font-weight: 700;
  padding: 1px 4px;
  border-radius: 3px;
}

.hud-badge--lead {
  background: rgba(243, 217, 153, 0.22);
  color: #f6dc9c;
  border: 1px solid rgba(243, 217, 153, 0.45);
}

.hud-badge--done {
  background: rgba(120, 130, 145, 0.3);
  color: #cbd5e1;
}

.hud-badge--warn {
  background: rgba(200, 72, 60, 0.32);
  color: #ffc5bd;
  border: 1px solid rgba(240, 110, 96, 0.5);
}

.hud-debug-btn {
  margin-left: auto;
  padding: 0 4px;
  font-size: 0.6rem;
  border-radius: 3px;
  border: 1px solid rgba(255, 255, 255, 0.3);
  background: rgba(60, 20, 60, 0.8);
  color: #ffd6ff;
  cursor: pointer;
}

.hud-actions-row {
  display: flex;
  align-items: center;
  gap: 5px;
}

.hud-actions-label {
  font-size: 0.64rem;
  font-weight: 700;
  color: rgba(214, 200, 168, 0.72);
  text-transform: uppercase;
}

.hud-action-pips {
  display: flex;
  align-items: center;
  gap: 3px;
  flex-wrap: wrap;
}

.hud-action-pip {
  font-size: 0.85rem;
  line-height: 1;
  color: rgba(255, 255, 255, 0.2);
}

.hud-action-pip--filled {
  color: #f3d999;
  text-shadow: 0 0 6px rgba(243, 217, 153, 0.65);
}

.hud-action-pip--blocked {
  color: #e06b60;
  text-decoration: line-through;
}

.hud-action-pip--extra {
  font-size: 0.72rem;
  color: #8ee6b5;
}

.hud-extra-action-btn {
  padding: 0 4px;
  border-radius: 3px;
  border: 1px solid rgba(142, 230, 181, 0.5);
  background: rgba(28, 66, 48, 0.8);
  color: #c8f7dc;
  font-size: 0.68rem;
  font-weight: 700;
  cursor: pointer;
}

.hud-extra-action-btn--ready {
  border-color: #ff6be6;
  box-shadow: 0 0 6px rgba(255, 107, 230, 0.55);
}

.hud-debug-actions {
  display: inline-flex;
  gap: 2px;
  margin-left: auto;
}

.hud-debug-actions button {
  padding: 0 5px;
  border-radius: 3px;
  border: 1px solid rgba(255, 255, 255, 0.25);
  background: rgba(30, 36, 48, 0.9);
  color: #fff;
  font-size: 0.68rem;
  cursor: pointer;
}

.hud-stats-row {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 3px;
}

.hud-stat-cell {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 3px;
  padding: 2px 3px;
  border-radius: 4px;
  background: rgba(10, 14, 20, 0.72);
  border: 1px solid rgba(196, 169, 118, 0.22);
}

.hud-stat-cell--raised {
  border-color: rgba(102, 224, 146, 0.65);
  color: #93f4b5;
}

.hud-stat-cell--lowered {
  border-color: rgba(240, 108, 96, 0.65);
  color: #ffa59e;
}

.hud-stat-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 13px;
  height: 13px;
  font-size: 13px;
  font-style: normal;
  line-height: 1;
}

.hud-stat-icon--willpower { color: var(--willpower); }
.hud-stat-icon--intellect { color: var(--intellect); }
.hud-stat-icon--combat { color: var(--combat); }
.hud-stat-icon--agility { color: var(--agility); }

.hud-stat-val {
  font-size: 0.76rem;
  font-weight: 700;
}

.hud-special-tokens {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.hud-vitals-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4px;
}

.hud-vital,
.hud-pool {
  position: relative;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px 7px;
  border-radius: 5px;
  border: 1px solid rgba(196, 169, 118, 0.28);
  background: rgba(20, 26, 36, 0.88);
  color: #f6efe0;
  font-size: 0.74rem;
  font-weight: 700;
}

.hud-vital:disabled,
.hud-pool:disabled {
  cursor: default;
}

.hud-vital--clickable,
.hud-pool--clickable {
  cursor: pointer;
  border-color: #f3d999;
  box-shadow: 0 0 8px rgba(243, 217, 153, 0.45);
}

.hud-vital__bar {
  position: absolute;
  inset: 0 auto 0 0;
  opacity: 0.36;
  pointer-events: none;
  transition: width 0.2s ease;
}

.hud-vital--health .hud-vital__bar {
  background: linear-gradient(90deg, #b82924, #df483e);
}

.hud-vital--sanity .hud-vital__bar {
  background: linear-gradient(90deg, #2758a8, #4484e6);
}

.hud-vital__label,
.hud-vital__val,
.hud-pool__label,
.hud-pool__val {
  position: relative;
  z-index: 1;
}

.hud-pool--resource {
  background: linear-gradient(180deg, rgba(66, 52, 24, 0.72), rgba(38, 30, 16, 0.85));
  border-color: rgba(232, 188, 92, 0.42);
}

.hud-pool--clue {
  background: linear-gradient(180deg, rgba(24, 58, 52, 0.75), rgba(16, 38, 34, 0.88));
  border-color: rgba(94, 212, 178, 0.42);
}

.hud-clue-ban {
  color: #ff9c94;
  margin-left: 2px;
}

.hud-slots-section {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.hud-section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 0.68rem;
  font-weight: 700;
  color: rgba(218, 204, 172, 0.78);
  text-transform: uppercase;
  letter-spacing: 0.03em;
}

.hud-slotless-count {
  color: #b7d7f4;
  font-weight: 600;
}

.hud-slots-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  grid-auto-flow: dense;
  gap: 5px;
}

.hud-slot-cell {
  position: relative;
  height: 68px;
  border-radius: 6px;
  border: 1px solid rgba(196, 169, 118, 0.46);
  background: rgba(14, 18, 26, 0.92);
  color: #f5ebd4;
  overflow: hidden;
  cursor: default;
  transition: border-color 0.14s ease, box-shadow 0.14s ease;
}

.hud-slot-cell:hover {
  border-color: rgba(243, 217, 153, 0.8);
}

.hud-slot-cell--span2 {
  grid-column: span 2;
  height: 74px;
}

.hud-slot-cell--slotless {
  border-color: rgba(196, 169, 118, 0.44);
}

.hud-slot-cell--slotless:hover {
  border-color: rgba(243, 217, 153, 0.8);
}

.hud-slot-cell--pending {
  border-color: #f5b642;
  box-shadow: 0 0 8px rgba(245, 182, 66, 0.55);
}

.hud-slot-cell--usable {
  border-color: rgba(243, 217, 153, 0.88);
  box-shadow: 0 0 8px rgba(243, 217, 153, 0.3);
}

.hud-slot-cell--clickable {
  cursor: pointer;
}

.hud-slot-cell--exhausted .hud-slot-cell__thumb {
  filter: grayscale(0.55) brightness(0.62);
}

.hud-slot-cell__thumb {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center 20%;
  display: block;
}

.hud-slot-cell--span2 .hud-slot-cell__thumb {
  object-position: center 24%;
}

.hud-slot-cell__scrim {
  position: absolute;
  inset: 0;
  background: linear-gradient(
    180deg,
    rgba(8, 11, 18, 0.62) 0%,
    rgba(8, 11, 18, 0.08) 38%,
    rgba(8, 11, 18, 0.18) 62%,
    rgba(8, 11, 18, 0.88) 100%
  );
  pointer-events: none;
}

.hud-slot-cell__top {
  position: absolute;
  top: 3px;
  left: 3px;
  right: 3px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 3px;
  z-index: 2;
  pointer-events: none;
}

.hud-slot-cell__slot-tag {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 1px 5px;
  border-radius: 3px;
  background: rgba(10, 14, 22, 0.84);
  border: 1px solid rgba(196, 169, 118, 0.38);
  color: #efe2c4;
  font-size: 0.58rem;
  font-weight: 700;
  line-height: 1.25;
  white-space: nowrap;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
}

.hud-slot-cell__slot-tag--enemy {
  border-color: rgba(220, 108, 98, 0.56);
  color: #ffd7d2;
}

.hud-slot-cell__slot-tag--treachery {
  border-color: rgba(172, 130, 220, 0.56);
  color: #e9d9ff;
}

.hud-slot-icon {
  width: 11px;
  height: 11px;
  object-fit: contain;
  flex-shrink: 0;
  filter: brightness(0) invert(0.92) sepia(0.28) saturate(0.75);
}

.hud-slot-icon--wide {
  width: 17px;
  height: 11px;
}

.hud-slot-icon--muted {
  opacity: 0.72;
}

.hud-slot-cell__top-right {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  flex-shrink: 0;
}

.hud-slot-cell__ready-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #f6d57a;
  box-shadow: 0 0 6px rgba(246, 213, 122, 0.95);
  flex-shrink: 0;
}

.hud-slot-cell__token {
  padding: 0 4px;
  border-radius: 3px;
  background: rgba(12, 16, 24, 0.9);
  border: 1px solid rgba(243, 217, 153, 0.72);
  color: #ffe8a3;
  font-size: 0.6rem;
  font-weight: 800;
  line-height: 1.35;
}

.hud-slot-cell__footer {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  padding: 2px 5px 3px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
  z-index: 2;
  pointer-events: none;
}

.hud-slot-cell__name {
  flex: 1;
  min-width: 0;
  font-size: 0.66rem;
  font-weight: 700;
  color: #fbf3e0;
  text-shadow: 0 1px 3px rgba(0, 0, 0, 0.92);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.hud-slot-cell__soak {
  flex-shrink: 0;
  padding: 0 3px;
  border-radius: 3px;
  background: rgba(10, 14, 20, 0.86);
  border: 1px solid rgba(255, 255, 255, 0.16);
  color: #f5e9d4;
  font-size: 0.54rem;
  font-weight: 700;
  line-height: 1.35;
  white-space: nowrap;
}

.hud-empty-slots {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 2px;
}

.hud-section-head--assets {
  margin-top: 4px;
  padding-top: 6px;
  border-top: 1px solid rgba(196, 169, 118, 0.22);
}

.hud-slots-grid--slotless {
  margin-top: 0;
}

.hud-empty-chip {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 2px 6px;
  border-radius: 4px;
  border: 1px dashed rgba(196, 169, 118, 0.28);
  background: rgba(16, 20, 29, 0.72);
  color: rgba(212, 198, 170, 0.76);
  font-size: 0.61rem;
  font-weight: 600;
  line-height: 1.3;
}

.hud-empty-chip__count {
  color: rgba(243, 217, 153, 0.85);
  font-weight: 700;
}

.hud-piles-row {
  display: flex;
  gap: 4px;
  flex-wrap: wrap;
  padding-top: 7px;
  margin-top: 2px;
  border-top: 1px solid rgba(196, 169, 118, 0.24);
}

.hud-pile-btn {
  flex: 1 1 0;
  min-width: 48px;
  display: inline-flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
  padding: 4px 6px;
  border-radius: 4px;
  border: 1px solid rgba(196, 169, 118, 0.28);
  background: rgba(24, 30, 42, 0.85);
  color: #e4dac4;
  font-size: 0.7rem;
  cursor: pointer;
  transition: border-color 0.14s ease, background-color 0.14s ease;
}

.hud-pile-btn:hover:not(:disabled) {
  border-color: rgba(243, 217, 153, 0.65);
  background: rgba(34, 42, 58, 0.9);
}

.hud-pile-btn:disabled {
  opacity: 0.5;
  cursor: default;
}

.hud-pile-btn--open {
  border-color: #f3d999;
  background: rgba(62, 52, 26, 0.88);
  color: #fff3d1;
}

.hud-spectating-banner {
  text-align: center;
  font-size: 0.68rem;
  color: #ffd89b;
  padding: 3px 6px;
  border-radius: 4px;
  background: rgba(120, 74, 24, 0.35);
  border: 1px solid rgba(240, 178, 92, 0.4);
}

.hud-threats-section {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding-top: 4px;
  border-top: 1px solid rgba(196, 169, 118, 0.22);
}

.hud-threats-count {
  padding: 0 5px;
  border-radius: 9px;
  background: rgba(182, 52, 46, 0.45);
  color: #ffd7d2;
  font-size: 0.64rem;
}

.hud-threats-list {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.hud-threat-card {
  width: 100%;
  box-sizing: border-box;
}

.hud-threat-card--enemy {
  border-color: rgba(214, 104, 96, 0.56);
}

.hud-threat-card--enemy .hud-slot-cell__thumb {
  object-position: center 84%;
}

.hud-threat-card--treachery {
  border-color: rgba(166, 126, 214, 0.54);
}

.hud-threat-card--actionable:hover {
  border-color: rgba(243, 217, 153, 0.9);
  box-shadow: 0 0 8px rgba(243, 217, 153, 0.35);
}

.hud-threat-card--exhausted {
  opacity: 0.76;
}

.hud-threat-tag {
  color: #dce2ec;
  opacity: 0.88;
}

.hud-threat-stat-chip {
  border-color: rgba(214, 104, 96, 0.56);
  color: #ffe2dc;
}

.hud-threat-footer-badges {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  flex-shrink: 0;
}

.hud-threat-dmg {
  border-color: rgba(214, 104, 96, 0.45);
  color: #ffc2ba;
}

.hud-slot-wrap {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.hud-slot-wrap--span2 {
  grid-column: span 2;
}

.hud-threat-wrap {
  display: flex;
  flex-direction: column;
  gap: 3px;
  width: 100%;
}

.hud-threat-card--resolving {
  border-color: rgba(245, 198, 92, 0.85);
  box-shadow: 0 0 10px rgba(245, 198, 92, 0.35);
}

.hud-slot-cell__slot-tag--resolving {
  border-color: rgba(245, 198, 92, 0.72);
  color: #ffe8a8;
}

.hud-attach-strip {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 3px;
  padding: 3px 4px;
  border-radius: 5px;
  border: 1px solid rgba(196, 169, 118, 0.24);
  background: rgba(12, 16, 24, 0.86);
}

.hud-attach-chip {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 2px 5px;
  border-radius: 4px;
  border: 1px solid rgba(196, 169, 118, 0.34);
  background: rgba(22, 28, 40, 0.9);
  color: #ece2cc;
  font-size: 0.6rem;
  font-weight: 600;
  line-height: 1.25;
  max-width: 100%;
  cursor: default;
}

.hud-attach-chip span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.hud-attach-chip--clickable {
  cursor: pointer;
  border-color: rgba(243, 217, 153, 0.78);
  color: #fff2cc;
}

.hud-attach-chip--clickable:hover {
  background: rgba(58, 48, 22, 0.9);
}

.hud-attach-chip--key {
  border-color: rgba(236, 196, 112, 0.48);
  color: #f6df9e;
}

.hud-attach-chip__thumb {
  width: 14px;
  height: 18px;
  border-radius: 2px;
  object-fit: cover;
  flex-shrink: 0;
}

.hud-specials-section {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding-top: 6px;
  border-top: 1px solid rgba(196, 169, 118, 0.22);
}

.hud-dream-zone {
  --card-width: 52px;
  overflow-x: auto;
}

.hud-special-thumbs {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.hud-tarot-btn {
  padding: 0;
  border: 1px solid rgba(196, 169, 118, 0.42);
  border-radius: 5px;
  background: rgba(14, 18, 26, 0.9);
  overflow: hidden;
  width: 56px;
  cursor: default;
}

.hud-tarot-btn--actionable {
  cursor: pointer;
  border-color: #f3d999;
  box-shadow: 0 0 8px rgba(243, 217, 153, 0.4);
}

.hud-tarot-btn--reversed .hud-tarot-btn__img {
  transform: rotate(180deg);
}

.hud-tarot-btn__img {
  width: 100%;
  display: block;
}

.hud-debug-slot-toggle {
  padding: 1px 6px;
  border-radius: 4px;
  border: 1px solid rgba(196, 169, 118, 0.42);
  background: rgba(24, 30, 42, 0.85);
  color: #f3d999;
  font-size: 0.6rem;
  font-weight: 700;
  cursor: pointer;
}

.hud-debug-slot-menu {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 4px;
}

.hud-debug-slot-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 6px;
  border-radius: 4px;
  border: 1px solid rgba(196, 169, 118, 0.34);
  background: rgba(18, 24, 34, 0.92);
  color: #ece2cc;
  font-size: 0.64rem;
  cursor: pointer;
}

.hud-debug-slot-btn:hover {
  border-color: #f3d999;
}
</style>
