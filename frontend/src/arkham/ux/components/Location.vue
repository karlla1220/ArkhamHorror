<script lang="ts" setup>
import { shareUnchanged } from '@/arkham/shareUnchanged'
import { sameKeys } from '@/arkham/ux/components/groupKeys'
import { useCardView } from '@/arkham/composables/useCardView'
import { useI18n } from 'vue-i18n'
import { onBeforeUnmount, ComputedRef, ref, computed, watch, nextTick } from 'vue'
import { useDebug } from '@/arkham/debug'
import { CARD_FLIGHT_ATTR, useCardFlight } from '@/arkham/cardFlight'
import { Game } from '@/arkham/types/Game'
import { investigatorMovementName } from '@/arkham/investigatorMovement'
import { imgsrc } from '@/arkham/helpers'
import { cardArt, cardImage } from '@/arkham/cardImages'
import { sceneSeed } from '@/arkham/sceneDisc'
import { keyToId } from '@/arkham/types/Key'
import { useGameChoices, useStickyChoicesSource } from '@/arkham/composables/useGameChoices'
import { useBoardHighlight } from '@/arkham/composables/useBoardHighlight'
import { useGameIndexes } from '@/arkham/composables/useGameIndexes'
import { useActionHub } from '@/arkham/composables/useActionHub'
import { isBoardSurface } from '@/arkham/interpreter/interpretGameChoices'
import CharacterThreatCluster from '@/arkham/ux/components/CharacterThreatCluster.vue'
import { useCardFlip } from '@/arkham/composables/useCardFlip'
import DebugLocation from '@/arkham/ux/components/debug/Location.vue'
import ModifierPip from '@/arkham/ux/components/ModifierPip.vue'
import { locationShroudReading, presentableModifiers, toWireModifiers, wireModifierRows } from '@/arkham/modifierDisplay'
import { AbilityLabel, AbilityMessage, Message, MessageType } from '@/arkham/types/Message'
import { actionsToList } from '@/arkham/types/Action'
import ConcealedCard from '@/arkham/ux/components/ConcealedCard.vue'
import ExplosionBurst from '@/arkham/ux/components/fx/ExplosionBurst.vue'
import { explosionOf } from '@/arkham/ux/components/fx/explosion'
import FlameWrap from '@/arkham/components/FlameWrap.vue'
import KeyToken from '@/arkham/ux/components/Key.vue'
import Seal from '@/arkham/ux/components/Seal.vue'
import Locus from '@/arkham/components/Locus.vue'
import Enemy from '@/arkham/ux/components/Enemy.vue'
import Investigator from '@/arkham/ux/components/Investigator.vue'
import Asset from '@/arkham/ux/components/Asset.vue'
import Event from '@/arkham/ux/components/Event.vue'
import Story from '@/arkham/ux/components/Story.vue'
import ScarletKey from '@/arkham/ux/components/ScarletKey.vue'
import Treachery from '@/arkham/ux/components/Treachery.vue'
import SealedChaosTokens from '@/arkham/ux/components/SealedChaosTokens.vue'
import { locationTarget, cardDropHandlers, draggedOff, removeDragAttrs } from '@/arkham/debugCardDrop'
import PoolItem from '@/arkham/ux/components/PoolItem.vue'
import SceneLocationTile from '@/arkham/ux/components/SceneLocationTile.vue'
import TokenPool from '@/arkham/ux/components/TokenPool.vue'
import * as Arkham from '@/arkham/types/Location'
import { TokenType } from '@/arkham/types/Token'
import { cardFacedown, referenceCard, Card } from '@/arkham/types/Card'
import useHighlighter from '@/composable/useHighlighter'
import { useCompactLayout, useFinePointer } from '@/arkham/composables/useLayout'
import { useDbCardStore } from '@/stores/dbCards'
import { isMassiveCard } from '@/arkham/interpreter/massiveEnemy'
import { useSettings } from '@/stores/settings'
import { isCthulhuBoardEnemy } from '@/arkham/components/TheDrownedCity/cthulhuBoard'

export interface Props {
  game: Game
  location: Arkham.Location
  playerId: string
}

const { t } = useI18n()
const frame = ref(null)
const innerFrame = ref<HTMLElement | null>(null)
const debugging = ref(false)
const highlighter = useHighlighter()
const boardHighlight = useBoardHighlight()
const compact = useCompactLayout()
// A finger has no hover overlay to read a place by: a tap that answers nothing opens its card
// view (the card, its text, and this seat's choices on it), as a hand card's tap does.
const finePointer = useFinePointer()
// The board's one card view (CardViewHost) shows this card when asked.
const cardView = useCardView()
const openView = () => cardView.open({ entityId: props.location.id, code: cardArt(props.location.cardCode), flipped: !props.location.revealed && !props.location.enemyLocation })
const dbCards = useDbCardStore()
const settings = useSettings()

const dragover = (e: DragEvent) => {
  e.preventDefault()
  if (e.dataTransfer) {
    e.dataTransfer.dropEffect = 'move'
  }
}

const props = defineProps<Props>()
const emits = defineEmits<{
  choose: [value: number]
  show: [cards: ComputedRef<Card[]>, title: string, isDiscards: boolean, revealed?: boolean]
}>()

// Where a revealed location lands when the revelation overlay hands it over.
const cardFlightStyle = useCardFlight(() => props.location.cardId)

const choose = (n: number) => emits('choose', n)

const image = computed(() => {
  const { cardCode, revealed, enemyLocation } = props.location
  if (enemyLocation) return cardImage(cardCode)
  return cardImage(cardCode, revealed ? '' : 'b')
})
const { displayedImage, flipping } = useCardFlip(image)

// A location shows as the top of its card with live discs (SceneLocationTile);
// enemy-locations and story-backed locations keep the whole card.
// the face the tile crops, for the card overlay (as `image` above, by art id)
const sceneArt = computed(() => cardArt(props.location.cardCode, props.location.revealed ? '' : 'b'))
// the side the tile draws: mid-flip it is still the one being turned away
const sceneUnrevealed = computed(() => !props.location.revealed || displayedImage.value !== image.value)
// The back's name is its own where the data has one; its subtitle is printed on the front only.
const sceneNames = computed(() => {
  const card = dbCards.getDbCard(cardArt(props.location.cardCode))
  if (!card) return { name: null }
  return sceneUnrevealed.value ? { name: card.back_name || card.name } : { name: card.name, subname: card.subname }
})

const id = computed(() => props.location.id)
const { hub, choicesForEntity, openEntityPicker } = useActionHub(() => props.game, () => props.playerId)
const isExhausted = computed(() => props.location.enemyLocation && props.location.exhausted)
const choices = useGameChoices(
  () => props.game,
  () => props.playerId,
)
const gameIndexes = useGameIndexes(() => props.game)

const locationStory = computed(() => {
  const { stories } = props.game
  return Object.values(stories).find((s) => s.otherSide?.contents === props.location.id)
})

const locus = computed(() => {
  return (
    modifiers.value?.some((m) => m.type.tag === 'UIModifier' && m.type.contents === 'Locus') ??
    false
  )
})

type Important = string

const important = computed<Important[]>(() => {
  return (modifiers.value ?? []).reduce<Important[]>((acc, m) => {
    if (m.type.tag !== 'UIModifier') return acc
    if (typeof m.type.contents === 'string') return acc
    if (m.type.contents.tag !== 'ImportantToScenario') return acc
    const { contents } = m.type.contents
    const text = contents.startsWith('$') ? t(contents.slice(1)) : contents
    return [...acc, text as Important]
  }, [])
})

function isCardAction(c: Message): boolean {
  if (c.tag === 'TargetLabel') return c.target.contents === id.value
  if (c.tag === 'GridLabel') return c.gridLabel === props.location.label

  // we also allow the move action to cause card interaction
  if (c.tag == 'AbilityLabel' && 'contents' in c.ability.source) {
    return (
      c.ability.type.tag === 'ActionAbility' &&
      actionsToList(c.ability.type.actions).includes('Move') &&
      c.ability.source.contents === id.value &&
      c.ability.index === 104 &&
      abilities.value.length == 1
    )
  }

  return false
}

const concealed = computed(() =>
  Object.values(props.game.concealed).filter((c) => props.location.concealedCards.includes(c.id)),
)
const unknownConcealed = computed(() => concealed.value.filter((c) => !c.known))
const knownConcealed = computed(() => concealed.value.filter((c) => c.known))
const cardAction = computed(() => choices.value.findIndex(isCardAction))
const canInteract = computed(() => abilities.value.length > 0 || cardAction.value !== -1)
let clickTimeout: number | null = null
// clickCount is used to determine if the user clicked once or twice
let clickCount = 0

onBeforeUnmount(() => {
  if (clickTimeout) {
    clearTimeout(clickTimeout)
    clickTimeout = null
  }
  clickCount = 0
})

async function clicked(e: MouseEvent) {
  clickCount++
  if (clickTimeout) {
    clearTimeout(clickTimeout)
  }
  clickTimeout = setTimeout(async () => {
    // Ensure this does not conflict with the double-click zoom-in functionality (toggleZoom in Scenario.vue)
    if (clickCount === 1) {
      // Investigate focus: a lit location opens its ways to investigate it (an asset's too).
      if (boardHighlight.activeCategory.value === 'investigate' && boardHighlight.isFocusedTarget(id.value)) {
        openEntityPicker(id.value)
      } else if (!finePointer.value && isBoardSurface(hub.value.surface) && choicesForEntity(id.value).length > 0) {
        // A finger in an action window gets the place's target sheet, as a mouse does: its
        // card as words and every way to use it as a row (move, investigate, its abilities).
        openEntityPicker(id.value)
      } else if (!finePointer.value && (isBoardSurface(hub.value.surface) || cardAction.value === -1)) {
        // Nothing to do here, only to read: the card view.
        openView()
      } else if (cardAction.value !== -1) {
        choose(cardAction.value)
      } else if (abilities.value.length > 0 && choicesForEntity(id.value).length > 0) {
        // The board's action list (as an enemy's): every row says what it does, so a
        // pick there is the action, not a second step after a button menu.
        openEntityPicker(id.value)
      }
    }

    // Reset click count and timeout
    clickCount = 0
    clickTimeout = null
  }, 300)
}


function isAbility(v: Message): v is AbilityLabel {
  if (v.tag === MessageType.FIGHT_LABEL && v.enemyId === id.value) {
    return true
  }

  if (v.tag === MessageType.FIGHT_LABEL_WITH_SKILL && v.enemyId === id.value) {
    return true
  }

  if (v.tag === MessageType.EVADE_LABEL && v.enemyId === id.value) {
    return true
  }

  if (v.tag === MessageType.EVADE_LABEL_WITH_SKILL && v.enemyId === id.value) {
    return true
  }

  if (v.tag !== 'AbilityLabel') {
    return false
  }

  const { source } = v.ability

  if (source.sourceTag === 'ProxySource') {
    if ('contents' in source.source) {
      return source.source.contents === id.value
    }
  } else if (source.tag === 'LocationSource') {
    return source.contents === id.value
  }

  return false
}

const abilities = computed<AbilityMessage[]>((prev) => {
  return shareUnchanged(prev, choices.value.reduce<AbilityMessage[]>((acc, v, i) => {
    if (isAbility(v)) {
      return [...acc, { contents: v, displayAsAction: false, index: i }]
    }

    return acc
  }, []))
})

const hasObjective = computed(() =>
  abilities.value.some(
    ({ contents }) => 'ability' in contents && contents.ability.type.tag === 'Objective',
  ),
)


const enemies = computed(() => {
  const enemyIds = props.location.enemies

  return enemyIds.filter(
    (e) =>
      props.game.enemies[e].placement.tag === 'AtLocation' &&
      props.game.enemies[e].placement.contents !== 'AttachedToAsset' &&
      props.game.enemies[e].asSelfLocation === null &&
      /* Cthulhu's facets are shown on the Cthulhu Board, not in the enemy row. */
      !isCthulhuBoardEnemy(props.game.enemies[e].cardCode),
  )
})

/* A massive enemy is drawn larger. Engaged, it closes in on the location: it stands over the card's right
 * side (last in the column, which is its top), the location casts a red shadow and the investigators here
 * (all engaged with it) wear a red ring. The engine engages only a ready one (Helpers/Enemy.hs
 * enemyEngagedInvestigators): exhausted, its list is empty and it falls back beside the card. */
const massiveIds = computed(() =>
  new Set(enemies.value.filter((e) => isMassiveCard(dbCards.getDbCard(cardArt(props.game.enemies[e].cardCode))))),
)
const closingInIds = computed(() =>
  enemies.value.filter((e) => massiveIds.value.has(e) && (props.game.enemies[e].engagedInvestigators ?? []).length > 0),
)
const columnEnemies = computed(() => [
  ...enemies.value.filter((e) => !closingInIds.value.includes(e)),
  ...closingInIds.value,
])
const massiveEngagedIds = computed(
  () => new Set(closingInIds.value.flatMap((e) => props.game.enemies[e].engagedInvestigators ?? [])),
)

const attachedEnemies = computed(() => {
  const enemyIds = props.location.enemies

  return enemyIds.filter((e) => props.game.enemies[e].placement.tag === 'AttachedToLocation')
})

const attachedKeys = computed(() => {
  const scarletKeyIds = props.location.scarletKeys

  return scarletKeyIds.filter(
    (e) => props.game.scarletKeys[e].placement.tag === 'AttachedToLocation',
  )
})

const stories = computed<string[]>((prev) => sameKeys(prev, [...(gameIndexes.value.storyIdsByLocation.get(props.location.id) ?? [])]))

const treacheries = computed(() => {
  const treacheryIds = props.location.treacheries

  return treacheryIds.filter(
    (e) => props.game.treacheries[e].placement.tag === 'AttachedToLocation',
  )
})

const hasAttachments = computed(() => {
  return (
    treacheries.value.length > 0 ||
    attachedAssetIds.value.length > 0 ||
    props.location.events.length > 0 ||
    attachedEnemies.value.length > 0 ||
    attachedKeys.value.length > 0
  )
})

const isTillinghastEsoterica = computed(() => props.location.cardCode === 'c11685')

const encounterCardsUnderneath = computed(() => {
  return props.location.cardsUnderneath.filter((c) => c.tag === 'EncounterCard')
})

const playerCardsUnderneath = computed(() => {
  return props.location.cardsUnderneath.filter((c) => c.tag === 'PlayerCard')
})

const locationTokens = computed(() => {
  const { Clue, ...rest } = props.location.tokens
  return rest
})
const hasTokenPoolTokens = computed(() => Object.values(locationTokens.value).some((amount) => (amount ?? 0) > 0))

const hasPool = computed(() => {
  return (
    keys.value.length > 0 ||
    seals.value.length > 0 ||
    hasTokenPoolTokens.value ||
    (breaches.value && breaches.value > 0) ||
    (props.location.brazier && props.location.brazier === 'Lit') ||
    props.location.cardsUnderneath.length > 0 ||
    chaosTokensOnLocation.value.length > 0
  )
})

const blocked = computed(() => {
  const inv = gameIndexes.value.investigatorByPlayerId.get(props.playerId)
  const invMods = inv?.modifiers ?? []
  const locMods = props.location.modifiers

  const isBlocked = (m: any) =>
    (m.type.tag === 'CannotEnter' && m.type.contents === props.location.id) ||
    (m.type.tag === 'OtherModifier' && m.type.contents === 'Blocked')

  return invMods.some(isBlocked) || locMods.some(isBlocked)
})

const modifiers = computed(() => props.location.modifiers)

// Locations can be rotated by the scenario (the Central Chamber turns to face the
// location beneath it). Same UIModifier the enemy and asset views read.
const uiRotation = computed<number>(() => {
  const mods = props.location.modifiers ?? []

  for (let i = mods.length - 1; i >= 0; i--) {
    const t: any = mods[i]?.type
    if (t?.tag === 'UIModifier' && t?.contents?.tag === 'Rotated') {
      return t.contents.contents
    }
  }

  return 0
})

const darkTraitRemoved = computed(() =>
  modifiers.value?.some((m) => m.type.tag === 'RemoveTrait' && m.type.contents === 'Dark') ?? false
)

// The effect blowing this place up: a new one is a new burst.
const explosion = computed(() => explosionOf(props.location))

// Driven by UIModifier OnFire rather than by card code, so any card can set a
// location alight without the frontend knowing anything about it. Both Fire!
// treacheries apply it today; up to five locations can burn at once.
const onFire = computed(
  () =>
    settings.extraAnimations &&
    (modifiers.value?.some((m) => m.type.tag === 'UIModifier' && m.type.contents === 'OnFire') ??
      false),
)

// Tuned down hard from the library defaults, which assume a full-page card: a
// location on the map is only ~60px wide. The rim in particular is dialled way
// back (0.8 vs 2.5) — at this size the default molten halo bleeds over the
// neighbouring locations and reads as a neon outline rather than fire.
const fireOptions = computed(() => ({
  color: [1, 0.42, 0.1] as [number, number, number],
  intensity: 1.1,
  height: 60,
  spread: 8,
  radius: 3,
  speed: 0.5,
  scale: 1,
  turbulence: 0.8,
  melt: 2,
  rim: 0.8,
  sparks: 2,
  sparkSize: 0.45,
  sparkDensity: 1.4,
  smoke: 1.4,
}))

const keys = computed(() => props.location.keys)
const seals = computed(() => props.location.seals)
const chaosTokensOnLocation = computed(() => [
  ...props.location.sealedChaosTokens,
  ...(props.location.placedChaosTokens ?? []),
])

const clues = computed(() => props.location.tokens[TokenType.Clue])

// War of the Outer Gods: clues "around" Hub Dimension border the card but
// are not on the location and cannot be discovered by any means.
const cluesAround = computed(() => {
  if (props.location.cardCode !== 'c86024') return 0
  return props.game.scenario?.counts["CluesAroundHubDimension"] ?? 0
})

const cluesAroundPositions = computed(() => {
  const n = cluesAround.value
  if (n <= 0) return []

  // Clue tokens are 1/6 of the card height (square) and sit just outside the
  // card edge, bordering it. Positions are fractions of the card (0 = card
  // edge, 1 = opposite edge); corners and edges extend slightly beyond.
  const aspect = 0.705 // card width / height
  const hy = 1 / 12 // half a clue as a fraction of the card height
  const hx = hy / aspect // half a clue as a fraction of the card width
  const left = -hx
  const right = 1 + hx
  const top = -hy
  const bottom = 1 + hy

  // 6 slots tiled down each side (excluding corners)
  const sideYs = Array.from({ length: 6 }, (_, k) => (2 * k + 1) / 12)
  // 4 slots across the top/bottom (excluding corners), spread to match the
  // corner spacing
  const step = (right - left) / 5
  const edgeXs = Array.from({ length: 4 }, (_, k) => left + (k + 1) * step)

  // walk the perimeter clockwise from the top-left corner
  const slots: Array<[number, number]> = [
    [left, top],
    ...edgeXs.map((x) => [x, top] as [number, number]),
    [right, top],
    ...sideYs.map((y) => [right, y] as [number, number]),
    [right, bottom],
    ...[...edgeXs].reverse().map((x) => [x, bottom] as [number, number]),
    [left, bottom],
    ...[...sideYs].reverse().map((y) => [left, y] as [number, number]),
  ]

  return slots.slice(0, n).map(([x, y]) => ({
    left: `${x * 100}%`,
    top: `${y * 100}%`,
  }))
})
const breaches = computed(() => {
  const { breaches } = props.location
  if (breaches) {
    return breaches.contents
  }

  return 0
})
const investigators = computed<Game['investigators'][string][]>((prev) => sameKeys(prev,
  [...new Set(props.location.investigators)]
    .map((i) => props.game.investigators[i])
    .filter((i) => i && i.placement.tag === 'AtLocation'),
))


const floodLevel = computed(() => {
  if (!props.location.floodLevel) return
  switch (props.location.floodLevel) {
    case 'Unflooded':
      return null
    case 'PartiallyFlooded':
      return imgsrc('tokens/partially-flooded.png')
    case 'FullyFlooded':
      return imgsrc('tokens/fully-flooded.png')
    default:
      return null
  }
})
const { displayedImage: displayedFloodLevel, flipping: floodLevelFlipping } = useCardFlip(
  floodLevel,
  (nextFloodLevel, previousFloodLevel) =>
    nextFloodLevel != null && previousFloodLevel != null && nextFloodLevel !== previousFloodLevel,
)

const debug = useDebug()
// Debug: a chaos token dragged from the bag seals here; a token from the debug
// token panel is placed here.
const cardDrop = cardDropHandlers(props.game.id, () => locationTarget(props.location.id))

/* Debug-only: the pools this component renders itself (clues, breaches) get the same
 * drag-off as the ones TokenPool renders. `Breach` is not a token tag -- the drop turns
 * it into `RemoveBreaches`/`PlaceBreaches`. */
const removeAttrs = (token: string, count: number) =>
  debug.active && count > 0
    ? removeDragAttrs(locationTarget(props.location.id), token, count)
    : undefined

/* What the pool shows while one of its tokens is in flight off this location. */
const inFlight = (token: string, count: number) =>
  draggedOff(locationTarget(props.location.id), token, count)
// The tile flips like the card did (the frame carries card--flipping): swapping in the whole card
// for the 450 ms of a flip drew a reveal as a plain card, a different shape, for a moment.
const sceneTile = computed(() => !props.location.enemyLocation && !locationStory.value)
// Only a revealed tile carries the clue disc; clues on an unrevealed one stay in the pool.
const sceneClueDisc = computed(() => sceneTile.value && props.location.revealed)
const displayedClues = computed(() => {
  const count = clues.value ?? 0
  return Math.max(0, count - inFlight('Clue', count))
})
const displayedBreaches = computed(() =>
  Math.max(0, breaches.value - inFlight('Breach', breaches.value))
)

function onDrop(event: DragEvent) {
  event.preventDefault()
  if (event.dataTransfer) {
    const data = event.dataTransfer.getData('text/plain')
    if (data) {
      const json = JSON.parse(data)
      if (json.tag === 'EnemyTarget') {
        if (enemies.value.some((e) => e === json.contents)) return false
        debug.send(props.game.id, {
          tag: 'HuntMessage',
          contents: { tag: 'EnemyMove_', contents: [json.contents, id.value] },
        })
      }

      if (json.tag === 'AssetTarget') {
        //if (assets.value.some(e => e === json.contents)) return false
        debug.send(props.game.id, {
          tag: 'PlaceAsset',
          contents: [json.contents, { tag: 'AtLocation', contents: id.value }],
        })
      }

      if (json.tag === 'InvestigatorTarget') {
        if (enemies.value.some((e) => e === json.contents)) return false
        debug.send(props.game.id, {
          tag: 'Move',
          contents: {
            moveSource: { tag: 'GameSource' },
            moveTarget: json,
            moveDestination: { tag: 'ToLocation', contents: id.value },
            moveMeans: 'Direct',
            moveCancelable: false,
            movePayAdditionalCosts: false,
            moveAfter: [],
          },
        })
      }
    }
  }
}

const canReferenceAbductedCards = computed(() =>
  props.game.scenario?.id.replace(/^c/, '') === '73001' &&
  ['73050', '73052'].includes(props.location.cardCode.replace(/^c/, ''))
)
const cardsUnderneathToShow = computed(() => {
  if (canReferenceAbductedCards.value) return props.location.cardsUnderneath.map(referenceCard)
  return debug.active || isTillinghastEsoterica.value
    ? props.location.cardsUnderneath
    : playerCardsUnderneath.value
})
const hasFacedownCardsUnderneath = computed(() => props.location.cardsUnderneath.some(cardFacedown))
const canShowCardsUnderneath = computed(() => {
  if (debug.active || canReferenceAbductedCards.value) return props.location.cardsUnderneath.length > 0
  if (isTillinghastEsoterica.value) {
    return props.location.cardsUnderneath.length > 0 && !hasFacedownCardsUnderneath.value
  }
  return playerCardsUnderneath.value.length > 0 && !hasFacedownCardsUnderneath.value
})
const showCardsUnderneath = () => emits('show', cardsUnderneathToShow, 'Cards Underneath', false, debug.active)
const isAttackTarget = computed(() => props.game.enemyAttackTargets.some((e) => e.target.contents === props.location.id))
// The investigator whose move destinations are lit (move focus mode) glows and says it is moving.
const movingInvestigatorId = computed(() => {
  if (boardHighlight.activeCategory.value !== 'move') return null
  return Object.values(props.game.investigators).find((i) => i.playerId === props.playerId)?.id ?? null
})

const highlighted = computed(
  () =>
    highlighter.highlighted.value === props.location.id ||
    boardHighlight.isHighlighted(props.location.id) ||
    isAttackTarget.value,
)

// Yellow marks the source of a pending question (e.g. an additional move cost).
// Offered proxied abilities highlight their origin only through button hover.
const choicesSource = useStickyChoicesSource(() => props.game, () => props.playerId)
const sourceHighlighted = computed(() => {
  if (highlighter.sourceHighlighted.value === props.location.id) return true
  const source = choicesSource.value
  if (source !== null && 'contents' in source && source.contents === props.location.id) return true

  return false
})

function isVehicleAsset(assetId: string): boolean {
  const asset = props.game.assets[assetId]
  if (!asset) return false
  const dbCard = dbCards.getDbCard(cardArt(asset.cardCode))
  const traits = dbCard?.real_traits ?? dbCard?.traits ?? ''
  return /(^|\.)\s*Vehicle\s*(\.|$)/i.test(traits)
}

const vehicleAssetIds = computed(() => props.location.assets.filter(isVehicleAsset))
const attachedAssetIds = computed(() => props.location.assets.filter((assetId) => props.game.assets[assetId]?.placement.tag === 'AttachedToLocation'))
const nonVehicleAssetIds = computed(() => props.location.assets.filter((assetId) => !isVehicleAsset(assetId) && !attachedAssetIds.value.includes(assetId)))
const hasAnyLocationVehicleAssets = computed(() =>
  Object.values(props.game.locations).some((location) => location.assets.some(isVehicleAsset))
)

/* Every modifier on this location, for the corner pip, and the same list in the
 * compact form the global magnifier reads off `data-modifiers`. */
const modifierWire = computed(() =>
  toWireModifiers(presentableModifiers(props.location.modifiers), props.game)
)
const modifierDisplayRows = computed(() => wireModifierRows(modifierWire.value))
const wireModifiers = computed(() =>
  modifierWire.value.length ? JSON.stringify(modifierWire.value) : undefined
)

/* Shroud, printed beside what an investigate would actually face. */
const statRows = computed(() => locationShroudReading(props.location))
const wireStats = computed(() => (statRows.value.length ? JSON.stringify(statRows.value) : undefined))

</script>

<template>
  <div>
    <div
      class="location-container"
      :class="{ 'location-container--has-vehicle-column': hasAnyLocationVehicleAssets }"
      v-bind="cardDrop"
    >
      <div class="location-investigator-column">
        <div
          v-for="investigator in investigators"
          :key="investigator.id"
          :data-investigator-mini="investigator.id"
          :style="{ viewTransitionName: investigatorMovementName(investigator, location.id) }"
          class="investigator-mini-mover"
          :class="{ 'investigator-mini-mover--moving': investigator.id === movingInvestigatorId, 'investigator-mini-mover--massive': massiveEngagedIds.has(investigator.id) }"
        >
          <span v-if="investigator.id === movingInvestigatorId" class="moving-badge">{{ t('hud.target.movingBadge') }}</span>
          <Investigator
            :game="game"
            :choices="choices"
            :playerId="playerId"
            :portrait="true"
            :investigator="investigator"
            @choose="choose"
          />
          <CharacterThreatCluster
            :game="game"
            :investigatorId="investigator.id"
            :playerId="playerId"
            @choose="choose"
          />
        </div>
      </div>
      <div v-if="vehicleAssetIds.length > 0" class="location-vehicle-asset-column">
        <Asset
          v-for="assetId in [...vehicleAssetIds].reverse()"
          :asset="game.assets[assetId]"
          :game="game"
          :playerId="playerId"
          :key="assetId"
          :atLocation="true"
          @choose="choose"
        />
      </div>
      <div class="location-column">
        <div
          class="card-frame"
          :class="{ explosion: !!explosion, 'location--objective': hasObjective, 'objective-ring': hasObjective, 'card-frame--massive': closingInIds.length > 0 }"
          ref="frame"
          @click="clicked"
          @drop="onDrop"
          @dragover.prevent="dragover"
          @dragenter.prevent
        >
          <ExplosionBurst v-if="explosion" :key="explosion" class="location-burst" :size="170" />
          <Locus v-if="locus" class="locus" />
          <span v-if="blocked" class="status-icon" v-tooltip="'Blocked'">
            <font-awesome-icon :icon="['fab', 'expeditedssl']" />
          </span>
          <span
            v-if="darkTraitRemoved"
            class="lantern-badge"
            v-tooltip="$t('gameUi.darkTraitRemoved')"
          >
            <img
              class="lantern-icon"
              :src="imgsrc('extra/the-feast-of-hemlock-vale/lantern.svg')"
              alt=""
              aria-hidden="true"
            />
          </span>
          <span
            v-for="ui in important"
            class="important"
            :class="{ 'important--can-interact': canInteract }"
            v-tooltip="ui"
          >
            <font-awesome-icon :icon="['fa', 'circle-exclamation']" />
          </span>

          <div
            ref="innerFrame"
            class="card-frame-inner"
            :class="{ highlighted, 'focus-target': boardHighlight.isFocusedTarget(location.id), blocked, 'blocked--selectable': blocked && canInteract && !hasObjective, exhausted: isExhausted, 'card--flipping': flipping && !locationStory, 'card-frame-inner--scene': sceneTile, 'playback-anchor': boardHighlight.isPlayingPrimary(location.id) }"
            :style="[{ '--ui-rotation': `${uiRotation}deg` }, cardFlightStyle]"
            :data-rotation="uiRotation || undefined"
            :[CARD_FLIGHT_ATTR]="location.cardId"
          >
            <span v-if="boardHighlight.targetNumber(location.id) !== null" class="target-number" aria-hidden="true">{{ boardHighlight.targetNumber(location.id) }}</span>
            <Story
              v-if="locationStory"
              :story="locationStory"
              :game="game"
              :playerId="playerId"
              @choose="choose"
            />
            <template v-else>
              <div
                class="wave"
                v-if="location.floodLevel"
                :class="{ [location.floodLevel]: true }"
              ></div>
              <SceneLocationTile
                v-if="sceneTile"
                :data-id="id"
                :data-image-id="sceneArt"
                :image="displayedImage"
                :unrevealed="sceneUnrevealed"
                v-bind="sceneNames"
                :shroud="location.modifiedShroud"
                :clues="displayedClues"
                :seed="sceneSeed(location.id)"
                :clueAttrs="removeAttrs('Clue', clues ?? 0)"
                :class="{ 'location--can-interact': canInteract && !hasObjective && !blocked, 'location--can-interact-cursor': canInteract, 'source-highlight': sourceHighlighted }"
                :data-modifiers="wireModifiers"
                :data-stats="wireStats"
              />
              <img
                v-else
                :data-id="id"
                class="card card--locations"
                :src="displayedImage"
                :class="{ 'location--can-interact': canInteract && !hasObjective && !blocked, 'location--can-interact-cursor': canInteract, 'source-highlight': sourceHighlighted }"
                :data-modifiers="wireModifiers"
                :data-stats="wireStats"
                draggable="false"
              />
            </template>
          </div>

          <ModifierPip :rows="modifierDisplayRows" :stats="statRows" />

          <FlameWrap
            v-if="onFire"
            class="on-fire"
            :target="innerFrame"
            :options="fireOptions"
          />

          <div v-if="!flipping && cluesAroundPositions.length > 0" class="clues-around">
            <img
              v-for="(pos, idx) in cluesAroundPositions"
              :key="idx"
              :src="imgsrc('tokens/clue.png')"
              class="clue-around"
              :style="pos"
            />
          </div>

          <div
            class="clues pool location-pool"
            v-if="!flipping && (((clues ?? 0) > 0 && !sceneClueDisc) || displayedFloodLevel)"
          >
            <PoolItem
              v-if="(clues ?? 0) > 0 && !sceneClueDisc"
              type="clue"
              :amount="displayedClues"
              :style="displayedClues > 0 ? undefined : { display: 'none' }"
              v-bind="removeAttrs('Clue', clues ?? 0)"
            />
            <img
              v-if="displayedFloodLevel"
              :src="displayedFloodLevel"
              class="flood-level"
              :class="{ 'card--flipping': floodLevelFlipping }"
            />
          </div>

          <div class="pool location-pool" v-if="!flipping && hasPool">
            <KeyToken
              v-for="k in keys"
              :key="keyToId(k)"
              :keyToken="k"
              :game="game"
              :playerId="playerId"
              @choose="choose"
            />
            <Seal v-for="seal in seals" :key="seal.sealKind" :seal="seal" />
            <TokenPool :tokens="locationTokens" :target="locationTarget(location.id)" />
            <PoolItem
              v-if="breaches > 0"
              type="resource"
              :amount="displayedBreaches"
              :style="displayedBreaches > 0 ? undefined : { display: 'none' }"
              v-bind="removeAttrs('Breach', breaches)"
            />
            <PoolItem
              v-if="location.brazier && location.brazier === 'Lit'"
              type="resource"
              :amount="1"
            />
            <PoolItem
              v-if="isTillinghastEsoterica && location.cardsUnderneath.length > 0"
              type="artifact_card"
              :amount="location.cardsUnderneath.length"
            />
            <PoolItem
              v-if="!isTillinghastEsoterica && encounterCardsUnderneath.length > 0"
              type="card"
              :amount="encounterCardsUnderneath.length"
            />
            <PoolItem
              v-if="!isTillinghastEsoterica && playerCardsUnderneath.length > 0"
              type="player_card"
              :amount="playerCardsUnderneath.length"
            />

            <SealedChaosTokens
              :style="{ '--sealed-token-image-width': '30px' }"
              :tokens="chaosTokensOnLocation"
              :game="game"
              :playerId="playerId"
              @choose="choose"
            />
          </div>
        </div>


        <button v-if="canShowCardsUnderneath" @click="showCardsUnderneath">
          {{ $t('location.under', { count: cardsUnderneathToShow.length }) }}
        </button>

        <template v-if="debug.active">
          <button class="debug-open" @click="debugging = true">{{ $t('enemy.debug') }}</button>
        </template>
      </div>
      <div class="attachments" v-if="hasAttachments">
        <Treachery
          v-for="treacheryId in treacheries"
          :key="treacheryId"
          :treachery="game.treacheries[treacheryId]"
          :game="game"
          :attached="true"
          :playerId="playerId"
          @choose="choose"
        />
        <Asset
          v-for="assetId in attachedAssetIds"
          :key="assetId"
          :asset="game.assets[assetId]"
          :game="game"
          :playerId="playerId"
          :attached="true"
          @choose="choose"
        />
        <Event
          v-for="eventId in location.events"
          :event="game.events[eventId]"
          :game="game"
          :playerId="playerId"
          :key="eventId"
          @choose="choose"
          :attached="true"
        />
        <Enemy
          v-for="enemyId in attachedEnemies"
          :enemy="game.enemies[enemyId]"
          :game="game"
          :playerId="playerId"
          :key="enemyId"
          @choose="choose"
          :attached="true"
        />
        <ScarletKey
          v-for="skId in attachedKeys"
          :scarletKey="game.scarletKeys[skId]"
          :game="game"
          :playerId="playerId"
          :key="skId"
          @choose="choose"
          :attached="true"
        />
      </div>
      <div class="location-asset-column">
        <ConcealedCard
          v-for="card in [...knownConcealed].reverse()"
          :key="card.id"
          :card="card"
          :game="game"
          :playerId="playerId"
          @choose="choose"
        />
        <div v-if="unknownConcealed.length > 0" class="concealed-card-stack">
          <ConcealedCard
            :card="unknownConcealed[0]"
            :game="game"
            :playerId="playerId"
            @choose="choose"
          />
          <span class="count">{{ unknownConcealed.length }}</span>
        </div>
        <Story
          v-for="storyId in [...stories].reverse()"
          :key="storyId"
          :story="game.stories[storyId]"
          :game="game"
          :playerId="playerId"
          :atLocation="true"
          @choose="choose"
        />
        <Enemy
          v-for="enemyId in [...columnEnemies].reverse()"
          :key="enemyId"
          :class="{ 'enemy--massive': massiveIds.has(enemyId), 'enemy--closing-in': closingInIds.includes(enemyId) }"
          :enemy="game.enemies[enemyId]"
          :style="{ viewTransitionName: `enemy-${enemyId}` }"
          :game="game"
          :playerId="playerId"
          :atLocation="true"
          @choose="choose"
        />
        <Asset
          v-for="assetId in [...nonVehicleAssetIds].reverse()"
          :asset="game.assets[assetId]"
          :game="game"
          :playerId="playerId"
          :key="assetId"
          :atLocation="true"
          @choose="choose"
        />
      </div>
    </div>
    <DebugLocation
      v-if="debugging"
      :game="game"
      :location="location"
      :playerId="playerId"
      @close="debugging = false"
    />
  </div>
</template>

<style scoped>
.location--can-interact {
  border: var(--ring) solid var(--select);
  box-shadow: var(--select-glow);
  cursor: pointer;
}

img.card.source-highlight {
  box-shadow: 0 0 0 2px var(--important), 0 0 6px 1px var(--important), var(--card-shadow);
}

.location--can-interact-cursor {
  cursor: pointer;
}

.card {
  width: calc(var(--card-width) + 4px);
  min-width: calc(var(--card-width) + 4px);
  border-radius: 3px;
}

.card.card--locations {
  width: min(calc(10vw + 20px), 60px);
}

.location-column :deep(.enemy) {
  width: calc(var(--card-width) * 0.8);
}

.location-column :deep(.treachery) {
  object-fit: cover;
  object-position: 0 -74px;
  height: calc(var(--card-width) * 0.35);
  margin-top: 2px;
}

.location-column :deep(.event) {
  object-fit: cover;
  object-position: 0 -74px;
  height: 68px;
  margin-top: 2px;
}

.location-container {
  display: flex;
  position: relative;
}

.button {
  margin-top: 2px;
  border: 0;
  color: #fff;
  border-radius: 4px;
  padding: 5px 10px;
}

.location-column > .debug-open {
  box-sizing: border-box;
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 0;
  padding-inline: 0;
  text-align: center;
}

.location-column {
  display: flex;
  flex-direction: column;
  position: relative;
  grid-area: location;
  /* The card img renders at --card-width + 4px, so a column of --card-width
     left its right edge hanging over the gap into the assets column. A scene tile is wider than
     the card: the column takes its content's width, never less than the card's. */
  width: max-content;
  min-width: calc(var(--card-width) + 4px);
  z-index: 1;
}

.location-pool {
  display: flex;
  flex-direction: row;
  justify-self: flex-start;
  height: 2em;
  /* The pool lies over the card, so it must never eat a click meant for the card:
     it stays transparent and hands pointer events only to the key you can click.
     Not `:has()` -- the keys are a child component's root, and the scoped-style
     rewrite does not reach inside `:has()`, so the guard silently never matched. */
  pointer-events: none;
  & :deep(.key--can-interact) {
    pointer-events: auto;
  }
  & :deep(.poolItem) {
    pointer-events: none;
  }

  :deep(img) {
    width: 30px;
    height: auto;
  }

  :deep(.token-container) {
    width: var(--card-token-width);
  }
}

.card-frame:has(.sealed-chaos-tokens--expanded) {
  z-index: var(--z-index-30000);
}

/* Flames reach well past the card, so a burning location has to sit above the
   locations drawn after it in the grid. The canvas itself needs no z-index —
   it follows .card-frame-inner in the DOM, and the pools and clue tokens that
   follow it stay readable on top of the fire. */
.card-frame:has(.on-fire) {
  z-index: var(--z-index-4);
}

.status-icon {
  position: absolute;
  top: 0.25em;
  left: 0.45em;
  transform: translate(-50%, -50%);
  background: rgba(255, 255, 255, 0.85);
  border-radius: 50%;
  font-size: 1em;
  color: rgba(0, 0, 0, 0.85);
  pointer-events: auto;
  z-index: var(--z-index-2);
  width: 1.1em;
  height: 1.1em;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 0 2px rgba(0, 0, 0, 0.6);
}

/* Lantern indicator: the location has had its Dark trait removed (Vale Lantern,
   Open Cave, Luminous Growth, etc.). Positioned top-right so it doesn't collide
   with the top-left Blocked status icon. No background plate — just the lantern
   with a warm glow. */
.lantern-badge {
  position: absolute;
  top: 0.25em;
  right: 0.45em;
  transform: translate(50%, -50%);
  width: 1.3em;
  height: 1.3em;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: auto;
  z-index: var(--z-index-2);
}

.lantern-icon {
  width: 100%;
  height: 100%;
  object-fit: contain;
  filter: drop-shadow(0 0 2px rgba(255, 224, 150, 0.95))
    drop-shadow(0 0 5px rgba(255, 198, 105, 0.85));
}

.important {
  position: absolute;
  bottom: 8%;
  right: 8%;
  border-radius: 1000px;
  font-size: 2em;
  color: var(--important);
  z-index: var(--z-index-1);
  max-width: 40%;
  max-height: min-content;
  aspect-ratio: 1 / 1;
  display: flex;
  align-items: center;
  justify-content: center;
  filter: drop-shadow(0px 0px 1px #000) drop-shadow(0px 0px 2px #000);
}

.important--can-interact {
  cursor: pointer;
}

.card-container {
  border-radius: 5px;
}

.investigator-mini-mover {
  position: relative;
  display: flex;
  flex-direction: row-reverse;
  align-items: center;
  gap: 3px;
}

/* Enemies engaged with them (CharacterThreatCluster) close in on the portrait: the stack slides a
   little way under it, plate and cards behind the portrait (never over the
   investigator: the user's call), the portrait level with the first card. A hovered card still
   rises over it whole (CharacterThreatCluster). */
.investigator-mini-mover:has(> .character-threat-cluster) {
  align-items: flex-start;
  gap: 0;
}

/* flat, not nested: a nested :deep() compiles to a descendant of the scope attribute, which misses */
.investigator-mini-mover:has(> .character-threat-cluster) > :deep(.portrait-container) {
  /* over a lit engaged card too (CharacterThreatCluster: 6), under a hovered one (10) */
  z-index: 7;
  margin-top: calc(var(--scene-enemy-width) * 0.3);
}

/* past the plate's side padding (16% of a scene card), so the cards' edges tuck 4px behind it: no
   more, or the portrait would hide their evade diamonds (to 9% of the card from its right edge) */
.investigator-mini-mover > :deep(.character-threat-cluster) {
  margin-right: calc(var(--scene-enemy-width) * -0.16 - 4px);
}

.location-investigator-column {
  grid-area: investigators;
  justify-self: end;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 4px;

  &:deep(.portrait) {
    height: 25%;
    box-shadow: 1px 1px 6px rgba(0, 0, 0, 0.45);
  }

  &:deep(img) {
    max-width: unset;
  }
}

/* Phone: the investigators stand side by side, two to a row (a third or fifth starts the
   next), not in a tall column beside the place; each one's action pips stay on one line. */
@media (max-width: 1100px) {
  .location-investigator-column {
    display: grid;
    grid-template-columns: repeat(2, auto);
    align-content: start;
    justify-items: center;
    gap: 3px;
  }
  .location-investigator-column :deep(.portrait-container > .compact-only) {
    display: block;
    white-space: nowrap;
    text-align: center;
  }
}

.location-asset-column,
.location-vehicle-asset-column {
  justify-self: start;
  display: flex;
  /* In the order seen, top to bottom. Always spread; past three cards' height the cards share that
     height instead: each one's box shrinks while its card keeps its size, so the next lies over its
     foot and its name and art stay in view. A hover changes nothing (it spread a tucked column, and
     the longer column moved the whole map). */
  flex-direction: column;
  max-height: calc(var(--card-width) * 0.8 / var(--card-aspect) * 3 + 20px + var(--strips-room, 0px));
  min-width: calc(var(--card-width) * 0.8);
  height: fit-content;
  > * {
    min-height: 0;
    /* painted in order, whatever z-index a card has inside (Enemy.vue's 5) */
    isolation: isolate;
  }
  > :last-child {
    flex-shrink: 0;
  }
  &:deep(.card) {
    width: calc(var(--card-width) * 0.8) !important;
  }
  /* an enemy's small scene card is wide: it keeps its own width (Enemy.vue) */
  &:deep(.card.card--scene) {
    width: var(--scene-enemy-width) !important;
  }
  &:deep(.pool) {
    height: fit-content;
    top: 1em;
    font-size: 0.5em;
    flex-direction: row;
    align-items: center;
    justify-content: center;
  }
  /* An enemy's top is its fight/health/evade (and its health bar above), the bottom corners its attack
     discs and the bottom centre a gunshot's number (PlaybackFx): its tokens hang on the left edge,
     upper half, scene card or ordinary card alike. */
  &:deep(.enemy--outer .card-frame > .pool) {
    /* from just under the fight diamond's left corner, so two tokens clear the damage disc below */
    top: 16%;
    left: calc(var(--scene-enemy-token) * -0.55);
    flex-direction: column;
    flex-wrap: nowrap;
    gap: 2px;
    justify-content: flex-start;
  }
  &:deep(.poolItem) {
    width: calc(var(--card-width) * 0.4) !important;
  }
  /* sized like the attack discs, not like a full card's tokens (four times the disc) */
  /* --width too: a clue's picture sizes itself by it (PoolItem), not by the item's width */
  &:deep(.enemy--outer .card-frame > .pool .poolItem) {
    --width: var(--scene-enemy-token);
    width: var(--scene-enemy-token) !important;
    font-size: calc(var(--scene-enemy-token) * 0.62);
  }
  /* TokenPool lays exactly two tokens in a row: on the rail they stack like the rest */
  &:deep(.enemy--outer .card-frame > .pool .token-pool--row) {
    flex-direction: column;
    gap: 2px;
  }
  &:deep(.enemy--outer .card-frame > .pool .token-pool--clumped) {
    --token-size: var(--scene-enemy-token) !important;
  }
  div {
    transition: all 0.2s;
  }

  > div:not(:first-child) {
    margin-top: 10px;
  }
  /* An enemy keeps its health bar above it (EnemyHealthBar) and a scene card's discs hanging below in
     view, so the gap over it is the discs' drop (14% of a scene card) plus the bar. */
  > .enemy--outer:not(:first-child) {
    margin-top: calc(var(--scene-enemy-width) * 0.14 + 14px);
  }
  /* Two scene cards: no bar (the health is on the diamond), and the lower card's diamonds rise
     between the upper card's discs (corners, 30% wide) rather than under them: the side diamonds'
     top corners sit 29% in from the sides, so they clear the discs down to 1% above the body's
     bottom edge (measured on the images). */
  > .enemy--outer:has(.card--scene):not(:first-child) {
    margin-top: calc(var(--scene-enemy-width) * 0.2);
  }
  /* A card right under an enemy (a bystander's asset) clears the enemy's discs. */
  > .enemy--outer + div:not(.enemy--outer) {
    margin-top: calc(var(--scene-enemy-width) * 0.14 + 4px);
  }
  /* A host whose swarm fanned out (SwarmPile's region round it and its column): the cards above
     and below stand clear of that region rather than touching it, so where the swarm ends shows. */
  > .enemy--outer:has(.swarm-pile--fanned):not(:first-child),
  > .enemy--outer:has(.swarm-pile--fanned) + .enemy--outer {
    margin-top: calc(var(--scene-enemy-width) * 0.217 + 12px);
  }
}

.location-asset-column {
  grid-area: assetsAndEnemies;
}

/* Room for the strips attached to its enemies before they tuck: their names are at the foot, which a tuck covers. */
.location-asset-column:has(.attachment-strip) {
  --strips-room: calc(var(--attachment-strip-height) * 2);
}

/* A massive enemy is half as large again; its tokens keep their size (--scene-enemy-token is set on :root). */
.location-asset-column > .enemy--massive {
  --scene-enemy-width: var(--scene-enemy-width-massive);
}
/* Closing in: raised by 45% of its width (its foot then ends 40-70% down the location, clear of the clue
   disc at the card's bottom right). The top one also slides over the
   card's right side by 30% of its width, past the column gap (10px; none on a phone); a second one hangs
   beside it, or it would cover the clue disc. Transforms, so the column keeps its layout. */
.location-asset-column > .enemy--closing-in {
  /* above a burning location's card (.card-frame:has(.on-fire), z-index 4), under an expanded
     sealed-token panel (30000) */
  position: relative;
  z-index: var(--z-index-5);
  transform: translateY(calc(var(--scene-enemy-width-massive) * -0.45));
  filter: drop-shadow(-8px 8px 12px color-mix(in oklch, #7a1016 80%, transparent));
}
.location-asset-column > .enemy--closing-in:first-child {
  transform: translate(calc(var(--scene-enemy-width-massive) * -0.3 - 10px), calc(var(--scene-enemy-width-massive) * -0.45));
}
@media (max-width: 1100px) and (orientation: portrait) {
  .location-asset-column > .enemy--closing-in:first-child {
    transform: translate(calc(var(--scene-enemy-width-massive) * -0.3), calc(var(--scene-enemy-width-massive) * -0.45));
  }
}
/* The enemy casts a red shadow over the location from its side (top right), fading before the clue disc:
   on the card only, no glow around it. */
.card-frame--massive::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: 4px;
  background: linear-gradient(to bottom left, color-mix(in oklch, var(--threat) 60%, transparent), color-mix(in oklch, #7a1016 30%, transparent) 40%, transparent 75%);
  pointer-events: none;
  z-index: 1;
}
.investigator-mini-mover--massive > :deep(.portrait-container .portrait) {
  box-shadow: 0 0 0 2px var(--threat), 0 0 10px color-mix(in oklch, var(--threat) 80%, transparent);
}

.location-vehicle-asset-column {
  grid-area: vehicleAssets;
  justify-self: end;
}

.pool.location-pool {
  position: absolute;
  /* Objective locations raise the card art to layer 1. Keep tokens above it. */
  z-index: var(--z-index-2);
  top: 50%;
  align-items: center;
  display: flex;
  align-self: flex-start;
  align-items: flex-end;
  gap: 2px;
  pointer-events: none;
  & :deep(.key--can-interact) {
    pointer-events: auto;
  }
  &.clues {
    top: 10%;
    @media (max-width: 1100px) and (orientation: portrait) {
      top: 35% !important;
      left: 50% !important;
    }
  }
  @media (max-width: 1100px) and (orientation: portrait) {
    &:deep(.poolItem) {
      width: calc(var(--card-width) * 0.6) !important;
    }
    top: -20% !important;
    left: 80%;
    width: fit-content;
    height: fit-content;
    :deep(span) {
      width: fit-content !important;
    }
  }
}

.card-frame {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  isolation: isolate;

  .clues-around {
    position: absolute;
    inset: 0;
    pointer-events: none;
    z-index: var(--z-index-4);

    .clue-around {
      position: absolute;
      /* 1/6 of the rendered card height (the card img is --card-width + 4px
         wide); sizing off the token's --card-height leaves a small column gap */
      width: calc((var(--card-width) + 4px) / var(--card-aspect) / 6);
      transform: translate(-50%, -50%) rotate(90deg);
      filter: drop-shadow(1px 1px 2px rgb(0, 0, 0));
    }
  }
  border-radius: 5px;
  min-width: fit-content;

  .card-frame-inner {
    --ui-rotation: 0deg;
    overflow: hidden;
    position: relative;
    transition: transform 0.2s;
    transform: rotate(var(--ui-rotation));
    line-height: 0;
    box-sizing: border-box;
    /* the 5px every board card has, so a ring drawn round the frame is rounded too */
    border-radius: 5px;
    box-shadow: var(--card-shadow);
    &:deep(.card) {
      width: calc(var(--card-width) + 4px);
      min-width: calc(var(--card-width) + 4px);
      border-radius: 3px;
      border-width: 1px;
    }
    /* The scene tile: as tall as the card it replaces ((card width + 4px) / card aspect), as wide as the
       card's top (height = ~0.735 x width: 52.2% of a 1.40-1.42 card); its discs hang past the frame, so nothing clips here. */
    &.card-frame-inner--scene {
      overflow: visible;
    }
    &:deep(.scene-location) {
      width: calc((var(--card-width) + 4px) / var(--card-aspect) / 0.735);
      box-sizing: border-box;
      border-radius: 3px;
    }
    /* a usable location's ring is as heavy as every other board card's */
    & :deep(.location--can-interact) {
      border-width: var(--ring);
    }
    /* Hovered: glow only, no lift -- a scaled location slips off its connections.
       While targeting, the target under the pointer is the hovered choice too. */
    &.highlighted,
    &.focus-target:hover {
      /* not the global .highlighted's turning conic border, nor its 2px that shifts the card */
      animation: none;
      background: none;
      border: 0;
      box-shadow: var(--hovered-glow), var(--card-shadow);
      /* the frame wears the hovered glow; the card's own usable gold glow goes */
      & :deep(.location--can-interact) {
        border-color: var(--hovered);
        box-shadow: none;
      }
    }

    &.exhausted {
      transform: rotate(calc(90deg + var(--ui-rotation))) translateX(-10px);
    }
    /* Dim the art, not the affordance. `filter` applies to the whole subtree, so
       a blocked location that is also the pending choice used to render its
       --select border in muted grey (#5592). */
    &.blocked :deep(.card) {
      filter: grayscale(0.5) brightness(0.85);
    }

    /* A pseudo-element, not `outline`: an inset outline is swallowed by the
       frame's `overflow: hidden`, and a non-inset one grows the tile. */
    &.blocked--selectable::after {
      content: '';
      position: absolute;
      inset: 0;
      box-sizing: border-box;
      border: var(--ring) solid var(--select);
      box-shadow: var(--select-glow);
      border-radius: 3px;
      pointer-events: none;
      z-index: var(--z-index-1);
    }
    --gradient-glow: #bde038, rebeccapurple, rebeccapurple, #bde038;
  }
}

/* Over the enemies and investigators beside the place, not only over its card. */
.card-frame.explosion {
  z-index: var(--z-index-explosion);
}

.location-burst {
  z-index: var(--z-index-explosion);
}

.abilities {
  position: absolute;
  padding: 10px;
  background: rgba(0, 0, 0, 0.6);
  border-radius: 10px;
  display: flex;
  flex-direction: column;
  gap: 5px;
  right: 100%;
  top: 0;
  outline: 0;
  z-index: var(--z-index-10);
}

/* Centred under the card. An attached card's strip (AttachmentName.vue) is as wide as the card and tucks
   under the discs hanging off a scene tile's bottom corners; the location column is lifted over this one
   so the discs stay on top. */
.attachments {
  grid-area: attachments;
  display: flex;
  flex-direction: column;
  align-items: center;
  /* takes the card's width, never gives it one (a strip at 100% would size the column by its image) */
  contain: inline-size;

  &:deep(.exhausted) {
    padding: 0;
  }
}

.location:has(.abilities) {
  z-index: var(--z-board-location-raised) !important;
}

.locus {
  width: calc(var(--card-width) - 20px);
  height: calc(var(--card-width) - 20px);
  position: absolute;
  pointer-events: none;
  top: 5px;
  margin-left: auto;
  margin-right: auto;
  left: 0;
  right: 0;
  text-align: center;
  z-index: var(--z-index-10000000);

  :deep(path) {
    stroke-dasharray: var(--line-length);
    stroke-dashoffset: var(--line-length);
    transition: stroke-dashoffset 1.5s linear;
    animation: draw-locus 1.5s linear forwards;
  }

  animation: locus 3s linear forwards;
}

@keyframes draw-locus {
  0% {
    opacity: 60;
    stroke-dashoffset: var(--line-length);
  }

  80% {
    opacity: 100;
  }

  100% {
    opacity: 100;
    stroke-dashoffset: 0;
  }
}

@keyframes locus {
  0% {
    filter: drop-shadow(0px 0px 0px #fff) drop-shadow(0px 0px 0px #fff)
      drop-shadow(0px 0px 0px #ff80b3) drop-shadow(0px 0px 0px #ff4d94)
      drop-shadow(0px 0px 0px #ff0066);
  }
  25% {
    filter: drop-shadow(0px 0px 0px #fff) drop-shadow(0px 0px 0px #fff)
      drop-shadow(0px 0px 0px #ff80b3) drop-shadow(0px 0px 0px #ff4d94)
      drop-shadow(0px 0px 0px #ff0066);
  }
  100% {
    filter: drop-shadow(0px 0px 1px #fff) drop-shadow(0px 0px 1px #fff)
      drop-shadow(0px 0px 3px #ff80b3) drop-shadow(0px 0px 10px #ff4d94)
      drop-shadow(0px 0px 15px #ff0066);
  }
}

.location {
  min-width: calc(var(--card-width) + 120px);
}

.location-container {
  min-height: calc(var(--card-width) / var(--card-aspect) + 40px);
  display: grid;
  grid-template-areas:
    'investigators location    assetsAndEnemies'
    'investigators attachments assetsAndEnemies';
  /* The location row is the card's own height: the room the side columns need below it goes to the
     attachments row, so an attachment hangs right under the card, not halfway down the cell. */
  grid-template-rows: max-content 1fr;
  /* the enemy column widens for enemies' scene cards (--scene-enemy-width), and the investigator column
     for the enemies engaged with them (CharacterThreatCluster, beside the portrait): both take room
     in the cell, so they never spill over the gap onto the next location or off the map's edge */
  /* Equal side columns (1fr each, as wide as the wider side's content), so the card sits in the middle
     of its cell and the locations of one map column line up whatever stands beside each. */
  grid-template-columns: minmax(60px, 1fr) max-content minmax(60px, 1fr);
  grid-column-gap: 10px;

  &.location-container--has-vehicle-column {
    grid-template-areas:
      'investigators vehicleAssets location    assetsAndEnemies'
      'investigators vehicleAssets attachments assetsAndEnemies';
    grid-template-columns: minmax(60px, max-content) 60px 1fr minmax(60px, max-content);
  }

  @media (max-width: 1100px) and (orientation: portrait) {
    grid-column-gap: 0.5px;
  }
}

.flood-level {
  width: min(20px, 4vw);
}

.wave {
  animation: wave 30s linear infinite;
  background-color: #3f68c5;
  border-radius: 38%;
  height: 200%;
  left: -50%;
  opacity: 0.4;
  pointer-events: none;
  position: absolute;
  top: 120%;
  transition:
    top 10s linear,
    height 10s linear,
    border-radius 10s linear;
  width: 200%;
}

.Unflooded {
  display: none;
}

.FullyFlooded {
  top: -40%;
  height: 200%;
  border-radius: 38%;
  animation-fill-mode: forwards;

  @starting-style {
    top: 120%;
    height: 200%;
    border-radius: 38%;
  }
}

.PartiallyFlooded {
  top: 50%;
  height: 150%;
  border-radius: 28%;

  @starting-style {
    top: 120%;
    height: 200%;
    border-radius: 15px;
  }
}

@keyframes wave {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}

:deep(.token) {
  width: 30px;
}

.concealed-card {
  width: calc(var(--card-width) * 0.55);
  border-radius: 3px;
}

.concealed-card-stack {
  position: relative;
  display: grid;
  grid-template-areas: 'stack';
  align-items: center;
  justify-items: center;
  > * {
    grid-area: stack;
    justify-self: center;
  }
  .count {
    align-self: start;
    margin-top: 5%;
    font-weight: bold;
    border-radius: 100vw;
    background-color: rgba(255, 255, 255, 0.6);
    width: auto;
    height: 1.2em;
    display: grid;
    aspect-ratio: 1 / 1;
    text-align: center;
    align-content: center;
    justify-content: center;
    pointer-events: none;
  }
}
.investigator-mini-mover--moving {
  position: relative;
  z-index: 2;
  border-radius: 6px;
  box-shadow: 0 0 0 2px var(--gothic-gold-bright), 0 0 18px color-mix(in oklch, var(--usable) 75%, transparent);
}

.moving-badge {
  position: absolute;
  top: -10px;
  left: 0;
  z-index: 3;
  padding: 1px 7px;
  border-radius: 999px;
  white-space: nowrap;
  font-size: 0.62rem;
  font-weight: 800;
  color: #1d1608;
  background: var(--gothic-gold-bright);
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.6);
  pointer-events: none;
}
</style>
