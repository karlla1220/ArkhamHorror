<script lang="ts" setup>
import { takenUpgradeLines, upgradeChoiceText } from '@/arkham/upgrades'
import { translateTrait } from '@/arkham/cardDetails'
import { encounterBack } from '@/arkham/cardArt'
import { computed, inject, onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { storeToRefs } from 'pinia'
import { EyeSlashIcon, PaperClipIcon } from '@heroicons/vue/20/solid'
import CardRow from '@/arkham/ux/components/CardRow.vue'
import CardsUnderIndicator from '@/arkham/ux/components/CardsUnderIndicator.vue'
import CardDebugWindow from '@/arkham/components/debug/CardDebugWindow.vue'
import EntityDebugWindow from '@/arkham/ux/components/debug/EntityDebugWindow.vue'
import Modifiers from '@/arkham/ux/components/Modifiers.vue'
import DreamZone from '@/arkham/ux/components/DreamZone.vue'
import HudStatusRow from '@/arkham/ux/components/HudStatusRow.vue'
import HudCardTile, { type HudAttachments, type HudMeter, type HudPile, type HudTile } from '@/arkham/ux/components/HudCardTile.vue'
import CardSheet from '@/arkham/ux/components/CardSheet.vue'
import MutedCardsChip from '@/arkham/ux/components/MutedCardsChip.vue'
import { isMuted } from '@/arkham/muteCard'
import { choicesForEntity as choicesOnCard } from '@/arkham/interpreter/interpretGameChoices'
import { hiddenPerils } from '@/arkham/interpreter/peril'
import ModifierPip from '@/arkham/ux/components/ModifierPip.vue'
import HudActionPips from '@/arkham/ux/components/HudActionPips.vue'
import PendingDamageTokens from '@/arkham/components/PendingDamageTokens.vue'
import SealedChaosTokens from '@/arkham/ux/components/SealedChaosTokens.vue'
import { cardArt, cardImage, investigatorPortrait } from '@/arkham/cardImages'
import { useActionHub } from '@/arkham/composables/useActionHub'
import { useBoardHighlight } from '@/arkham/composables/useBoardHighlight'
import { useDebug } from '@/arkham/debug'
import { assetTarget, cardDropHandlers, enemyTarget, investigatorTarget, treacheryTarget } from '@/arkham/debugCardDrop'
import { imgsrc, replaceArkhamDbText } from '@/arkham/helpers'
import { getGameLocalStorageItem, setGameLocalStorageItem } from '@/arkham/localStorage'
import { actionCategoryLabel, lookupCardName } from '@/arkham/interpreter/choiceDisplay'
import { localizedInvestigatorName } from '@/arkham/investigatorName'
import {
  assetStatReadings,
  enemyStatReadings,
  investigatorSkillReadings,
  presentableModifiers,
  toWireModifiers,
  wireModifierRows,
} from '@/arkham/modifierDisplay'
import { usePendingDraws } from '@/arkham/pendingDraws'
import { isCthulhuBoardEnemy } from '@/arkham/components/TheDrownedCity/cthulhuBoard'
import type { Asset } from '@/arkham/types/Asset'
import { scarletKeyFace } from '@/arkham/types/ScarletKey'
import type { Treachery } from '@/arkham/types/Treachery'
import { asCardCode, cardId, cardImage as cardModelImage, toCardContents, type Card, type CardContents } from '@/arkham/types/Card'
import type { ChaosToken } from '@/arkham/types/ChaosToken'
import type { Enemy } from '@/arkham/types/Enemy'
import * as ArkhamGame from '@/arkham/types/Game'
import type { Game } from '@/arkham/types/Game'
import { emptySlots, type Investigator, type Slot } from '@/arkham/types/Investigator'
import type { ArkhamKey } from '@/arkham/types/Key'
import type { Message } from '@/arkham/types/Message'
import { tarotCardImage, type TarotCard } from '@/arkham/types/TarotCard'
import { TokenType, type Token, type Tokens } from '@/arkham/types/Token'
import useEmitter from '@/composable/useEmitter'
import { useMenu } from '@/composable/menu'
import { useCardStore } from '@/stores/cards'
import { useDbCardStore } from '@/stores/dbCards'
import { useSettings } from '@/stores/settings'
import { assetMeters, meter, meterText, type Meter } from '@/arkham/cardState'
import { enemyHealthReading } from '@/arkham/enemyHealth'
import { assetWillBeDefeated } from '@/arkham/assetDefeat'
import { isUnvaluedCalculation } from '@/arkham/types/Calculation'
import type { Modifier } from '@/arkham/types/Modifier'
import { isResourceProhibited, resourceProhibition } from '@/arkham/resourceProhibitions'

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
const debug = useDebug()
const { addEntry, removeEntry } = useMenu()
const settingsStore = useSettings()
const { showBonded } = storeToRefs(settingsStore)
const { toggleShowBonded } = settingsStore
const emitter = useEmitter()

const { hub, choicesForEntity, choicesForCategory, openEnemyPicker, openEntityPicker, confirmAction } = useActionHub(() => props.game, () => props.playerId)
const highlight = useBoardHighlight()
// A hit (damage/horror) plays its FX on the map card; the portrait still shows the threat ring.
const portraitThreat = (id: string) => highlight.isPlayingThreat(id) || highlight.hitOf(id) !== null

const solo = inject<Ref<boolean>>('solo', ref(false))
const showOtherPlayersHands = inject<Ref<boolean>>('showOtherPlayersHands', ref(false))
const selectedSeatPlayerId = inject<Ref<string> | null>('selectedSeatPlayerId', null)
const pendingDraws = usePendingDraws(() => props.game, () => props.playerId)
const realityAcid = ref<'89005' | '89005b'>('89005')
const showDebugSlotMenu = ref(false)
type DebugSlotType = 'HandSlot' | 'ArcaneSlot' | 'AllySlot' | 'BodySlot' | 'AccessorySlot' | 'TarotSlot' | 'HeadSlot'
const debugSlotTypes: Array<{ type: DebugSlotType; label: string; icon: string }> = [
  { type: 'HandSlot', label: 'Hand', icon: 'web/slots/hand.webp' },
  { type: 'ArcaneSlot', label: 'Arcane', icon: 'web/slots/arcane.webp' },
  { type: 'AllySlot', label: 'Ally', icon: 'web/slots/ally.webp' },
  { type: 'BodySlot', label: 'Body', icon: 'web/slots/body.webp' },
  { type: 'AccessorySlot', label: 'Accessory', icon: 'web/slots/accessory.webp' },
  { type: 'TarotSlot', label: 'Tarot', icon: 'web/slots/tarot.webp' },
  { type: 'HeadSlot', label: 'Head', icon: 'web/slots/head.webp' },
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

// Translated subtitle and class, e.g. "부랑아 · 방랑자".
const investigatorSubline = computed(() => {
  const rec = investigator.value ? dbCards.getDbCard(investigator.value.cardCode.replace(/^c/, '')) : null
  return [rec?.subname, rec?.faction_name].filter(Boolean).join(' · ')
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
  return (inv.tokens?.[TokenType.Damage] ?? 0) + (inv.assignedHealthDamage ?? 0) - (inv.assignedHealthHeal ?? 0)
})
const horrorTotal = computed(() => {
  const inv = investigator.value
  if (!inv) return 0
  return (inv.tokens?.[TokenType.Horror] ?? 0) + (inv.assignedSanityDamage ?? 0) - (inv.assignedSanityHeal ?? 0)
})
const resourcesCount = computed(() => investigator.value?.tokens?.[TokenType.Resource] ?? 0)
const cluesCount = computed(() => investigator.value?.tokens?.[TokenType.Clue] ?? 0)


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
// Named, with its cause, in the status row (HudStatusRow); the foot only marks the pool.
const resourcesProhibited = computed(
  () => Boolean(investigator.value && isResourceProhibited(resourceProhibition(investigator.value))),
)

const isAttackTarget = computed(() =>
  Boolean(
    investigator.value &&
      (props.game.enemyAttackTargets ?? []).some(
        (e) => e.target?.contents === investigator.value?.id,
      ),
  ),
)

function findComponentChoice(tokenType: string): number {
  const inv = investigator.value
  if (!inv) return -1
  const found = hub.value.allChoices.find(
    (c) => c.targetRef?.kind === 'investigator' && c.targetRef.id === inv.id && c.tokenType === tokenType && !c.auxiliary,
  )
  return found?.index ?? -1
}

const damageChoiceIndex = computed(() => findComponentChoice('DamageToken'))
const horrorChoiceIndex = computed(() => findComponentChoice('HorrorToken'))
const resourceChoiceIndex = computed(() => findComponentChoice('ResourceToken'))
const clueChoiceIndex = computed(() => findComponentChoice('ClueToken'))

/* What is asked of the investigator card itself: an action or reaction on it, the investigator
 * as a target. The engine also names them in their tokens, their deck and their turn (take a
 * resource, draw, a token to pick, end the turn), but those have their own buttons (the foot, the
 * piles, end turn), so they don't ring the card and a press on it doesn't stand for them. */
/* Phone sheet only (CSS): the end turn in the piles row, at its right, scrolling with the sheet.
 * ActionCommandDock draws it everywhere else and hides its own while the sheet is open. */
const endTurnChoice = computed(() => (isControllingViewed.value ? choicesForCategory('endTurn')[0] ?? null : null))
function endTurn() {
  if (!endTurnChoice.value) return
  highlight.clearHover()
  emit('choose', endTurnChoice.value.index)
}

const FOOT_TOKENS = ['DamageToken', 'HorrorToken', 'ResourceToken', 'ClueToken']
const identityHasChoices = computed(() => {
  const inv = investigator.value
  if (!inv) return false
  return choicesForEntity(inv.id).some(
    (c) => !(c.tokenType && FOOT_TOKENS.includes(c.tokenType) && !c.auxiliary) && c.actionCategory !== 'draw' && c.actionCategory !== 'endTurn',
  )
})

// Equipment & Asset unified 2-column grid + compact empty slot chips
const SLOT_META: Record<string, { key: string; icon: string }> = {
  HandSlot: { key: 'slot.hand', icon: 'web/slots/hand.webp' },
  ArcaneSlot: { key: 'slot.arcane', icon: 'web/slots/arcane.webp' },
  AccessorySlot: { key: 'slot.accessory', icon: 'web/slots/accessory.webp' },
  BodySlot: { key: 'slot.body', icon: 'web/slots/body.webp' },
  AllySlot: { key: 'slot.ally', icon: 'web/slots/ally.webp' },
  TarotSlot: { key: 'slot.tarot', icon: 'web/slots/tarot.webp' },
  HeadSlot: { key: 'slot.head', icon: 'web/slots/head.webp' },
}

function slotLabel(slotTag: string): string {
  const meta = SLOT_META[slotTag]
  return meta ? t(meta.key) : slotTag.replace(/Slot$/, '')
}

function slotIcon(slotTag: string): string {
  return imgsrc(SLOT_META[slotTag]?.icon ?? 'web/slots/hand.webp')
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
        icon: imgsrc('web/slots/double-hand.webp'),
        isDoubleIcon: true,
      }
    }
    if (slotTags.length === 2 && tag === 'ArcaneSlot') {
      return {
        label: t('hud.investigatorHud.doubleArcane'),
        icon: imgsrc('web/slots/double-arcane.webp'),
        isDoubleIcon: true,
      }
    }
    if (slotTags.length >= 2) {
      const isDoubleIcon = tag === 'HandSlot' || tag === 'ArcaneSlot'
      const icon =
        tag === 'HandSlot'
          ? imgsrc('web/slots/double-hand.webp')
          : tag === 'ArcaneSlot'
            ? imgsrc('web/slots/double-arcane.webp')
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

const nameOf = (code: string, fallback: string = code) => lookupCardName(dbCards, code, fallback)
const hasChoices = (id: string) => choicesForEntity(id).length > 0

// Inert-card tucking: once setup is over, cards whose text has nothing left to do go
// into a Hidden stack instead of taking a tile (the hideInertCards setting). A card is
// also hidden or taken out by hand, remembered for this game in this browser; that
// works with the setting off too.
const INERT_CARD_TAGS = ['no-gameplay-effect', 'setup-only']
const tuckInertCards = computed(() => settingsStore.hideInertCards && !props.game.inSetup)
const codesTagged = (tags: string[]) =>
  new Set(cardStore.cards.filter((c) => c.tags?.some((tag) => tags.includes(tag))).map((c) => c.cardCode))
const inertCardCodes = computed(() => codesTagged(INERT_CARD_TAGS))
const hideWhenUsedCardCodes = computed(() => codesTagged(['hide-when-used']))

function storedIds(key: string): string[] {
  try {
    const parsed = JSON.parse(getGameLocalStorageItem(props.game.id, `${key}:${investigator.value?.id}`) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : []
  } catch {
    return []
  }
}

const tuckOverrides = ref<{ hidden: string[]; shown: string[] }>({ hidden: [], shown: [] })
watch(
  () => investigator.value?.id,
  () => {
    tuckOverrides.value = { hidden: storedIds('hiddenCards'), shown: storedIds('shownCards') }
  },
  { immediate: true },
)
// A tucked card the engine is asking about has to come back, or the question has no answer.
const choiceBlob = computed(() => JSON.stringify(choices.value))

type Tuckable = { id: string; cardCode: string }

function autoTucked(entity: Tuckable): boolean {
  if (!tuckInertCards.value) return false
  if (inertCardCodes.value.has(entity.cardCode)) return true
  return (
    hideWhenUsedCardCodes.value.has(entity.cardCode) &&
    (investigator.value?.usedAbilityCardCodes ?? []).includes(entity.cardCode)
  )
}

function isTucked(entity: Tuckable): boolean {
  if (choiceBlob.value.includes(entity.id)) return false
  if (tuckOverrides.value.shown.includes(entity.id)) return false
  if (tuckOverrides.value.hidden.includes(entity.id)) return true
  return autoTucked(entity)
}

function setTucked(entity: Tuckable, tucked: boolean) {
  const inv = investigator.value
  if (!inv) return
  const hidden = tuckOverrides.value.hidden.filter((id) => id !== entity.id)
  const shown = tuckOverrides.value.shown.filter((id) => id !== entity.id)
  if (tucked) hidden.push(entity.id)
  else if (autoTucked(entity)) shown.push(entity.id) // or the setting tucks it straight back
  tuckOverrides.value = { hidden, shown }
  setGameLocalStorageItem(props.game.id, `hiddenCards:${inv.id}`, JSON.stringify(hidden))
  setGameLocalStorageItem(props.game.id, `shownCards:${inv.id}`, JSON.stringify(shown))
}

function attachmentsOf(
  ids: { treacheries?: string[]; events?: string[]; enemies?: string[]; assets?: string[]; skills?: string[]; scarletKeys?: string[]; stories?: string[] },
  sealedTokens: ChaosToken[] = [],
  keys: ArkhamKey[] = [],
  piles: HudPile[] = [],
): HudAttachments | undefined {
  type Attached = { id: string; cardId: string; cardCode: string; tokens?: Tokens; exhausted?: boolean }
  const tables: Array<[string[] | undefined, Record<string, Attached> | undefined, HudTile['kind']?]> = [
    [ids.treacheries, props.game.treacheries, 'treachery'],
    [ids.events, props.game.events],
    [ids.enemies, props.game.enemies, 'enemy'],
    [ids.assets, props.game.assets],
    [ids.skills, props.game.skills],
  ]
  const cards = [
    ...tables.flatMap(([xs, table, kind]) =>
      (xs ?? []).flatMap((id) => {
        const card = table?.[id]
        if (!card) return []
        return [tile(card, '', { kind, tokens: card.tokens, tokenOverrides: usesOverride(card.cardCode), exhausted: card.exhausted })]
      }),
    ),
    ...(ids.scarletKeys ?? []).map((id) => {
      const code = scarletKeyCode(id)
      return tile({ id, cardCode: code }, '', { name: nameOf(code, t('hud.investigatorHud.scarletKeyTag')), tokens: props.game.scarletKeys?.[id]?.tokens })
    }),
    ...(ids.stories ?? []).flatMap((id) => {
      const story = props.game.stories?.[id]
      return story ? [tile({ id, cardCode: story.flipped ? story.flippedArt : story.art }, '', { tokens: story.tokens })] : []
    }),
  ]
  const shownPiles = piles.filter((p) => p.cards.length > 0)
  if (!cards.length && !sealedTokens.length && !keys.length && !shownPiles.length) return undefined
  return { cards, sealedTokens, keys: keys.map(keyLabel), piles: shownPiles }
}

// Translated traits and rules text, shown on the tile so an English image still reads in the user's language.
function cardTextOf(code: string): Pick<HudTile, 'traits' | 'text'> {
  const rec = dbCards.getDbCard(code.replace(/^c/, ''))
  return { traits: rec?.traits ?? null, text: rec?.text ? replaceArkhamDbText(rec.text) : null }
}

/* A customizable asset's text carries the upgrades it has taken (upgrades.ts), so the tile reads
   as the card now plays rather than as printed. */
function upgradedTextOf(asset: Asset): string | null {
  const base = cardTextOf(asset.cardCode).text
  const code = asset.cardCode.replace(/^c/, '')
  const defs = cardStore.cards.find((d) => d.cardCode === asset.cardCode)?.customizations
  const lines = takenUpgradeLines(dbCards.getDbCard(code)?.customization_text, defs, asset.customizations, (c) =>
    upgradeChoiceText(c, translateTrait, (title) => dbCards.getDbCardByRealName(title)?.name ?? title))
  if (!lines?.length) return base ?? null
  return [base, ...lines.map((l) => replaceArkhamDbText(l))].filter(Boolean).join('<br>')
}

function tile(
  entity: { id: string; cardId?: string; cardCode: string; modifiers?: Modifier[] },
  tag: string,
  extra: Partial<HudTile> = {},
): HudTile {
  return {
    // The board card's corner pip (Asset.vue, Enemy.vue, Treachery.vue): every modifier on it.
    modifierRows: wireModifierRows(toWireModifiers(presentableModifiers(entity.modifiers), props.game)),
    key: entity.id,
    id: entity.id,
    cardId: entity.cardId,
    cardCode: entity.cardCode,
    muted: investigator.value ? isMuted(props.game, investigator.value.id, entity.cardCode) : false,
    artId: cardArt(entity.cardCode),
    image: cardImage(entity.cardCode),
    name: nameOf(entity.cardCode),
    ...cardTextOf(entity.cardCode),
    tag,
    span2: true,
    actionable: hasChoices(entity.id),
    ...extra,
  }
}

// A card with no health or sanity of its own shows none.
const tileMeters = (health: Meter | null, sanity: Meter | null = null): HudMeter[] =>
  ([['health', health], ['sanity', sanity]] as const).flatMap(([kind, m]) =>
    m && m.max !== null ? [{ kind, value: meterText(m, settingsStore.showDamageTaken) }] : [])

const printedUseType = (code: string): Token | undefined =>
  cardStore.cards.find((def) => def.cardCode === code)?.uses?.type as Token | undefined

// A spent "uses" card (e.g. ammo 0) still shows its pool at 0.
function usesOverride(code: string): HudTile['tokenOverrides'] {
  const type = printedUseType(code)
  return type ? { [type]: { force: true } } : undefined
}

function assetTile(
  asset: Asset,
  slot: { label: string; icon: string | null; isDoubleIcon: boolean },
  extra: Partial<HudTile>,
): HudTile {
  // Physical Training and Physical Training (2) side by side would otherwise read the same.
  const xp = dbCards.getDbCard(asset.cardCode.replace(/^c/, ''))?.xp
  const name = xp ? `${nameOf(asset.cardCode)} (${xp})` : nameOf(asset.cardCode)
  const { Damage: _damage, Horror: _horror, ...tokens } = asset.tokens ?? {}
  const soaks = assetMeters(asset)
  const pile = (key: string, label: string, cards: Card[] | null | undefined): HudPile => ({
    key,
    label: `${label} ${cards?.length ?? 0}`,
    cards: cards ?? [],
    title: `${name} — ${key === 'under' ? t('gameUi.cardsUnderneath') : label}`,
  })
  return tile(asset, slot.label, {
    name,
    modifierStats: assetStatReadings(asset),
    doomed: assetWillBeDefeated(asset),
    text: upgradedTextOf(asset),
    tagIcon: slot.icon,
    tagIconWide: slot.isDoubleIcon,
    title: slot.label ? `${name} (${slot.label})` : name,
    exhausted: asset.exhausted,
    customizations: asset.customizations ? JSON.stringify(asset.customizations) : undefined,
    chained: asset.chained ?? undefined,
    tokens,
    tokenOverrides: usesOverride(asset.cardCode),
    tokenTarget: assetTarget(asset.id),
    meters: tileMeters(soaks.health, soaks.sanity),
    attachments: attachmentsOf(
      asset,
      asset.sealedChaosTokens ?? [],
      asset.keys ?? [],
      [
        pile('under', t('hud.investigatorHud.under'), asset.cardsUnderneath),
        pile('market', t('hud.investigatorHud.marketDeck'), asset.marketDeck),
        pile('spirit', t('hud.investigatorHud.spiritDeck'), asset.spiritDeck),
      ],
    ),
    ...extra,
  })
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

interface EmptySlotChip {
  slotTag: string
  label: string
  icon: string
  count: number
}

type HudSlotSection =
  | { kind: 'cards'; key: 'slotted' | 'slotless'; cards: HudTile[] }
  | { kind: 'empty-chips'; key: 'empty-chips'; chips: EmptySlotChip[] }

const equipmentLayout = computed<{
  slottedCards: HudTile[]
  emptyChips: EmptySlotChip[]
  sections: HudSlotSection[]
}>(() => {
  const inv = investigator.value
  if (!inv) return { slottedCards: [], emptyChips: [], sections: [] }

  const slots: Slot[] = Array.isArray(inv.slots) ? inv.slots : []
  const occupiedMap = new Map<string, { asset: Asset; slotTags: string[] }>()
  const emptyCounts = new Map<string, number>()

  for (const slot of emptySlots(inv)) {
    emptyCounts.set(slot.tag, (emptyCounts.get(slot.tag) ?? 0) + 1)
  }
  for (const slot of slots) {
    for (const aid of slot.assets ?? []) {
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

  const slottedCards: HudTile[] = []
  const includedIds = new Set<string>()

  for (const [aid, entry] of occupiedMap.entries()) {
    includedIds.add(aid)
    if (isTucked(entry.asset)) continue
    slottedCards.push(
      assetTile(entry.asset, describeSlotOccupancy(entry.slotTags), {
        key: `slot-${aid}`,
        span2: entry.slotTags.length >= 2,
      }),
    )
  }

  for (const pAsset of pendingAssets.value) {
    if (includedIds.has(pAsset.id)) continue
    includedIds.add(pAsset.id)
    const pSlots = pAsset.slots?.length ? pAsset.slots : ['HandSlot']
    const occ = describeSlotOccupancy(pSlots)
    slottedCards.push(
      assetTile(pAsset, { ...occ, label: t('hud.investigatorHud.pendingSlot') }, {
        key: `pending-${pAsset.id}`,
        span2: pSlots.length >= 2,
        pending: true,
      }),
    )
  }

  const slotlessCards: HudTile[] = []
  for (const aid of inv.assets ?? []) {
    if (includedIds.has(aid)) continue
    const asset = props.game.assets?.[aid]
    if (!asset) continue
    includedIds.add(aid)
    if (isTucked(asset)) continue
    slotlessCards.push(
      assetTile(asset, { label: '', icon: null, isDoubleIcon: false }, {
        key: `slotless-${aid}`,
        span2: false,
        slotless: true,
      }),
    )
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

  return { slottedCards, emptyChips, sections }
})

const assetGridSections = computed(() => equipmentLayout.value.sections)
const hasSlottedOrEmptySection = computed(
  () => equipmentLayout.value.slottedCards.length > 0 || equipmentLayout.value.emptyChips.length > 0,
)

function eliminationLabel(inv: Investigator): string | null {
  if (inv.resigned) return t('hud.investigatorHud.resigned')
  if (inv.defeated) return t('hud.investigatorHud.defeated')
  if (inv.eliminated) return t('hud.investigatorHud.eliminated')
  return null
}

const engagedEnemies = computed(() => {
  const inv = investigator.value
  if (!inv) return []
  return Object.values(props.game.enemies ?? {}).filter(
    (e) =>
      (e.engagedInvestigators ?? []).includes(inv.id) &&
      // A massive enemy is engaged but stays at its location, not in this threat area.
      e.placement?.tag !== 'AtLocation' &&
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

// What can go into the Hidden stack: this seat's assets and threat-area cards, by entity id.
const tuckables = computed(() => {
  const inv = investigator.value
  if (!inv) return new Map<string, Asset | Treachery>()
  return new Map<string, Asset | Treachery>(
    [
      ...(inv.assets ?? []).map((aid) => props.game.assets?.[aid]).filter((a): a is Asset => Boolean(a)),
      ...threatTreacheries.value,
    ].map((e) => [e.id, e]),
  )
})
// Hidden by hand from its tile (or its card view on touch); the controller only.
const tuckableTile = (tile: HudTile | null) =>
  isControllingViewed.value && tile?.id ? (tuckables.value.get(tile.id) ?? null) : null

// Cards in play that the Hidden stack holds instead of a tile, and whose they are.
const tuckedEntries = computed(() =>
  [...tuckables.value.values()]
    .filter(isTucked)
    .map((e) => ({ entity: e, card: props.game.cards?.[e.cardId] }))
    .filter((x): x is { entity: Asset | Treachery; card: Card } => Boolean(x.card)),
)
const inertCards = computed(() => tuckedEntries.value.map((x) => x.card))
function untuckCard(card: Card | CardContents) {
  const entry = tuckedEntries.value.find((x) => x.card === card)
  if (entry) setTucked(entry.entity, false)
}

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
  const perils = hiddenPerils(props.game, props.playerId, solo.value)
  return Object.values(props.game.treacheries ?? {}).filter(
    (tr) =>
      tr.placement?.tag === 'Limbo' &&
      tr.drawnBy === inv.id &&
      !perils.includes(tr),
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
  if (!debug.active) return encounterBack()
  const card = props.game.cards?.[cId]
  return card ? imgsrc(cardModelImage({ ...toCardContents(card), facedown: false })) : encounterBack()
}

function enemyTile(enemy: Enemy): HudTile {
  const health = enemyHealthReading(enemy)
  const { Damage: _damage, ...tokens } = enemy.tokens ?? {}
  const exhausted = enemy.exhausted ? ` · ${t('hud.investigatorHud.exhaustedShort')}` : ''
  // No cardId: CharacterThreatCluster on the map is this enemy's card-flight target.
  return tile({ id: enemy.id, cardCode: enemy.cardCode, modifiers: enemy.modifiers }, `${t('hud.investigatorHud.engagedTag')}${exhausted}`, {
    kind: 'enemy',
    modifierStats: enemyStatReadings(enemy, {
      fight: isUnvaluedCalculation(enemy.fight),
      health: isUnvaluedCalculation(enemy.health),
      evade: isUnvaluedCalculation(enemy.evade),
    }),
    exhausted: enemy.exhausted,
    stats: ([['combat-icon', 'Fight', enemy.modifiedFight], ['agility-icon', 'Evade', enemy.modifiedEvade]] as const)
      .flatMap(([icon, key, value]) => (value === null || value === undefined ? [] : [{ icon, label: t(key), value }])),
    tokens,
    tokenTarget: enemyTarget(enemy.id),
    meters: tileMeters(meter(health.max, enemy.printedHealth, health.dealt)),
    attack:
      (enemy.healthDamage ?? 0) > 0 || (enemy.sanityDamage ?? 0) > 0
        ? { damage: enemy.healthDamage ?? 0, horror: enemy.sanityDamage ?? 0 }
        : null,
    attachments: attachmentsOf(
      { treacheries: enemy.treacheries, events: enemy.events, assets: enemy.assets, skills: enemy.skills, scarletKeys: enemy.scarletKeys, stories: enemy.stories },
      enemy.sealedChaosTokens ?? [], enemy.keys ?? []),
  })
}

const threatTiles = computed<HudTile[]>(() => {
  const resolving = t('hud.investigatorHud.resolvingTag')
  return [
    ...drawnCards.value.map((c) =>
      tile({ id: cardId(c), cardId: cardId(c), cardCode: asCardCode(c) }, resolving, {
        image: imgsrc(cardModelImage(c)),
        resolving: true,
      }),
    ),
    ...spawningEnemies.value.map((e) =>
      tile(e, t('hud.investigatorHud.spawningTag'), { kind: 'enemy', resolving: true }),
    ),
    ...revelationAssets.value.map((a) => tile(a, resolving, { resolving: true })),
    ...currentTreacheries.value.map((tr) => tile(tr, resolving, { kind: 'treachery', resolving: true })),
    ...engagedEnemies.value.map(enemyTile),
    ...threatTreacheries.value
      .filter((tr) => !isTucked(tr))
      .map((tr) =>
        tile(tr, t('hud.investigatorHud.threatTreachery'), {
          kind: 'treachery',
          exhausted: tr.exhausted,
          tokens: tr.tokens,
          tokenTarget: treacheryTarget(tr.id),
          attachments: attachmentsOf({ treacheries: tr.treacheries }, tr.sealedChaosTokens ?? []),
        }),
      ),
    ...storiesInThreatArea.value.map((s) =>
      tile({ id: s.id, cardId: s.cardId, cardCode: s.art }, t('hud.investigatorHud.storyTag')),
    ),
    ...facedownThreatCards.value.map((fd) => ({
      key: `fd-${fd.id}`,
      image: facedownThreatImage(fd.cardId),
      tag: t('hud.investigatorHud.facedownThreat'),
      kind: 'treachery' as const,
      span2: true,
    })),
  ]
})

// Investigator special in-play items (events, skills, tarot, scarlet keys, DreamZone, Reality Acid)
const specialTiles = computed<HudTile[]>(() => {
  const inv = investigator.value
  if (!inv) return []
  const lookup = <T,>(ids: string[] | undefined, table: Record<string, T> | undefined) =>
    (ids ?? []).map((id) => table?.[id]).filter((x): x is T => Boolean(x))
  return [
    ...lookup(inv.events, props.game.events).map((ev) => tile(ev, t('hud.investigatorHud.eventTag'))),
    ...lookup(inv.skills, props.game.skills).map((sk) => tile(sk, t('hud.investigatorHud.skillTag'))),
    ...lookup(inv.scarletKeys, props.game.scarletKeys).map((sk) => {
      const code = scarletKeyCode(sk.id)
      return tile({ id: sk.id, cardId: sk.cardId, cardCode: code }, t('hud.investigatorHud.scarletKeyTag'), {
        name: nameOf(code, t('hud.investigatorHud.scarletKeyTag')),
      })
    }),
  ]
})

const investigatorTarotCards = computed<TarotCard[]>(() => {
  const inv = investigator.value
  if (!inv) return []
  return (props.game.scenario?.tarotCards ?? []).filter(
    (tc) => tc.scope.tag === 'InvestigatorTarot' && tc.scope.contents === inv.id,
  )
})

const hasDreamZone = computed(() => {
  const inv = investigator.value
  if (!inv) return false
  // DreamZone draws nothing without a card, and every investigator has a limit: a limit alone left an empty heading.
  return (inv.dreamingCards?.length ?? 0) > 0
})

const hasSpecialInPlaySection = computed(() => {
  const inv = investigator.value
  if (!inv) return false
  return (
    specialTiles.value.length > 0 ||
    investigatorTarotCards.value.length > 0 ||
    hasDreamZone.value ||
    inv.id === 'c89001'
  )
})

function tarotCardAbility(card: TarotCard): number {
  const inv = investigator.value
  if (!inv || props.playerId !== inv.playerId) return -1
  const found = hub.value.allChoices.find(
    (c) => c.ability && c.sourceRef?.kind === 'tarot' && c.sourceRef.id === card.arcana,
  )
  return found?.index ?? -1
}

function activate(entityId: string) {
  const list = choicesForEntity(entityId)
  if (list.length === 0) return
  highlight.clearHover()
  if (engagedEnemies.value.some((e) => e.id === entityId)) openEnemyPicker(entityId)
  else if (list.length === 1) {
    if (!confirmAction(list[0].index)) emit('choose', list[0].index)
  }
  else openEntityPicker(entityId)
}

/* The investigator card acts when something is asked of it (an action, a reaction, a target);
 * otherwise a press opens the phone's sheet, as the portrait does (the sheet is a phone layout:
 * wider, the HUD is always open and the flag changes nothing). */
function onIdentityPress() {
  if (!investigator.value) return
  if (identityHasChoices.value) activate(investigator.value.id)
  else phoneOpen.value = !phoneOpen.value
}

// The side it shows, as on the board.
function scarletKeyCode(skId: string): string {
  const sk = props.game.scarletKeys?.[skId]
  return sk ? scarletKeyFace(sk) : skId
}

function keyLabel(key: ArkhamKey): string {
  if ('contents' in key && typeof key.contents === 'string') return key.contents
  return key.tag.replace(/Key$/, '')
}

// CardRow viewer for Discard / Bonded / Underneath / Devoured / Asset Sub-Piles. The deck's list is
// the deck's own (Draw.vue: a press on the deck opens it, on every screen).
type PileViewerKind = 'discard' | 'bonded' | 'under' | 'devoured' | 'custom'
const viewingKind = ref<PileViewerKind | null>(null)
const customPile = ref<{ cards: Card[]; title: string } | null>(null)
const forcedShowUnder = ref(false)

const viewingCards = computed<(Card | CardContents)[]>(() => {
  const inv = investigator.value
  if (!inv || !viewingKind.value) return []
  switch (viewingKind.value) {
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
    const needsUnder = hub.value.allChoices.some(
      (c) =>
        c.kind === 'target' &&
        c.targetRef?.kind === 'card' &&
        under.some((card) => cardId(card) === c.targetRef?.id),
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
// A HUD card's debug window (its DBG button) and the investigator's raw modifier list.
const debugEntityId = ref<string | null>(null)
const showingModifiers = ref(false)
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

/* Debug: the investigator's tokens by press, as the full investigator card's ± (Resources.vue)
 * send them. The HUD had none (only keyboard shortcuts over the card and the drag-only token
 * panel, neither of which a phone has), so they stand in the sheet on every layout. */
const debugTokenRows = computed(() => {
  const inv = investigator.value
  if (!inv) return []
  const iid = inv.id
  const test = { tag: 'TestSource', contents: [] }
  const you = { tag: 'InvestigatorTarget', contents: iid }
  return [
    { key: 'Resource', lose: { tag: 'LoseResources', contents: [iid, { tag: 'GameSource' }, 1] }, gain: { tag: 'TakeResources', contents: [iid, 1, { tag: 'GameSource' }, false] } },
    { key: 'Clue', lose: { tag: 'GainClues', contents: [iid, { tag: 'GameSource' }, -1] }, gain: { tag: 'GainClues', contents: [iid, { tag: 'GameSource' }, 1] } },
    { key: 'Damage', lose: { tag: 'HealDamage', contents: [you, test, 1] }, gain: { tag: 'InvestigatorMessage', contents: { tag: 'InvestigatorDirectDamage_', contents: [iid, test, 1, 0] } } },
    { key: 'Horror', lose: { tag: 'HorrorMessage', contents: { tag: 'HealHorror_', contents: [you, test, 1] } }, gain: { tag: 'InvestigatorMessage', contents: { tag: 'InvestigatorDirectDamage_', contents: [iid, test, 0, 1] } } },
  ]
})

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
  // The entry is only ever added under our own playerId, whichever seat is viewed now.
  removeEntry(`viewBonded-${props.playerId}`)
})

// The phone row's portrait opens the sheet (CSS shows it only at --layout-compact-max).
const phoneOpen = ref(false)
// A new question for this seat closes the sheet: what an answer brings next (a target list
// on the map, the next seat's turn) would otherwise open under it. Read as text, since every
// update rebuilds the question object even when it is the same question.
watch(() => JSON.stringify(props.game.question?.[props.playerId] ?? null), () => (phoneOpen.value = false))
const phonePortrait = computed(() => (investigator.value ? investigatorPortrait(props.game, investigator.value.id, '', 47) : ''))

/* The card view of a HUD tile (a tap on touch): its face and this seat's choices on it. */
const tileView = ref<HudTile | null>(null)
// The sheet's investigator card (phone): its card view is this seat's choices on the investigator.
const identityTile = computed<HudTile | null>(() => {
  const inv = investigator.value
  return inv ? { key: 'identity', id: inv.id, cardCode: inv.cardCode, artId: cardArt(inv.art || inv.cardCode), image: fullCardImageUrl.value, tag: '' } : null
})
const tileViewChoices = computed(() =>
  tileView.value ? choicesOnCard(hub.value, tileView.value.id, tileView.value.cardId) : [],
)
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
        'hud--phone-open': phoneOpen,
      },
    ]"
    :aria-label="t('hud.investigatorHud.ariaLabel')"
  >
    <!-- Phone only (CSS): the row's portrait; a tap opens the sheet (slots, in-play
         cards, piles, the decks) above the row. Screen state, nothing asked. -->
    <button
      type="button"
      class="hud-phone-toggle"
      :aria-expanded="phoneOpen"
      :aria-label="phoneOpen ? t('hud.turn.collapse') : t('hud.turn.expand')"
      @click="phoneOpen = !phoneOpen"
    >
      <img v-if="phonePortrait" :src="phonePortrait" alt="" class="hud-phone-toggle__portrait" draggable="false" />
      <span class="hud-phone-toggle__chevron" aria-hidden="true">{{ phoneOpen ? '▼' : '▲' }}</span>
    </button>
    <!-- PlayerTabs teleports the seat tabs here on a phone: the row's right end. -->
    <div id="hud-row-seats" class="hud-row-seats" />
    <!-- Investigator card: art crop of the investigator card, name/actions/skills
         ribbon, and health/sanity/resources/clues along the bottom edge. -->
    <div
      class="hud-identity"
      :class="{
        'hud-identity--actionable': identityHasChoices,
        'hud-identity--eliminated': Boolean(eliminationLabel(investigator)),
        'hud-identity--highlighted': highlight.isHighlighted(investigator.id) && !portraitThreat(investigator.id),
        'hud-identity--playing-threat': portraitThreat(investigator.id),
        'playback-anchor': highlight.isPlayingPrimary(investigator.id),
      }"
      :data-id="investigator.id"
      :data-image="fullCardImageUrl"
      :data-modifiers="wireModifiers"
      :data-stats="wireStats"
      v-bind="cardDrop"
      @click="onIdentityPress"
    >
      <div class="hud-art">
        <img
          :src="fullCardImageUrl"
          alt=""
          class="hud-art__img"
          :class="{
            'hud-portrait--blanked': isBlanked,
            'hud-portrait--ethereal': isEthereal,
            'hud-portrait--captured': isCaptured,
            'hud-portrait--eliminated': Boolean(eliminationLabel(investigator)),
          }"
          draggable="false"
        />
        <div class="hud-art__badges">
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
          <span
            v-if="isTakingImmediateAction"
            class="hud-badge hud-badge--warn"
            v-tooltip="t('investigator.freeAbilitiesUnavailable')"
          >
            {{ t('hud.investigatorHud.noFast') }}
          </span>
          <button v-if="debug.active" type="button" class="hud-debug-btn" @click.stop="debugging = true">DBG</button>
        </div>
        <ModifierPip v-if="modifierDisplayRows.length > 0" :rows="modifierDisplayRows" class="hud-modifier-pip" />
        <!-- Actions sit top-right; more than four shrink so five or six still fit. -->
        <HudActionPips
          :game="game"
          :playerId="playerId"
          :investigator="investigator"
          :blocked="blockedActions"
          @choose="(idx) => emit('choose', idx)"
        >
          <span v-if="debug.active" class="hud-debug-actions">
            <button type="button" @click.stop="debugLoseActions">−</button>
            <button type="button" @click.stop="debugGainActions">+</button>
          </span>
        </HudActionPips>

        <div class="hud-ribbon">
          <div class="hud-ribbon__name">
            <b>{{ investigatorName }}</b>
            <small v-if="investigatorSubline">{{ investigatorSubline }}</small>
          </div>
          <div class="hud-skills">
            <span
              v-for="st in statItems"
              :key="st.key"
              class="hud-skill"
              :class="{ 'hud-skill--raised': st.drift > 0, 'hud-skill--lowered': st.drift < 0 }"
              :title="st.drift !== 0 ? `${st.label}: ${st.value - st.drift} → ${st.value}` : `${st.label}: ${st.value}`"
            >
              <!-- Arkham icon font, as Investigator.vue's stats. -->
              <i :class="['hud-skill__icon', `hud-skill__icon--${st.key}`, st.icon]" :aria-label="st.label" role="img" />
              <b class="hud-num">{{ st.value }}</b>
            </span>
          </div>
        </div>
      </div>

      <div class="hud-foot" :class="{ 'hud-foot--taken': settingsStore.showDamageTaken }">
        <button
          type="button"
          class="hud-foot__item hud-foot__item--health"
          :class="{ 'hud-foot__item--clickable': damageChoiceIndex !== -1 }"
          :disabled="damageChoiceIndex === -1"
          :title="`${t('token.Damage')}: ${damageTotal} / ${investigator.health}`"
          @click.stop="damageChoiceIndex !== -1 && emit('choose', damageChoiceIndex)"
        >
          <img :src="imgsrc('tokens/damage-token.png')" alt="" />
          <b class="hud-num">{{ settingsStore.showDamageTaken ? damageTotal : Math.max(0, investigator.health - damageTotal) }}</b><small>/{{ investigator.health }}</small>
        </button>
        <button
          type="button"
          class="hud-foot__item hud-foot__item--sanity"
          :class="{ 'hud-foot__item--clickable': horrorChoiceIndex !== -1 }"
          :disabled="horrorChoiceIndex === -1"
          :title="`${t('token.Horror')}: ${horrorTotal} / ${investigator.sanity}`"
          @click.stop="horrorChoiceIndex !== -1 && emit('choose', horrorChoiceIndex)"
        >
          <img :src="imgsrc('tokens/horror-token.png')" alt="" />
          <b class="hud-num">{{ settingsStore.showDamageTaken ? horrorTotal : Math.max(0, investigator.sanity - horrorTotal) }}</b><small>/{{ investigator.sanity }}</small>
        </button>
        <button
          type="button"
          class="hud-foot__item hud-foot__item--resource"
          :class="{ 'hud-foot__item--clickable': resourceChoiceIndex !== -1 }"
          :disabled="resourceChoiceIndex === -1"
          :title="t('hud.investigatorHud.resShort')"
          @click.stop="resourceChoiceIndex !== -1 && emit('choose', resourceChoiceIndex)"
        >
          <img :src="imgsrc('tokens/resource.png')" alt="" />
          <b class="hud-num">{{ resourcesCount }}</b>
          <span v-if="resourcesProhibited" class="hud-clue-ban">⊘</span>
        </button>
        <button
          type="button"
          class="hud-foot__item hud-foot__item--clue"
          :class="{ 'hud-foot__item--clickable': clueChoiceIndex !== -1 }"
          :disabled="clueChoiceIndex === -1"
          :title="t('hud.investigatorHud.clueShort')"
          @click.stop="clueChoiceIndex !== -1 && emit('choose', clueChoiceIndex)"
        >
          <img :src="imgsrc('tokens/clue.png')" alt="" />
          <b class="hud-num">{{ cluesCount }}</b>
          <span v-if="cannotDiscoverClues || cannotSpendClues" class="hud-clue-ban" title="Clue restriction">⊘</span>
        </button>
      </div>
    </div>

    <!-- The sheet: everything under the investigator card. Wider it is laid out as if
         unwrapped (display: contents); on a phone it opens above the row. -->
    <div class="hud-sheet">
    <!-- Phone only (CSS): the investigator card itself with its skills and actions, which
         the row has no room for; a tap on the card opens its card view. Wider, the card
         above is all of this. -->
    <div class="hud-sheet-card">
      <button type="button" class="hud-sheet-card__art" :aria-label="investigatorName" @click="tileView = identityTile">
        <img :src="fullCardImageUrl" alt="" draggable="false" />
      </button>
      <div class="hud-sheet-card__info">
        <b class="hud-sheet-card__name">{{ investigatorName }}</b>
        <small v-if="investigatorSubline">{{ investigatorSubline }}</small>
        <div class="hud-sheet-card__skills">
          <span
            v-for="st in statItems"
            :key="st.key"
            class="hud-skill"
            :class="{ 'hud-skill--raised': st.drift > 0, 'hud-skill--lowered': st.drift < 0 }"
          >
            <i :class="['hud-skill__icon', `hud-skill__icon--${st.key}`, st.icon]" :aria-label="st.label" role="img" />
            <b class="hud-num">{{ st.value }}</b>
          </span>
        </div>
        <!-- The actions as the desktop's row draws them (the same glyphs, extra and spent ones too). -->
        <HudActionPips
          class="hud-sheet-card__acts"
          :game="game"
          :playerId="playerId"
          :investigator="investigator"
          :blocked="blockedActions"
          @choose="(idx) => emit('choose', idx)"
        />
        <!-- Debug: the card's own ± (.hud-acts) is hidden on a phone; the sheet carries them. -->
        <span v-if="debug.active" class="hud-debug-actions">
          <button type="button" @click.stop="debugLoseActions">−</button>
          <button type="button" @click.stop="debugGainActions">+</button>
        </span>
        <ModifierPip v-if="modifierDisplayRows.length > 0" :rows="modifierDisplayRows" class="hud-sheet-card__pip" />
      </div>
    </div>
    <!-- Keys, seals, other tokens, injuries, bans: under the foot wider, under the card in the
         phone's sheet. -->
    <HudStatusRow :game="game" :playerId="playerId" :investigator="investigator" @choose="(idx) => emit('choose', idx)" />
    <div v-if="debug.active" class="hud-debug-tokens">
      <!-- The DBG badge on the card art is hidden on a phone: the same window opens from here. -->
      <button type="button" class="hud-debug-btn hud-debug-tokens__dbg hud-debug-tokens__dbg--phone" @click.stop="debugging = true">DBG</button>
      <button
        v-if="(investigator.modifiers ?? []).length > 0"
        type="button"
        class="hud-debug-btn hud-debug-tokens__dbg"
        @click.stop="showingModifiers = true"
      >{{ t('investigatorRow.showModifiers') }}</button>
      <span v-for="row in debugTokenRows" :key="row.key" class="hud-debug-tokens__row">
        <span>{{ t(`token.${row.key}`) }}</span>
        <button type="button" @click.stop="debug.send(game.id, row.lose)">−</button>
        <button type="button" @click.stop="debug.send(game.id, row.gain)">+</button>
      </span>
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

        <div v-if="section.kind === 'cards'" class="hud-slots-grid">
          <HudCardTile
            v-for="tile in section.cards"
            :key="tile.key"
            :tile="tile"
            :game="game"
            :playerId="playerId"
            @activate="activate"
            @view="(tile) => (tileView = tile)"
            :hideLabel="tuckableTile(tile) ? t('hud.investigatorHud.hideCard') : undefined"
            @hide="(tile) => setTucked(tuckableTile(tile)!, true)"
            @debug="(tile) => (debugEntityId = tile.id ?? null)"
            @open-pile="(pile) => openCustomCardPile(pile.cards, pile.title)"
            @choose="(idx) => emit('choose', idx)"
          />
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

      <div v-if="specialTiles.length > 0" class="hud-threats-list">
        <HudCardTile
          v-for="tile in specialTiles"
          :key="tile.key"
          :tile="tile"
          :game="game"
          :playerId="playerId"
          @activate="activate"
          @view="(tile) => (tileView = tile)"
          :hideLabel="tuckableTile(tile) ? t('hud.investigatorHud.hideCard') : undefined"
          @hide="(tile) => setTucked(tuckableTile(tile)!, true)"
          @debug="(tile) => (debugEntityId = tile.id ?? null)"
          @open-pile="(pile) => openCustomCardPile(pile.cards, pile.title)"
          @choose="(idx) => emit('choose', idx)"
        />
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
        class="hud-pile-btn hud-pile-btn--discard"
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
      <CardsUnderIndicator
        v-if="inertCards.length > 0"
        :label="t('gameUi.hidden')"
        placement="right"
        allowInPlayAbilities
        autoShowWhenOnlyChoice
        :cards="inertCards"
        :game="game"
        :playerId="playerId"
        @choose="(idx) => emit('choose', idx)"
      >
        <template #icon><EyeSlashIcon /></template>
        <template v-if="isControllingViewed" #cardOverlay="{ card }">
          <button type="button" class="hud-untuck-btn" @click.stop.prevent="untuckCard(card)">
            {{ t('hud.investigatorHud.showCard') }}
          </button>
        </template>
      </CardsUnderIndicator>
      <MutedCardsChip v-if="investigator" :game="game" :playerId="playerId" :investigatorId="investigator.id" placement="top" />
      <button v-if="endTurnChoice" type="button" class="hud-end-turn" @click="endTurn">
        {{ actionCategoryLabel('endTurn', t) }}
      </button>
    </div>

    <div v-if="!isControllingViewed" class="hud-spectating-banner">
      {{ t('hud.investigatorHud.viewingTeammate') }}
    </div>
    <!-- Player.vue teleports the seat's deck dock (decks, encounter piles, victory, chaos
         bag) here on a phone; empty wider. -->
    <div id="hud-sheet-decks" class="hud-sheet-decks" />
    </div>

    <!-- Active Threats & Resolving Cards (1-Column Full-Bleed Art Cards matching Two-Handed Asset style) -->
    <!-- Always drawn: a phone keeps the strip as a row of the board even when empty. -->
    <!-- Phone only (CSS): the status row as a strip of its own under the row, as the threat
         strip is; it goes with no chip in it. -->
    <div class="hud-status-strip">
      <span class="hud-status-strip__head">{{ t('hud.investigatorHud.status') }}</span>
      <HudStatusRow :game="game" :playerId="playerId" :investigator="investigator" @choose="(idx) => emit('choose', idx)" />
    </div>
    <div class="hud-threats-section" :class="{ 'hud-threats-section--empty': threatTiles.length === 0 }">
      <div class="hud-section-head">
        <span>{{ t('hud.investigatorHud.activeThreats') }}</span>
        <span class="hud-threats-count">{{ threatTiles.length }}</span>
      </div>
      <div class="hud-threats-list">
        <HudCardTile
          v-for="tile in threatTiles"
          :key="tile.key"
          :tile="tile"
          :game="game"
          :playerId="playerId"
          @activate="activate"
          @view="(tile) => (tileView = tile)"
          :hideLabel="tuckableTile(tile) ? t('hud.investigatorHud.hideCard') : undefined"
          @hide="(tile) => setTucked(tuckableTile(tile)!, true)"
          @debug="(tile) => (debugEntityId = tile.id ?? null)"
          @open-pile="(pile) => openCustomCardPile(pile.cards, pile.title)"
          @choose="(idx) => emit('choose', idx)"
        />
      </div>
    </div>

    <!-- CardRow viewers (Deck / Discard / Underneath / Bonded / Devoured) -->
    <CardRow
      v-if="viewingCards.length > 0"
      :game="game"
      :cards="viewingCards"
      :isDiscards="viewingDiscard"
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

    <EntityDebugWindow
      v-if="debug.active && debugEntityId"
      :game="game"
      :playerId="playerId"
      :id="debugEntityId"
      @close="debugEntityId = null"
    />
    <Modifiers
      v-if="debug.active && showingModifiers"
      :game="game"
      :modifiers="investigator.modifiers ?? []"
      @close="showingModifiers = false"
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
    <CardSheet
      v-if="tileView && tileView.artId"
      :game="game"
      :code="tileView.artId"
      :entity-id="tileView.id"
      :sideways="tileView.key === 'identity'"
      :eyebrow="investigatorName"
      :choices="tileViewChoices"
      @choose="(idx) => emit('choose', idx)"
      @close="tileView = null"
    >
      <template #actions>
        <button
          v-if="tuckableTile(tileView)"
          type="button"
          class="card-sheet__action"
          @click="setTucked(tuckableTile(tileView)!, true); tileView = null"
        >
          {{ t('hud.investigatorHud.hideCard') }}
        </button>
      </template>
    </CardSheet>
  </section>
</template>

<style scoped>
/* On each card in the Hidden popover: takes it back out to a tile. */
.hud-untuck-btn {
  position: absolute;
  left: 50%;
  bottom: 2px;
  transform: translateX(-50%);
  z-index: var(--z-index-3);
  padding: 2px 6px;
  border: 1px solid rgba(255, 255, 255, 0.25);
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.7);
  color: #fff;
  font-size: 11px;
  white-space: nowrap;
  cursor: pointer;
}
.hud-untuck-btn:hover {
  border-color: var(--usable);
}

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

/* Frame colour per class (darker than --hud-accent so the card art leads). */
.hud-class--guardian { --hud-frame: #2f5f96; }
.hud-class--seeker { --hud-frame: #a87a24; }
.hud-class--rogue { --hud-frame: #2f7a48; }
.hud-class--mystic { --hud-frame: #6b4699; }
.hud-class--survivor { --hud-frame: #9b3a35; }
.hud-class--neutral { --hud-frame: #6b737d; }

.hud-identity {
  /* Card width : height = 1.9 → as tall as two stacked asset tiles. */
  aspect-ratio: 1.9;
  display: flex;
  flex-direction: column;
  border-radius: 11px;
  overflow: hidden;
  border: 2px solid var(--hud-frame, #6b737d);
  box-shadow: 0 6px 16px rgba(0, 0, 0, 0.6);
  background: #0a0d12;
}

.hud-identity--actionable {
  cursor: pointer;
  border-color: var(--usable);
  box-shadow: var(--usable-glow), 0 6px 16px rgba(0, 0, 0, 0.6);
}

.hud-identity--eliminated {
  border-color: rgba(212, 72, 66, 0.6);
}

/* The ring goes on this frame, not the art: the art is painted wider than its box and
   cropped by .hud-art, as a HUD tile rings its cell, not its art. */
.hud-identity--highlighted {
  border-color: var(--hovered);
  box-shadow: var(--hovered-glow), 0 6px 16px rgba(0, 0, 0, 0.6);
}

/* A threat row playing back on them (재생): damage, horror, an attack. */
.hud-identity--playing-threat {
  border-color: var(--threat);
  box-shadow: var(--threat-glow-strong), 0 6px 16px rgba(0, 0, 0, 0.6);
}

.hud-art {
  position: relative;
  flex: 1;
  min-height: 0;
  overflow: hidden;
}

/* The investigator card is landscape with its art on the left: crop past the
   printed name plate so the class glyph and colour band stay in view. */
.hud-art__img {
  position: absolute;
  left: -1.3%;
  top: 0;
  width: 184%;
  transform: translateY(-16%);
  height: auto;
  max-width: none;
}

.hud-art__badges {
  position: absolute;
  top: 6px;
  left: 6px;
  max-width: 50%;
  z-index: 2;
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.hud-modifier-pip {
  position: absolute;
  top: 30px;
  right: 6px;
  z-index: 2;
}

.hud-ribbon {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 1;
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 8px;
  padding: 26px 10px 7px;
  background: linear-gradient(transparent, rgba(8, 10, 12, 0.8) 36%, rgba(8, 10, 12, 0.95));
}

.hud-ribbon__name {
  min-width: 0;
}

.hud-ribbon__name b {
  display: block;
  font: 800 17px "GyeonggiBatang", 'Noto Serif KR', 'Times New Roman', serif;
  line-height: 1.15;
  color: #fff;
  text-shadow: -1px -1px 0 rgba(255, 255, 255, 0.1), 2px 2px 4px #000;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.hud-ribbon__name small {
  display: block;
  font-size: 10.5px;
  color: #cfc6b0;
}

.hud-acts {
  position: absolute;
  top: 6px;
  right: 8px;
  z-index: 2;
  display: flex;
  align-items: center;
  gap: 3px;
  padding: 1px 4px;
  border-radius: 999px;
  background: rgba(8, 10, 12, 0.55);
}


.hud-skills {
  flex-shrink: 0;
  display: grid;
  grid-template-columns: repeat(2, auto);
  gap: 1px 10px;
}

.hud-skills .hud-num {
  font-size: 17px;
}

.hud-skill,
.hud-foot__item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.hud-skill__icon {
  font-style: normal;
  font-size: 16px;
}

.hud-skill__icon--willpower { color: #6f9be0; }
.hud-skill__icon--intellect { color: #a983e0; }
.hud-skill__icon--combat { color: #e06a5c; }
.hud-skill__icon--agility { color: #70c068; }

/* Arkham, the investigator card's own figures, as the skill test's numbers (SkillTestDuel):
   every digit sits level, where Georgia's old-style ones read as uneven heights. One weight. */
.hud-num {
  font: 400 20px Arkham, Georgia, serif;
  font-variant-numeric: lining-nums tabular-nums;
  color: #f6ecd4;
  text-shadow: -1px -1px 0 rgba(255, 255, 255, 0.14), 2px 2px 3px rgba(0, 0, 0, 0.95);
}

.hud-skill--raised .hud-num {
  color: #9fe3a8;
}

.hud-skill--lowered .hud-num {
  color: #ff9c94;
}

.hud-foot {
  display: flex;
  justify-content: space-around;
  align-items: center;
  padding: 4px 8px 5px;
  border-top: 1px solid rgba(214, 184, 122, 0.45);
  background: linear-gradient(180deg, #0a0d12, #17140d);
}

.hud-foot__item {
  padding: 2px 4px;
  border: 1px solid transparent;
  border-radius: 6px;
  background: none;
  color: inherit;
  cursor: default;
}

/* base.css fades every disabled button; these are read-outs first, buttons second. */
.hud-foot__item:disabled {
  opacity: 1;
}

.hud-foot__item--clickable {
  cursor: pointer;
  border-color: var(--usable);
  box-shadow: var(--usable-glow);
}

.hud-foot__item img {
  width: 18px;
}

/* The damage token sets the height; the horror token keeps its scale (tokens.css). */
.hud-foot__item--health img,
.hud-foot__item--sanity img {
  width: auto;
  height: 22px;
}
.hud-foot__item--sanity img {
  height: calc(22px * var(--horror-token-height));
}

.hud-foot__item .hud-num {
  font-size: 16px;
  color: #f6e7c1;
}

.hud-foot__item small {
  margin-left: -2px;
  font-size: 11px;
  color: #bfb291;
}

.hud--attack-target {
  box-shadow: inset 0 0 18px rgba(220, 48, 48, 0.45);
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
.hud-badge--elim {
  background: rgba(186, 38, 34, 0.9);
  color: #fff0ed;
  border: 1px solid rgba(255, 140, 128, 0.65);
}
.hud-badge {
  font-size: 0.62rem;
  font-weight: 700;
  padding: 1px 4px;
  border-radius: 3px;
}

.hud-badge--lead {
  background: color-mix(in oklch, var(--usable) 22%, transparent);
  color: #f6dc9c;
  border: 1px solid color-mix(in oklch, var(--usable) 45%, transparent);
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
.hud-debug-tokens {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
  font-size: 0.72rem;
  color: #e4dac4;
}
.hud-debug-tokens__dbg {
  margin-left: 0;
  height: 26px;
  padding: 0 8px;
}
.hud-debug-tokens__row {
  display: inline-flex;
  align-items: center;
  gap: 3px;
}
.hud-debug-tokens__row button {
  min-width: 28px;
  height: 26px;
  border-radius: 4px;
  border: 1px solid rgba(255, 255, 255, 0.25);
  background: rgba(30, 36, 48, 0.9);
  color: #fff;
  cursor: pointer;
}
.hud-special-tokens {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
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

.hud-slots-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  grid-auto-flow: dense;
  gap: 5px;
}

.hud-slot-icon {
  width: 11px;
  height: 11px;
  object-fit: contain;
  flex-shrink: 0;
  filter: brightness(0) invert(0.92) sepia(0.28) saturate(0.75);
}

.hud-slot-icon--muted {
  opacity: 0.72;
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
  color: color-mix(in oklch, var(--usable) 85%, transparent);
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
  border-color: color-mix(in oklch, var(--usable) 65%, transparent);
  background: rgba(34, 42, 58, 0.9);
}

.hud-pile-btn:disabled {
  opacity: 0.5;
  cursor: default;
}

.hud-pile-btn--open {
  border-color: var(--usable);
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
  border-color: var(--usable);
  box-shadow: var(--usable-glow);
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
  color: var(--usable);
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
  border-color: var(--usable);
}

.hud-phone-toggle,
.hud-end-turn,
.hud-debug-tokens__dbg--phone {
  display: none;
}

.hud-sheet {
  display: contents;
}

/* The phone's status strip; wider, the status row stands in the panel. */
.hud-status-strip {
  display: none;
}

.hud-sheet-card,
.hud-sheet-decks:empty,
.hud-row-seats:empty,
.hud-threats-section--empty {
  display: none;
}

/* Phone (--layout-compact-max), the mockup's board, from the foot up: the hand
   (Player.vue), the threat strip, the investigator row, and the sheet its portrait
   opens above it (heights: --foot-* in tokens.css). The row's right end is shared by
   place, measured from the right edge: the seat portraits in one line (PlayerTabs,
   --hud-seats-w, set by Scenario.vue from the seat count), then 12px apart for a finger:
   draw, resources (ActionCommandDock lays its 40px buttons over these two), clues. */
@media (max-width: 1100px) {
  .investigator-hud-dock {
    position: relative;
    gap: 0;
    padding: 0;
    border: 0;
    border-radius: 0;
    background: none;
  }

  .hud-sheet {
    display: none;
  }
  /* The investigator on the assets' two columns: the card left, its name and numbers right. */
  .hud-sheet-card {
    display: grid;
    /* The heading's card a little wider than the assets' column below: a heading may break the line. */
    position: relative;
    grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr);
    /* The card with its actions under it; the name and the skills beside: both columns filled,
       the card well apart from the information (more than any gap inside the skills' group). */
    grid-template-areas:
      'art name'
      'art sub'
      'art skills'
      'acts skills';
    grid-template-rows: auto auto 1fr auto;
    column-gap: 28px;
    row-gap: 4px;
    align-items: start;
  }
  .hud-sheet-card__art {
    grid-area: art;
    width: 100%;
    aspect-ratio: 88 / 63;
    padding: 0;
    border: 1px solid rgba(214, 184, 122, 0.6);
    border-radius: 6px;
    overflow: hidden;
    background: none;
  }
  .hud-sheet-card__art img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .hud-sheet-card__info {
    display: contents;
  }
  /* The right column filled by what is read at a glance (the card itself is read in its view). */
  .hud-sheet-card__name {
    grid-area: name;
    min-width: 0;
    font-size: 19px;
    font-weight: 900;
    line-height: 1.2;
    padding-right: 26px;
  }
  .hud-sheet-card__info small {
    grid-area: sub;
    font-size: 13px;
    color: rgba(255, 242, 204, 0.7);
  }
  /* The four skills two by two, read at a glance: each icon beside its number. */
  /* The four skills close together, one group (the gap between them smaller than around it). */
  .hud-sheet-card__skills {
    display: grid;
    grid-area: skills;
    align-self: start;
    grid-template-columns: repeat(2, max-content);
    /* The column filled by spacing, not size (larger numbers read worse apart): the two columns
       at its edges less a right margin a little under the card's 28px, the gap between them
       what is left. */
    justify-content: space-between;
    gap: 2px 10px;
    padding-right: 22px;
    margin: 2px 0 0;
  }
  .hud-sheet-card__skills .hud-skill {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }
  /* As large as the column lets the group be: it fills the column's width. */
  .hud-sheet-card__skills .hud-num {
    font-size: 40px;
  }
  /* Each icon in a slot of one width, against its number: the glyphs differ in width, the
     numbers line up, and an icon reads as its number's. */
  .hud-sheet-card__skills .hud-skill__icon {
    display: inline-flex;
    justify-content: flex-end;
    width: 28px;
    font-size: 29px;
  }
  /* The actions' glyphs, as on the desktop's card (.hud-acts), in the column's flow. */
  .hud-sheet .hud-sheet-card__acts {
    grid-area: acts;
    position: static;
    display: flex;
    justify-self: start;
    align-self: start;
    gap: 8px;
    padding: 3px 8px;
    font-size: 15px;
    color: rgba(255, 242, 204, 0.8);
  }
  /* Debug ± in the actions' cell, at its end (the glyphs keep its start). */
  .hud-sheet-card__info > .hud-debug-actions {
    grid-area: acts;
    justify-self: end;
    align-self: center;
    gap: 6px;
    margin-left: 0;
  }
  .hud-sheet-card__info > .hud-debug-actions button {
    min-width: 32px;
    height: 28px;
    font-size: 0.9rem;
  }
  .hud-sheet-card__pip {
    position: absolute;
    top: 0;
    right: 0;
  }
  .hud--phone-open .hud-sheet {
    order: -1;
    display: flex;
    flex-direction: column;
    gap: 10px;
    max-height: 52vh;
    overflow-y: auto;
    /* At the left, over the portrait that opened it; no wider than --layout-foot-max. */
    align-self: flex-start;
    width: min(100%, var(--layout-foot-max));
    box-sizing: border-box;
    padding: 10px 12px;
    background: rgba(12, 15, 22, 0.98);
    border-top: 2px solid var(--gothic-brass-strong);
    border-radius: 14px 14px 0 0;
    box-shadow: 0 -16px 40px rgba(0, 0, 0, 0.7);
  }
  /* A scrolling flex column shrinks its children instead of scrolling: the card was cut. */
  .hud--phone-open .hud-sheet > * {
    flex-shrink: 0;
  }
  /* Assets as low tiles, two to a row, the investigator's card above on the same columns;
     a tap opens the card view. */
  .hud-sheet .hud-slots-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .hud-sheet :deep(.hud-slot-cell__art) {
    aspect-ratio: auto;
    height: 64px;
  }
  /* Empty slots as their icons, in one line (the label stays as the icon's alt and title). */
  .hud-empty-slots {
    flex-wrap: nowrap;
    gap: 6px;
  }
  .hud-empty-chip > span:not(.hud-empty-chip__count) {
    display: none;
  }
  .hud-empty-chip .hud-slot-icon {
    width: 14px;
    height: 14px;
  }
  /* The deck dock above, the piles last, the end turn at their right. With the dock here, the
     discard button repeats the dock's discard (same cards, same choices), so it goes. */
  .hud-sheet-decks {
    order: 1;
  }
  .hud-piles-row {
    order: 2;
    min-height: 40px;
    align-items: center;
  }
  .hud-debug-tokens__dbg--phone {
    display: inline-block;
  }
  .hud-end-turn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    margin-left: auto;
    min-width: 136px;
    height: 40px;
    padding: 0 14px;
    border-radius: 8px;
    border: 1px solid #f7e3b4;
    background: linear-gradient(180deg, #8a7a52, #5e5236);
    color: #fff2cc;
    font-size: 14px;
    font-weight: 800;
    box-shadow: 0 0 16px rgba(243, 217, 153, 0.35);
  }
  .hud-sheet:has(.bottom-deck-dock) .hud-pile-btn--discard {
    display: none;
  }

  /* The row: portrait, name over health and sanity, then clues and resources. */
  .hud-identity {
    position: relative;
    order: 0;
    aspect-ratio: auto;
    height: var(--foot-row);
    box-sizing: border-box;
    display: grid;
    grid-template-columns: auto auto minmax(0, 1fr);
    grid-template-rows: auto auto;
    align-content: center;
    column-gap: 10px;
    row-gap: 1px;
    padding: 0 calc(var(--hud-seats-w, 0px) + 168px) 0 58px;
    border: 0;
    border-top: 2px solid var(--gothic-brass-strong);
    border-radius: 0;
    box-shadow: none;
    background: linear-gradient(180deg, rgba(16, 20, 30, 0.98), rgba(10, 13, 20, 0.98));
  }
  /* The row is a full-width strip: its state rings go inside it, the same colours as a tile's. */
  .hud-identity--actionable {
    box-shadow: inset 0 0 0 var(--ring) var(--usable), inset 0 0 12px color-mix(in oklch, var(--usable) 40%, transparent);
  }
  .hud-identity--highlighted {
    box-shadow: inset 0 0 0 var(--ring) var(--hovered), inset 0 0 16px color-mix(in oklch, var(--hovered) 55%, transparent);
  }
  .hud-identity--playing-threat {
    box-shadow: inset 0 0 0 calc(var(--ring) * 2) var(--threat), inset 0 0 18px color-mix(in oklch, var(--threat) 70%, transparent);
  }
  .hud-art {
    display: contents;
  }
  .hud-art__img,
  .hud-art__badges,
  .hud-modifier-pip,
  .hud-acts,
  .hud-skills,
  .hud-ribbon__name small {
    display: none;
  }
  .hud-ribbon {
    position: static;
    grid-column: 1 / 4;
    grid-row: 1;
    display: block;
    padding: 0;
    background: none;
    min-width: 0;
  }
  .hud-ribbon__name b {
    display: block;
    font-size: 14px;
    font-weight: 900;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .hud-foot {
    display: contents;
  }
  .hud-foot__item {
    display: flex;
    align-items: center;
    gap: 3px;
  }
  /* What is left reads alone; what was taken needs its limit beside it. */
  .hud-foot:not(.hud-foot--taken) .hud-foot__item small {
    display: none;
  }
  /* A read-out nothing asks for lets a press through to the row (a disabled button swallows it,
     and a finger's tap snaps to the nearest button). */
  .hud-foot__item:disabled {
    pointer-events: none;
  }
  .hud-foot__item--health {
    grid-column: 1;
    grid-row: 2;
  }
  .hud-foot__item--sanity {
    grid-column: 2;
    grid-row: 2;
  }
  .hud-foot__item--health img,
  .hud-foot__item--sanity img {
    width: auto;
    height: 20px;
  }
  .hud-foot__item--sanity img {
    height: calc(20px * var(--horror-token-height));
  }
  /* The limits need the row's slack: closer together, neither token nor number squeezed.
     shortcut: four seats at 390px leave no room for a two-digit limit (sanity's touches the clue
     token); stack them as below if that is ever met. */
  .hud-identity:has(.hud-foot--taken) {
    column-gap: 4px;
  }
  .hud-foot--taken .hud-foot__item--health,
  .hud-foot--taken .hud-foot__item--sanity {
    gap: 1px;
    min-width: max-content;
    padding: 2px 1px;
  }
  .hud-foot--taken .hud-foot__item--health > *,
  .hud-foot--taken .hud-foot__item--sanity > * {
    flex: none;
    max-width: none;
  }
  .hud-foot__item .hud-num {
    font-size: 14px;
  }
  /* Clues and resources as their tokens, the count on a badge (the mockup's piles). */
  .hud-foot__item--clue,
  .hud-foot__item--resource {
    position: absolute;
    top: calc((var(--foot-row) - 40px) / 2);
    width: 40px;
    height: 40px;
    padding: 0;
    justify-content: center;
    border-radius: 8px;
  }
  /* The clue token is round: its ring follows it. */
  .hud-foot__item--clue {
    border-radius: 50%;
  }
  .hud-foot__item--clue {
    right: calc(var(--hud-seats-w, 0px) + 118px);
  }
  .hud-foot__item--resource {
    right: calc(var(--hud-seats-w, 0px) + 66px);
  }
  .hud-foot__item--clue img,
  .hud-foot__item--resource img {
    width: 36px;
  }
  .hud-foot__item--clue .hud-num,
  .hud-foot__item--resource .hud-num {
    position: absolute;
    right: -3px;
    bottom: -3px;
    min-width: 18px;
    height: 18px;
    padding: 0 4px;
    box-sizing: border-box;
    border-radius: 9px;
    background: #0b0e15;
    border: 1px solid var(--gothic-brass);
    font-size: 12px;
    line-height: 16px;
    text-align: center;
  }

  .hud-row-seats {
    position: absolute;
    right: 6px;
    bottom: var(--foot-strip);
    z-index: 3;
    height: var(--foot-row);
    display: flex;
    align-items: center;
  }

  /* The portrait: a tap opens the sheet. */
  .hud-phone-toggle {
    display: block;
    position: absolute;
    left: 8px;
    bottom: calc(var(--foot-strip) + (var(--foot-row) - 42px) / 2);
    z-index: 3;
    width: 42px;
    height: 42px;
    padding: 0;
    border: 1px solid var(--gothic-brass);
    border-radius: 6px;
    overflow: hidden;
    background: #0b0e15;
  }
  .hud-phone-toggle__portrait {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .hud-phone-toggle__chevron {
    position: absolute;
    right: 0;
    bottom: 0;
    padding: 0 3px;
    border-radius: 4px 0 0 0;
    background: rgba(10, 12, 18, 0.85);
    color: var(--gothic-gold-bright, #f3d999);
    font-size: 9px;
    line-height: 1.4;
  }

  /* The strips under the row: the status strip while it has a chip, the threat strip while a
     threat is in play. Everything placed on the foot reads their sum, --foot-strip (the row,
     the dock, the board's padding, the reaction dock). */
  :global(body:has(.left-hud-column)) {
    --foot-strip: calc(var(--foot-threats, var(--foot-strip-line)) + var(--foot-status, 0px));
  }
  :global(body:has(.left-hud-column .hud-threats-section--empty)) {
    --foot-threats: 0px;
  }
  :global(body:has(.left-hud-column .hud-status-strip .hud-status-chip)) {
    --foot-status: var(--foot-strip-line);
  }
  .hud-status-strip {
    order: 1;
    display: flex;
    align-items: center;
    gap: 6px;
    height: var(--foot-strip-line);
    box-sizing: border-box;
    padding: 0 8px;
    background: rgba(12, 15, 22, 0.97);
    border-top: 1px solid rgba(196, 169, 118, 0.16);
  }
  .hud-status-strip:not(:has(.hud-status-chip)) {
    display: none;
  }
  .hud-status-strip__head {
    flex: none;
    font-size: 11px;
    font-weight: 700;
    color: rgba(255, 242, 204, 0.45);
  }
  /* One line that scrolls sideways, as the threat strip's list. */
  .hud-status-strip .hud-status-row {
    flex: 1;
    min-width: 0;
    flex-wrap: nowrap;
    overflow-x: auto;
    scrollbar-width: none;
  }
  .hud-status-strip .hud-status-row > * {
    flex: none;
    max-width: none;
  }
  .hud-threats-section.hud-threats-section--empty {
    display: none;
  }

  /* The threat strip: the log's card chips in one line that scrolls sideways. */
  .hud-threats-section,
  .hud-threats-section--empty {
    order: 1;
    display: flex;
    flex-direction: row;
    justify-content: flex-start;
    align-items: center;
    gap: 6px;
    height: var(--foot-strip-line);
    box-sizing: border-box;
    padding: 0 8px;
    /* Quiet, so the chips on it are what is seen. */
    background: rgba(12, 15, 22, 0.97);
    border-top: 1px solid rgba(196, 169, 118, 0.16);
  }
  .hud-threats-section .hud-section-head {
    flex: none;
    margin: 0;
    padding: 0;
    border: 0;
    font-size: 11px;
    font-weight: 700;
    color: rgba(255, 242, 204, 0.45);
  }
  .hud-threats-count {
    display: none;
  }
  .hud-threats-section .hud-threats-list {
    flex: 1;
    min-width: 0;
    display: flex;
    /* The desktop list is a column; here one line from the left. */
    flex-direction: row;
    justify-content: flex-start;
    align-items: center;
    flex-wrap: nowrap;
    gap: 6px;
    overflow-x: auto;
    scrollbar-width: none;
  }
  .hud-threats-section .hud-threats-list > * {
    flex: 0 0 auto;
    width: auto;
    display: flex;
    flex-direction: row;
    justify-content: flex-start;
    align-items: center;
    height: 100%;
  }
  .hud-threats-section :deep(.hud-slot-cell) {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    aspect-ratio: auto;
    min-height: 0;
    height: auto;
    padding: 0 0.3em 0 0.12em;
    border-radius: 4px;
    background: rgba(255, 255, 255, 0.05);
    color: #bbb;
    font-size: 14px;
    line-height: 1.5;
    white-space: nowrap;
    overflow: visible;
  }
  /* Usable inside the chip, as the status strip's (HudStatusRow): the strip scrolls, and a
     ring or glow outside the chip is clipped. */
  .hud-threats-section :deep(.hud-slot-cell--usable) {
    border-color: transparent;
    color: var(--usable);
    background: color-mix(in oklch, var(--usable) 22%, transparent);
    box-shadow: inset 0 0 0 1px var(--usable);
  }
  .hud-threats-section :deep(.hud-slot-cell__chip) {
    display: inline;
  }
  .hud-threats-section :deep(:is(.hud-slot-cell__art, .hud-slot-cell__pip, .hud-slot-cell__side, .hud-slot-cell__hover, .hud-slot-cell__skill, .hud-slot-cell__meter, .hud-slot-cell__attack, .hud-attach-cards, .hud-attach-strip)) {
    display: none;
  }
  .hud-threats-section :deep(.hud-slot-cell__status) {
    position: static;
    display: flex;
    padding: 0;
    background: none;
  }
}

@media (max-width: 1100px) {
  .hud-sheet .hud-sheet-card__acts :deep(.hud-act::before) {
    font-size: 26px;
  }
}

/* A small phone (360px): the two with their limits do not fit side by side. Sanity goes under health,
   in the name's place (the portrait says who). */
@media (max-width: 379px) {
  .hud-identity:has(.hud-foot--taken) .hud-ribbon {
    display: none;
  }
  .hud-foot--taken .hud-foot__item--health {
    grid-row: 1;
  }
  .hud-foot--taken .hud-foot__item--sanity {
    grid-column: 1;
  }
}
</style>
