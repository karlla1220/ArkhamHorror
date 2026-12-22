<script lang="ts" setup>
import { holdRaster } from '@/arkham/holdRaster'
import CardViewHost from '@/arkham/ux/components/CardViewHost.vue'
import ZoomSlider from '@/arkham/ux/components/ZoomSlider.vue'
import UpgradeDeck from '@/arkham/ux/components/UpgradeDeck.vue';
import { EyeIcon, QuestionMarkCircleIcon, ViewColumnsIcon, ArchiveBoxXMarkIcon, ArrowPathIcon, LockClosedIcon, LockOpenIcon, ArrowUturnLeftIcon, ArrowsPointingOutIcon, ArrowsPointingInIcon } from '@heroicons/vue/20/solid'
import {
  watchEffect,
  watch,
  onMounted,
  onUpdated,
  onBeforeUnmount,
  computed,
  nextTick,
  ref,
  ComputedRef,
  reactive,
  provide,
  inject,
  type Ref
} from 'vue';
import { type Game } from '@/arkham/types/Game';
import { liveGame } from '@/arkham/liveGame';
import { type Scenario, type GroupLayout, usesHardExpertReference } from '@/arkham/types/Scenario';
import { type Story as StoryAttrs } from '@/arkham/types/Story';
import { type Enemy } from '@/arkham/types/Enemy';
import { type ConcealedCard } from '@/arkham/types/ConcealedCard';
import ConcealedCardView from '@/arkham/ux/components/ConcealedCard.vue';
import { type Position } from '@/arkham/types/Placement';
import { type Card, cardId, cardImage, referenceCard } from '@/arkham/types/Card';
import { TarotCard, tarotCardImage } from '@/arkham/types/TarotCard';
import { TokenType } from '@/arkham/types/Token';
import { ModifierType, Hollow } from '@/arkham/types/Modifier';
import { Source } from '@/arkham/types/Source';
import { type Target } from '@/arkham/types/Target';
import { Message, AbilityMessage, AbilityLabel } from '@/arkham/types/Message';
import { MessageType } from '@/arkham/types/Message';
import { waitForImagesToLoad, imgsrc, groupBy } from '@/arkham/helpers';
import { gameLocalStorageKey, getGameLocalStorageItem, setGameLocalStorageItem } from '@/arkham/localStorage';
import { cardImage as cardCodeImage } from '@/arkham/cardImages';
import { fullName } from '@/arkham/types/Name';
import { useMenu } from '@/composable/menu';
import { useSettings } from '@/stores/settings';
import { keyToId } from '@/arkham/types/Key'
import Act from '@/arkham/ux/components/Act.vue';
import CardView from '@/arkham/ux/components/Card.vue';
import Draggable from '@/components/Draggable.vue';
import ChaosBag from '@/arkham/ux/components/ChaosBag.vue'
import SandboxReveal from '@/arkham/ux/components/debug/SandboxReveal.vue'
import DebugCardDropHint from '@/arkham/ux/components/DebugCardDropHint.vue';
import DebugTokenPanel from '@/arkham/ux/components/DebugTokenPanel.vue';
import { cardDropHandlers, scenarioTarget } from '@/arkham/debugCardDrop';
import { cardDropInFlight } from '@/arkham/debugCardDrop'
import { isDiscardChoice, SPECTRAL_DECK_KEY } from '@/arkham/encounterPiles'
import ChaosBagWindow from '@/arkham/ux/components/ChaosBagWindow.vue';
import Agenda from '@/arkham/ux/components/Agenda.vue';
import Investigator from '@/arkham/ux/components/Investigator.vue';
import EnemyView from '@/arkham/ux/components/Enemy.vue';
import CardRow from '@/arkham/ux/components/CardRow.vue';
import KeyToken from '@/arkham/ux/components/Key.vue';
import PlayerTabs from '@/arkham/ux/components/PlayerTabs.vue';
import Connections from '@/arkham/ux/components/Connections.vue';
import RainOverlay from '@/arkham/components/RainOverlay.vue';
import SmokePuffLayer from '@/arkham/components/SmokePuffLayer.vue';
import { supportsHtmlInCanvas } from '@/arkham/droplets';
import { createRainAudio, type RainAudioInstance } from '@/arkham/rainAudio';
import MapMusicPlayer from '@/arkham/ux/components/MapMusicPlayer.vue';
import { useSoundsDisabled } from '@/composable/useSoundsDisabled';
import ScenarioCounters from '@/arkham/ux/components/ScenarioCounters.vue'
import PoolItem from '@/arkham/ux/components/PoolItem.vue';
import { chaosTokenImage } from '@/arkham/types/ChaosToken';
import { homebrewNamespaceOf, homebrewTotalsTokens } from '@/arkham/homebrewData';
import scenarioMetadata from '@/arkham/data/scenarios';
import SkillTestFocusModal from '@/arkham/ux/components/SkillTestFocusModal.vue';
import DamageSoakModal from '@/arkham/ux/components/DamageSoakModal.vue';
import AttackCutinRibbon from '@/arkham/ux/components/AttackCutinRibbon.vue';
import { useAttackCutin } from '@/arkham/composables/useAttackCutin';
import ScenarioDeck from '@/arkham/ux/components/ScenarioDeck.vue';
import CthulhuBoard from '@/arkham/ux/components/TheDrownedCity/CthulhuBoard.vue';
import LocationCell from '@/arkham/ux/components/LocationCell.vue';
import GroupItem from '@/arkham/ux/components/GroupItem.vue'
import { sameKeys, sameJson } from '@/arkham/ux/components/groupKeys'
import { isCthulhuBoardEnemyInPlay } from '@/arkham/components/TheDrownedCity/cthulhuBoard';
import ScenarioDebug from '@/arkham/components/ScenarioDebug.vue';
import CardsUnderIndicator from '@/arkham/ux/components/CardsUnderIndicator.vue';
import Story from '@/arkham/ux/components/Story.vue';
import Asset from '@/arkham/ux/components/Asset.vue';
import Location from '@/arkham/ux/components/Location.vue';
import TreacheryView from '@/arkham/ux/components/Treachery.vue';
import SealedChaosTokens from '@/arkham/ux/components/SealedChaosTokens.vue';
import { useGameChoices } from '@/arkham/composables/useGameChoices';
import { choiceIsAbout, isInertMessage, onlyChoicesAbout, provideActionHub, provideTableStatus } from '@/arkham/composables/useActionHub';
import type { InterpretedChoice } from '@/arkham/interpreter/types';
import { enemiesInVictoryDisplay } from '@/arkham/victoryDisplay';
import type { Question } from '@/arkham/types/Question';
import { provideBoardHighlight } from '@/arkham/composables/useBoardHighlight';
import PhaseAndReactionDock from '@/arkham/ux/components/PhaseAndReactionDock.vue';
import ActionCommandDock from '@/arkham/ux/components/ActionCommandDock.vue';
import ActionPickerModal from '@/arkham/ux/components/ActionPickerModal.vue';
import AgendaActAdvanceSpotlight from '@/arkham/ux/components/AgendaActAdvanceSpotlight.vue';
import GenericChoiceModal from '@/arkham/ux/components/GenericChoiceModal.vue';
import PressHint from '@/arkham/ux/components/PressHint.vue';
import TriggerFocusModal from '@/arkham/ux/components/TriggerFocusModal.vue';
import TargetPromptBar from '@/arkham/ux/components/TargetPromptBar.vue';
import { provideEnemyFirstFight } from '@/arkham/composables/useEnemyFirstFight';
import { provideSkillTestIntro } from '@/arkham/composables/useSkillTestIntro';
import SkillTestIntro from '@/arkham/ux/components/SkillTestIntro.vue';
import TurnIndicator from '@/arkham/ux/components/TurnIndicator.vue'
import ActionAnnouncer from '@/arkham/ux/components/ActionAnnouncer.vue'
import PeerFocusMarks from '@/arkham/ux/components/PeerFocusMarks.vue';
import InvestigatorHudDock from '@/arkham/ux/components/InvestigatorHudDock.vue';
import ScenarioTopBar from '@/arkham/ux/components/ScenarioTopBar.vue';
import FocusSurfaceBoundary from '@/arkham/ux/components/FocusSurfaceBoundary.vue';
import { setLocationOffset, resetLocationOffsets, updateGameRaw } from '@/arkham/api';
import { useDebug, scenarioHasDebugOptions } from '@/arkham/debug'
import * as DebugMove from '@/arkham/debugCardMove'
import * as DebugInPlay from '@/arkham/debugInPlay'
import { useCardStore } from '@/stores/cards'
import { storeToRefs } from 'pinia';
import { useI18n } from 'vue-i18n';
import { localizedInvestigatorName } from '@/arkham/investigatorName'
const { t, te } = useI18n();
/* Card-row titles arrive as English labels from the cards that open them
 * ("Cards Underneath") or as a scenario deck's key ("ExplorationDeck"). */
const cardRowLabel = (title: string) => {
  if (title === 'Cards Underneath') return t('gameUi.cardsUnderneath')
  const deck = `gameUi.scenarioDeck.${title}`
  return te(deck) ? t(deck) : title
}


// types
interface RefWrapper<T> {
  ref: ComputedRef<T>
}

const tarotCardBackground = `url(${imgsrc('background.jpg')})`

// Setup
export interface Props {
  game: Game
  scenario: Scenario
  playerId: string
  realityAcidLightDevoured?: boolean
  realityAcidLightActive?: boolean
}
const props = defineProps<Props>()
// What the template hands down; the script reads props.game.
const game = liveGame(() => props.game)
const allowCurvedPaths = computed(() => {
  const scenarioId = props.scenario.id.replace(/^c(?=:)/, '')
  return scenarioMetadata.find(metadata => metadata.id === scenarioId)?.allowCurvedPaths === true
})
const emit = defineEmits(['choose', 'update', 'toggleRealityAcidLight'])
const debug = useDebug()
const { addEntry, removeEntry } = useMenu()

const upgradeDeck = computed(() => Object.values(props.game.question).some((q) => q.tag === 'ChooseUpgradeDeck'))

// Shared protocol interpreter + bidirectional board highlight for all HUD & board views
const boardHighlight = provideBoardHighlight()
const actionHub = provideActionHub(() => props.game, () => props.playerId, boardHighlight)
// Whom the table waits on (turn indicator, tab lights): the backend's question, not the board's.
const backendQuestion = inject<Ref<Record<string, Question> | null>>('backendQuestion', ref(null))
provideTableStatus(() => props.game, () => props.playerId, () => backendQuestion.value, actionHub.hub)
// Board focus (A): shade everything, lift only the choices above the shade.
const focusKind = computed<'move' | 'fight' | null>(() => {
  const category = boardHighlight.activeCategory.value
  if (category === 'move' || category === 'fight') return category
  if (category === 'evade') return 'fight' // enemies are the choices, lit the same way
  if (category === 'investigate') return 'move' // locations are the choices, lit the same way
  // A picker's enemy, or a target prompt picked on the map (TargetPromptBar): the focused
  // cards are the choices, every other card on the map dims.
  return actionHub.activePickerEnemyId.value || boardHighlight.focusedTargetIds.value.size > 0 ? 'fight' : null
})

// emit helpers
const choose = async (idx: number) => {
  const picked = actionHub.hub.value.allChoices[idx]
  if (picked && !picked.isSkipOrDone) {
    const src =
      picked.sourceRef ?? (picked.actionCategory === 'playCard' ? picked.targetRef : null)
    if (src) actionHub.rememberActionSource(src)
  }
  emit('choose', idx)
}
provideEnemyFirstFight(() => props.game, () => props.playerId, choose)
provideSkillTestIntro()
const update = async (game: Game) => emit('update', game)

// Seat shown by InvestigatorHudDock; written only by PlayerTabs' selected tab
const selectedSeatPlayerId = ref<string>(props.playerId)
provide('selectedSeatPlayerId', selectedSeatPlayerId)

//Refs
const settingsStore = useSettings()

// Riddles and Rain. Only once EndSetup has run, so the rain starts with the
// scenario rather than over the setup screens. RainOverlay additionally
// requires html-in-canvas, without which it renders nothing and just passes the
// board through untouched.
// Only worth offering a switch where the effect can actually render; without
// html-in-canvas the drops have nothing to refract and RainOverlay draws
// nothing at all.
const rainSupported = supportsHtmlInCanvas()
const rainEnabled = ref(getGameLocalStorageItem(props.game.id, 'rainEnabled') !== 'false')

watch(rainEnabled, (value) => {
  setGameLocalStorageItem(props.game.id, 'rainEnabled', value ? 'true' : 'false')
})

const rainAvailable = computed(() =>
  props.game.scenario?.id === 'c09501' &&
  !props.game.inSetup &&
  rainSupported &&
  settingsStore.extraAnimations
)

const showRain = computed(() => rainAvailable.value && rainEnabled.value)

// Ambient rain, tied to the same switch as the visuals and to the global Sounds
// preference. Built lazily so no AudioContext exists for anyone who never sees
// the effect.
const { soundsDisabled } = useSoundsDisabled()
const rainAudioWanted = computed(() => showRain.value && !soundsDisabled.value)
let rainAudio: RainAudioInstance | null = null
let rainAudioUnavailable = false

watch(rainAudioWanted, (wanted) => {
  if (!wanted) {
    rainAudio?.stop()
    return
  }
  if (!rainAudio && !rainAudioUnavailable) {
    rainAudio = createRainAudio()
    rainAudioUnavailable = rainAudio === null
  }
  void rainAudio?.start()
}, { immediate: true })

onBeforeUnmount(() => {
  rainAudio?.destroy()
  rainAudio = null
})

// From the canvasui playground: slow, thin, sparse. Note this sits at the
// bottom of the effect's usable range — at intensity 0.2 the first rain layer,
// S(0.25, 0.75, intensity), is exactly zero, so only the second draws and its
// coverage lands right against the shader's hard S(0.3, 1.0) cull. Lower and
// the rain disappears rather than thinning; to reduce it further lower `scale`
// (drop count goes with its square) instead.
const rainOptions = {
  intensity: 0.45,
  speed: 0.4,
  // Density comes off `scale`, not `intensity`: intensity feeds the
  // S(0.25, 0.75) and S(0.0, 0.5) layer ramps, and dropping it switches whole
  // layers off rather than thinning them. Drop count goes with scale squared.
  scale: 0.28,
  staticDrops: 0.1,
  dropWidth: 0.8,
  fallSpeed: 0.6,
}
const { splitView } = storeToRefs(settingsStore)
const { toggleSplitView, setGameId } = settingsStore
const needsInit = ref(true)
const showChaosBag = ref(false)
const showOutOfPlay = ref(false)
const forcedShowOutOfPlay = ref(false)
const hollowedPopoverShown = ref(false)
const showScenarioDebugOptions = ref(false)
const realityAcidLightAnchor = ref<HTMLElement | null>(null)
const realityAcidLightRect = reactive({ left: 0, top: 0, width: 0, height: 0 })
const locationMap = ref<Element | null>(null)
const locationCardsContainer = ref<HTMLElement | null>(null)
const scrollerRef = ref<HTMLElement | null>(null)
const { containerStyle: attackContainerStyle, cameraStyle: attackCameraStyle } = useAttackCutin()
const hiddenLocationActionEdges = ref({ top: false, right: false, bottom: false, left: false })
const hasHiddenLocationActionEdge = computed(() => Object.values(hiddenLocationActionEdges.value).some(Boolean))
const viewingDiscard = ref(false)
const revealingCards = ref(false)
const cardRowTitle = ref("")
// Atlach Nacha specific refs
const previousRotation = ref(0)
const legsSet = ref(["legs1", "legs2", "legs3", "legs4"])

let legObserver: MutationObserver | null = null
let cosmicEmissaryObserver: MutationObserver | null = null
let cosmicEmissaryResizeObserver: ResizeObserver | null = null
let hiddenLocationActionObserver: MutationObserver | null = null
let hiddenLocationActionResizeObserver: ResizeObserver | null = null
let hiddenLocationActionRaf: number | null = null
let stagePan: { pointerId: number, startX: number, startY: number, scrollLeft: number, scrollTop: number, moved: boolean } | null = null
let suppressNextStageClick = false
let cosmicEmissaryCompactRequest: number | null = null
let cosmicEmissaryCompactForce = false

function updateRealityAcidLightRect() {
  const rect = (realityAcidLightAnchor.value ?? document.querySelector<HTMLElement>('.reality-acid-light-switch-anchor'))?.getBoundingClientRect()
  realityAcidLightRect.left = rect?.left ?? 0
  realityAcidLightRect.top = rect?.top ?? 0
  realityAcidLightRect.width = rect?.width ?? 0
  realityAcidLightRect.height = rect?.height ?? 0
}

function readStyleMapCache(key: string): Record<string, Record<string, string>> {
  try {
    const cached = JSON.parse(sessionStorage.getItem(key) ?? '{}') as Record<string, Record<string, string>>
    for (const style of Object.values(cached)) {
      const match = style.transform?.match(/^translate\(([^,]+),\s*([^\)]+)\)$/)
      if (match) {
        style.translate = `${match[1]} ${match[2]}`
        delete style.transform
      }
    }
    return cached
  } catch {
    return {}
  }
}

function writeStyleMapCache(key: string, value: Record<string, Record<string, string>>) {
  try {
    sessionStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Ignore storage failures; the in-memory ref still prevents normal update hops.
  }
}

const cosmicEmissaryEnemyStylesCacheKey = gameLocalStorageKey(props.game.id, 'cosmicEmissaryEnemyStyles')
const cosmicEmissaryLocationCellStylesCacheKey = gameLocalStorageKey(props.game.id, 'cosmicEmissaryLocationCellStyles')
const cosmicEmissaryAnimationSettingKey = gameLocalStorageKey(props.game.id, 'enableCosmicEmissaryAnimation')
const cachedCosmicEmissaryEnemyStyles = readStyleMapCache(cosmicEmissaryEnemyStylesCacheKey)
const cachedCosmicEmissaryLocationCellStyles = readStyleMapCache(cosmicEmissaryLocationCellStylesCacheKey)
const cosmicEmissaryEnemyStyles = ref<Record<string, Record<string, string>>>(cachedCosmicEmissaryEnemyStyles)
const cosmicEmissaryLocationCellStyles = ref<Record<string, Record<string, string>>>(cachedCosmicEmissaryLocationCellStyles)
const cosmicEmissaryFormationHasMeasured = ref(Object.keys(cachedCosmicEmissaryEnemyStyles).length > 0)
const enableCosmicEmissaryAnimation = ref(
  getGameLocalStorageItem(props.game.id, 'enableCosmicEmissaryAnimation') === null
    ? getGameLocalStorageItem(props.game.id, 'disableCosmicEmissaryAnimation') !== 'true'
    : getGameLocalStorageItem(props.game.id, 'enableCosmicEmissaryAnimation') !== 'false'
)
// No zoom saved: the map starts as wide as a phone's narrow --card-width would have drawn it, now that
// its cards keep a wide screen's size (--map-card-width, tokens.css): about 0.5 on a phone, 1 on a PC.
function defaultMapZoom(): number {
  const probe = document.createElement('div')
  probe.style.cssText = 'position:absolute;visibility:hidden;width:var(--card-width);height:var(--map-card-width)'
  document.body.appendChild(probe)
  const { width, height } = probe.getBoundingClientRect()
  probe.remove()
  return height > 0 ? Math.min(1, parseFloat((width / height).toFixed(3))) : 1
}
const startZoom = defaultMapZoom()
const locationsZoom = ref(parseFloat(getGameLocalStorageItem(props.game.id, 'locationsZoom') ?? String(startZoom)))
/* Until the player zooms by hand (a zoom is saved), a small map on a phone is drawn as large as the
 * view holds, up to a wide screen's size: one place at 0.5 was a stamp in an empty screen. Never
 * smaller than the start zoom. It follows the grid's size, so a reload gives the same zoom. */
let fittedZoom = startZoom
function fitMapZoom() {
  const s = scrollerRef.value
  const grid = mapGrid()
  if (!s || !grid?.offsetWidth || zoomBusy() || getGameLocalStorageItem(props.game.id, 'locationsZoom') !== null) return
  // Room each side for one card: an enemy engaged at an edge place hangs out of the grid.
  const room = 2 * parseFloat(getComputedStyle(grid).getPropertyValue('--scene-enemy-width'))
  const fit = Math.min(s.clientWidth / (grid.offsetWidth + room), s.clientHeight / (grid.offsetHeight + room))
  fittedZoom = parseFloat(Math.min(1, Math.max(startZoom, fit)).toFixed(3))
  locationsZoom.value = fittedZoom
}
// Persisted alongside locationsZoom: a remount with the zoom restored but the toggle reset
// would make the next double-tap zoom "in" again instead of back out.
const doubleZoomActive = ref(getGameLocalStorageItem(props.game.id, 'doubleZoomActive') === 'true')
const doubleZoomPrevValue = ref(parseFloat(getGameLocalStorageItem(props.game.id, 'doubleZoomPrevValue') ?? '1'))
const doubleZoomPrevScroll = {
  left: parseFloat(getGameLocalStorageItem(props.game.id, 'doubleZoomPrevScrollLeft') ?? '0'),
  top: parseFloat(getGameLocalStorageItem(props.game.id, 'doubleZoomPrevScrollTop') ?? '0'),
}
const DOUBLE_ZOOM_LEVEL = 3

function setDoubleZoomActive(active: boolean) {
  if (doubleZoomActive.value === active) return
  doubleZoomActive.value = active
  setGameLocalStorageItem(props.game.id, 'doubleZoomActive', String(active))
}
watch(locationsZoom, async (value) => {
  // A pinch or an ease places the map itself on every frame and saves once at its end (settleZoom).
  if (zoomBusy()) return
  if (value !== fittedZoom) setGameLocalStorageItem(props.game.id, 'locationsZoom', String(value))
  await updateScrollMargins()
})

function zoomStep(value: number): number {
  const center = 1.5  // peak step around the middle of the normal range
  const sigma = 1.0  // controls how quickly the step tapers off
  const max = 0.15
  const min = 0.01
  return Math.max(min, max * Math.exp(-Math.pow(value - center, 2) / (2 * sigma * sigma)))
}

// Zooming by hand takes over from the double-tap toggle, whose saved level is now stale.
function increaseZoom() {
  setDoubleZoomActive(false)
  const z = zoomTarget()
  easeZoomTo(parseFloat((z + zoomStep(z)).toFixed(3)))
}

function decreaseZoom() {
  setDoubleZoomActive(false)
  const z = zoomTarget()
  easeZoomTo(parseFloat(Math.max(0.01, z - zoomStep(z)).toFixed(3)))
}

const locationsUnlocked = ref(false)
const locationsFullscreen = ref(false)
function onFullscreenKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && locationsFullscreen.value) {
    locationsFullscreen.value = false
  }
}
// Every location moved by the active drag -- a whole group's members, or the one
// ungrouped location.
const draggingLocationIds = ref<string[]>([])
// Optimistic offsets after a drop, kept until the server echoes them back.
// Stored in canonical (rotationSteps=0) coordinates, same as the backend.
const pendingOffsets = ref<Record<string, { x: number, y: number }>>({})

// Plain (non-reactive) drag state. Mutated on every pointermove without
// triggering Vue re-renders; the live drag visual is applied via direct DOM.
type DragInternal = {
  // A grouped location never moves alone: the group's box is one unit, so a drag
  // started on any member carries every member.
  locationIds: string[]
  elements: HTMLElement[]
  pointerId: number
  startX: number
  startY: number
  // Canonical base offset (matches what's stored on the backend).
  baseCanonicalX: number
  baseCanonicalY: number
  // Pre-drag screen-space offset = displayOffset(base).
  baseScreenX: number
  baseScreenY: number
  // Updated canonical offset after current drag delta (used by Vue fallback
  // path if a mid-drag render happens).
  canonicalFinalX: number
  canonicalFinalY: number
  // Capture rotation at start so mid-drag rotation changes don't desync.
  rotationAtStart: number
  moved: boolean
}
let dragInternal: DragInternal | null = null
const DRAG_THRESHOLD_PX = 3

// Measured location-cell dimensions (in unscaled CSS px). Updated after layout
// changes so the rotation math can compensate for non-square cells: the grid
// reshuffles via grid-template-areas (cells don't visually rotate), so a
// "1 cell right" displacement before rotation isn't the same pixel distance as
// "1 cell down" after rotation when cells aren't square.
const cellDimensions = ref<{ w: number, h: number }>({ w: 1, h: 1 })

function updateCellDimensions() {
  nextTick(() => {
    const cell = document.querySelector('.location-cell') as HTMLElement | null
    if (!cell) return
    const rect = cell.getBoundingClientRect()
    const zoom = locationsZoom.value || 1
    if (rect.width > 0 && rect.height > 0) {
      cellDimensions.value = { w: rect.width / zoom, h: rect.height / zoom }
    }
  })
}

// Screen-space 90° CW rotation in pixels, with aspect-ratio correction so
// "N cells worth of horizontal pixels" maps to "N cells worth of vertical
// pixels" after rotation (and vice versa). For square cells this reduces to
// the plain (-y, x) matrix; for rectangular cells it preserves the visual
// relationship between cells across rotations. 180° always yields (-x, -y)
// regardless of aspect ratio, which is why 180° looked right with the naive
// matrix while 90°/270° looked off.
function rotateOffset(off: { x: number, y: number }, steps: number): { x: number, y: number } {
  const k = ((steps % 4) + 4) % 4
  const { w, h } = cellDimensions.value
  const ratio = w > 0 && h > 0 ? w / h : 1
  let { x, y } = off
  for (let i = 0; i < k; i++) {
    const nx = -y * ratio
    const ny = x / ratio
    x = nx; y = ny
  }
  return { x, y }
}

const locationOffsets = computed<Record<string, { x: number, y: number }>>(() => {
  // Iterate props.game.locations directly so this computed doesn't depend on
  // the `locations` ref (which is declared later in this setup script and
  // would otherwise TDZ when the watch below registers its source eagerly).
  const offsets: Record<string, { x: number, y: number }> = {}
  for (const loc of Object.values(props.game.locations)) {
    for (const m of loc.modifiers ?? []) {
      if (m.type.tag !== 'UIModifier') continue
      const c = m.type.contents as any
      if (c && typeof c === 'object' && c.tag === 'Positioned') {
        offsets[loc.id] = { x: c.x, y: c.y }
      }
    }
  }
  return offsets
})

const locationGridOffsets = computed<Record<string, { column: number, row: number }>>(() => {
  const offsets: Record<string, { column: number, row: number }> = {}
  for (const loc of Object.values(props.game.locations)) {
    for (const m of loc.modifiers ?? []) {
      if (m.type.tag !== 'UIModifier') continue
      const c = m.type.contents as any
      if (c && typeof c === 'object' && c.tag === 'GridOffset') {
        offsets[loc.id] = { column: c.columnOffset, row: c.rowOffset }
      }
    }
  }
  return offsets
})

/* Location groups: several locations drawn inside one box, with connections routed to
 * the box rather than to each member — every member of a Red Sunrise row connects to
 * every member of the row below, so a flat map draws a dozen lines where one belongs.
 *
 * The scenario's layout names a group ONCE, with that label spanning as many columns as
 * the group needs. The box is that named area and runs its own grid inside, so members
 * are placed by the grid rather than nudged into position. The backend hands us each
 * member's slot index, so the arrangement is stable across reloads, undo and replay. */
const locationGroupMembers = computed<Record<string, typeof locations.value>>(() => {
  const byKey: Record<string, typeof locations.value> = {}
  for (const loc of locations.value) {
    if (!loc.group) continue
    if (!byKey[loc.group.key]) byKey[loc.group.key] = []
    byKey[loc.group.key].push(loc)
  }
  for (const key of Object.keys(byKey)) {
    byKey[key].sort((a, b) => (a.group?.index ?? 0) - (b.group?.index ?? 0))
  }
  return byKey
})

const locationGroupLayouts = computed<Record<string, GroupLayout>>(() =>
  Object.fromEntries((props.scenario.locationGroups ?? []).map(g => [g.key, g.layout]))
)

/* The grid template actually in effect, parsed back out of `gridAreas` so it already
 * reflects rotation, barrier columns, and whether the layout was authored or generated
 * from grid positions. */
const effectiveGridRows = computed<string[][]>(() => {
  const areas = gridAreas.value
  if (!areas) return []
  return [...areas.matchAll(/"([^"]*)"/g)].map(m => m[1].trim().split(/\s+/))
})

const locationGroupBoxes = computed(() => {
  const rows = effectiveGridRows.value
  const named = new Set(rows.flat())

  return Object.entries(locationGroupMembers.value).map(([key, members]) => {
    const layout = locationGroupLayouts.value[key] ?? 'GroupRow'
    const columns =
      layout === 'GroupColumn' ? 1
      : layout === 'GroupRow' ? members.length
      : Math.ceil(Math.sqrt(Math.max(1, members.length)))

    const style: Record<string, string> = {
      'grid-template-columns': `repeat(${Math.max(1, columns)}, auto)`,
    }

    /* A group moves as one unit, so the drag offset rides on the box rather than on
     * each member -- otherwise the members would slide out of their own frame. The
     * offset is still stored per-location; read it off the first member. */
    const off = rotateOffset(effectiveOffset(members[0].id), rotationSteps.value)
    if (off.x !== 0 || off.y !== 0) style.transform = `translate(${off.x}px, ${off.y}px)`

    if (named.has(key)) {
      style['grid-area'] = key
    } else {
      /* A game set up before the scenario named its groups still carries the layout the
       * grid generated from positions. Fall back to spanning where the members' own
       * cells sit, so those saves keep rendering. */
      let rowStart = Infinity, rowEnd = -1, colStart = Infinity, colEnd = -1
      const areaNames = new Set(members.map(m => m.label))
      rows.forEach((row, r) => {
        row.forEach((cell, c) => {
          if (!areaNames.has(cell)) return
          rowStart = Math.min(rowStart, r); rowEnd = Math.max(rowEnd, r)
          colStart = Math.min(colStart, c); colEnd = Math.max(colEnd, c)
        })
      })
      if (rowEnd >= 0) {
        style['grid-row'] = `${rowStart + 1} / ${rowEnd + 2}`
        style['grid-column'] = `${colStart + 1} / ${colEnd + 2}`
      }
    }

    return { key, members, style }
  })
})

/** Locations the outer grid places directly, i.e. everything not inside a box. */
const ungroupedLocations = computed(() => locations.value.filter(l => !l.group))

/* What the map's TransitionGroup reads: the key of each child, the same arrays while
 * unchanged (GroupItem.vue). Each list as the template had it. */
const mapKeys = computed<Record<string, string[]>>((prev) => {
  const next: Record<string, string[]> = {
    boxes: locationGroupBoxes.value.map((b) => b.key),
    locations: ungroupedLocations.value.map((l) => l.id),
    enemies: enemiesAsLocations.value.map((e) => e.id),
    stories: gridStories.value.map((e) => e.story.id),
    concealed: gridConcealed.value.map((g) => `${g.position.x}-${g.position.y}`),
    barriers: barriers.value ? Object.keys(barriers.value) : [],
    unused: props.scenario.usesGrid ? unusedLabels.value : [],
  }
  if (!prev) return next
  const kept = Object.fromEntries(Object.entries(next).map(([k, v]) => [k, sameKeys(prev[k], v)]))
  return Object.keys(kept).every((k) => kept[k] === prev[k]) ? prev : kept
})

const hasAnyOffset = computed(() =>
  Object.keys(locationOffsets.value).length > 0
    || Object.keys(pendingOffsets.value).length > 0
)

// Padding to extend the scroll area so dragged locations near the edges
// aren't clipped. Transforms don't expand the parent's layout box, so we
// measure each moved cell's actual displaced position against the grid's
// content bounds and only add padding for real overflow — a location moved
// "into" the grid (e.g. a bottom-row cell nudged up) shouldn't grow padding.
const layoutPadding = ref({ left: 0, right: 0, top: 0, bottom: 0 })

// A card placed *between* two locations (Broken Couplings) is drawn centred on
// the connection, so the default gutter leaves it sitting on top of both cards
// and everything they hold. Widen every gutter while such a card is in play --
// it is 70px in grid coordinates, so this clears it with room on either side.
const gridGap = computed(() =>
  Object.values(props.game.treacheries).some(t => t.placement.tag === 'BetweenLocations') ? 110 : 20
)

async function updateLayoutPadding() {
  await nextTick()
  const grid = (locationMap.value as any)?.$el ?? locationMap.value as HTMLElement | null
  if (!grid) return

  const current = layoutPadding.value
  const allOffsets: Record<string, { x: number, y: number }> = {}
  const offsetLocationIds = new Set([
    ...Object.keys(locationOffsets.value),
    ...Object.keys(pendingOffsets.value),
    ...Object.keys(locationGridOffsets.value),
  ])
  for (const id of offsetLocationIds) {
    const userOffset = pendingOffsets.value[id] ?? locationOffsets.value[id] ?? { x: 0, y: 0 }
    const gridOffset = locationGridOffsets.value[id] ?? { column: 0, row: 0 }
    allOffsets[id] = {
      x: userOffset.x + gridOffset.column * (cellDimensions.value.w + gridGap.value),
      y: userOffset.y + gridOffset.row * (cellDimensions.value.h + gridGap.value),
    }
  }

  if (offsetLocationIds.size === 0) {
    if (current.left || current.right || current.top || current.bottom) {
      layoutPadding.value = { left: 0, right: 0, top: 0, bottom: 0 }
    }
    return
  }

  const contentWidth = grid.clientWidth - current.left - current.right
  const contentHeight = grid.clientHeight - current.top - current.bottom

  let left = 0, right = 0, top = 0, bottom = 0
  const cells = grid.querySelectorAll('.location-cell[data-location-id]') as NodeListOf<HTMLElement>
  for (const cell of cells) {
    const id = cell.dataset.locationId
    if (!id) continue
    const offset = allOffsets[id]
    if (!offset) continue

    const rot = rotateOffset(offset, rotationSteps.value)
    // offsetLeft/offsetTop are relative to the offset parent's border box and
    // ignore CSS transforms, so they give us the cell's natural grid position
    // *including* the grid's current padding — subtract it to get content-area
    // coords, which are stable across padding updates.
    const cellLeft = cell.offsetLeft - current.left + rot.x
    const cellTop = cell.offsetTop - current.top + rot.y
    const cellRight = cellLeft + cell.offsetWidth
    const cellBottom = cellTop + cell.offsetHeight

    if (cellLeft < 0) left = Math.max(left, -cellLeft)
    if (cellTop < 0) top = Math.max(top, -cellTop)
    if (cellRight > contentWidth) right = Math.max(right, cellRight - contentWidth)
    if (cellBottom > contentHeight) bottom = Math.max(bottom, cellBottom - contentHeight)
  }

  if (left !== current.left || right !== current.right || top !== current.top || bottom !== current.bottom) {
    layoutPadding.value = { left, right, top, bottom }
  }
}

// Returns the CANONICAL offset for a location (server-side coordinate frame).
function effectiveOffset(locationId: string): { x: number, y: number } {
  if (dragInternal && dragInternal.moved && dragInternal.locationIds.includes(locationId)) {
    return { x: dragInternal.canonicalFinalX, y: dragInternal.canonicalFinalY }
  }
  return pendingOffsets.value[locationId] ?? locationOffsets.value[locationId] ?? { x: 0, y: 0 }
}

// Returns only the user-offset transform. Grid placement lives on the wrapper
// `.location-cell` so Vue's TransitionGroup FLIP can animate the wrapper
// without clobbering this transform during rotation reshuffles.
function locationOffsetStyle(location: { id: string }) {
  const userOffset = effectiveOffset(location.id)
  const gridOffset = locationGridOffsets.value[location.id] ?? { column: 0, row: 0 }
  const canonical = {
    x: userOffset.x + gridOffset.column * (cellDimensions.value.w + gridGap.value),
    y: userOffset.y + gridOffset.row * (cellDimensions.value.h + gridGap.value),
  }
  // Apply the user's current rotation so the offset moves with the rotated
  // layout instead of staying in absolute screen space.
  const off = rotateOffset(canonical, rotationSteps.value)
  return off.x !== 0 || off.y !== 0 ? { transform: `translate(${off.x}px, ${off.y}px)` } : undefined
}

function onLocationPointerDown(event: PointerEvent, location: { id: string, group?: { key: string } | null }) {
  if (!locationsUnlocked.value) return
  event.preventDefault()
  event.stopPropagation()
  const element = event.currentTarget as HTMLElement | null
  if (!element) return
  const box = location.group ? element.closest('.location-group') as HTMLElement | null : null
  const members = location.group && box ? locationGroupMembers.value[location.group.key] : null
  const locationIds = members?.length ? members.map(m => m.id) : [location.id]
  const elements = box ? [box] : [element]
  // One base for the whole group, so members that somehow drifted apart converge.
  const baseCanonical = effectiveOffset(locationIds[0])
  const baseScreen = rotateOffset(baseCanonical, rotationSteps.value)
  dragInternal = {
    locationIds,
    elements,
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    baseCanonicalX: baseCanonical.x,
    baseCanonicalY: baseCanonical.y,
    baseScreenX: baseScreen.x,
    baseScreenY: baseScreen.y,
    canonicalFinalX: baseCanonical.x,
    canonicalFinalY: baseCanonical.y,
    rotationAtStart: rotationSteps.value,
    moved: false,
  }
  window.addEventListener('pointermove', onWindowPointerMove, { passive: true })
  window.addEventListener('pointerup', onWindowPointerUp, { passive: true })
  window.addEventListener('pointercancel', onWindowPointerUp, { passive: true })
}

function onWindowPointerMove(event: PointerEvent) {
  if (!dragInternal || dragInternal.pointerId !== event.pointerId) return
  const zoom = locationsZoom.value || 1
  const screenDx = (event.clientX - dragInternal.startX) / zoom
  const screenDy = (event.clientY - dragInternal.startY) / zoom
  if (!dragInternal.moved
    && Math.hypot(event.clientX - dragInternal.startX, event.clientY - dragInternal.startY) > DRAG_THRESHOLD_PX) {
    dragInternal.moved = true
    draggingLocationIds.value = dragInternal.locationIds
  }
  if (dragInternal.moved) {
    // Live visual: screen-space delta on top of pre-drag screen position.
    const screenX = dragInternal.baseScreenX + screenDx
    const screenY = dragInternal.baseScreenY + screenDy
    for (const el of dragInternal.elements) {
      el.style.transform = `translate(${screenX}px, ${screenY}px)`
    }
    // Mirror it in canonical coords (inverse rotation) for commit + fallback.
    const canonicalDelta = rotateOffset({ x: screenDx, y: screenDy }, -dragInternal.rotationAtStart)
    dragInternal.canonicalFinalX = dragInternal.baseCanonicalX + canonicalDelta.x
    dragInternal.canonicalFinalY = dragInternal.baseCanonicalY + canonicalDelta.y
  }
}

function onWindowPointerUp(event: PointerEvent) {
  if (!dragInternal || dragInternal.pointerId !== event.pointerId) return
  const drag = dragInternal
  dragInternal = null
  window.removeEventListener('pointermove', onWindowPointerMove)
  window.removeEventListener('pointerup', onWindowPointerUp)
  window.removeEventListener('pointercancel', onWindowPointerUp)
  draggingLocationIds.value = []
  if (!drag.moved) return
  // Stash the drop position before the next render so the inline style stays
  // at the drop point until the server echoes the new modifier back.
  const dropped = { x: drag.canonicalFinalX, y: drag.canonicalFinalY }
  pendingOffsets.value = {
    ...pendingOffsets.value,
    ...Object.fromEntries(drag.locationIds.map(id => [id, dropped])),
  }
  nextTick(() => window.dispatchEvent(new Event('arkham-location-layout-change')))
  // The offset stays per-location on the backend; a group just writes the same
  // one to every member, so each member's own cell carries it for the padding math.
  void Promise.all(drag.locationIds.map(id =>
    setLocationOffset(props.game.id, id, dropped.x, dropped.y)
  )).finally(() => nextTick(() => window.dispatchEvent(new Event('arkham-location-layout-change'))))
}

// Drop a pending entry once the server's modifier confirms it.
watch(locationOffsets, (newServer) => {
  if (Object.keys(pendingOffsets.value).length === 0) return
  const next = { ...pendingOffsets.value }
  let changed = false
  for (const id of Object.keys(next)) {
    const server = newServer[id]
    if (server && Math.abs(server.x - next[id].x) < 0.5 && Math.abs(server.y - next[id].y) < 0.5) {
      delete next[id]
      changed = true
    }
  }
  if (changed) {
    pendingOffsets.value = next
    nextTick(() => window.dispatchEvent(new Event('arkham-location-layout-change')))
  }
}, { deep: true })

function cancelActiveDrag() {
  if (!dragInternal) return
  window.removeEventListener('pointermove', onWindowPointerMove)
  window.removeEventListener('pointerup', onWindowPointerUp)
  window.removeEventListener('pointercancel', onWindowPointerUp)
  for (const el of dragInternal.elements) el.style.transform = ''
  dragInternal = null
  draggingLocationIds.value = []
}

function toggleLocationsUnlocked() {
  locationsUnlocked.value = !locationsUnlocked.value
  if (!locationsUnlocked.value) cancelActiveDrag()
  nextTick(() => window.dispatchEvent(new Event('arkham-location-layout-change')))
}

function suppressLocationInteractionWhenUnlocked(event: MouseEvent) {
  if (!locationsUnlocked.value) return
  event.preventDefault()
  event.stopPropagation()
  event.stopImmediatePropagation()
}

function clearCosmicEmissaryCompactStyles() {
  cosmicEmissaryEnemyStyles.value = {}
  cosmicEmissaryLocationCellStyles.value = {}
  sessionStorage.removeItem(cosmicEmissaryEnemyStylesCacheKey)
  sessionStorage.removeItem(cosmicEmissaryLocationCellStylesCacheKey)
  cosmicEmissaryFormationHasMeasured.value = false
}

function resetLocationsLayout() {
  if (!hasAnyOffset.value) return
  pendingOffsets.value = {}
  if (props.scenario.id === 'c10651') clearCosmicEmissaryCompactStyles()
  void resetLocationOffsets(props.game.id).finally(() => {
    if (props.scenario.id === 'c10651') {
      requestCosmicEmissaryCompact(true)
      setTimeout(() => requestCosmicEmissaryCompact(true), 100)
      setTimeout(() => requestCosmicEmissaryCompact(true), 500)
    }
  })
}

let holdTimer: ReturnType<typeof setTimeout> | null = null
let holdInterval: ReturnType<typeof setInterval> | null = null

function startHold(action: () => void) {
  action()
  holdTimer = setTimeout(() => {
    holdInterval = setInterval(action, 80)
  }, 400)
}

function stopHold() {
  if (holdTimer !== null) { clearTimeout(holdTimer); holdTimer = null }
  if (holdInterval !== null) { clearInterval(holdInterval); holdInterval = null }
}

function requestCosmicEmissaryCompact(force = false) {
  cosmicEmissaryCompactForce = cosmicEmissaryCompactForce || force
  if (cosmicEmissaryCompactRequest !== null) return
  cosmicEmissaryCompactRequest = requestAnimationFrame(() => {
    const shouldForce = cosmicEmissaryCompactForce
    cosmicEmissaryCompactForce = false
    cosmicEmissaryCompactRequest = null
    compactCosmicEmissaryFormation(shouldForce)
  })
}


function updateCosmicEmissaryAnimationSetting(value: string | null) {
  enableCosmicEmissaryAnimation.value = value !== 'false'
  nextTick(() => compactCosmicEmissaryFormation())
}

const onCosmicEmissaryStorage = (event: StorageEvent) => {
  if (event.key === cosmicEmissaryAnimationSettingKey) updateCosmicEmissaryAnimationSetting(event.newValue)
}

const onCosmicEmissarySettingChange = (event: Event) => {
  const detail = (event as CustomEvent<{ key?: string, value?: string }>).detail
  if (detail?.key === cosmicEmissaryAnimationSettingKey) updateCosmicEmissaryAnimationSetting(detail.value ?? null)
}

function proxyClippedLocationClick(event: MouseEvent) {
  if (event.defaultPrevented || event.button !== 0) return

  const target = event.target as HTMLElement | null
  if (!target?.closest('.location-cards-container')) return
  if (target.closest('.location-cell, .draggable, button, a, input, select, textarea, [role="button"]')) return

  const cell = [...document.querySelectorAll<HTMLElement>('.location-cell--can-interact')]
    .find((el) => {
      const rects = [el, ...el.querySelectorAll<HTMLElement>('.location-wrapper, .location, .card-frame')]
        .map((node) => node.getBoundingClientRect())
        .filter((rect) => rect.width > 0 && rect.height > 0)

      return rects.some((rect) => event.clientX >= rect.left
        && event.clientX <= rect.right
        && event.clientY >= rect.top
        && event.clientY <= rect.bottom)
    })

  if (!cell) return

  const clickTarget = cell.querySelector<HTMLElement>('.card-frame') ?? cell.querySelector<HTMLElement>('.location') ?? cell
  event.preventDefault()
  event.stopPropagation()
  clickTarget.dispatchEvent(new MouseEvent('click', {
    bubbles: true,
    cancelable: true,
    clientX: event.clientX,
    clientY: event.clientY,
    ctrlKey: event.ctrlKey,
    shiftKey: event.shiftKey,
    altKey: event.altKey,
    metaKey: event.metaKey,
  }))
}

/* The map can always be dragged, even when it fits, until it covers only a third of the view, on
 * either axis: a list or pill over the board may cover a place, and the player moves the map out
 * from under it. The room is a margin around the map stage of two thirds of the view per axis, so the
 * travel is the same in both directions whatever the map's shape (a room tied to the map would
 * let a short map in a wide view barely move up or down). Scrollbars hidden; panning, wheel
 * scrolling and every scroll-based helper keep working as before.
 * When the map or the view changes size, the map's centre keeps its offset from the view's centre
 * (0 at first = centred), as the flex centring used to keep it centred. The centre is the grid's,
 * not the stage's: the stage's side rooms differ (the music player's at the right), and centring
 * it left the places far to the left of the view. The offset is read from
 * the sizes cached at the last placement and the scroll position now, so a scroll itself costs
 * nothing here (no scroll listener, no layout read per frame). */
let mapPlaced: { x: number, y: number, cw: number, ch: number } | null = null
let mapSlack = { x: 0, y: 0 }
function keepMapPlace() {
  const s = scrollerRef.value
  const grid = mapGrid()
  if (!s || !grid) return
  const offset = mapPlaced
    ? { x: mapPlaced.x - s.scrollLeft - mapPlaced.cw / 2, y: mapPlaced.y - s.scrollTop - mapPlaced.ch / 2 }
    : { x: 0, y: 0 }
  const slack = { x: Math.round((s.clientWidth * 2) / 3), y: Math.round((s.clientHeight * 2) / 3) }
  if (slack.x !== mapSlack.x || slack.y !== mapSlack.y) {
    mapSlack = slack
    s.style.setProperty('--map-slack-x', `${slack.x}px`)
    s.style.setProperty('--map-slack-y', `${slack.y}px`)
  }
  // Only when the place moved: setting the scroll cancels a smooth scroll under way (a playback
  // bringing its row into view), and a size change that keeps the place needs nothing.
  const view = s.getBoundingClientRect()
  const map = grid.getBoundingClientRect()
  // The grid's centre in the scroller's own coordinates.
  const x = map.left + map.width / 2 - view.left + s.scrollLeft
  const y = map.top + map.height / 2 - view.top + s.scrollTop
  const left = x - s.clientWidth / 2 - offset.x
  const top = y - s.clientHeight / 2 - offset.y
  if (Math.abs(left - s.scrollLeft) > 1) s.scrollLeft = left
  if (Math.abs(top - s.scrollTop) > 1) s.scrollTop = top
  mapPlaced = { x, y, cw: s.clientWidth, ch: s.clientHeight }
}
/* The grid's size changes whenever a cell comes or goes -- a location revealed mid-game is drawn
 * only once its playback reaches it, after the `locations` watch has run -- so its zoom margins
 * (updateScrollMargins) follow its own size. Stale, a zoomed-in grid overflows the stage: the
 * music player past its edge then sits over the last column. Margins don't change the box
 * observed, so this doesn't loop. */
let gridSizeObserver: ResizeObserver | null = null
watch(locationMap, (m) => {
  gridSizeObserver?.disconnect()
  const grid = (m as { $el?: Element } | null)?.$el ?? m
  if (!(grid instanceof Element)) return
  gridSizeObserver ??= new ResizeObserver(() => {
    fitMapZoom()
    void updateScrollMargins()
  })
  gridSizeObserver.observe(grid)
}, { flush: 'post' })
onBeforeUnmount(() => gridSizeObserver?.disconnect())

let mapPlaceObserver: ResizeObserver | null = null
watch(scrollerRef, (s) => {
  mapPlaceObserver?.disconnect()
  if (!s) return
  mapPlaceObserver ??= new ResizeObserver(keepMapPlace)
  mapPlaceObserver.observe(s)
  const stage = s.querySelector('.location-cards-stage')
  if (stage) mapPlaceObserver.observe(stage, { box: 'border-box' })
}, { flush: 'post' })

function onStagePointerDown(event: PointerEvent) {
  // A finger's drag is the browser's own scroll: it ends in pointercancel and no click, so
  // the click a drag would swallow never comes. A new press starts clean, never eating its tap.
  suppressNextStageClick = false
  if (event.button !== 0) return
  const scroller = scrollerRef.value
  if (!scroller) return
  const target = event.target as HTMLElement | null
  if (target?.closest([
    'button',
    'a',
    'input',
    'select',
    'textarea',
    '[role="button"]',
    '.card',
    '.card-frame',
    '.enemy',
    '.enemy--outer',
    '.swarm-button-wrap',
    '.v-popper__popper',
  ].join(', '))) return

  // Do NOT capture the pointer here. Capturing on pointerdown retargets the
  // browser-synthesized click to the scroller, swallowing clicks on any board
  // element that hasn't handled the pointerdown itself. We only capture once a
  // real drag begins (see onStagePointerMove), so a stationary click always
  // reaches whatever it lands on.
  // The playback leaves the map alone while it is held (boardAnchor.ts's revealPlaybackAnchor).
  scroller.dataset.panning = ''
  stagePan = {
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    scrollLeft: scroller.scrollLeft,
    scrollTop: scroller.scrollTop,
    moved: false,
  }
}

function onStagePointerMove(event: PointerEvent) {
  if (!stagePan || stagePan.pointerId !== event.pointerId) return
  const scroller = scrollerRef.value
  if (!scroller) return
  const dx = event.clientX - stagePan.startX
  const dy = event.clientY - stagePan.startY
  if (!stagePan.moved && Math.hypot(dx, dy) > DRAG_THRESHOLD_PX) {
    stagePan.moved = true
    // Capture now that this is a real drag, so we keep receiving move/up events
    // even if the pointer leaves the scroller. A click that never dragged is
    // never captured, so it isn't swallowed.
    scroller.setPointerCapture(event.pointerId)
  }
  if (!stagePan.moved) return
  event.preventDefault()
  scroller.scrollLeft = stagePan.scrollLeft - dx
  scroller.scrollTop = stagePan.scrollTop - dy
}

function onStagePointerUp(event: PointerEvent) {
  if (!stagePan || stagePan.pointerId !== event.pointerId) return
  const scroller = scrollerRef.value
  if (scroller?.hasPointerCapture(event.pointerId)) scroller.releasePointerCapture(event.pointerId)
  if (scroller) delete scroller.dataset.panning
  suppressNextStageClick = stagePan.moved
  stagePan = null
}

function onStageClick(event: MouseEvent) {
  if (!suppressNextStageClick) return
  suppressNextStageClick = false
  event.preventDefault()
  event.stopPropagation()
}

/* Two fingers on a touch screen zoom the map about their midpoint, and the map point first under
 * it stays under it, so the same gesture also pans. One finger stays the browser's own scroll;
 * the scroller's touch-action (pan-x pan-y) keeps the page itself from zooming. */
const PINCH_ZOOM_MIN = 0.25
const PINCH_ZOOM_MAX = 6  // the zoom slider's range
let pinch: { dist: number, zoom: number, natX: number, natY: number } | null = null
const mapGrid = () => ((locationMap.value as any)?.$el ?? locationMap.value) as HTMLElement | null
function touchPair(t: TouchList) {
  const a = t[0]!, b = t[1]!
  return { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2, d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1 }
}
function onStageTouchStart(event: TouchEvent) {
  const scroller = scrollerRef.value
  const grid = mapGrid()
  if (event.touches.length !== 2 || !scroller || !grid) return
  // The first finger's pointerdown started a pan (onStagePointerDown); the pinch moves the map now.
  stagePan = null
  stopZoomEase()
  holdZoom()
  const m = touchPair(event.touches)
  const r = grid.getBoundingClientRect()
  const z = locationsZoom.value || 1
  pinch = { dist: m.d, zoom: z, natX: (m.x - r.left) / z, natY: (m.y - r.top) / z }
  scroller.dataset.panning = ''
  setDoubleZoomActive(false)
}
async function onStageTouchMove(event: TouchEvent) {
  const p = pinch
  if (!p || event.touches.length !== 2) return
  if (event.cancelable) event.preventDefault()
  const m = touchPair(event.touches)
  locationsZoom.value = parseFloat(Math.min(PINCH_ZOOM_MAX, Math.max(PINCH_ZOOM_MIN, p.zoom * m.d / p.dist)).toFixed(3))
  await updateScrollMargins()
  if (pinch === p) connectionsRef.value?.followZoom(locationsZoom.value)
  const scroller = scrollerRef.value
  const grid = mapGrid()
  if (!scroller || !grid) return
  const r = grid.getBoundingClientRect()
  scroller.scrollLeft += r.left + p.natX * locationsZoom.value - m.x
  scroller.scrollTop += r.top + p.natY * locationsZoom.value - m.y
}
function onStageTouchEnd(event: TouchEvent) {
  // Two left of three: a new pair, so the pinch starts again from it.
  if (event.touches.length === 2) return onStageTouchStart(event)
  if (!pinch) return
  pinch = null
  if (scrollerRef.value) delete scrollerRef.value.dataset.panning
  settleZoom()
}

/* A pinch or an ease holds the map for its length. The grid keeps the raster it had: each frame the
 * compositor scales those pixels instead of the page redrawing every card at the new scale, a little
 * soft zoomed in until the end redraws it sharp. will-change: transform does not do it (Chrome
 * re-rasters a will-change layer whose scale script changes); a running compositor animation does,
 * so the grid runs a still one (holdRaster) on `scale`, apart from the transform the zoom writes.
 * The lines are not measured either (Connections.vue, holdZoom): the layers they are drawn on scale
 * with the cards (followZoom, once the frame's zoom margins are set), and are redrawn once at the
 * end (releaseZoom, in settleZoom). */
const connectionsRef = ref<{ holdZoom: () => void, followZoom: (z: number) => void, releaseZoom: () => void } | null>(null)
let gridRasterHold: Animation | null = null
function holdZoom() {
  gridRasterHold ??= holdRaster(mapGrid())
  connectionsRef.value?.holdZoom()
}

// What the zoom watchers skip while a pinch or an ease runs, done once at its end.
function settleZoom() {
  gridRasterHold?.cancel()
  gridRasterHold = null
  connectionsRef.value?.releaseZoom()
  setMusicZoom()
  setGameLocalStorageItem(props.game.id, 'locationsZoom', String(locationsZoom.value))
  updateCellDimensions()
  updateLayoutPadding()
  nextTick(requestCosmicEmissaryCompact)
}

/* The buttons, the wheel and a double tap ease the zoom over ZOOM_EASE_MS, one value a frame, down
 * the same path a pinch takes (the grid's scale, then the lines' redraw in that frame), so the lines
 * stay on the cards; a CSS transition would run the cards on the compositor and leave the lines
 * behind. The slider and a pinch follow the hand and set it at once. A press while one eases
 * retargets it from where it stands; anything else that sets the zoom (the slider, a pinch) stops it.
 * `place` sets the scroll for each frame's zoom (a double tap's centring). */
const ZOOM_EASE_MS = 200
let zoomEase: { to: number, raf: number } | null = null
const zoomBusy = () => pinch !== null || zoomEase !== null
const zoomTarget = () => zoomEase?.to ?? locationsZoom.value
function stopZoomEase() {
  if (!zoomEase) return
  cancelAnimationFrame(zoomEase.raf)
  zoomEase = null
}
function easeZoomTo(to: number, place?: (z: number, k: number) => void) {
  stopZoomEase()
  holdZoom()
  const from = locationsZoom.value
  const ease = { to, raf: 0 }
  zoomEase = ease
  let start: number | null = null
  let set = from
  const frame = async (now: number) => {
    if (zoomEase !== ease) return
    if (locationsZoom.value !== set) return void (zoomEase = null, settleZoom())
    start ??= now
    const k = Math.min(1, (now - start) / ZOOM_EASE_MS)
    set = parseFloat((from + (to - from) * (1 - (1 - k) ** 3)).toFixed(3))
    locationsZoom.value = set
    if (k < 1) ease.raf = requestAnimationFrame(frame)
    await updateScrollMargins()
    if (zoomEase === ease) connectionsRef.value?.followZoom(set)
    place?.(set, k)
    if (k === 1 && zoomEase === ease) {
      zoomEase = null
      settleZoom()
    }
  }
  ease.raf = requestAnimationFrame(frame)
}

function updateHiddenLocationActionEdges() {
  const container = locationCardsContainer.value
  if (!container) return

  const bounds = container.getBoundingClientRect()
  const next = { top: false, right: false, bottom: false, left: false }
  const actionEls = Array.from(
    container.querySelectorAll<HTMLElement>('.location-cell--can-interact, .can-interact, [class*="--can-interact"]')
  )

  for (const el of actionEls) {
    const rect = el.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) continue

    const style = getComputedStyle(el)
    if (style.visibility === 'hidden' || style.display === 'none') continue

    const isPartiallyVisible =
      rect.right > bounds.left &&
      rect.left < bounds.right &&
      rect.bottom > bounds.top &&
      rect.top < bounds.bottom
    if (isPartiallyVisible) continue

    if (rect.right <= bounds.left) next.left = true
    if (rect.left >= bounds.right) next.right = true
    if (rect.bottom <= bounds.top) next.top = true
    if (rect.top >= bounds.bottom) next.bottom = true
  }

  const current = hiddenLocationActionEdges.value
  if (
    current.top !== next.top ||
    current.right !== next.right ||
    current.bottom !== next.bottom ||
    current.left !== next.left
  ) {
    hiddenLocationActionEdges.value = next
  }
}

function scheduleHiddenLocationActionEdgesUpdate() {
  if (hiddenLocationActionRaf !== null) cancelAnimationFrame(hiddenLocationActionRaf)
  hiddenLocationActionRaf = requestAnimationFrame(() => {
    hiddenLocationActionRaf = null
    updateHiddenLocationActionEdges()
  })
}

// callbacks
onMounted(() => {
  setGameId(props.game.id)
  window.addEventListener('storage', onCosmicEmissaryStorage)
  window.addEventListener('arkham-setting-change', onCosmicEmissarySettingChange)
  window.addEventListener('resize', updateRealityAcidLightRect)
  window.addEventListener('scroll', updateRealityAcidLightRect, true)
  window.addEventListener('resize', scheduleHiddenLocationActionEdgesUpdate)
  window.addEventListener('scroll', scheduleHiddenLocationActionEdgesUpdate, true)
  document.addEventListener('click', proxyClippedLocationClick, true)
  window.addEventListener('keydown', onFullscreenKeydown)
  nextTick(updateRealityAcidLightRect)
  updateScrollMargins()
  updateCellDimensions()
  updateLayoutPadding()
  nextTick(scheduleHiddenLocationActionEdgesUpdate)
  if (locationCardsContainer.value) {
    hiddenLocationActionObserver = new MutationObserver(scheduleHiddenLocationActionEdgesUpdate)
    hiddenLocationActionObserver.observe(locationCardsContainer.value, {
      attributes: true,
      attributeFilter: ['class', 'style'],
      childList: true,
      subtree: true,
    })

    hiddenLocationActionResizeObserver = new ResizeObserver(scheduleHiddenLocationActionEdgesUpdate)
    hiddenLocationActionResizeObserver.observe(locationCardsContainer.value)
  }
  if(props.scenario.id === "c10651") {
    nextTick(requestCosmicEmissaryCompact)
    setTimeout(requestCosmicEmissaryCompact, 100)
    setTimeout(requestCosmicEmissaryCompact, 500)
    setTimeout(requestCosmicEmissaryCompact, 1500)

    const setupCosmicEmissaryObservers = () => {
      const locationCards = document.querySelector('.location-cards') as HTMLElement | null
      if (!locationCards || cosmicEmissaryObserver) return

      cosmicEmissaryObserver = new MutationObserver(() => nextTick(requestCosmicEmissaryCompact))
      cosmicEmissaryObserver.observe(locationCards, { childList: true, subtree: true })

      cosmicEmissaryResizeObserver = new ResizeObserver(() => requestCosmicEmissaryCompact())
      cosmicEmissaryResizeObserver.observe(locationCards)
      locationCards.querySelectorAll<HTMLElement>('[data-label]').forEach((el) => cosmicEmissaryResizeObserver?.observe(el))
    }

    nextTick(setupCosmicEmissaryObservers)
    waitForImagesToLoad(() => {
      setupCosmicEmissaryObservers()
      requestCosmicEmissaryCompact()
    })
  }

  if(props.scenario.id === "c06333") {
    waitForImagesToLoad(() => {
      nextTick(() => rotateImages(true));

      // NEW: observe for legs added back in (undo etc.) and immediately apply rotation
      const locationCards = document.querySelector('.location-cards') as HTMLElement | null
      const atlachNacha = document.querySelector('[data-label=atlachNacha]') as HTMLElement | null
      if (locationCards && atlachNacha) {
        const middleCardImg = atlachNacha.querySelector('img') as HTMLImageElement | null
        const computeOrigin = () => {
          if (!middleCardImg) return null
          const middleCardRect = atlachNacha.getBoundingClientRect()
          const middleCardImgRect = middleCardImg.getBoundingClientRect()
          const originX = middleCardImgRect.left + middleCardImgRect.width / 2 - middleCardRect.left
          const originY = middleCardImgRect.top + middleCardImgRect.height / 2 - middleCardRect.top
          const oX = middleCardImgRect.left + middleCardImgRect.width / 2
          const oY = middleCardImgRect.top + middleCardImgRect.height / 2
          return { originX, originY, oX, oY }
        }

        const applyLegTransform = (el: HTMLElement) => {
          const o = computeOrigin()
          if (!o) return
          // set container origin if needed (harmless if repeated)
          atlachNacha.style.transformOrigin = `${o.originX}px ${o.originY}px`
          const r = el.getBoundingClientRect()
          el.style.transformOrigin = `${o.oX - r.left}px ${o.oY - r.top}px`
          el.style.transition = 'transform 0.5s'
          el.style.transform = `rotate(${previousRotation.value}deg)`
        }

        // run once for any current legs missing transform (e.g., first mount)
        locationCards
          .querySelectorAll<HTMLElement>('[data-label=legs1],[data-label=legs2],[data-label=legs3],[data-label=legs4]')
          .forEach(applyLegTransform)

        legObserver = new MutationObserver(muts => {
          for (const m of muts) {
            if (m.type === 'childList' && (m.addedNodes?.length ?? 0) > 0) {
              m.addedNodes.forEach(n => {
                if (!(n instanceof HTMLElement)) return
                const maybeApply = (el: HTMLElement) => {
                  const label = el.dataset?.label
                  if (label && (label === 'legs1' || label === 'legs2' || label === 'legs3' || label === 'legs4')) {
                    applyLegTransform(el)
                  }
                }
                // node itself
                maybeApply(n)
                // or any legs inside subtree
                n.querySelectorAll?.('[data-label=legs1],[data-label=legs2],[data-label=legs3],[data-label=legs4]')
                  ?.forEach(el => maybeApply(el as HTMLElement))
              })
            }
          }
        })
        legObserver.observe(locationCards, { childList: true, subtree: true })
      }
    })
  }
});

onBeforeUnmount(() => {
  window.removeEventListener('storage', onCosmicEmissaryStorage)
  window.removeEventListener('arkham-setting-change', onCosmicEmissarySettingChange)
  window.removeEventListener('resize', updateRealityAcidLightRect)
  window.removeEventListener('scroll', updateRealityAcidLightRect, true)
  window.removeEventListener('resize', scheduleHiddenLocationActionEdgesUpdate)
  window.removeEventListener('scroll', scheduleHiddenLocationActionEdgesUpdate, true)
  document.removeEventListener('click', proxyClippedLocationClick, true)
  window.removeEventListener('keydown', onFullscreenKeydown)
  legObserver?.disconnect()
  legObserver = null
  cosmicEmissaryObserver?.disconnect()
  cosmicEmissaryObserver = null
  cosmicEmissaryResizeObserver?.disconnect()
  cosmicEmissaryResizeObserver = null
  hiddenLocationActionObserver?.disconnect()
  hiddenLocationActionObserver = null
  hiddenLocationActionResizeObserver?.disconnect()
  hiddenLocationActionResizeObserver = null
  mapPlaceObserver?.disconnect()
  mapPlaceObserver = null
  offmapResizeObserver?.disconnect()
  offmapResizeObserver = null
  if (hiddenLocationActionRaf !== null) cancelAnimationFrame(hiddenLocationActionRaf)
  hiddenLocationActionRaf = null
  stagePan = null
  pinch = null
  stopZoomEase()
  suppressNextStageClick = false
  if (cosmicEmissaryCompactRequest !== null) cancelAnimationFrame(cosmicEmissaryCompactRequest)
  cosmicEmissaryCompactRequest = null
  cancelActiveDrag()
})

onUpdated(() => {
  updateRealityAcidLightRect()
  if(props.scenario.id === "c06333") {
    nextTick(() => rotateImages(needsInit.value))
  }
});

// Menu
addEntry({
  id: "viewChaosBag",
  icon: QuestionMarkCircleIcon,
  content: t('gameBar.viewChaosBag'),
  binding: "viewChaosBag",
  nested: 'view',
  section: 'panels',
  action: () => showChaosBag.value = !showChaosBag.value
})

addEntry({
  id: "splitView",
  icon: ViewColumnsIcon,
  content: t('gameBar.splitView'),
  nested: 'view',
  section: 'layout',
  action: toggleSplitView
})

addEntry({
  id: "viewRemovedFromPlay",
  icon: ArchiveBoxXMarkIcon,
  content: t('gameBar.viewRemovedFromPlay'),
  nested: 'view',
  section: 'panels',
  action: () => showRemovedFromPlay()
})

addEntry({
  id: "rotateLayout",
  icon: ArrowPathIcon,
  content: t('gameBar.rotateLayout'),
  binding: "rotateLayout",
  nested: 'view',
  section: 'layout',
  action: () => {
    rotationSteps.value = (rotationSteps.value + 1) % 4
  }
})

addEntry({
  id: "rotateLayoutCounterClockwise",
  icon: ArrowPathIcon,
  content: t('gameBar.rotateLayout'),
  binding: "rotateLayoutCcw",
  nested: 'hidden',
  action: () => {
    rotationSteps.value = (rotationSteps.value - 1) % 4
  }
})

// Computed
const pendingScenarioDifficulty = ref<string | null>(null)
const displayedScenarioDifficulty = computed(() => pendingScenarioDifficulty.value ?? props.scenario.difficulty)
watch(() => props.scenario.difficulty, (difficulty) => {
  if (pendingScenarioDifficulty.value === difficulty) pendingScenarioDifficulty.value = null
})

const scenarioGuide = computed(() => {
  const { reference } = props.scenario
  const hardExpertSide = usesHardExpertReference(props.scenario, displayedScenarioDifficulty.value)
  const referenceCode = reference.replace(/^c/, '')
  const referenceBase = referenceCode.replace(/b$/, '')

  if (props.scenario.id === 'c10501' || referenceBase === '10501' || referenceBase === '10502') {
    const referenceSide = referenceCode.endsWith('b') ? 'b' : ''
    const writtenInRockReference = hardExpertSide ? '10502' : '10501'
    return cardCodeImage(`${writtenInRockReference}${referenceSide}`)
  }

  const difficultySuffix = hardExpertSide ? 'b' : ''
  return cardCodeImage(reference, difficultySuffix)
})

const changeScenarioDifficulty = (event: Event) => {
  const difficulty = (event.target as HTMLSelectElement).value
  pendingScenarioDifficulty.value = difficulty
  debug.send(props.game.id, { tag: 'SetScenarioDifficulty', contents: difficulty })
}

const additionalReferences = computed(() => {
  return props.scenario.additionalReferences.map((s) => cardCodeImage(s))
})
const abyssIsLocation = computed(() =>
  props.scenario.id === 'c10651' && props.scenario.meta?.abyssIsLocation === true
)

const abyssDeckCount = computed(() =>
  props.scenario.decks?.find(([key]) => key === 'AbyssDeck')?.[1]?.length ?? 0
)

const scenarioDecks = computed(() => {
  if (!props.scenario.decks) return null
  return Object.entries(props.scenario.decks).filter(([, scenarioDeck]) =>
    !(abyssIsLocation.value && scenarioDeck[0] === 'AbyssDeck')
  )
})

const hideEncounterDeck = computed(() => props.scenario.id === 'c10651')

const scenarioDeckDiscard = (key: string) => {
  const discards = props.scenario.deckDiscards
  if (!discards) return undefined
  const entry = discards.find(([k]) => k === key)
  return entry ? entry[1] : undefined
}

const isVertical = function(area: string) {
  const [start, end] = area.split('--')
  const startLocation = locations.value.find((l) => l.id === start);
  const endLocation = locations.value.find((l) => l.id === end);

  if (!startLocation || !endLocation) return false

  return startLocation.label[startLocation.label.length - 1] !== endLocation.label[endLocation.label.length - 1]
}

const barriers = computed(() => props.scenario.meta?.barriers)

function isAbility(v: Message): v is AbilityLabel {
  if (v.tag !== MessageType.ABILITY_LABEL) {
    return false
  }

  const { source } = v.ability;
  // Ultimatums/Boons are global pseudo-entities with no board presence: their abilities are
  // rows of the scenario reference card, as the scenario's own are (Boon of the Child too,
  // though it plays from a discard pile: the boon is what is used).
  if (source.sourceTag !== 'OtherSource') return false
  if (source.tag === 'UltimatumOrBoonSource') return true
  return source.tag === 'ScenarioSource'
}

const abilities = computed(() => {
  return choices
    .value
    .reduce<AbilityMessage[]>((acc, v, i) => {
      if (isAbility(v)) {
        return [...acc, { contents: v, displayAsAction: false, index: i }];
      }

      return acc;
    }, []);
})

interface ScenarioBadge {
  key: string
  icon: string
  label: string
  detail?: string
}

const scenarioBadges = computed<ScenarioBadge[]>(() => {
  if (props.scenario.id !== 'c85001') return []

  const badges: ScenarioBadge[] = []
  if (props.scenario.meta?.foodAndDrinksActive === true) {
    const damage = typeof props.scenario.meta.foodAndDrinksDamageDealt === 'number' ? props.scenario.meta.foodAndDrinksDamageDealt : 0
    badges.push({
      key: 'foodAndDrinks',
      icon: '🚫🍔',
      label: t('gameUi.realityAcid.noFood'),
      detail: t('gameUi.realityAcid.noFoodDetail', { damage: Math.min(damage, 3) }),
    })
  }

  if (props.scenario.meta?.languageActive === true) {
    badges.push({
      key: 'language',
      icon: '🗣️?',
      label: t('gameUi.realityAcid.gibberish'),
      detail: t('gameUi.realityAcid.gibberishDetail'),
    })
  }

  if (props.scenario.meta?.friendshipsActive === true) {
    badges.push({
      key: 'friendships',
      icon: '🤝⃠',
      label: t('gameUi.realityAcid.noCrossCommits'),
      detail: t('gameUi.realityAcid.noCrossCommitsDetail'),
    })
  }

  if (props.scenario.meta?.senseOfTimeActive === true) {
    badges.push({
      key: 'senseOfTime',
      icon: '🚫⏱️',
      label: t('gameUi.realityAcid.noTimekeeping'),
      detail: t('gameUi.realityAcid.noTimekeepingDetail'),
    })
  }

  if (props.scenario.meta?.discardPileActive === true) {
    badges.push({
      key: 'discardPile',
      icon: '🗑️🫥',
      label: t('gameUi.realityAcid.noDiscardPiles'),
      detail: t('gameUi.realityAcid.noDiscardPilesDetail'),
    })
  }

  const voiceActive = props.scenario.meta?.voiceActive
  if (Array.isArray(voiceActive) && voiceActive.length > 0) {
    const names = voiceActive.map((iid) => props.game.investigators[iid]?.name?.title).filter(Boolean)
    badges.push({
      key: 'voice',
      icon: '🤐',
      label: names.length === 1 ? t('gameUi.realityAcid.cannotSpeak', { name: names[0] }) : t('gameUi.realityAcid.noSpeaking'),
      detail: names.length > 0 ? names.join(', ') : t('gameUi.realityAcid.noSpeakingDetail'),
    })
  }

  return badges
})

const heededDanielsWarning = computed(() =>
  props.game.campaign?.id === '03' || props.game.campaign?.id === '52'
    ? props.game.campaign.log.recorded.some((r) => r.tag === 'ThePathToCarcosaKey' && r.contents === 'YouHeadedDanielsWarning')
    : false
)
const hasturSpeaker = computed(() => {
  const investigators = Object.values(props.game.investigators).filter((i) => !i.eliminated && !i.defeated)
  return investigators.find((i) => i.playerId === props.playerId) ?? investigators[0] ?? null
})
const spokenHasturTooltip = computed(() => {
  const name = hasturSpeaker.value ? localizedInvestigatorName(hasturSpeaker.value.name.title) : t('gameUi.anInvestigator')
  return t('gameUi.spokeHastur', { name })
})

/* Dark Matter's Ultimatum of the Unspeakable Oath is an honor rule -- the engine
cannot hear a name said at the table -- so it gets the same one-click recorder
Carcosa's Daniel's warning has. */
const speaksTheUnspeakableOath = computed(
  () =>
    props.game.campaign?.id === ':dark-matter'
    && props.game.settings.settingsUltimatumsAndBoonsEnabled
    && props.game.settings.settingsUltimatumsAndBoons.includes(':dark-matter:UltimatumOfTheUnspeakableOath')
)

const unspeakableOathTooltip = computed(() => {
  const name = hasturSpeaker.value ? localizedInvestigatorName(hasturSpeaker.value.name.title) : t('gameUi.anInvestigator')
  return t('gameUi.spokeHasturOrTassilda', { name })
})

// Both recorders do the same thing: 1 horror, from the campaign.
async function recordSpokenHastur() {
  const investigatorId = hasturSpeaker.value?.id
  if (!investigatorId) return

  await updateGameRaw(props.game.id, {
    tag: 'InvestigatorMessage',
    contents: {
      tag: 'InvestigatorAssignDamage_',
      contents: [investigatorId, { tag: 'CampaignSource' }, { tag: 'DamageAny' }, 0, 1],
    },
  })
}

// The rain switch lives in this bar, so the bar has to appear for it even when
// there are no other badges and no reality-acid switch.
const showScenarioNotifierBar = computed(
  () => scenarioBadges.value.length > 0 || props.realityAcidLightDevoured === true || rainAvailable.value
)

watch(
  () => [props.realityAcidLightDevoured, props.realityAcidLightActive, scenarioBadges.value.length],
  () => {
    nextTick(updateRealityAcidLightRect)
    setTimeout(updateRealityAcidLightRect, 50)
  },
  { immediate: true, flush: 'post' },
)

const rotationSteps = ref(0)
const transpose = <T>(grid: T[][]): T[][] =>
  (grid[0] ?? []).map((_col, i) => grid.map(row => row[i]))

const rotateClockwise = <T>(grid: T[][]): T[][] =>
  transpose([...grid].reverse())

const rotateCounterClockwise = <T>(grid: T[][]): T[][] =>
  [...transpose(grid)].reverse()

const rotateNTimes = <T>(grid: T[][], steps: number): T[][] => {
  const k = ((steps % 4) + 4) % 4
  switch (k) {
    case 0: return grid
    case 1: return rotateClockwise(grid)
    case 2: return rotateClockwise(rotateClockwise(grid))
    case 3: return rotateCounterClockwise(grid)
    default: return grid
  }
}
const gridAreas = computed(()=>{
  const { locationLayout } = props.scenario
  if (!locationLayout) return null

  // fast path when no barriers meta
  if (!barriers.value) {
    const normalizeRow = (row: string): string[] => row.trim().split(/\s+/)
    const baseRows: string[][] = locationLayout.map(normalizeRow)
    const rotatedRows = rotateNTimes(baseRows, rotationSteps.value)
    return rotatedRows.map(r => `"${r.join(' ')}"`).join(' ')
  }

  const grid: any = {}
  for (const l of locations.value) grid[l.label] = l.id

  const cleanedRows = locationLayout.map(r => r.split(' '))
  const withHoriz: string[][] = []
  for (const row of cleanedRows) {
    const newRow: string[] = []
    for (let c = 0; c < row.length; c++){
      const a = row[c]
      newRow.push(a)
      if (c < row.length - 1){
        const b = row[c + 1]
        const idA = grid[a], idB = grid[b]
        newRow.push(idA && idB ? `barrier-${[idA,idB].sort().join('--')}` : '.')
      }
    }
    withHoriz.push(newRow)
  }
  const finalRows: string[][] = []
  for (let r = 0; r < withHoriz.length; r++){
    const row = withHoriz[r]
    finalRows.push(row)
    if (r < withHoriz.length - 1){
      const next = withHoriz[r + 1]
      let need = false
      const barrierRow = row.map((_cell, idx) => {
        const a = row[idx], b = next[idx]
        const idA = grid[a], idB = grid[b]
        const v = idA && idB ? `barrier-${[idA,idB].sort().join('--')}` : '.'
        if (v !== '.') need = true
        return v
      })
      if (need) finalRows.push(barrierRow)
    }
  }
  const rotatedRows = rotateNTimes(finalRows, rotationSteps.value)
  return rotatedRows.map(r => `"${r.join(' ')}"`).join(' ')
})

// transform: scale() is used rather than CSS zoom because it is handled consistently
// by getBoundingClientRect() in all browsers. The scroll area doesn't follow transform
// automatically, so we set margins after each render to compensate.
const locationStyles = computed<Record<string, string | number>>((prev) => sameJson(prev, locationStylesNow()))
function locationStylesNow(): Record<string, string | number> {
  const pad = layoutPadding.value
  return {
    display: 'grid',
    gap: `${gridGap.value}px`,
    'grid-template-areas': gridAreas.value ?? '',
    gridAutoColumns: 'max-content',
    gridAutoRows: 'max-content',
    transformOrigin: '0 0',
    paddingLeft: `${pad.left}px`,
    paddingRight: `${pad.right}px`,
    paddingTop: `${pad.top}px`,
    paddingBottom: `${pad.bottom}px`,
  }
}

/* The zoom is written onto the grid, not bound through the transition-group's style: a change to
 * that style re-renders the group, whose move check measures every card with getBoundingClientRect
 * -- scaled, so every card reads as moved and glides for 0.6s (map-move) -- and clones a card into
 * the map, which restyles the page through its :has() rules. Post-flush: every zoom path awaits a
 * tick (updateScrollMargins) before it measures, and a re-created grid gets it too. */
watchEffect(() => {
  const grid = mapGrid()
  if (!grid) return
  const z = locationsZoom.value || 1
  grid.style.transform = `scale(${z})`
  // The stage's room for the music player beside the map (--map-room-zoom, not inherited: changed
  // every zoom frame, an inherited one restyled the whole map under the stage each time).
  grid.closest<HTMLElement>('.location-cards-stage')?.style.setProperty('--map-room-zoom', String(z))
  if (!zoomBusy()) setMusicZoom()
}, { flush: 'post' })
/* The music player's own zoom (MapMusicPlayer): a pinch or an ease leaves it at the zoom it started
 * from and settleZoom catches it up. Scaled every frame, the player and its YouTube frame were
 * rasterised again on each. Its room (--map-room-zoom) still follows, so the map does not jump at the end. */
function setMusicZoom() {
  mapGrid()?.closest<HTMLElement>('.location-cards-stage')?.style.setProperty('--map-music-zoom', String(locationsZoom.value || 1))
}
/* Nothing in this template reads the zoom (the grid's and the stage's styles are written above):
 * a read here re-rendered the whole board, and the PlayerTabs slot with its tabs, on every frame of
 * a pinch or an ease. The slider and the lines read it in their own renders through this. */
const zoomModel = {
  get: () => locationsZoom.value,
  set: (z: number) => { locationsZoom.value = z },
}

async function updateScrollMargins() {
  await nextTick()
  const grid = (locationMap.value as any)?.$el ?? locationMap.value as HTMLElement | null
  if (!grid) return
  const z = locationsZoom.value
  // offsetWidth/Height exclude margins, so we always read the natural grid size directly.
  // Zoomed out these go negative, which is the point: scale() leaves the grid's layout box at
  // full size, so otherwise the scroller reserves the unzoomed height and the map floats in a
  // band of empty space.
  grid.style.marginRight  = `${grid.offsetWidth  * (z - 1)}px`
  grid.style.marginBottom = `${grid.offsetHeight * (z - 1)}px`
  keepMapPlace()
}

const scenarioDeckStyles = computed(() => {
  const { decksLayout } = props.scenario
  return {
    display: 'grid',
    'grid-template-areas': decksLayout.map((row) => `"${row}"`).join(' '),
    'grid-row-gap': '10px',
  }
})
const players = computed(() => props.game.investigators)
const playerOrder = computed(() => props.game.playerOrder)
const discards = computed<Card[]>(() => props.scenario.discard.map(c => ({ tag: 'EncounterCard', contents: c })))
const playerLocationZones = computed(() => props.game.playerOrder.flatMap((investigatorId) => {
  const investigator = props.game.investigators[investigatorId]
  if (!investigator) return []

  const playerLocations = Object.values(props.game.locations).filter((location) =>
    location.placement?.tag === 'InPlayArea' && location.placement.contents === investigator.id
  )

  if (playerLocations.length === 0) return []
  return [{
    investigatorId,
    name: fullName(investigator.name),
    locations: playerLocations,
  }]
}))

const enemyGroups = computed(()=>{
  const all = Object.values(props.game.enemies)
  const outOfPlay: Enemy[] = []
  const pursuit: Enemy[] = []
  const global: Enemy[] = []
  const asLoc: Enemy[] = []
  let firstVoid: Enemy|undefined

  for (const e of all) {
    const p = e.placement
    if (p.tag === 'OutOfPlay') {
      outOfPlay.push(e)
      if (!firstVoid && (p.contents === 'VoidZone' || p.contents === 'TheDepths')) firstVoid = e
      if (p.contents === 'PursuitZone') pursuit.push(e)
    }
    if (p.tag === 'OtherPlacement' && p.contents === 'Global' && e.asSelfLocation === null) global.push(e)
    // An enemy that IS its own location keeps its asSelfLocation label after it
    // leaves play, so the placement has to be checked too — otherwise a defeated
    // Leg of Atlach-Nacha keeps occupying its grid slot. Not narrowed to
    // AtLocation: Atlach-Nacha itself sits at Global while it is the web's centre.
    if (e.asSelfLocation !== null && p.tag !== 'OutOfPlay') asLoc.push(e)
  }
  return { outOfPlay, pursuit, global, asLoc, firstVoid }
})

const outOfPlayEnemies = computed(() => enemyGroups.value.outOfPlay)
const pursuit = computed(() => enemyGroups.value.pursuit)
const globalEnemies = computed(() => enemyGroups.value.global)
const inTheShadows = computed(() => Object.values(props.game.enemies).filter((e) => e.placement.tag === "InTheShadows"))
type InTheShadowLocations = { left?: string; middle?: string; right?: string }
const inTheShadowLocations = computed<InTheShadowLocations>(() => {
  const locations = props.scenario.meta?.locationsInShadows
  if (!locations || typeof locations !== 'object') return {}
  return locations as InTheShadowLocations
})

const anyInTheShadowLocations = computed(() => {
  const locations = inTheShadowLocations.value
  return locations.left || locations.right || locations.middle
})
const inTheShadowsInvestigators = computed(() => Object.values(props.game.investigators).filter((e) => e.placement.tag === "InTheShadows"))
const enemiesAsLocations = computed(() => enemyGroups.value.asLoc)
const topEnemyInVoid = computed(() => enemyGroups.value.firstVoid)

type ConcealedGroup = {
  position: Position;
  known: ConcealedCard[];
  unknown: ConcealedCard[];
};

const positionToGridArea = function(pos: Position): string {
  // convert to posxxyy, negative number gets prefixed with an n so pos (-1, 0) is posn0100, (0, -1) is pos00n01, and (-1, -1) would be posn01n01
  const fmt = (n: number): string => {
    const sign = n < 0 ? 'n' : '';
    const abs = Math.abs(n);
    const padded = abs.toString().padStart(2, '0'); // 0 -> "00", 5 -> "05", 12 -> "12"
    return sign + padded;
  };

  return `pos${fmt(pos.x)}${fmt(pos.y)}`;  
}

const gridConcealed = computed<ConcealedGroup[]>(() => {
  const concealedCards = props.scenario.meta?.concealedCards as [[number, number], string[]][] | undefined
  if (!concealedCards) return []

  const available = Object.values(props.game.concealed)
  const availableIds = new Set(available.map(c => c.id))

  const cardPosition: Record<string, Position> = {}
  for (const [[x, y], cards] of concealedCards) {
    const position = { x, y }
    for (const cardId of cards) {
      if (availableIds.has(cardId)) cardPosition[cardId] = position
    }
  }

  const groups = new Map<string, ConcealedGroup>()
  for (const card of available) {
    const position = cardPosition[card.id]
    if (!position) continue
    const key = `${position.x}:${position.y}`
    const group = groups.get(key) ?? groups.set(key, { position, known: [], unknown: [] }).get(key)!
    ;(card.known ? group.known : group.unknown).push(card)
  }

  return [...groups.values()]
})

function isHollow(m: ModifierType): m is Hollow {
  return m.tag === "Hollow"
}
const hollowed = computed(() => [...new Set(Object.values(props.game.investigators).flatMap(i => (i.modifiers || []).map((m) => m.type).filter(isHollow).map(m => props.game.cards[m.contents])))])

// An enemy that leaves play keeps its entity (defeated, in RemovedZone) while its card
// goes back to the set-aside pile, so a card whose enemy is already drawn below would be
// listed twice. The enemy is the richer view, so the bare card gives way.
const outOfPlay = computed(() => {
  const shown = new Set(outOfPlayEnemies.value.map((e) => e.cardId))
  return (props.scenario?.setAsideCards || []).filter((card) => !shown.has(cardId(card)))
})
const removedFromPlay = computed(() => props.game.removedFromPlay)
const noCards = computed<Card[]>(() => [])

const cardStore = useCardStore()
const locationsAcceptDrop = computed(() =>
  debug.active && DebugMove.draggedCardAccepted(props.game, cardStore.cards, 'locations') === true
)

function onDragOverLocations(event: DragEvent) {
  if (!locationsAcceptDrop.value || cardDropInFlight() || DebugInPlay.draggedInPlay.value) return
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
}

function onDropLocation(event: DragEvent) {
  if (!locationsAcceptDrop.value || cardDropInFlight() || DebugInPlay.draggedInPlay.value) return
  event.preventDefault()
  event.stopPropagation()
  const cardId = DebugMove.draggedCardId.value
  if (cardId) DebugMove.debugMoveCard(props.game.id, cardId, { tag: 'DebugCardLocation' })
}

const spectralEncounterDeck = computed(() => props.scenario.encounterDecks['SpectralEncounterDeck']?.[0])
const spectralDiscard = computed(() => props.scenario.encounterDecks['SpectralEncounterDeck']?.[1])
const spectralDiscards = computed<Card[]>(() => (spectralDiscard.value ?? []).map(c => ({ tag: 'EncounterCard', contents: c })))
const activePlayerId = computed(() => props.game.activeInvestigatorId)
const globalStories = computed(() => Object.values(props.game.stories).filter((story) =>
  story.placement.tag === "OtherPlacement" && story.placement.contents === "Global"
))

/* Stories that occupy a grid cell of their own rather than sitting at a location —
 * Red Sunrise's Path Forward sits beside a row of locations, in play but at no
 * location. The label names the cell in the scenario's layout. */
const gridStories = computed(() =>
  Object.values(props.game.stories)
    .filter(story => story.placement.tag === 'AsSelfLocation')
    .map(story => ({ story, area: (story.placement as { contents: string }).contents }))
)

// Keep both faces of a double-sided story mounted as the same physical card.
// The backend replaces the story entity when it flips, but a stable key lets
// Story's image watcher play the card-flip animation instead of remounting.
const globalStoryKey = (story: StoryAttrs) => [story.art, story.flippedArt].sort().join('/')

const globalAssets = computed(() => Object.values(props.game.assets).filter((asset) => 
  asset.placement.tag === "OtherPlacement" && asset.placement.contents === "Global"
))
const cardsUnderScenarioReference = computed(() =>
  props.scenario.id.replace(/^c/, '') === '73001'
    ? props.scenario.cardsUnderScenarioReference.map(referenceCard)
    : props.scenario.cardsUnderScenarioReference
)
/* Tokens sealed on the scenario reference card itself (Traces to Nowhere's codex entries). */
const scenarioSealedChaosTokens = computed(() => props.scenario.sealedChaosTokens)
const nextToTreacheries = computed<string[]>(() => Object.values(props.game.treacheries).
  filter((t) => t.placement.tag === "NextToAgenda").
  map((t) => t.id))
const agendaGroupedTreacheries = computed(() => Object.entries(groupBy(nextToTreacheries.value, (t) => props.game.treacheries[t].cardCode)))

// Cards attached to the scenario reference card (Primordial Evils) sit beside
// it, since the reference card itself is just an image.
const scenarioReferenceTreacheries = computed<string[]>(() => Object.values(props.game.treacheries).
  filter((t) => t.placement.tag === "NextToScenarioReference").
  map((t) => t.id))

const keys = computed(() => props.scenario.setAsideKeys)
const spentKeys = computed(() => props.scenario.keys)
// TODO: not showing cosmos should be more specific, as there could be a cosmos location in the future?
// A [[Starship]] location (Starfall's The Tatterdemalion / The Cassilda) is
// attached to another location but is still a location on the map, sitting in
// its own berth cell. Only placements that take a location off the map entirely
// (InPlayArea) are filtered out here.
// The same array while no location changed (each keeps its object, shareUnchanged): the
// watches on it (cell sizes, lines, offsets) then run only when a location does.
const locations = computed<Game['locations'][string][]>((prev) => sameKeys(prev, Object.values(props.game.locations).
  filter((a) => (a.placement === null || a.placement.tag === 'AttachedToLocation') && a.label !== "cosmos")))
// The zoom margins follow the grid's size alone (gridSizeObserver) and the zoom paths; a
// location coming or going resizes the grid, so no watch on locations here.
watch(layoutPadding, updateScrollMargins, { flush: 'post' })
// Cell size, padding and the emissary's formation are in unzoomed units: a pinch or an ease settles them once, at its end.
watch([locations, rotationSteps, locationsZoom], () => { if (!zoomBusy()) updateCellDimensions() }, { flush: 'post' })
const cosmicEmissaryLayoutSignature = computed(() => {
  if (props.scenario.id !== 'c10651') return ''
  return [
    locations.value.map((l) => `${l.id}:${l.label}`).join('|'),
    enemiesAsLocations.value.map((e) => `${e.id}:${e.asSelfLocation}`).join('|'),
  ].join('::')
})
watch([cosmicEmissaryLayoutSignature, rotationSteps, locationsZoom], () => { if (!zoomBusy()) nextTick(requestCosmicEmissaryCompact) }, { flush: 'post' })
watch(
  [locationOffsets, pendingOffsets, locationGridOffsets, rotationSteps, locationsZoom, locations, cellDimensions],
  () => { if (!zoomBusy()) updateLayoutPadding() },
  { flush: 'post', deep: true },
)
const usedLabels = computed(() => locations.value.map((l) => l.label))
const unusedLabels = computed(() => {
  const { locationLayout, usesGrid } = props.scenario;
  if (!locationLayout || !usesGrid) return []
  return locationLayout.flatMap((row) => row.split(' ')).filter((x) => !usedLabels.value.includes(x) && x !== '.')
})
const choices = useGameChoices(() => props.game, () => props.playerId)
watch([choices, locations, locationsZoom], () => nextTick(scheduleHiddenLocationActionEdgesUpdate), { flush: 'post' })

type LocationLike = { id: string, label: string }

const isLocationChoice = (c: Message, location: LocationLike): boolean => {
  if (c.tag === "TargetLabel") return c.target.contents === location.id
  if (c.tag === "GridLabel") return c.gridLabel === location.label

  if (c.tag !== "AbilityLabel") return false
  const { source } = c.ability

  if (source.sourceTag === 'ProxySource') {
    if ("contents" in source.source) return source.source.contents === location.id
  } else if (source.tag === 'LocationSource') {
    return source.contents === location.id
  }

  return false
}

const locationCanInteract = (location: LocationLike): boolean =>
  !locationsUnlocked.value && choices.value.some((choice) => isLocationChoice(choice, location))

const isEncounterDiscardChoice = (c: Message) => isDiscardChoice(props.game, props.scenario.discard, c)

const resources = computed(() => props.scenario.tokens[TokenType.Resource])
const damage = computed(() => props.scenario.tokens[TokenType.Damage])
const hasPool = computed(() => resources.value && resources.value > 0 || damage.value && damage.value > 0)
const tarotCards = computed(() => props.scenario.tarotCards.filter((c) => c.scope.tag === 'GlobalTarot'))
const currentDepth = computed(() => props.scenario.counts["CurrentDepth"])

const cthulhuDeckStoryCodes = new Set([
  '11705', '11706', '11707', '11708', '11709', '11710',
  '11711', '11712', '11713', '11714', '11715',
])
const resolvingCthulhuDeckStory = computed(() =>
  Object.values(props.game.stories).find(story =>
    story.placement.tag === 'OtherPlacement' &&
    story.placement.contents === 'Unplaced' &&
    cthulhuDeckStoryCodes.has(story.id.replace(/^c/, '')),
  ) ?? null,
)
const resolvingCthulhuDeckStoryImage = computed(() => {
  const story = resolvingCthulhuDeckStory.value
  return story ? cardCodeImage(story.flipped ? story.flippedArt : story.art) : null
})

/* The Doom of Arkham Pt II. The three Cthulhu facets are at Cthulhu's location and
 * engaged with the investigators there, but are displayed on the Cthulhu Board
 * beside the scenario decks rather than in the location grid or a threat area. */
const cthulhuBoardEnemies = computed(() =>
  Object.values(props.game.enemies).filter(isCthulhuBoardEnemyInPlay)
)
/* The Cthulhu Board is a physical component of The Doom of Arkham Pt II, so it stays
 * on the table for the whole scenario. Slots empty out as facets are banished to the
 * victory display and fill again when an act returns them. */
const showCthulhuBoard = computed(() => props.scenario.id === 'c11688a')
const gameOver = computed(() => props.game.gameState.tag === "IsOver")
// Debug: a token from the debug token panel is placed on the scenario reference card
// (Piper's skull counts resources on it). It has no sealed pool, so it refuses seals.
const scenarioCardDrop = cardDropHandlers(props.game.id, () => scenarioTarget)

// Reactive
const showCards = reactive<RefWrapper<any>>({ ref: noCards })
const doShowCards = (cards: ComputedRef<Card[]>, title: string, isDiscards: boolean, revealed = false) => {
  cardRowTitle.value = cardRowLabel(title)
  showCards.ref = cards
  viewingDiscard.value = isDiscards
  revealingCards.value = revealed
}
const showRemovedFromPlay = () => doShowCards(removedFromPlay, t('scenario.removedFromPlay'), true)
const showDiscards = () => doShowCards(discards, t('scenario.discards'), true)
const hideCards = () => {
  showCards.ref = noCards
  revealingCards.value = false
}

// Watchers
/* A card row the player opened (from the dock) stays open while other seats act: game updates
 * rebuild `choices` with the same content, so only a real change of this seat's choices closes it. */
let lastChoicesSignature = ''
watchEffect(() => {
  const oop = outOfPlay.value.length + outOfPlayEnemies.value.length

  if (oop == 0) {
    removeEntry("showOutOfPlay")
    showOutOfPlay.value = false
  } else {
    addEntry({
      id: "showOutOfPlay",
      icon: EyeIcon,
      content: t('gameBar.showOutOfPlay'),
      nested: 'view',
      section: 'panels',
      binding: 'showOutOfPlay',
      action: () => showOutOfPlay.value = !showOutOfPlay.value
    })
  }

  const isOutOfPlaySource = (source: Source) => {
    switch (source.tag) {
      case "EnemySource": {
       return outOfPlayEnemies.value.some((e) => e.id == source.contents)
      }
      case "TreacherySource": {
       return outOfPlayEnemies.value.some((e) => {
          if (source.contents) return e.treacheries.includes(source.contents)
          return false
       })
      }
      case "EventSource": {
       return outOfPlayEnemies.value.some((e) => {
          if (source.contents) return e.events.includes(source.contents)
          return false
       })
      }
      default: return false
    }
  }
  const isOutOfPlayCardId = (id: string) => outOfPlay.value.some(card => cardId(card) === id)

  const isOutOfPlayTarget = (target: Target) => {
    const contents = target.contents
    if (typeof contents !== 'string') return false

    switch (target.tag) {
      case "CardIdTarget": return isOutOfPlayCardId(contents)
      case "EnemyTarget": return outOfPlayEnemies.value.some((e) => e.id === contents)
      case "TreacheryTarget": {
        return outOfPlayEnemies.value.some((e) => e.treacheries.includes(contents))
      }
      case "EventTarget": {
        return outOfPlayEnemies.value.some((e) => e.events.includes(contents))
      }
      default: return false
    }
  }

  const isOutOfPlayChoice = (c: Message) => {
    if (c.tag === "AbilityLabel") return isOutOfPlaySource(c.ability.source)
    if (c.tag === "TargetLabel") return isOutOfPlayTarget(c.target)
    return false
  }

  const choicesSignature = JSON.stringify(choices.value)
  const choicesChanged = choicesSignature !== lastChoicesSignature
  lastChoicesSignature = choicesSignature
  const actionableChoices = choices.value.filter((c) => !isInertMessage(c))
  forcedShowOutOfPlay.value = actionableChoices.length > 0 && actionableChoices.every(isOutOfPlayChoice)

  const isHollowedChoice = (c: Message) => {
    if (c.tag !== "TargetLabel") return false
    if (c.target.tag !== "CardIdTarget") return false
    return hollowed.value.some(card => cardId(card) === c.target.contents)
  }
  const showDiscard = choices.value.some(isEncounterDiscardChoice)
  const showHollowedCards = choices.value.some(isHollowedChoice)
  if (showDiscard) {
    // The discard slot (dock, or the drawer on mobile) rings, and its card row opens with the cards to pick.
    openEncounterDiscard()
    hollowedPopoverShown.value = false
  } else if (showHollowedCards) {
    hollowedPopoverShown.value = true
  } else {
    if (choicesChanged) hideCards()
    hollowedPopoverShown.value = false
  }
})

// Helpers
const cosmicEmissaryLabels = [
  'cosmicEmissaryPhantasm',
  'cosmicEmissaryAbyss',
  'cosmicEmissaryBrilliance',
  'cosmicEmissaryMiasma',
] as const

type CosmicEmissaryLabel = typeof cosmicEmissaryLabels[number]

const cosmicEmissaryLocationLabels: Record<CosmicEmissaryLabel, string> = {
  cosmicEmissaryPhantasm: 'mirrorNestLeft',
  cosmicEmissaryAbyss: 'mirrorNestTop',
  cosmicEmissaryBrilliance: 'mirrorNestBottom',
  cosmicEmissaryMiasma: 'mirrorNestRight',
}

function locationHasManualOffset(el: HTMLElement): boolean {
  const locationId = el.dataset.locationId
  if (!locationId) return false
  return locationId in locationOffsets.value
    || locationId in pendingOffsets.value
    || (dragInternal?.locationIds.includes(locationId) ?? false)
}

function transformTranslate(el: HTMLElement): { x: number, y: number } {
  const style = getComputedStyle(el)
  const translate = style.translate
  if (translate && translate !== 'none') {
    const [x = '0px', y = '0px'] = translate.split(/\s+/)
    return { x: parseFloat(x) || 0, y: parseFloat(y) || 0 }
  }

  const transform = style.transform
  if (!transform || transform === 'none') return { x: 0, y: 0 }
  const matrix = new DOMMatrixReadOnly(transform)
  return { x: matrix.e, y: matrix.f }
}

function styleMapsEqual(a: Record<string, Record<string, string>>, b: Record<string, Record<string, string>>): boolean {
  const aKeys = Object.keys(a)
  const bKeys = Object.keys(b)
  if (aKeys.length !== bKeys.length) return false
  return aKeys.every((key) => {
    const aStyle = a[key]
    const bStyle = b[key]
    if (!bStyle) return false
    const aStyleKeys = Object.keys(aStyle)
    const bStyleKeys = Object.keys(bStyle)
    return aStyleKeys.length === bStyleKeys.length
      && aStyleKeys.every((styleKey) => aStyle[styleKey] === bStyle[styleKey])
  })
}

function compactCosmicEmissaryFormation(force = false) {
  if (props.scenario.id !== 'c10651' || (locationsUnlocked.value && !force)) return

  const entries = cosmicEmissaryLabels.map((label) => {
    const el = document.querySelector(`[data-label=${label}]`) as HTMLElement | null
    return el ? [label, el] as const : null
  })

  if (entries.some((entry) => entry === null)) {
    if (Object.keys(cosmicEmissaryEnemyStyles.value).length > 0 || Object.keys(cosmicEmissaryLocationCellStyles.value).length > 0) {
      clearCosmicEmissaryCompactStyles()
    }
    return
  }

  const elements = Object.fromEntries(entries as [CosmicEmissaryLabel, HTMLElement][]) as Record<CosmicEmissaryLabel, HTMLElement>

  const locationElements = Object.fromEntries(
    cosmicEmissaryLabels.map((label) => [
      label,
      document.querySelector(`.location-cell[data-label=${cosmicEmissaryLocationLabels[label]}]`) as HTMLElement | null,
    ])
  ) as Record<CosmicEmissaryLabel, HTMLElement | null>

  requestAnimationFrame(() => {
    const locationCards = document.querySelector('.location-cards') as HTMLElement | null
    const visualScale = locationCards
      ? (new DOMMatrixReadOnly(getComputedStyle(locationCards).transform).a || 1)
      : 1
    const rectFor = (el: HTMLElement) => {
      const rectEl = (el.querySelector('img.card') ?? el) as HTMLElement
      const rect = rectEl.getBoundingClientRect()
      const existing = transformTranslate(el)
      // Measure the element's natural grid position without removing its current
      // transform. This keeps the compacted positions in the VDOM between game
      // updates, so cards don't snap outward before this rAF runs again.
      return {
        left: rect.left - existing.x * visualScale,
        top: rect.top - existing.y * visualScale,
        width: rect.width,
        height: rect.height,
      }
    }
    const rects = Object.fromEntries(
      Object.entries(elements).map(([label, el]) => [label, rectFor(el as HTMLElement)])
    ) as Record<CosmicEmissaryLabel, { left: number, top: number, width: number, height: number }>

    const centerX = cosmicEmissaryLabels.reduce((acc, label) => acc + rects[label].left + rects[label].width / 2, 0) / cosmicEmissaryLabels.length
    const centerY = cosmicEmissaryLabels.reduce((acc, label) => acc + rects[label].top + rects[label].height / 2, 0) / cosmicEmissaryLabels.length

    const targets: Record<CosmicEmissaryLabel, { left: number; top: number }> = {
      cosmicEmissaryPhantasm: {
        left: centerX - rects.cosmicEmissaryPhantasm.width,
        top: centerY - rects.cosmicEmissaryPhantasm.height,
      },
      cosmicEmissaryAbyss: {
        left: centerX,
        top: centerY - rects.cosmicEmissaryAbyss.height,
      },
      cosmicEmissaryBrilliance: {
        left: centerX - rects.cosmicEmissaryBrilliance.width,
        top: centerY,
      },
      cosmicEmissaryMiasma: {
        left: centerX,
        top: centerY,
      },
    }

    const nextEnemyStyles: Record<string, Record<string, string>> = {}
    const nextLocationCellStyles: Record<string, Record<string, string>> = {}
    const transition = (!enableCosmicEmissaryAnimation.value || cosmicEmissaryFormationHasMeasured.value) ? 'none' : 'transform 0.2s ease'

    for (const label of cosmicEmissaryLabels) {
      const rect = rects[label]
      const target = targets[label]
      const dx = Math.round(((target.left - rect.left) / visualScale) * 10) / 10
      const dy = Math.round(((target.top - rect.top) / visualScale) * 10) / 10
      nextEnemyStyles[label] = {
        translate: `${dx}px ${dy}px`,
        transition,
        zIndex: 'var(--z-index-20)',
      }

      const locationEl = locationElements[label]
      const locationLabel = cosmicEmissaryLocationLabels[label]
      if (locationEl && locationHasManualOffset(locationEl)) {
        const existing = cosmicEmissaryLocationCellStyles.value[locationLabel]
        if (existing) nextLocationCellStyles[locationLabel] = existing
      } else if (locationEl) {
        const shouldAlignVerticalMidpoint = label === 'cosmicEmissaryPhantasm' || label === 'cosmicEmissaryMiasma'
        const locationDy = shouldAlignVerticalMidpoint
          ? (() => {
              const locationRect = rectFor(locationEl)
              const enemyCenterY = rect.top + rect.height / 2
              const locationCenterY = locationRect.top + locationRect.height / 2
              return Math.round((dy + (enemyCenterY - locationCenterY) / visualScale) * 10) / 10
            })()
          : dy

        nextLocationCellStyles[locationLabel] = {
          translate: `${dx}px ${locationDy}px`,
          transition,
          zIndex: 'var(--z-index-10)',
        }
      }
    }

    const enemyStylesChanged = !styleMapsEqual(cosmicEmissaryEnemyStyles.value, nextEnemyStyles)
    const locationCellStylesChanged = !styleMapsEqual(cosmicEmissaryLocationCellStyles.value, nextLocationCellStyles)
    if (enemyStylesChanged) {
      cosmicEmissaryEnemyStyles.value = nextEnemyStyles
      writeStyleMapCache(cosmicEmissaryEnemyStylesCacheKey, nextEnemyStyles)
    }
    if (locationCellStylesChanged) {
      cosmicEmissaryLocationCellStyles.value = nextLocationCellStyles
      writeStyleMapCache(cosmicEmissaryLocationCellStylesCacheKey, nextLocationCellStyles)
    }
    if (enemyStylesChanged || locationCellStylesChanged) {
      nextTick(() => window.dispatchEvent(new Event('arkham-location-layout-change')))
    }
    cosmicEmissaryFormationHasMeasured.value = true
  })
}

function rotateImages(init: boolean) {
  const atlachNacha = document.querySelector('[data-label=atlachNacha]') as HTMLElement
  const locationCards = document.querySelector('.location-cards')
  if (atlachNacha && locationCards) {
    needsInit.value = false
    const inLocation = locationCards.querySelector('[data-label=atlachNacha]')

    if (inLocation) {
      ["legs1", "legs2", "legs3", "legs4"].forEach((legs) =>  {
        const legsDiv = locationCards.querySelector(`[data-label=${legs}]`)
        if (!legsDiv) {
          legsSet.value = legsSet.value.filter(item => item !== legs);

          const newDiv = document.createElement('div');
          newDiv.setAttribute('data-label', legs); // Setting the data-label attribute
          newDiv.style.width = '60px'; // Setting the width of the div
          newDiv.style.height = '84px'; // Setting the width of the div
          newDiv.style.gridArea = legs; // Assuming 'legs1' is a valid grid-area name

          locationCards.appendChild(newDiv); // Append the new div to the parent container
        }
      })
    }

    // const degrees = parseFloat(atlachNacha.dataset?.rotation || "0") || 0
    // Guard: don't clobber with transient 0/NaN
    const raw = atlachNacha.dataset?.rotation
    const parsed = Number(raw)
    const hasValid = raw != null && !Number.isNaN(parsed)
    const degrees = hasValid ? parsed : previousRotation.value
    const middleCardImg = atlachNacha.querySelector('img')
    if (!middleCardImg) return
    const middleCardRect = atlachNacha.getBoundingClientRect()
    const middleCardImgRect = middleCardImg.getBoundingClientRect()
    const originX = middleCardImgRect.left + middleCardImgRect.width / 2 - middleCardRect.left
    const originY = middleCardImgRect.top + middleCardImgRect.height / 2 - middleCardRect.top

    if (init) atlachNacha.style.transformOrigin = `${originX}px ${originY}px`
    atlachNacha.style.transition = 'none'
    atlachNacha.style.transform = `rotate(${previousRotation.value}deg)`
    const oX = middleCardImgRect.left + middleCardImgRect.width / 2
    const oY = middleCardImgRect.top + middleCardImgRect.height / 2

    document.querySelectorAll('[data-label=legs1],[data-label=legs2],[data-label=legs3],[data-label=legs4]').forEach((el) => {
      const img = el as HTMLElement
      const label = img.dataset.label
      if (!label) return

      if (init || !legsSet.value.includes(label)) {
        if(!legsSet.value.includes(label)) {
          legsSet.value = [...legsSet.value, label]
        }
        const thisRect = img.getBoundingClientRect()
        const thisX = thisRect.left
        const thisY = thisRect.top
        img.style.transformOrigin = `${oX - thisX}px ${oY - thisY}px`
      }
      img.style.transition = 'none'
      img.style.transform = `rotate(${previousRotation.value}deg)`
    });
    if (hasValid && degrees !== previousRotation.value) {
      previousRotation.value = degrees
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          atlachNacha.style.transform = `rotate(${previousRotation.value}deg)`
          atlachNacha.style.transition = 'transform 0.5s'
          document.querySelectorAll('[data-label=legs1],[data-label=legs2],[data-label=legs3],[data-label=legs4]').forEach((el) => {
            const img = el as HTMLElement
            img.style.transition = 'transform 0.5s'
            img.style.transform = `rotate(${degrees}deg)`
          })
        })
      })
    }
  }
}

function beforeLeave(e: Element) {
  const el = e as HTMLElement
  const {marginLeft, marginTop, width, height} = window.getComputedStyle(el)

  el.style.left = `${el.offsetLeft - parseFloat(marginLeft)}px`
  el.style.top = `${el.offsetTop - parseFloat(marginTop)}px`
  el.style.width = width
  el.style.height = height
  // A leaving location must give up its tokens' view-transition names: the place they move to takes the same names, and a duplicate aborts the move's transition.
  el.querySelectorAll<HTMLElement>('[style*=view-transition-name]').forEach((n) => { n.style.viewTransitionName = '' })
}

function toggleZoom(e: MouseEvent) {
  const scroller = scrollerRef.value
  const gridEl = (locationMap.value as any)?.$el ?? locationMap.value as HTMLElement | null
  if (!scroller || !gridEl) return

  if (doubleZoomActive.value) {
    setDoubleZoomActive(false)
    const from = { left: scroller.scrollLeft, top: scroller.scrollTop }
    const to = { ...doubleZoomPrevScroll }
    easeZoomTo(doubleZoomPrevValue.value, (_z, k) => {
      const e = 1 - (1 - k) ** 3
      scroller.scrollLeft = from.left + (to.left - from.left) * e
      scroller.scrollTop = from.top + (to.top - from.top) * e
    })
    return
  }

  // Already at (or past) the double-zoom level with no toggle to undo. Zooming in again would
  // only re-centre the scroller, leaving the map stuck zoomed in, so zoom out instead.
  if (locationsZoom.value >= DOUBLE_ZOOM_LEVEL) {
    easeZoomTo(doubleZoomPrevValue.value < DOUBLE_ZOOM_LEVEL ? doubleZoomPrevValue.value : 1)
    return
  }

  // Find what to focus on: the clicked location, or the investigator's location
  const target = e.target as HTMLElement
  let focusEl: HTMLElement | null = target.closest('[data-id]')
  if (!focusEl) {
    const investigator = Object.values(props.game.investigators).find(i => i.playerId === props.playerId)
    if (investigator?.location) {
      focusEl = document.querySelector<HTMLElement>(`[data-id="${investigator.location}"]`)
    }
  }
  if (!focusEl) return

  const currentZ = locationsZoom.value
  const scrollerRect = scroller.getBoundingClientRect()
  const gridRect = gridEl.getBoundingClientRect()
  const focusRect = focusEl.getBoundingClientRect()

  // Compute the grid's layout position in scroller content space. This is invariant across zoom
  // levels since flex sizes items by their natural dimensions. We must account for transform-origin:
  //   z >= 1  → origin 0 0: visual top-left === layout top-left, so read directly.
  //   z <  1  → origin center: visual top-left is shifted inward; subtract the shift to get layout.
  const gridW = gridEl.offsetWidth
  const gridH = gridEl.offsetHeight
  const gridLayoutLeft = currentZ >= 1
    ? gridRect.left - scrollerRect.left + scroller.scrollLeft
    : (gridRect.left - scrollerRect.left + scroller.scrollLeft) - gridW * (1 - currentZ) / 2
  const gridLayoutTop = currentZ >= 1
    ? gridRect.top - scrollerRect.top + scroller.scrollTop
    : (gridRect.top - scrollerRect.top + scroller.scrollTop) - gridH * (1 - currentZ) / 2

  // Natural (unscaled) center of focus within the grid.
  // Visual delta from the grid's visual top-left = natural offset × scale, for any transform-origin.
  const natX = (focusRect.left + focusRect.width / 2 - gridRect.left) / currentZ
  const natY = (focusRect.top + focusRect.height / 2 - gridRect.top) / currentZ

  // Save current state
  doubleZoomPrevValue.value = currentZ
  doubleZoomPrevScroll.left = scroller.scrollLeft
  doubleZoomPrevScroll.top = scroller.scrollTop
  setGameLocalStorageItem(props.game.id, 'doubleZoomPrevValue', String(currentZ))
  setGameLocalStorageItem(props.game.id, 'doubleZoomPrevScrollLeft', String(doubleZoomPrevScroll.left))
  setGameLocalStorageItem(props.game.id, 'doubleZoomPrevScrollTop', String(doubleZoomPrevScroll.top))

  setDoubleZoomActive(true)
  // At zoom z (origin 0 0), focus sits at gridLayoutLeft + natX * z in content space.
  // gridLayoutLeft is invariant (flex uses natural dimensions), so it holds at every frame's zoom.
  // The focus eases from where it is on screen to the centre of the viewport (clientWidth/Height,
  // which exclude scrollbars) while the zoom eases to the double-zoom level.
  const fromX = focusRect.left + focusRect.width / 2 - scrollerRect.left
  const fromY = focusRect.top + focusRect.height / 2 - scrollerRect.top
  easeZoomTo(DOUBLE_ZOOM_LEVEL, (z, k) => {
    const e = 1 - (1 - k) ** 3
    const atX = fromX + (scroller.clientWidth / 2 - fromX) * e
    const atY = fromY + (scroller.clientHeight / 2 - fromY) * e
    scroller.scrollLeft = gridLayoutLeft + natX * z - atX
    scroller.scrollTop = gridLayoutTop + natY * z - atY
  })
}

async function handleZoomScroll(e: WheelEvent) {
  e.preventDefault()
  if (e.deltaY > 0) {
    decreaseZoom()
  } else {
    increaseZoom()
  }
}

const unusedCanInteract = (u: string) => choices.value.findIndex((c) =>
  c.tag === "GridLabel" && c.gridLabel === u
)
const tarotCardAbility = (card: TarotCard) => {
  return choices.value.findIndex((c) => {
    if (c.tag === "AbilityLabel") {
      return c.ability.source.sourceTag === "TarotSource" && c.ability.source.contents.arcana === card.arcana
    }

    return false
  })
}

const victoryDisplay = computed(() => props.scenario.victoryDisplay)

const isMinimized_SkillTest = ref(false)
provide('isMinimized_SkillTest', isMinimized_SkillTest)
provide('focusPillStack', true)
function minimize_SkillTest(isMinimized:boolean){
  isMinimized_SkillTest.value = isMinimized
}

const blessTokens = computed(() => props.scenario.chaosBag.chaosTokens.filter((t) => t.face === 'BlessToken'
).length)
const curseTokens = computed(() => props.scenario.chaosBag.chaosTokens.filter((t) => t.face === 'CurseToken').length)
const frostTokens = computed(() => props.scenario.chaosBag.chaosTokens.filter((t) => t.face === 'FrostToken').length)
const bloodTokens = computed(() => props.scenario.chaosBag.chaosTokens.filter((t) => t.face === 'BloodToken').length)

// Custom campaign tokens (e.g. the Circus Ex Mortis moon) that opt into the
// totals bar via their campaign's homebrew tokens.json. Counted out of the
// chaos bag only, like the bless/curse/frost/blood totals above: sealing takes
// a token out of the bag, and sealed tokens show on the card they sit on.
/* A homebrew campaign's tokens belong to that campaign only, so everything below
works off the game's own namespace: the campaign id, or for a homebrew
standalone the scenario id it was started from (both are ":<slug>:..."). */
const homebrewNamespace = computed(() => {
  const id = props.game.campaign?.id ?? props.scenario.id
  if (!id.startsWith(':')) return null
  const parts = id.split(':')
  return parts[1] ? `:${parts[1]}` : null
})

const campaignTokens = computed(() =>
  homebrewNamespace.value === null
    ? []
    : homebrewTotalsTokens.filter((cfg) => homebrewNamespaceOf(cfg.face) === homebrewNamespace.value)
)

const homebrewTotals = computed(() => {
  const all = props.scenario.chaosBag.chaosTokens
  return campaignTokens.value
    .map((cfg) => ({
      face: cfg.face,
      tooltip: cfg.tooltip,
      image: chaosTokenImage(cfg.face),
      count: all.filter((t) => t.face === cfg.face).length,
    }))
    .filter((t) => t.count > 0)
})

// The totals plate separates scenario totals (doom, clues) from chaos bag
// counts with a hairline; it is only drawn when the bag half is non-empty.
const hasBagTotals = computed(() =>
  blessTokens.value > 0 || curseTokens.value > 0 || frostTokens.value > 0
    || bloodTokens.value > 0 || homebrewTotals.value.length > 0
)

async function removeChaosToken(face: any){
  debug.send(props.game.id, {tag: 'ChaosBagMessage', contents: {tag: 'RemoveChaosToken_', contents: face}})
}

async function addChaosToken(face: any){
  debug.send(props.game.id, {tag: 'AddChaosToken', contents: face})
}

const openEncounterDiscard = () => doShowCards(discards, t('hud.scenarioBar.encounterDiscardPile'), true)
const openVictoryDisplay = () => doShowCards(victoryDisplay, t('scenario.victoryDisplay'), false)
const openSpectralDiscard = () => doShowCards(spectralDiscards, t('hud.scenarioBar.spectralDiscardPile'), true)

provide('scenarioHudActions', {
  openChaosBag: () => {
    showChaosBag.value = true
  },
  openEncounterDiscard,
  openSpectralDiscard,
  openVictory: openVictoryDisplay,
})

/* The drawer (.scenario-cards) is mobile only. On desktop each of its blocks has a home:
 * - what hangs off an agenda or act: the banner (ScenarioTopBar / BannerHangers);
 * - the encounter piles and the victory display: the hand's deck dock (BottomDeckDock);
 * - the scenario reference block: the panel the top bar's scenario chip opens;
 * - off-map entities and the scenario's rule reminders: the top bar's right side.
 * The last two are teleported from here into the bar (#scenario-reference-slot,
 * #scenario-offmap-slot), so they keep their state and handlers in this file; on mobile the
 * teleports are off and they stay in the drawer. The bar says when its targets exist
 * (`slotsReady`); a remount of the bar re-targets the teleports by their key. If the bar goes
 * away on desktop (its error boundary took it down), the drawer comes back with the agenda and
 * act, so nothing the bar held becomes unreachable. */
const victoryZoneEnemies = computed(() => enemiesInVictoryDisplay(props.game))
/* Teleports are never switched in place: each change of target state (the bar mounted, the
 * layout going mobile) changes their key, so they mount fresh where the target already exists. A
 * Teleport whose target appears in the same patch, or toggles `disabled` while its target is being
 * removed, fails to move its children. 0 = no bar to teleport into. */
const barSlotsKey = ref(0)
let barMounts = 0
const barDown = ref(false)
const onBarSlotsReady = () => {
  barDown.value = false
  barSlotsKey.value = ++barMounts
}
const onBarSlotsGone = () => {
  barSlotsKey.value = 0
  barDown.value = true
}
const teleportToBar = computed<boolean>(() => barSlotsKey.value > 0)
const drawerShown = computed<boolean>(() => barDown.value)

/* The floating Blob lights switch sits over its anchor in the bar's right side, which moves when
 * off-map groups come and go or wrap; follow it. */
let offmapResizeObserver: ResizeObserver | null = null
watch(barSlotsKey, () => nextTick(() => {
  offmapResizeObserver?.disconnect()
  const slot = document.getElementById('scenario-offmap-slot')
  if (!slot) return
  offmapResizeObserver ??= new ResizeObserver(updateRealityAcidLightRect)
  offmapResizeObserver.observe(slot)
  updateRealityAcidLightRect()
}))

/* The reference panel rings its chip while a question names something in it, and opens by itself
 * when nothing else is left to do. */
const referenceAbout = computed(() => ({
  indexes: new Set(abilities.value.map((a) => a.index)),
  ids: new Set<string>([
    ...scenarioReferenceTreacheries.value,
    ...cardsUnderScenarioReference.value.map((c) => cardId(c)),
    ...scenarioSealedChaosTokens.value.map((token) => token.id),
  ]),
  keys: [...keys.value, ...spentKeys.value],
}))
const isReferenceChoice = (c: InterpretedChoice) => choiceIsAbout(c, referenceAbout.value)
const referenceHasChoice = computed<boolean>(() => actionHub.hub.value.allChoices.some(isReferenceChoice))
const referenceAutoOpen = computed<boolean>(() => onlyChoicesAbout(actionHub.hub.value, isReferenceChoice))
</script>

<template>
  <div v-if="upgradeDeck" id="game" class="game">
    <UpgradeDeck :game="game" :key="playerId" :playerId="playerId" @choose="choose" @update="update"/>
  </div>
  <div v-else-if="!gameOver" id="scenario" class="scenario" :class="focusKind && ['scenario--focus', `scenario--focus-${focusKind}`]" :data-scenario="scenario.id">
    <SmokePuffLayer />
    <aside class="left-hud-column" :style="{ '--hud-seat-count': Math.max(0, playerOrder.length - 1) }">
      <div class="left-hud-column__top">
        <FocusSurfaceBoundary name="InvestigatorHudDock" :resetKey="game.scenarioSteps">
          <InvestigatorHudDock :game="game" :playerId="playerId" @choose="choose" />
        </FocusSurfaceBoundary>
      </div>
      <FocusSurfaceBoundary name="ActionCommandDock" :resetKey="game.scenarioSteps">
        <ActionCommandDock :game="game" :playerId="playerId" :docked="true" @choose="choose" />
      </FocusSurfaceBoundary>
    </aside>
    <FocusSurfaceBoundary name="ActionPickerModal" :resetKey="game.scenarioSteps">
      <ActionPickerModal :game="game" :playerId="playerId" @choose="choose" />
      <CardViewHost :game="game" :playerId="playerId" @choose="choose" />
    </FocusSurfaceBoundary>
    <FocusSurfaceBoundary name="DamageSoakModal" :resetKey="game.scenarioSteps">
      <DamageSoakModal :game="game" :playerId="playerId" @choose="choose" />
    </FocusSurfaceBoundary>
    <FocusSurfaceBoundary name="GenericChoiceModal" :resetKey="game.scenarioSteps">
      <GenericChoiceModal :game="game" :playerId="playerId" @choose="choose" />
    </FocusSurfaceBoundary>
    <FocusSurfaceBoundary name="TriggerFocusModal" :resetKey="game.scenarioSteps">
      <TriggerFocusModal :game="game" :playerId="playerId" @choose="choose" />
    </FocusSurfaceBoundary>
    <FocusSurfaceBoundary name="AgendaActAdvanceSpotlight" :resetKey="game.scenarioSteps">
      <AgendaActAdvanceSpotlight :game="game" :playerId="playerId" @choose="choose" />
    </FocusSurfaceBoundary>
    <PressHint :game="game" :playerId="playerId" />
    <SkillTestIntro :game="game" :playerId="playerId" />
    <ActionAnnouncer :game="game" :playerId="playerId" />
    <PeerFocusMarks :game="game" :playerId="playerId" />
    <FocusSurfaceBoundary name="SkillTestFocusModal" :resetKey="game.scenarioSteps">
      <SkillTestFocusModal
        v-if="game.skillTest"
        :game="game"
        :chaosBag="scenario.chaosBag"
        :skillTest="game.skillTest"
        :playerId="playerId"
        @choose="choose"
      />
    </FocusSurfaceBoundary>
    <div class="scenario-body" :class="{'split-view': splitView, 'scenario-body--notifier-overlays': drawerShown && showScenarioNotifierBar }">
      <!-- Minimised focus screens (MinimizedPill) stack here, at the board's top-right. -->
      <div id="focus-pill-stack" class="focus-pill-stack"></div>
      <Draggable v-if="showOutOfPlay || forcedShowOutOfPlay">
        <template #handle><header><h2>{{ $t('gameBar.outOfPlay') }}</h2></header></template>
        <div class="card-row-cards">
          <div v-for="card in outOfPlay" :key="cardId(card)" class="card-row-card">
            <CardView :game="game" :card="card" :playerId="playerId" @choose="$emit('choose', $event)" />
          </div>
          <EnemyView
            v-for="enemy in outOfPlayEnemies"
            :key="enemy.id"
            :enemy="enemy"
            :game="game"
            :playerId="playerId"
            @choose="choose"
          />
        </div>
        <button v-if="!forcedShowOutOfPlay" class="close button" @click="showOutOfPlay = false">{{$t('close')}}</button>
      </Draggable>
      <DebugCardDropHint />
      <ChaosBagWindow v-if="showChaosBag" :game="game" @close="showChaosBag = false">
        <ChaosBag :game="game" :skillTest="null" :chaosBag="scenario.chaosBag" :playerId="playerId" @choose="choose" />
        <div v-if="debug.active" class="buttons buttons-row">
          <div class="tri-button blessed">
            <button class="button blessed" @click="removeChaosToken('BlessToken')">-</button>
            <span class="bless-icon"></span>
            <button class="button blessed" @click="addChaosToken('BlessToken')">+</button>
          </div>
          <div class="tri-button cursed">
            <button class="button cursed" @click="removeChaosToken('CurseToken')">-</button>
            <span class="curse-icon"></span>
            <button class="button cursed" @click="addChaosToken('CurseToken')">+</button>
          </div>
          <div class="tri-button frost">
            <button class="button frost" @click="removeChaosToken('FrostToken')">-</button>
            <span class="frost-icon"></span>
            <button class="button frost" @click="addChaosToken('FrostToken')">+</button>
          </div>
          <div class="tri-button blood">
            <button class="button blood" @click="removeChaosToken('BloodToken')">-</button>
            <span class="blood-icon"></span>
            <button class="button blood" @click="addChaosToken('BloodToken')">+</button>
          </div>
          <div class="tri-button">
            <button class="button" @click="removeChaosToken('PlusOne')">-</button>
            <span>+1</span>
            <button class="button" @click="addChaosToken('PlusOne')">+</button>
          </div>
          <div class="tri-button">
            <button class="button" @click="removeChaosToken('Zero')">-</button>
            <span>0</span>
            <button class="button" @click="addChaosToken('Zero')">+</button>
          </div>
          <div class="tri-button">
            <button class="button" @click="removeChaosToken('MinusOne')">-</button>
            <span>-1</span>
            <button class="button" @click="addChaosToken('MinusOne')">+</button>
          </div>
          <div class="tri-button">
            <button class="button" @click="removeChaosToken('MinusTwo')">-</button>
            <span>-2</span>
            <button class="button" @click="addChaosToken('MinusTwo')">+</button>
          </div>
          <div class="tri-button">
            <button class="button" @click="removeChaosToken('MinusThree')">-</button>
            <span>-3</span>
            <button class="button" @click="addChaosToken('MinusThree')">+</button>
          </div>
          <div class="tri-button">
            <button class="button" @click="removeChaosToken('MinusFour')">-</button>
            <span>-4</span>
            <button class="button" @click="addChaosToken('MinusFour')">+</button>
          </div>
          <div class="tri-button">
            <button class="button" @click="removeChaosToken('MinusFive')">-</button>
            <span>-5</span>
            <button class="button" @click="addChaosToken('MinusFive')">+</button>
          </div>
          <div class="tri-button">
            <button class="button" @click="removeChaosToken('MinusSix')">-</button>
            <span>-6</span>
            <button class="button" @click="addChaosToken('MinusSix')">+</button>
          </div>
          <div class="tri-button">
            <button class="button" @click="removeChaosToken('MinusSeven')">-</button>
            <span>-7</span>
            <button class="button" @click="addChaosToken('MinusSeven')">+</button>
          </div>
          <div class="tri-button">
            <button class="button" @click="removeChaosToken('MinusEight')">-</button>
            <span>-8</span>
            <button class="button" @click="addChaosToken('MinusEight')">+</button>
          </div>
          <div class="tri-button">
            <button class="button" @click="removeChaosToken('Skull')">-</button>
            <span class="skull-icon"></span>
            <button class="button" @click="addChaosToken('Skull')">+</button>
          </div>
          <div class="tri-button">
            <button class="button" @click="removeChaosToken('Cultist')">-</button>
            <span class="cultist-icon"></span>
            <button class="button" @click="addChaosToken('Cultist')">+</button>
          </div>
          <div class="tri-button">
            <button class="button" @click="removeChaosToken('Tablet')">-</button>
            <span class="tablet-icon"></span>
            <button class="button" @click="addChaosToken('Tablet')">+</button>
          </div>
          <div class="tri-button">
            <button class="button" @click="removeChaosToken('ElderThing')">-</button>
            <span class="elder-thing-icon"></span>
            <button class="button" @click="addChaosToken('ElderThing')">+</button>
          </div>
          <div class="tri-button elder-sign-button">
            <button class="button elder-sign-button" @click="removeChaosToken('ElderSign')">-</button>
            <span class="elder-sign"></span>
            <button class="button elder-sign-button" @click="addChaosToken('ElderSign')">+</button>
          </div>
          <div class="tri-button auto-fail-button">
            <button class="button auto-fail-button" @click="removeChaosToken('AutoFail')">-</button>
            <span class="auto-fail"></span>
            <button class="button auto-fail-button" @click="addChaosToken('AutoFail')">+</button>
          </div>
          <div
            v-for="token in campaignTokens"
            :key="token.face"
            class="tri-button homebrew-token"
            :style="{ backgroundColor: token.background, color: token.iconColor }"
            :title="token.tooltip"
          >
            <button class="button" @click="removeChaosToken(token.face)">-</button>
            <span v-if="token.icon" :class="token.icon"></span>
            <span v-else><img :src="chaosTokenImage(token.face)" :alt="token.tooltip ?? token.face" /></span>
            <button class="button" @click="addChaosToken(token.face)">+</button>
          </div>
        </div>
        <SandboxReveal
          v-if="debug.active || scenario.chaosBag.debugRevealedChaosTokens.length > 0"
          :game="game"
          :chaosBag="scenario.chaosBag"
          :playerId="playerId"
        />
      </ChaosBagWindow>
      <CardRow
        v-if="showCards.ref.length > 0"
        :game="game"
        :cards="showCards.ref"
        :isDiscards="viewingDiscard"
        :title="cardRowTitle"
        :playerId="playerId"
        :revealed="revealingCards"
        @choose="choose"
        @close="hideCards"
      />
      <div class="scenario-top-region">
        <FocusSurfaceBoundary name="ScenarioTopBar" :resetKey="game.scenarioSteps">
          <ScenarioTopBar
            :game="game"
            :scenario="scenario"
            :playerId="playerId"
            :referenceHasChoice="referenceHasChoice"
            :referenceAutoOpen="referenceAutoOpen"
            :referenceDrop="scenarioCardDrop"
            :referenceAbilityIndexes="abilities.map((a) => a.index)"
            @choose="choose"
            @slotsReady="onBarSlotsReady"
            @slotsGone="onBarSlotsGone"
          />
        </FocusSurfaceBoundary>
        <div
          v-show="drawerShown"
          class="scenario-cards"
          :class="{ 'scenario-cards--has-badges': drawerShown && showScenarioNotifierBar }"
        >
        <!-- Off-map blocks: in the drawer on mobile, teleported to the top bar's right side on desktop. -->
        <Teleport to="#scenario-offmap-slot" :disabled="!teleportToBar" :key="`shadows-${barSlotsKey}`">
        <div v-if="anyInTheShadowLocations || inTheShadows.length > 0 || inTheShadowsInvestigators.length > 0" class="in-the-shadows" :class="{ 'offmap-group': teleportToBar }">
          <span v-if="teleportToBar" class="offmap-group__label">{{ t('hud.scenarioBar.offmap.shadows') }}</span>
          <template v-if="anyInTheShadowLocations">
            <Location
              v-if="inTheShadowLocations.left && game.locations[inTheShadowLocations.left]"
              class="location"
              :game="game"
              :playerId="playerId"
              :location="game.locations[inTheShadowLocations.left]"
              @choose="choose"
              @show="doShowCards"
            />
            <Location
              v-if="inTheShadowLocations.middle && game.locations[inTheShadowLocations.middle]"
              class="location"
              :game="game"
              :playerId="playerId"
              :location="game.locations[inTheShadowLocations.middle]"
              @choose="choose"
              @show="doShowCards"
            />
            <Location
              v-if="inTheShadowLocations.right && game.locations[inTheShadowLocations.right]"
              class="location"
              :game="game"
              :playerId="playerId"
              :location="game.locations[inTheShadowLocations.right]"
              @choose="choose"
              @show="doShowCards"
            />
          </template>
          <EnemyView
            v-for="enemy in inTheShadows"
            :key="enemy.id"
            :enemy="enemy"
            :game="game"
            :playerId="playerId"
            :atLocation="teleportToBar"
            @choose="choose"
          />
          <Investigator
            v-for="investigator in inTheShadowsInvestigators"
            :key="investigator.id"
            :choices="[]"
            :investigator="investigator"
            :playerId="playerId"
            :game="game"
            :portrait="true"
          />
        </div>
        </Teleport>
        <Teleport to="#scenario-offmap-slot" :disabled="!teleportToBar" :key="`void-${barSlotsKey}`">
        <div v-if="topEnemyInVoid" :class="{ 'offmap-group': teleportToBar }">
          <span v-if="teleportToBar" class="offmap-group__label">{{ t('hud.scenarioBar.offmap.void') }}</span>
          <EnemyView
            :enemy="topEnemyInVoid"
            :game="game"
            :playerId="playerId"
            :atLocation="teleportToBar"
            @choose="choose"
          />
        </div>
        <div v-if="showCthulhuBoard" class="cthulhu-board-row">
          <aside
            v-if="resolvingCthulhuDeckStory && resolvingCthulhuDeckStoryImage"
            class="resolving-cthulhu-card"
            :aria-label="$t('gameUi.cthulhuDeckResolving')"
          >
            <img
              class="card"
              :class="{ 'source-highlight': scenario.meta?.activeCthulhuFacet }"
              :src="resolvingCthulhuDeckStoryImage"
              alt=""
            />
          </aside>
          <CthulhuBoard
            :game="game"
            :playerId="playerId"
            :enemies="cthulhuBoardEnemies"
            @choose="choose"
          />
        </div>
        </Teleport>

        <div v-if="drawerShown" class="scenario-decks" :style="scenarioDeckStyles">
          <TransitionGroup
            v-if="Object.values(game.agendas).length > 0"
            name="deck-advance"
            :duration="{ enter: 0, leave: 420 }"
          >
            <Agenda
              v-for="(agenda, key) in game.agendas"
              :key="key"
              :agenda="agenda"
              :remainingStack="scenario.agendaStack[agenda.deckId] || []"
              :completedStack="scenario.completedAgendaStack[agenda.deckId] || []"
              :game="game"
              :playerId="playerId"
              :style="{ 'grid-area': `agenda${agenda.deckId}`, 'justify-self': 'center' }"
              @choose="choose"
              @show="doShowCards"
            />
          </TransitionGroup>
          <div v-else-if="agendaGroupedTreacheries.length > 0" class="treacheries">
            <div v-for="([cCode, treacheries], idx) in agendaGroupedTreacheries" :key="cCode" class="treachery-group" :style="{ zIndex: `calc(var(--z-index-10) * ${agendaGroupedTreacheries.length - idx})` }">
              <div v-for="treacheryId in treacheries" class="treachery-card" :key="treacheryId" >
                <TreacheryView
                  :treachery="game.treacheries[treacheryId]"
                  :game="game"
                  :playerId="playerId"
                  @choose="$emit('choose', $event)"
                  :overlay-delay="310"
                />
              </div>
            </div>
          </div>

          <TransitionGroup name="deck-advance" :duration="{ enter: 0, leave: 420 }">
            <Act
              v-for="(act, key) in game.acts"
              :key="key"
              :act="act"
              :remainingStack="scenario.actStack[act.deckId] || []"
              :completedStack="scenario.completedActStack[act.deckId] || []"
              :game="game"
              :playerId="playerId"
              :style="{ 'grid-area': `act${act.deckId}`, 'justify-self': 'center' }"
              @choose="choose"
              @show="doShowCards"
            />
          </TransitionGroup>
        </div>

        <!-- Enemies in the victory display zone: their cards are in the dock's victory pill, but a
             question about the enemy itself (EnemyTarget) needs the enemy (mobile: VictoryDisplay.vue). -->
        <Teleport v-if="victoryZoneEnemies.length > 0" to="#scenario-offmap-slot" :disabled="!teleportToBar" :key="`victory-${barSlotsKey}`">
          <div class="offmap-group">
            <span class="offmap-group__label">{{ t('hud.scenarioBar.offmap.victory') }}</span>
            <EnemyView
              v-for="enemy in victoryZoneEnemies"
              :key="enemy.id"
              :enemy="enemy"
              :game="game"
              :playerId="playerId"
              :atLocation="teleportToBar"
              @choose="choose"
            />
          </div>
        </Teleport>

        <!-- Treacheries next to the agenda when no agenda is in play: no banner to hang from. -->
        <Teleport v-if="teleportToBar && Object.keys(game.agendas).length === 0 && agendaGroupedTreacheries.length > 0" to="#scenario-offmap-slot" :key="`nextToAgenda-${barSlotsKey}`">
          <div class="offmap-group">
            <span class="offmap-group__label">{{ t('hud.scenarioBar.offmap.nextToAgenda') }}</span>
            <template v-for="[cCode, treacheries] in agendaGroupedTreacheries" :key="cCode">
              <TreacheryView
                v-for="treacheryId in treacheries"
                :key="treacheryId"
                :treachery="game.treacheries[treacheryId]"
                :game="game"
                :playerId="playerId"
                @choose="choose"
              />
            </template>
          </div>
        </Teleport>

        <Teleport to="#scenario-offmap-slot" :disabled="!teleportToBar" :key="`pursuit-${barSlotsKey}`">
        <div v-if="pursuit.length > 0" :class="teleportToBar ? 'offmap-group' : 'offmap-wrap'">
        <span v-if="teleportToBar" class="offmap-group__label">{{ t('hud.scenarioBar.offmap.pursuit') }}</span>
        <EnemyView
          v-for="enemy in pursuit"
          :key="enemy.id"
          :enemy="enemy"
          :game="game"
          :playerId="playerId"
          :atLocation="teleportToBar"
          @choose="choose"
        />
        </div>
        </Teleport>

        <Teleport to="#scenario-offmap-slot" :disabled="!teleportToBar" :key="`global-${barSlotsKey}`">
        <div v-if="globalEnemies.length + globalStories.length + globalAssets.length > 0" :class="teleportToBar ? 'offmap-group' : 'offmap-wrap'">
        <span v-if="teleportToBar" class="offmap-group__label">{{ t('hud.scenarioBar.offmap.global') }}</span>
        <EnemyView
          v-for="enemy in globalEnemies"
          :key="enemy.id"
          :enemy="enemy"
          :game="game"
          :playerId="playerId"
          :atLocation="teleportToBar"
          @choose="choose"
        />

        <Story
          v-for="story in globalStories"
          :key="globalStoryKey(story)"
          :story="story"
          :game="game"
          :playerId="playerId"
          @choose="choose"
        />

        <Asset
          v-for="asset in globalAssets"
          :key="asset.id"
          :asset="asset"
          :game="game"
          :playerId="playerId"
          @choose="choose"
        />
        </div>
        </Teleport>

        <!-- The scenario reference block: the drawer on mobile, the chip's panel on desktop. -->
        <Teleport to="#scenario-reference-slot" :disabled="!teleportToBar" :key="`reference-${barSlotsKey}`">
        <div class="scenario-guide" :class="{ 'scenario-guide--in-panel': teleportToBar }">
          <div class="scenario-guide-main">
            <div class="scenario-guide-card-wrapper">
              <div class="scenario-guide-card" v-bind="scenarioCardDrop">
                <img
                  class="card"
                  :src="scenarioGuide"
                  :data-spent-keys="JSON.stringify(spentKeys)"
                  :data-depth="currentDepth"
                />
                <img
                  v-for="reference in additionalReferences"
                  class="card"
                  :src="reference"
                />
              </div>
              <!-- The scenario's numbers, named (ScenarioCounters, also in the top bar's totals). -->
              <div class="scenario-guide-counters"><ScenarioCounters :scenario="scenario" /></div>
              <div class="spent-keys" v-if="spentKeys.length > 0">
                <KeyToken v-for="k in spentKeys" :key="keyToId(k)" :keyToken="k" :game="game" :playerId="playerId" @choose="choose" />
              </div>
              <div class="pool" v-if="hasPool">
                <PoolItem v-if="resources && resources > 0" type="resource" :amount="resources" />
                <PoolItem v-if="damage && damage > 0" type="damage" :amount="damage" />
              </div>
            </div>
            <SealedChaosTokens
              v-if="scenarioSealedChaosTokens.length > 0"
              :tokens="scenarioSealedChaosTokens"
              :game="game"
              :playerId="playerId"
              @choose="choose"
            />
            <div v-if="scenarioReferenceTreacheries.length > 0" class="scenario-reference-attachments">
              <TreacheryView
                v-for="treacheryId in scenarioReferenceTreacheries"
                :key="treacheryId"
                :treachery="game.treacheries[treacheryId]"
                :game="game"
                :playerId="playerId"
                @choose="choose"
                :overlay-delay="310"
              />
            </div>
            <div v-if="heededDanielsWarning" class="spoken-hastur-recorder">
              <button
                type="button"
                class="spoken-hastur-button"
                :disabled="!hasturSpeaker"
                v-tooltip="spokenHasturTooltip"
                :aria-label="spokenHasturTooltip"
                @click.stop.prevent="recordSpokenHastur"
              >
                <img :src="imgsrc('chaos-tokens/ct-cultist.png')" alt="" />
              </button>
            </div>
            <div v-if="speaksTheUnspeakableOath" class="spoken-hastur-recorder">
              <button
                type="button"
                class="spoken-hastur-button"
                :disabled="!hasturSpeaker"
                v-tooltip="unspeakableOathTooltip"
                :aria-label="unspeakableOathTooltip"
                @click.stop.prevent="recordSpokenHastur"
              >
                <img :src="imgsrc('chaos-tokens/ct-elderthing.png')" alt="" />
              </button>
            </div>
          </div>
          <div class="keys" v-if="keys.length > 0">
            <KeyToken v-for="k in keys" :key="keyToId(k)" :keyToken="k" :game="game" :playerId="playerId" @choose="choose" />
          </div>
          <label v-if="debug.active" class="debug-difficulty">
            <span>{{ $t('debugUi.difficulty') }}</span>
            <select :value="displayedScenarioDifficulty" @change="changeScenarioDifficulty">
              <option value="Easy">{{ $t('adminStats.difficulty.Easy') }}</option>
              <option value="Standard">{{ $t('adminStats.difficulty.Standard') }}</option>
              <option value="Hard">{{ $t('adminStats.difficulty.Hard') }}</option>
              <option value="Expert">{{ $t('adminStats.difficulty.Expert') }}</option>
            </select>
          </label>
          <button
            v-if="debug.active && scenarioHasDebugOptions(scenario)"
            type="button"
            class="scenario-debug-toggle"
            @click="showScenarioDebugOptions = true"
          >
            {{ $t('debugUi.debug') }}
          </button>
          <CardsUnderIndicator
            v-if="cardsUnderScenarioReference.length > 0"
            class="scenario-cards-under"
            :cards="cardsUnderScenarioReference"
            :game="game"
            :playerId="playerId"
            :label="$t('scenario.cardsUnderScenarioReference')"
            full-width
            @choose="choose"
          />
        </div>
        </Teleport>

        <Teleport to="#scenario-offmap-slot" :disabled="!teleportToBar" :key="`hollowed-${barSlotsKey}`">
        <div v-if="hollowed.length > 0" class="discard" :class="{ 'offmap-group': teleportToBar }">
          <div class="discard-card">
            <CardView
              :game="game"
              :card="hollowed[0]"
              :playerId="playerId"
              class="card"
            />
          </div>
          <div class="buttons">
            <CardsUnderIndicator
              v-model:shown="hollowedPopoverShown"
              class="view-discard-button"
              :cards="hollowed"
              :game="game"
              :playerId="playerId"
              :label="t('scenario.hollowed')"
              :fullWidth="true"
              @choose="choose"
            />
          </div>
        </div>
        </Teleport>

        <Teleport to="#scenario-offmap-slot" :disabled="!teleportToBar" :key="`reminders-${barSlotsKey}`">
        <div v-if="showScenarioNotifierBar" class="scenario-badges" :class="{ 'scenario-badges--in-bar': teleportToBar }" :aria-label="$t('gameUi.scenarioReminders')">
          <div
            v-for="badge in scenarioBadges"
            :key="badge.key"
            class="scenario-badge"
            v-tooltip="badge.detail"
            :aria-label="badge.detail ? `${badge.label}: ${badge.detail}` : badge.label"
          >
            <span class="scenario-badge-icon" aria-hidden="true">{{ badge.icon }}</span>
            <span class="scenario-badge-text">
              <strong>{{ badge.label }}</strong>
              <small v-if="badge.detail">{{ badge.detail }}</small>
            </span>
          </div>
          <button
            v-if="rainAvailable"
            type="button"
            class="scenario-badge rain-switch"
            :class="{ 'rain-switch--on': rainEnabled }"
            :title="rainEnabled ? $t('gameUi.stopRain') : $t('gameUi.letItRain')"
            @click="rainEnabled = !rainEnabled"
          >
            <span class="rain-switch-track" aria-hidden="true">
              <span class="rain-switch-knob"></span>
            </span>
            <span class="scenario-badge-text rain-switch-label">
              <strong>{{ rainEnabled ? $t('gameUi.rainOn') : $t('gameUi.rainOff') }}</strong>
            </span>
          </button>
          <span
            v-if="realityAcidLightDevoured"
            ref="realityAcidLightAnchor"
            class="scenario-badge reality-acid-light-switch-anchor"
            aria-hidden="true"
          >
            <span class="reality-acid-light-switch-track">
              <span class="reality-acid-light-switch-knob"></span>
            </span>
            <span class="scenario-badge-text reality-acid-light-switch-label">
              <strong>{{ realityAcidLightActive ? $t('gameUi.lightsOff') : $t('gameUi.lightsOn') }}</strong>
            </span>
          </span>
          <Teleport to="body">
            <button
              v-if="realityAcidLightDevoured"
              type="button"
              class="scenario-badge reality-acid-light-switch reality-acid-light-switch--floating"
              :class="{ 'reality-acid-light-switch--on': realityAcidLightActive }"
              :style="{
                left: `${realityAcidLightRect.left}px`,
                top: `${realityAcidLightRect.top}px`,
                width: `${realityAcidLightRect.width}px`,
                height: `${realityAcidLightRect.height}px`,
              }"
              :title="realityAcidLightActive ? $t('gameUi.lightsBackOn') : $t('gameUi.turnLightsOff')"
              @click="$emit('toggleRealityAcidLight')"
            >
              <span class="reality-acid-light-switch-track" aria-hidden="true">
                <span class="reality-acid-light-switch-knob"></span>
              </span>
              <span class="scenario-badge-text reality-acid-light-switch-label">
                <strong>{{ realityAcidLightActive ? $t('gameUi.lightsOff') : $t('gameUi.lightsOn') }}</strong>
              </span>
            </button>
          </Teleport>
        </div>
        </Teleport>

        <div
          v-if="props.scenario.hasEncounterDeck && !hideEncounterDeck"
          class="scenario-balance-placeholder"
          aria-hidden="true"
        ></div>
      </div>
      </div>

      <RainOverlay :enabled="showRain" :options="rainOptions">
      <div
        ref="locationCardsContainer"
        class="location-cards-container"
        :class="{
          'location-cards-container--hidden-action': hasHiddenLocationActionEdge,
          'location-cards-container--hidden-action-top': hiddenLocationActionEdges.top,
          'location-cards-container--hidden-action-right': hiddenLocationActionEdges.right,
          'location-cards-container--hidden-action-bottom': hiddenLocationActionEdges.bottom,
          'location-cards-container--hidden-action-left': hiddenLocationActionEdges.left,
          'location-cards-container--unlocked': locationsUnlocked,
          'location-cards-container--fullscreen': locationsFullscreen,
        }"
        :style="attackContainerStyle"
        @dragover="onDragOverLocations"
        @drop="onDropLocation"
        @dblclick.passive="toggleZoom"
        @wheel.alt="handleZoomScroll"
      >
        <AttackCutinRibbon />
        <FocusSurfaceBoundary name="TargetPromptBar" :resetKey="game.scenarioSteps">
          <TargetPromptBar :game="game" :playerId="playerId" @choose="choose" />
        </FocusSurfaceBoundary>
        <TurnIndicator :game="game" :playerId="playerId" />
        <div
          v-if="(scenarioDecks && scenarioDecks.length > 0) || tarotCards.length > 0"
          class="map-scenario-tray"
          @pointerdown.stop
          @dblclick.stop
        >
          <div v-if="tarotCards.length > 0" class="map-scenario-tray__tarot">
            <div
              v-for="tarotCard in tarotCards"
              :key="tarotCard.arcana"
              class="tarot-card-container"
              :class="{ [tarotCard.facing]: true, 'can-interact': tarotCardAbility(tarotCard) !== -1 }"
              @click="choose(tarotCardAbility(tarotCard))"
            >
              <img :src="imgsrc(`tarot/${tarotCardImage(tarotCard)}`)" :class="tarotCard.facing" class="card tarot-card" />
            </div>
          </div>
          <ScenarioDeck
            v-for="[,scenarioDeck] in scenarioDecks"
            :key="scenarioDeck[0]"
            :deck="scenarioDeck"
            :discardPile="scenarioDeckDiscard(scenarioDeck[0])"
            :game="game"
            :playerId="playerId"
            @choose="choose"
            @show="doShowCards"
          />
        </div>
        <!-- ponytail: in-board mirror of the player-zone zoom-control; duplicated markup
             beats prop-drilling ~10 handlers into a shared child. Keep the two in sync.
             Used for fullscreen (floating, top right) and for split view, where the
             player zone is too narrow for it and it docks to the bottom of the board
             instead. The player-zone copy hides itself in split view. -->
        <div
          v-if="locationsFullscreen || splitView"
          class="zoom-control"
          :class="locationsFullscreen ? 'zoom-control--fullscreen' : 'zoom-control--docked'"
          @dblclick.stop
        >
          <DebugTokenPanel v-if="debug.active" :game-id="game.id" />
          <button class="zoom-btn" @pointerdown.stop="startHold(decreaseZoom)" @pointerup="stopHold" @pointerleave="stopHold">−</button>
          <ZoomSlider :zoom="zoomModel" />
          <button class="zoom-btn" @pointerdown.stop="startHold(increaseZoom)" @pointerup="stopHold" @pointerleave="stopHold">+</button>
          <button
            class="zoom-btn"
            :class="{ 'zoom-btn--active': locationsUnlocked }"
            @click.stop="toggleLocationsUnlocked"
            v-tooltip="locationsUnlocked ? $t('gameUi.lockLocations') : $t('gameUi.unlockLocations')"
          >
            <LockOpenIcon v-if="locationsUnlocked" class="zoom-btn__icon" />
            <LockClosedIcon v-else class="zoom-btn__icon" />
          </button>
          <button
            v-if="hasAnyOffset"
            class="zoom-btn"
            @click.stop="resetLocationsLayout"
            v-tooltip="$t('gameUi.resetLocations')"
          >
            <ArrowUturnLeftIcon class="zoom-btn__icon" />
          </button>
          <button
            class="zoom-btn"
            :class="{ 'zoom-btn--active': locationsFullscreen }"
            @click.stop="locationsFullscreen = !locationsFullscreen"
            v-tooltip="locationsFullscreen ? $t('gameUi.exitFullscreenLocations') : $t('gameUi.fullscreenLocations')"
          >
            <ArrowsPointingInIcon v-if="locationsFullscreen" class="zoom-btn__icon" />
            <ArrowsPointingOutIcon v-else class="zoom-btn__icon" />
          </button>
        </div>
        <div
          class="location-cards-scroller"
          ref="scrollerRef"
          :style="attackCameraStyle"
          @pointerdown="onStagePointerDown"
          @pointermove="onStagePointerMove"
          @pointerup="onStagePointerUp"
          @pointercancel="onStagePointerUp"
          @touchstart="onStageTouchStart"
          @touchmove="onStageTouchMove"
          @touchend="onStageTouchEnd"
          @touchcancel="onStageTouchEnd"
          @click.capture="onStageClick"
        >
        <div class="location-cards-stage">
        <Connections
          ref="connectionsRef"
          :game="game"
          :playerId="playerId"
          :allowCurvedPaths="allowCurvedPaths"
          :enableCosmicEmissaryAnimation="enableCosmicEmissaryAnimation"
          :zoom="zoomModel.get"
          @choose="choose"
        />
        <transition-group name="map" tag="div" ref="locationMap" class="location-cards" :css="props.scenario.id !== 'c10651'" :style="locationStyles" @before-leave="beforeLeave">
          <!-- The group reads only key lists (mapKeys); each child is drawn in its own GroupItem (why: GroupItem.vue). -->
          <!-- Keyed by id, not label: a location that changes grid label (the
               Great Lift sliding between levels) must stay the same element so
               TransitionGroup FLIP-animates it into its new cell. Keying by
               label made that read as a leave + enter, so it teleported. -->
          <!-- A group's box is its own grid area and lays its members out inside it. -->
          <GroupItem v-for="boxKey in mapKeys.boxes" :key="`group-${boxKey}`" :get="() => locationGroupBoxes.find((b) => b.key === boxKey)!" v-slot="{ value: box }">
          <div
            class="location-group"
            :class="{ 'location-group--dragging': draggingLocationIds.includes(box.members[0].id) }"
            :data-id="box.key"
            :data-group-key="box.key"
            :style="box.style"
          >
            <LocationCell
              v-for="location in box.members"
              :key="location.id"
              :game="game"
              :playerId="playerId"
              :location="location"
              :cellStyle="cosmicEmissaryLocationCellStyles[location.label]"
              :canInteract="locationCanInteract(location)"
              :locationsUnlocked="locationsUnlocked"
              :dragging="draggingLocationIds.includes(location.id)"
              :abyssIsLocation="abyssIsLocation"
              :abyssDeckCount="abyssDeckCount"
              :onPointerDownCapture="onLocationPointerDown"
              :onClickCapture="suppressLocationInteractionWhenUnlocked"
              @choose="choose"
              @show="doShowCards"
            />
          </div>
          </GroupItem>
          <GroupItem v-for="locationId in mapKeys.locations" :key="locationId" :get="() => ungroupedLocations.find((l) => l.id === locationId)!" v-slot="{ value: location }">
          <LocationCell
            :game="game"
            :playerId="playerId"
            :location="location"
            :gridArea="location.label"
            :cellStyle="cosmicEmissaryLocationCellStyles[location.label]"
            :offsetStyle="locationOffsetStyle(location)"
            :canInteract="locationCanInteract(location)"
            :locationsUnlocked="locationsUnlocked"
            :dragging="draggingLocationIds.includes(location.id)"
            :abyssIsLocation="abyssIsLocation"
            :abyssDeckCount="abyssDeckCount"
            :onPointerDownCapture="onLocationPointerDown"
            :onClickCapture="suppressLocationInteractionWhenUnlocked"
            @choose="choose"
            @show="doShowCards"
          />
          </GroupItem>
          <GroupItem v-for="enemyId in mapKeys.enemies" :key="enemyId" :get="() => enemiesAsLocations.find((e) => e.id === enemyId)!" v-slot="{ value: enemy }">
          <EnemyView
            :enemy="enemy"
            :game="game"
            :playerId="playerId"
            :data-label="enemy.asSelfLocation"
            :data-rotation="enemy.meta?.rotation ?? null"
            :style="[
              { 'grid-area': enemy.asSelfLocation, 'justify-self': 'center', 'align-items': 'center' },
              enemy.asSelfLocation ? (cosmicEmissaryEnemyStyles[enemy.asSelfLocation] ?? {}) : {},
            ]"
            @choose="choose"
          />
          </GroupItem>
          <!-- A story in a grid cell of its own, beside the map rather than at a
               location (Red Sunrise's Path Forward). -->
          <GroupItem v-for="storyId in mapKeys.stories" :key="`grid-story-${storyId}`" :get="() => gridStories.find((e) => e.story.id === storyId)!" v-slot="{ value: entry }">
          <div
            class="grid-story"
            :data-label="entry.area"
            :style="{ 'grid-area': entry.area, 'justify-self': 'center', 'align-self': 'center' }"
          >
            <Story :story="entry.story" :game="game" :playerId="playerId" @choose="choose" />
          </div>
          </GroupItem>
          <GroupItem v-for="concealedKey in mapKeys.concealed" :key="concealedKey" :get="() => gridConcealed.find((g) => `${g.position.x}-${g.position.y}` === concealedKey)!" v-slot="{ value: group }">
          <div
            class='concealed-card-group'
            :style="{'grid-area': positionToGridArea(group.position)}"
          >
            <div v-if="group.unknown.length > 0" class='concealed-card-stack'>
              <ConcealedCardView :card="group.unknown[0]" :game="game" :playerId="playerId" @choose="choose" />
              <span class='count'>{{group.unknown.length}}</span>
            </div>
            <ConcealedCardView v-for="card in group.known" :key="card.id" :card="card" :game="game" :playerId="playerId" @choose="choose" />
          </div>
          </GroupItem>

          <GroupItem v-for="area in mapKeys.barriers" :key="area" :get="() => (barriers as Record<string, number> | undefined)?.[area] ?? 0" v-slot="{ value: amount }">
            <div class="barrier" :class="{ vertical: isVertical(area) }" :style="{ 'grid-area': `barrier-${area}` }">
              <img v-for="n in amount" :key="n" :src="imgsrc('tokens/resource.png')" />
              <button v-if="debug.active && (amount > 0)" @click="debug.send(game.id, {tag: 'ScenarioCountDecrementBy', contents: [{ 'tag': 'Barriers', 'contents': area.split('--') }, 1]})">x</button>
            </div>
          </GroupItem>

          <GroupItem v-for="u in mapKeys.unused" :key="u">
              <div
                v-if="unusedCanInteract(u) !== -1"
                class="empty-grid-position card"
                :class="{ 'can-interact': unusedCanInteract(u) !== -1}"
                :style="{ 'grid-area': u}"
                @click="choose(unusedCanInteract(u))"
                >
              </div>
          </GroupItem>
        </transition-group>
        <div v-if="playerLocationZones.length > 0" class="player-location-zones">
          <section
            v-for="zone in playerLocationZones"
            :key="zone.investigatorId"
            class="player-location-zone"
          >
            <h3>{{ zone.name }}</h3>
            <div class="player-location-zone__cards">
              <Location
                v-for="location in zone.locations"
                :key="location.id"
                class="player-area-location"
                :game="game"
                :playerId="playerId"
                :location="location"
                @choose="choose"
                @show="doShowCards"
              />
            </div>
          </section>
        </div>
        <!-- The soundtrack's player: past the map's right edge at its middle, whatever the
             layout (see .location-cards-stage:has(.map-music--shown)). It moves and zooms with
             the map, so the map and the player are seen together at any zoom. The stage's last child and always rendered, so no
             diff moves it (moving its iframe would reload the video). A phone's map too. -->
        <MapMusicPlayer />
        </div>
        </div>
      </div>
      </RainOverlay>

      <div id="player-zone" :class="{ 'player-zone--fullscreen': locationsFullscreen }">
        <PlayerTabs
          :game="game"
          :playerId="playerId"
          :players="players"
          :playerOrder="playerOrder"
          :activePlayerId="activePlayerId"
          :tarotCards="props.scenario.tarotCards"
          @choose="choose"
        >
          <div v-if="!splitView" class="zoom-control">
            <DebugTokenPanel v-if="debug.active" :game-id="game.id" />
            <button class="zoom-btn" @pointerdown.stop="startHold(decreaseZoom)" @pointerup="stopHold" @pointerleave="stopHold">−</button>
            <ZoomSlider :zoom="zoomModel" />
            <button class="zoom-btn" @pointerdown.stop="startHold(increaseZoom)" @pointerup="stopHold" @pointerleave="stopHold">+</button>
            <button
              class="zoom-btn"
              :class="{ 'zoom-btn--active': locationsUnlocked }"
              @click.stop="toggleLocationsUnlocked"
              v-tooltip="locationsUnlocked ? $t('gameUi.lockLocations') : $t('gameUi.unlockLocations')"
            >
              <LockOpenIcon v-if="locationsUnlocked" class="zoom-btn__icon" />
              <LockClosedIcon v-else class="zoom-btn__icon" />
            </button>
            <button
              v-if="hasAnyOffset"
              class="zoom-btn"
              @click.stop="resetLocationsLayout"
              v-tooltip="$t('gameUi.resetLocations')"
            >
              <ArrowUturnLeftIcon class="zoom-btn__icon" />
            </button>
            <button
              class="zoom-btn"
              :class="{ 'zoom-btn--active': locationsFullscreen }"
              @click.stop="locationsFullscreen = !locationsFullscreen"
              v-tooltip="locationsFullscreen ? $t('gameUi.exitFullscreenLocations') : $t('gameUi.fullscreenLocations')"
            >
              <ArrowsPointingInIcon v-if="locationsFullscreen" class="zoom-btn__icon" />
              <ArrowsPointingOutIcon v-else class="zoom-btn__icon" />
            </button>
          </div>
        </PlayerTabs>
        <div v-if="homebrewTotals.length > 0" id="totals">
          <PoolItem type="doom" :amount="game.totalDoom" :tooltip="$t('gameUi.totalDoom')" />
          <PoolItem type="clue" :amount="game.totalClues" :tooltip="$t('gameUi.totalClues')" />
          <hr v-if="hasBagTotals" class="totals-rule" />
          <PoolItem v-if="blessTokens > 0" type="chaos-tokens/ct-bless" :amount="blessTokens" />
          <PoolItem v-if="curseTokens > 0" type="chaos-tokens/ct-curse" :amount="curseTokens" />
          <PoolItem v-if="frostTokens > 0" type="chaos-tokens/ct-frost" :amount="frostTokens" />
          <PoolItem v-if="bloodTokens > 0" type="chaos-tokens/ct-blood" :amount="bloodTokens" />
          <PoolItem v-for="t in homebrewTotals" :key="t.face" type="custom-token" :image="t.image" :amount="t.count" :tooltip="t.tooltip" />
        </div>
      </div>
    </div>
    <FocusSurfaceBoundary name="PhaseAndReactionDock" :resetKey="game.scenarioSteps">
      <PhaseAndReactionDock :game="game" :playerId="playerId" @choose="choose" />
    </FocusSurfaceBoundary>
  </div>

  <Teleport to="body">
    <ScenarioDebug
      v-if="debug.active && showScenarioDebugOptions"
      :game="game"
      :scenario="scenario"
      @close="showScenarioDebugOptions = false"
    />
  </Teleport>
</template>

<style>
/* Read by .location-cards-stage alone: not inherited, so setting it each zoom frame restyles the
   stage and not the map under it. */
@property --map-room-zoom {
  syntax: '<number>';
  inherits: false;
  initial-value: 1;
}
</style>

<style scoped>
.card {
  border-radius: 5px;
  width: var(--card-width);
  height: auto;
  aspect-ratio: var(--card-aspect);
  box-shadow: 1px 1px 6px rgba(0, 0, 0, 0.45);
}

.card--sideways {
  width: auto;
  height: calc(var(--card-width) * 2);
  aspect-ratio: var(--card-sideways-ratio);
}

.deck-size {
  position: absolute;
  font-weight: bold;
  font-size: 1.2em;
  color: rgba(255, 255, 255, 1);
  left: 50%;
  bottom: 55%;
  transform: translateX(-50%) translateY(-50%);
  pointer-events: none;
  -webkit-text-stroke: 1px black;
}

.scenario-top-region {
  display: flex;
  flex-direction: column;
  width: 100%;
  min-width: 0;
}

.scenario-cards {
  display: flex;
  align-self: center;
  align-items: flex-start;
  justify-content: center;
  padding: 10px 0;
  position: relative;
  width: 100%;
  gap: 10px;
  z-index: 2;
  background: rgba(0, 0, 0, 0.14);
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.18);

  @media (max-width: 1100px) and (orientation: portrait) {
    padding-top: 10px;
    padding-bottom: 0;
    min-height: calc(var(--card-height) + 10px);
  }
}

/* A revealed (slid-out) treachery extends down into the board's region; lift the
   whole scenario-cards layer above the board (normally z-index: var(--z-index-neg-2), behind it) so
   the revealed card and its buttons stay clickable. */
.scenario-cards:has(.treachery-group.is-revealed) {
  z-index: var(--z-index-1);
}

.scenario-cards--has-badges {
  z-index: calc(var(--z-index-9999) + 2);
  padding-top: 56px;
}

.clue {
  position: relative;
  width: 57px;
  height: 54px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: black;
  font-weight: 900;
  font-size: 1.5em;

  img {
    position: absolute;
    top: 0;
    bottom: 0;
    left: 0;
    right: 0;
    margin: auto;
    z-index: var(--z-index-neg-1);
  }
}

/* Left HUD column, board and phase dock side by side; without it they stack and the board falls below the fold. */
.scenario {
  display: flex;
  user-select: none;
  width: 100%;
  height: 100%;
  flex: 1;
}

.left-hud-column {
  width: var(--hud-left-width);
  flex-shrink: 0;
  height: 100%;
  display: flex;
  flex-direction: column;
  background: rgba(10, 14, 21, 0.96);
  border-right: 1px solid rgba(196, 169, 118, 0.34);
  z-index: 860;
  overflow: hidden;
}

/* Phone (--layout-compact-max): the same column, laid flat above the hand fan (which
   takes the foot of the screen, Player.vue): the investigator row over the threat
   strip (heights: --foot-* in tokens.css), the action dock on the row's right end, the sheet the
   portrait opens above them (InvestigatorHudDock). Investigate, move, fight and evade
   are on the map (a tap on a location or enemy opens its actions). */
@media (max-width: 1100px) {
  .left-hud-column {
    position: fixed;
    left: 0;
    right: 0;
    bottom: var(--foot-hand);
    width: auto;
    height: auto;
    z-index: 880;
    border-right: 0;
    background: none;
    overflow: visible;
  }
  /* Over the base rule below (later in the file, so it won: overflow-y auto made the column
     scroll sideways too, and a modifier pip's overhang shifted the sheet 16px when pressed). */
  .left-hud-column .left-hud-column__top {
    overflow: visible;
  }
  /* The other seats' portraits in one line at the row's right end (PlayerTabs); the row's
     buttons stand left of them (InvestigatorHudDock, ActionCommandDock). */
  .left-hud-column {
    --hud-seats-w: calc(var(--hud-seat-count, 0) * 28px);
  }
  /* The hand folded to its 48px strip (Player.vue): the column comes down with it. */
  .scenario:has(.hand-area--collapsed) .left-hud-column {
    bottom: 48px;
  }
}

.left-hud-column__top {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  scrollbar-width: thin;
}

.scenario-body {
  container: scenario-body / inline-size;
  background: var(--background);
  z-index: var(--z-index-1);
  width: 100%;
  flex: 1;
  min-width: 0;
  inset: 0;
  position: relative;

  display: grid;
  grid-template-rows: auto 1fr;

  &.scenario-body--notifier-overlays {
    z-index: auto;
  }

  &.split-view {
    grid-template-columns: 1fr 2fr;
    grid-template-rows: 1fr 3fr;
    padding-bottom: 10px;
    row-gap: 30px;

    &:deep(.player-info) {
      grid-column: 1;
      grid-row: 2 / 3;
      display: flex;
      flex-direction: column;

      .tab {
        display: flex;
        flex-direction: column;
        flex: 1;
        border-top-right-radius: 10px;
        overflow: hidden;
      }

      .player-cards {
        overflow: auto;
        display: flex;
        flex-direction: column;
        flex: 1;
        border-top-right-radius: 10px;
      }

      .player {
        display: flex;
        flex-direction: column;
        gap: 10px;
        width: 100%;
        flex: 1;
      }
    }

    .scenario-top-region {
      grid-column: 1;
      grid-row: 1 / 2;
    }

    .scenario-cards {
      flex-wrap: wrap;
    }

    /* RainOverlay wraps the locations container when html-in-canvas is
       available, which makes ITS host the grid item. Place both, so the
       placement survives whether or not the wrapper is present. No :deep()
       needed — Vue stamps this component's scope id onto a child component's
       root element, and :deep() would compile to a descendant selector that
       cannot match a direct child of .scenario-body. */
    .location-cards-container,
    .rain-host {
      grid-column: 2;
      grid-row: 1 / 3;
    }
  }
}

/* An absolute grid child takes its grid area as its box: the board below the top
   strip (the locations column in split view), whatever height the strip has. */
.focus-pill-stack {
  position: absolute;
  grid-row: 2;
  grid-column: -2;
  /* Under the target bar while one spans the board's top (TargetPromptBar sets its height). */
  top: calc(10px + var(--target-bar-height, 0px));
  right: 12px;
  width: min(340px, calc(100% - 24px));
  z-index: 50;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
  pointer-events: none;
}
.split-view > .focus-pill-stack {
  grid-row: 1;
}
/* No room beside the turn chip at the board's top-left (up to ~340px with its mirror
   open): the pills go under the chip's head, over the mirror, which folds away. */
@container scenario-body (max-width: 720px) {
  .focus-pill-stack {
    top: calc(68px + var(--target-bar-height, 0px));
  }
}
/* Phone: a narrow column on the right, leaving the map to tap. */
@media (max-width: 1100px) {
  .focus-pill-stack {
    width: min(170px, 46vw);
  }
}

.location-cards-scroller {
  flex: 1;
  min-height: 0;
  min-width: 0;
  overflow: auto;
  /* Not pinch-zoom: two fingers zoom the map (onStageTouchStart), not the page. */
  touch-action: pan-x pan-y;
  /* Room to drag the map past its edges (keepMapPlace sets it); dragging is the way to move it. */
  scrollbar-width: none;
  /* keepMapPlace places the map; the browser's scroll anchoring must not move it too. */
  overflow-anchor: none;
  scroll-padding: 30%;
  padding: 24px;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 16px;
  align-items: safe center;
  justify-content: safe center;
}

.location-cards-scroller::-webkit-scrollbar {
  display: none;
}

.player-location-zones {
  grid-area: 2 / 1;
  justify-self: center;
  position: relative;
  z-index: 1;
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 12px;
  flex-shrink: 0;
  max-width: 100%;
  padding: 0 12px 12px;
}

.player-location-zone {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px;
  border: 1px solid rgba(255, 255, 255, 0.18);
  border-radius: 8px;
  background: rgba(0, 0, 0, 0.28);

  h3 {
    margin: 0;
    color: white;
    font-size: 0.85rem;
    font-weight: 600;
    text-align: center;
  }
}

.player-location-zone__cards {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  align-items: flex-start;
  gap: 12px;

  &:deep(.location) {
    min-width: calc(var(--card-width) + 120px);
  }
}

.location-cards-stage {
  /* The map's cards at the board's own width on every screen (--map-card-width): a phone's narrow
     --card-width would shrink the locations while enemies, portraits and tokens keep their px size.
     The map zooms to fit instead. */
  --card-width: var(--map-card-width);
  --card-height: var(--map-card-height);
  /* Room to drag the map past its edges (keepMapPlace sets it). A margin, not the scroller's
     padding: a box is never narrower than its padding, so room past half the view would grow the
     scroller off the screen; a margin only adds scroll area. */
  margin: var(--map-slack-y, 0px) var(--map-slack-x, 0px);
  /* Leave room at the map edges for cards rotated beyond their layout boxes. */
  padding-inline: calc(var(--card-width) / 2);
  /* An engagement cluster of scene cards hangs out of a location's left column (it is right-aligned
     there): the left edge leaves room for one card, and one more with its gap for a swarm card
     coming out of its host's pill to the left (SwarmPile). */
  padding-inline-start: max(calc(var(--card-width) / 2), calc(var(--scene-enemy-width) * 2 + 16px));
  /* ...and at the top and bottom for the modifier pip, which is centred ON a
     card's corner and so hangs half outside it. Without this the stage's
     `overflow: hidden` slices the pips off the first and last rows. */
  padding-block: var(--modifier-pip-overhang);
  /* ...and at the top for a massive enemy closing in on a first-row location: raised 45% of its
     width (Location.vue), its diamonds rising 166/765 of its width past that (SceneEnemyStats).
     Always, so the map doesn't move when one engages. */
  padding-block-start: max(var(--modifier-pip-overhang), calc(var(--scene-enemy-width-massive) * (0.45 + 166 / 765) + 4px));
  position: relative;
  display: grid;
  row-gap: 16px;
  flex-shrink: 0;
  width: max-content;
  height: max-content;
  overflow: hidden;
}

/* Room for the music player (MapMusicPlayer) past the map's right edge, at its middle: a
   column of the stage's own padding, so it sits outside every card in any layout and at any
   zoom, and clear of the scenario tray floating in the view's bottom-right corner. The drag
   slack (--map-slack-*) lies beyond it. */
.location-cards-stage {
  /* The music player's width: about three location tiles (a tile is
     (--card-width + 4px) / --card-aspect / 0.735 wide, Location.vue), 356px on a wide screen. */
  --map-music-width: calc(2.9 * (var(--card-width) + 4px) / var(--card-aspect) / 0.735);
  /* ...and a whole location tile of empty map between it and the last card, so it never crowds the play. */
  --map-music-gap: calc(var(--map-music-width) / 2.9);
}
.location-cards-stage:has(> .map-music--shown) {
  /* Past the grid's whole box, its own side padding included: a phone's grid pads 140px there,
     and a location set off its cell (layoutPadding) can sit inside that padding. */
  padding-inline-end: calc(var(--card-width) / 2 + (var(--map-music-width) + var(--map-music-gap)) * var(--map-room-zoom));
  min-height: calc(var(--map-music-width) * 9 / 16 * var(--map-room-zoom) + 2 * var(--modifier-pip-overhang));
}

.location-cards {
  display: grid;
  grid-area: 1 / 1;
  justify-self: center;
  /* Never stretched by a stage taller than the map (the music player's min-height): its
     offsetHeight sets its zoom margin (updateScrollMargins), and a stretched one inflates it. */
  align-self: center;
  position: relative;
  z-index: var(--z-board-locations);
  /* No transition on the zoom: an eased scale runs on the compositor while the connection lines
     are drawn from the cards' rects on the main thread, so the lines trailed the cards, and a
     pinch re-centring on a mid-transition rect drifted from the fingers. */
}

.location-cards-container {
  --hidden-location-action-glow: rgba(230, 194, 116, 0.34);
  --hidden-location-action-soft: rgba(230, 194, 116, 0.14);
  --hidden-location-action-top: transparent;
  --hidden-location-action-right: transparent;
  --hidden-location-action-bottom: transparent;
  --hidden-location-action-left: transparent;
  display: flex;
  overflow: hidden;
  flex: 1;
  position: relative;
  @media (max-width: 1100px) and (orientation: portrait) {
    padding-top: 5px;
    padding-bottom: 5px;
  }
}

/* Unlocked for dragging: the stage is sized to max-content, so a location
   translated past its own cell is clipped by the stage long before it reaches
   the scroller. With a one-location map the stage IS the card, so any drag
   makes it vanish. The scroller is the real boundary; let it do the clipping. */
.location-group--dragging {
  z-index: var(--z-index-50);
  transition: none !important;
}

.location-cards-container--unlocked .location-cards-stage {
  overflow: visible;
}

.location-cards-container--fullscreen {
  position: fixed;
  inset: 0;
  z-index: var(--z-index-50);
  background: var(--background);
}

.map-scenario-tray {
  position: absolute;
  right: 12px;
  bottom: 12px;

  z-index: 25;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 10px;
  max-height: calc(100% - 24px);
  overflow-y: auto;
  overflow-x: visible;
  padding: 4px 2px 2px;
  pointer-events: none;
  scrollbar-width: none;
}

.map-scenario-tray::-webkit-scrollbar {
  width: 0;
  height: 0;
}

.map-scenario-tray > * {
  pointer-events: auto;
  flex-shrink: 0;
}

.map-scenario-tray__tarot {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
}

/* Split view: docked to the bottom of the locations board. Positioned against
   .location-cards-container, which is the relative ancestor whether or not the
   rain overlay is wrapping it. Deliberately does NOT force display, so the
   coarse-pointer rule on .zoom-control still hides it on touch exactly as the
   player-zone copy does today. */
.zoom-control--docked {
  position: absolute;
  left: 50%;
  bottom: 8px;
  transform: translateX(-50%);
  z-index: var(--z-index-10, 10);
  padding: 4px 6px;
  border-radius: 6px;
  background: rgba(0, 0, 0, 0.55);
}

.zoom-control--fullscreen {
  position: absolute;
  top: 45px;
  right: 10px;
  z-index: var(--z-index-10, 10);
  display: flex !important;
  padding: 4px 6px;
  border-radius: 6px;
  background: rgba(0, 0, 0, 0.55);
}

/* Keep the player zone (hand + in-play assets) usable while the board is a
   fixed fullscreen overlay: pin it to the viewport bottom above the overlay. */
.player-zone--fullscreen {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: calc(var(--z-index-50) + 1);
  background: var(--background);
  box-shadow: 0 -4px 12px rgba(0, 0, 0, 0.5);
}

.location-cards-container::after {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: var(--z-index-30);
  opacity: 0;
  transition: opacity 0.3s ease;
  background:
    linear-gradient(to bottom, var(--hidden-location-action-top), transparent 14px) top / 100% 14px no-repeat,
    linear-gradient(to left, var(--hidden-location-action-right), transparent 14px) right / 14px 100% no-repeat,
    linear-gradient(to top, var(--hidden-location-action-bottom), transparent 14px) bottom / 100% 14px no-repeat,
    linear-gradient(to right, var(--hidden-location-action-left), transparent 14px) left / 14px 100% no-repeat;
  box-shadow: inset 0 0 6px var(--hidden-location-action-soft);
}

.location-cards-container--hidden-action::after {
  opacity: 1;

  @starting-style {
    opacity: 0;
  }
}

.location-cards-scroller {
  cursor: grab;
  user-select: none;
}

.location-cards-scroller:active {
  cursor: grabbing;
}

.location-cards-container--hidden-action-top {
  --hidden-location-action-top: var(--hidden-location-action-glow);
}

.location-cards-container--hidden-action-right {
  --hidden-location-action-right: var(--hidden-location-action-glow);
}

.location-cards-container--hidden-action-bottom {
  --hidden-location-action-bottom: var(--hidden-location-action-glow);
}

.location-cards-container--hidden-action-left {
  --hidden-location-action-left: var(--hidden-location-action-glow);
}

.portrait {
  border-radius: 3px;
}

.portrait--can-move {
  cursor: pointer;
  border: 3px solid var(--select);
}

.location--can-move-to {
  border: 3px solid var(--select);
  cursor: pointer;
}

.agenda-container, .act-container {
  align-self: flex-start;
}

.discard {
  height: 100%;
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 5px;
  &:deep(.card) {
    margin: 0;
    box-shadow: none;
  }
  .buttons {
    display: flex;
    flex-direction: column;
    gap: 5px;
  }
}

.discard-card {
  position: relative;
  width: fit-content;
  line-height: 0;
  box-shadow: 1px 1px 6px rgba(0, 0, 0, 0.45);
  .card {
    box-shadow: unset;
  }
  &::after {
    border-radius: 6px;
    pointer-events: none;
    content: "";
    position: absolute;
    inset: 0;
    background-color: #FFF;
    opacity: .85;
    mix-blend-mode: saturation;
  }
}

.view-out-of-play-button {
  text-decoration: none;
  position: absolute;
  transform: translate(100%, -50%) rotate(90deg) translate(0%, 50%) translate(0%, 10px);
  svg {
    transform: rotate(-90deg)
  }
  transform-origin: center left;
  top: 0px;
  right: 0px;
  border: 0;
  color: white;
  background: var(--background-mid);
  font-size: 1.2em;
  padding: 5px 15px;
}

.view-removed-from-play-button {
  text-decoration: none;
  position: absolute;
  transform: translate(100%, -50%) rotate(90deg) translate(0%, 50%) translate(0%, 50px);
  svg {
    transform: rotate(-90deg)
  }
  transform-origin: center left;
  top: 0px;
  right: 0px;
  border: 0;
  color: white;
  background: #a5b5bc;
  font-size: 1.2em;
  padding: 5px 15px;
}

.scenario-guide {
  display: flex;
  flex-direction: column;
  position: relative;
  isolation: isolate;
}

.scenario-guide-main {
  position: relative;
  width: fit-content;
  display: flex;
  align-items: flex-start;
  gap: 4px;
}

.scenario-reference-attachments {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

/* Off-map blocks teleported into the top bar's right side (desktop). Each is a small labelled
   group; enemies there draw as scene enemies (atLocation), cards at the bar's --card-width. */
.offmap-wrap {
  display: contents;
}

.offmap-group {
  position: relative;
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 6px;
  /* Room above for a scene enemy's gems, below for its discs and the label. */
  padding: 10px 6px 22px;
  border-radius: 6px;
  background: rgba(10, 14, 22, 0.55);
  border: 1px solid rgba(196, 169, 118, 0.22);
}

.offmap-group__label {
  position: absolute;
  bottom: 1px;
  left: 6px;
  font-size: 0.58rem;
  letter-spacing: 0.04em;
  color: #b9ae96;
  white-space: nowrap;
}

/* The rule reminders as a row of chips in the bar rather than a strip over the drawer. */
.scenario-badges.scenario-badges--in-bar {
  position: static;
  min-height: 0;
  padding: 0;
  flex-wrap: wrap;
  justify-content: flex-end;
  background: none;
  border: 0;
  pointer-events: auto;
}

/* In the chip's panel the reference block lays out as a column. */
.scenario-guide.scenario-guide--in-panel {
  margin: 0;
}

.scenario-badges {
  position: absolute;
  top: 0;
  right: 0;
  left: 0;
  z-index: calc(var(--z-index-9999) + 2);
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 6px;
  min-height: 34px;
  padding: 5px 10px;
  overflow: visible;
  pointer-events: none;
  background: rgba(0, 0, 0, 0.2);
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
}

.scenario-badge {
  position: relative;
  display: inline-flex;
  pointer-events: auto;
  align-items: center;
  gap: 7px;
  min-width: 0;
  max-width: 260px;
  border: 1px solid rgb(255 255 255 / 16%);
  border-left: 3px solid rgb(160 185 190 / 55%);
  border-radius: 6px;
  background: rgb(18 21 24 / 92%);
  color: white;
  padding: 4px 8px 4px 6px;
  box-shadow: 0 1px 3px rgb(0 0 0 / 18%);
}

.scenario-badge-icon {
  flex: 0 0 auto;
  font-size: 0.95rem;
  line-height: 1;
  white-space: nowrap;
}

.scenario-badge-text {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
  line-height: 1.05;
}

.scenario-badge-text strong {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.68rem;
  letter-spacing: 0.01em;
}

.scenario-badge-text small {
  overflow: hidden;
  opacity: 0.68;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.58rem;
}

.rain-switch {
  pointer-events: auto;
  cursor: pointer;
  border-color: rgb(255 255 255 / 24%);
  border-left-color: rgb(150 195 235 / 90%);
  background: rgb(32 36 42 / 98%);
  color: #fff;
  text-shadow: 0 1px 2px rgb(0 0 0 / 90%);
  box-shadow: 0 2px 8px rgb(0 0 0 / 65%);
}

.rain-switch--on {
  box-shadow:
    inset 0 0 12px rgb(150 195 235 / 16%),
    0 0 0 1px rgb(150 195 235 / 14%),
    0 0 18px rgb(150 195 235 / 32%),
    0 2px 8px rgb(0 0 0 / 65%);
}

.rain-switch-track {
  position: relative;
  flex: 0 0 auto;
  width: 34px;
  height: 18px;
  border-radius: 999px;
  background: #48607a;
  box-shadow: inset 0 0 0 1px rgb(0 0 0 / 35%);
  transition: background 0.15s ease;
}

.rain-switch--on .rain-switch-track {
  background: #8fc0e6;
}

.rain-switch-knob {
  position: absolute;
  top: 3px;
  left: 3px;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: #1d2229;
  transition: left 0.15s ease;
}

.rain-switch--on .rain-switch-knob {
  left: 18px;
}

.reality-acid-light-switch-anchor {
  min-width: 136px;
  visibility: hidden;
}

.reality-acid-light-switch {
  z-index: calc(var(--z-index-9999) + 3);
  isolation: isolate;
  pointer-events: auto;
  cursor: pointer;
  border-color: rgb(255 255 255 / 36%);
  border-left-color: rgb(255 225 105 / 95%);
  background: rgb(32 36 42 / 98%);
  color: #fff;
  text-shadow: 0 1px 2px rgb(0 0 0 / 90%);
  box-shadow: 0 2px 8px rgb(0 0 0 / 65%);
}

.reality-acid-light-switch--on {
  box-shadow:
    inset 0 0 12px rgb(255 225 105 / 18%),
    0 0 0 1px rgb(255 225 105 / 16%),
    0 0 20px rgb(255 225 105 / 42%),
    0 2px 8px rgb(0 0 0 / 65%);
}

.reality-acid-light-switch--floating {
  position: fixed;
  z-index: 2147483647;
  max-width: none;
}

.reality-acid-light-switch-track {
  position: relative;
  flex: 0 0 auto;
  width: 34px;
  height: 18px;
  border-radius: 999px;
  background: #d6c36a;
  box-shadow: inset 0 0 0 1px rgb(0 0 0 / 35%);
}

.reality-acid-light-switch-knob {
  position: absolute;
  top: 3px;
  left: 18px;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: white;
  box-shadow: 0 1px 3px rgb(0 0 0 / 50%);
  transition: left 120ms ease;
}

.reality-acid-light-switch--on .reality-acid-light-switch-track {
  background: #263241;
}

.reality-acid-light-switch--on .reality-acid-light-switch-knob {
  left: 4px;
}

.reality-acid-light-switch .scenario-badge-text strong {
  color: #fff;
  font-size: 0.74rem;
}

.reality-acid-light-switch .scenario-badge-text small {
  color: #ffe078;
  opacity: 1;
}

.reality-acid-light-switch-label {
  text-align: left;
}

.scenario-cards-under {
  align-self: center;
  margin-top: 2px;
}

/* A single-cell grid: the card stack and every counter overlay share the same
   cell, so tokens always land on the card no matter what siblings (pool, keys,
   cards-underneath button) render around it. */
.scenario-guide-card-wrapper {
  display: grid;
  width: fit-content;

  > * {
    grid-area: 1 / 1;
  }

  /* One cell at the card's foot, the counters stacked on a dark plate (they shared the cell
     unnamed and drew over each other). */
  .scenario-guide-counters {
    align-self: end;
    justify-self: end;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 2px;
    padding: 4px 8px;
    border-radius: 6px;
    background: rgba(12, 15, 22, 0.86);
    pointer-events: none;
    z-index: var(--z-index-10);
  }
  .scenario-guide-counters:not(:has(.scenario-counter)) {
    display: none;
  }

  .pool {
    align-self: end;
    justify-self: end;
    pointer-events: none;
    z-index: var(--z-index-10);
  }

  .spent-keys {
    align-self: end;
    justify-self: center;
    margin-bottom: 20px;
    pointer-events: none;
    z-index: var(--z-index-10);
  }
}

.map-move {
  transition: all 0.6s cubic-bezier(0.23, 1, 0.32, 1);
}

.map-leave-to {
  opacity: 0;
}

.map-leave-active {
  position: absolute;
}

.scenario-decks {
  gap: 5px;
  @media (max-width: 1100px) and (orientation: portrait) {
    display:flex !important;
  }
}

@media (prefers-reduced-motion: no-preference) {
  .deck-advance-leave-active {
    pointer-events: none;
    position: relative;
    z-index: var(--z-index-10);
  }

  .deck-advance-leave-active :deep(.agenda-card > img.card--agenda),
  .deck-advance-leave-active :deep(.act-row > .card-container > img.card) {
    will-change: transform, opacity;
    transition:
      transform 420ms cubic-bezier(0.22, 1, 0.36, 1),
      opacity 320ms ease-in;
  }

  .deck-advance-leave-to :deep(.agenda-card > img.card--agenda),
  .deck-advance-leave-to :deep(.act-row > .card-container > img.card) {
    opacity: 0;
    transform: translate3d(0, -32px, 0) scale(1.035);
  }
}

.scenario-encounter-decks {
  display: grid;
  grid-template: "encounterDiscard encounterDeck" "spectralDiscard spectralDeck";
  gap: 10px;
}

.scenario-balance-placeholder {
  flex: 0 1 var(--card-width);
  width: var(--card-width);
  min-width: 0;
  aspect-ratio: var(--card-aspect);
  visibility: hidden;
}

.empty-grid-position {
  content: " ";
  box-shadow: unset;
  justify-self: center;
}

.can-interact {
  background: rgba(0, 0, 0, 0.5);
  border: 2px solid var(--select);
  cursor: pointer;
}

.pool {
  position: absolute;
  top: 10%;
  align-items: center;
  display: flex;
  align-self: flex-start;
  align-items: flex-end;
  pointer-events: none;

  * {
    transform: scale(0.9);
  }
}

.tarot-card {
  width: var(--card-width);
  aspect-ratio: var(--card-tarot-aspect);
  margin: 0;
}

.tarot-card-choices {
  background: v-bind(tarotCardBackground);
  background-position: center;
  background-size: contain;
  position: absolute;
  z-index: var(--z-index-1000);
  margin: auto;
  inset: 0;
  width: fit-content;
  height: fit-content;
  display: flex;
  gap: 10px;
  padding: 10px;
}

.tarot-card-container {
  transition: transform 0.5s ease-in-out;
  display:flex;
  position: relative;
  border-radius: 5px;

  &.Reversed {
    transform: rotateZ(180deg);
    &:before {
      transform-origin: center;
      animation-fill-mode: forwards;
      animation: shadow-rotate 0.5s linear;
      transform: translate(0, -12px);
    }
  }
}

@keyframes shadow-rotate {
  0% {
    transform: translate(0, 12px);
  }
  25% {
    transform: translate(6px, 12px);
  }
  50% {
    transform: translate(12px, 0px);
  }
  75% {
    transform: translate(6px, -12px);
  }
  100% {
    transform: translate(0, -12px);
  }
}

.tarot-cards {
  display: flex;
  gap: 10px;
  margin-inline: 10px;
}

/* We lower the margin so things line up a bit better. */
[data-scenario='c06333'] .location-cards:deep(.location-container) {
  margin: 20px !important;
}

.buttons-row {
  padding: 10px;
  display: flex;
  flex-direction: row;
  flex-wrap: wrap;
  justify-content: space-around;

  .blessed {
    background-color: var(--blessed);
  }

  .cursed {
    background-color: var(--cursed);
  }

  .auto-fail-button {
    background-color: var(--auto-fail);
  }

  .elder-sign-button {
    background-color: var(--elder-sign);
  }

  .frost {
    background-color: var(--frost);
  }

  .blood {
    background-color: var(--blood);
    color: var(--blood-red)
  }

  button {
    margin: 0;
  }
}

.button {
  padding: 5px 10px;
  font-size: 1em;
}

.card-row-cards {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 10px;
  gap: 2px;
  flex-wrap: wrap;

  .card-row-card {
    position: relative;
  }
}

.button{
  border: 0;
  margin-top: 2px;
  color: #fff;
  cursor: pointer;
  border-radius: 4px;
  background-color: var(--button);
  z-index: var(--z-index-1000);
  width: 100%;
  min-width: max-content;
}

.keys {
  display: flex;
  flex-direction: row;
  gap: 2px;
}

.scenario-guide-card {
  position: relative;
}

.debug-difficulty {
  display: flex;
  flex-direction: column;
  align-self: center;
  gap: 2px;
  margin-top: 2px;
  width: var(--card-width);
  color: white;
  font-size: 0.65rem;
  font-weight: 700;
  text-transform: uppercase;
}

.debug-difficulty select {
  width: 100%;
  min-width: 0;
  border: 1px solid rgba(255, 255, 255, 0.25);
  border-radius: 4px;
  background: rgba(0, 0, 0, 0.65);
  color: white;
  font-size: 0.75rem;
}

.scenario-debug-toggle {
  align-self: center;
  width: var(--card-width);
  margin-top: 4px;
  border: 1px solid rgba(255, 255, 255, 0.25);
  border-radius: 4px;
  background: var(--button);
  color: white;
  cursor: pointer;
  font-size: 0.7rem;
  font-weight: 700;
  text-transform: uppercase;
}

.spent-keys {
  pointer-events: none;
  display: flex;
  flex-direction: row;
  gap: 2px;

  &:deep(img) {
    width: 10px;
  }
}

.zoom-control {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 2px 8px;
  flex-shrink: 0;
  align-self: center;

  @media (pointer: coarse) {
    display: none;
  }
}

@media not screen {
  .zoom-control { display: none }
}

.zoom-btn {
  background: none;
  border: none;
  color: var(--title);
  font-size: 18px;
  width: 22px;
  height: 22px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  line-height: 1;
  padding: 0;
  transition: background 0.15s, color 0.15s;
  flex-shrink: 0;

  &:hover {
    background: var(--background-mid);
    color: var(--spooky-green);
  }

  &:active {
    background: var(--button-1-highlight);
    color: white;
  }
}

.zoom-btn--active {
  background: var(--button-1-highlight);
  color: white;
}

.zoom-btn__icon {
  width: 14px;
  height: 14px;
}

.location-group {
  /* Its own named grid area, running its own grid so members are placed by the grid. */
  display: grid;
  align-items: center;
  justify-items: center;
  gap: inherit;
  /* A location reserves a strip beneath its art for the investigator row, so the art
     sits above the cell's centre. Padding the top by that strip re-centres the art in
     the box rather than the cell box that contains it. */
  padding-top: var(--location-group-art-offset, 18px);
  /* Pull the boxes apart so the connections between them read as real links. */
  margin-block: var(--location-group-spacing, 14px);
  /* The frame itself is drawn by Connections.vue, into the SVG under the lines: this
     div lives inside the scaled location grid, whose transform makes a stacking context,
     so no sibling of that grid can ever paint between the box and its members. What is
     left here is the layout and the box's bounds, which the frame is measured from.
     No `position` -- positioning the box would make it the offsetParent of its members,
     whose grid-relative offsetLeft the drag-padding math reads. */
  z-index: 1;
  /* Match .location-wrapper so a rotation reshuffle slides the offset into place. */
  transition: transform 0.6s cubic-bezier(0.23, 1, 0.32, 1);
  /* Only a frame; the member cells inside re-enable their own pointer events. */
  pointer-events: none;
}

.location-cell {
  /* Grid placement + TransitionGroup FLIP target. The inner .location carries
     the user's drag offset transform, so rotation reshuffles (which FLIP-
     animate the wrapper) don't wipe that offset.

     The cell's untransformed grid box can overlap a different translated
     location. Do not let that invisible/original box win hit-testing; only the
     translated visible wrapper should receive pointer events. */
  display: block;
  position: relative;
  pointer-events: none;
}

.location-cell--can-interact {
  z-index: var(--z-board-location-active);
}

/* While a swarm is fanned open (hovering the swarm, or its abilities menu is open),
   lift the whole cell above its neighbours so the fanned cards aren't occluded by an
   adjacent location's wrapper — otherwise sweeping across the fan would lose hover. */
.location-cell:has(.enemy--outer:hover),
.location-cell:has(.swarm:hover),
.location-cell:has(.enemy--swarming.showAbilities) {
  z-index: var(--z-board-location-raised);
}

.zoom-slider {
  -webkit-appearance: none;
  appearance: none;
  width: 90px;
  height: 4px;
  background: var(--box-border);
  border-radius: 2px;
  outline: none;
  cursor: pointer;
}

.zoom-slider::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: #5a9465;
  cursor: pointer;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.5);
  transition: background 0.15s, transform 0.1s;
}

.zoom-slider::-webkit-slider-thumb:hover {
  background: #6aaa75;
  transform: scale(1.2);
}

.zoom-slider::-moz-range-thumb {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: #5a9465;
  cursor: pointer;
  border: none;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.5);
}

.barrier {
  display: flex;
  flex-direction: column;
  width: calc(var(--card-width) / 4);
  height: calc(var(--card-width) / var(--card-aspect));
  align-self: flex-start;
  justify-content: center;

  img {
    width: 20px;
  }

  &.vertical {
    flex-direction: row;
    height: 40px;
    width: 100px;
    justify-self: center;
    img {
      height: 20px;
    }
  }
}

.treacheries {
  position:relative;
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.treachery-group {
  display: flex;
  gap: 5px;
  flex-direction: row;
  &:not(:first-of-type) {
    margin-top: -50px;
  }
  /*position: inherit; */
  transition: margin-top 0.3s;
  position: relative;

  &:hover {
    margin-top: 0px;
    .treachery-card {
      margin-left: 0;
    }
  }
}

.treachery {
  box-shadow: 1px 1px 6px rgba(0, 0, 0, 0.45);
}

.treachery-card {
  margin-left: -50px;
  transition: margin-left 0.3s;
  &:first-of-type {
    margin-left: 0;
  }
}

.scenario-guide-card {
  display: flex;
  flex-direction: column;
  img:nth-of-type(1) {
    z-index: var(--z-index-2);
  }

  img:not(:nth-of-type(1)) {
    z-index: var(--z-index-1);
    margin-top: calc((var(--card-width) / (3 / 2)) * -1);
  }
}

#player-zone {
  display: flex;
  flex-direction: row;
  background: #181c2a;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
  box-shadow: 0 -2px 8px rgba(0, 0, 0, 0.4);
  .player-info {
    flex: 1;
  }
  /* Phone: the hand, the threat strip and the investigator row (--foot-* in tokens.css)
     are fixed at the foot of the screen (the left HUD column, Player.vue); the seat
     tabs ride on the row and the deck dock is in the portrait's sheet, so the zone is
     only this room and the map ends above it. */
  @media (max-width: 1100px) {
    padding-bottom: calc(var(--foot-hand) + var(--foot-strip) + var(--foot-row));
    &:has(.hand-area--collapsed) {
      padding-bottom: calc(48px + var(--foot-strip) + var(--foot-row));
    }
  }
}

#totals {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px 7px;
  background: linear-gradient(180deg, #333b4d 0%, #252b3a 100%);
  margin-top: 10px;
  border-top: 1px solid rgba(255, 255, 255, 0.13);
  border-left: 1px solid rgba(255, 255, 255, 0.13);
  border-top-left-radius: 12px;
  box-shadow: -2px -1px 6px rgba(0, 0, 0, 0.5), inset 0 1px 0 rgba(255, 255, 255, 0.04);
}

.totals-rule {
  width: 100%;
  height: 1px;
  border: 0;
  margin: 2px 0;
  background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.14), transparent);
}

.tri-button {
  background-color: var(--button);
  color: white;
  padding: 0;
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: center;
  border-radius: 4px;
  overflow: hidden;
  box-shadow: 1px 1px 6px rgba(0, 0, 0, 0.45);
  .bless-icon, .curse-icon {
    color: white;
    min-width: fit-content;
  }
  span {
    height: 100%;
    aspect-ratio: 1 / 1;
    padding: 0 5px;
    border-left: 1px solid rgba(0, 0, 0, 0.2);
    border-right: 1px solid rgba(0, 0, 0, 0.2);
    justify-content: center;
    display: flex;
    align-items: center;
  }

  .skull-icon {
    color: var(--skull);
    text-shadow: 0px 0px 2px rgba(255, 255, 255, 0.5);
  }

  .tablet-icon {
    color: var(--tablet);
    text-shadow: 0px 0px 2px rgba(255, 255, 255, 0.5);
  }

  .cultist-icon {
    color: var(--cultist);
    text-shadow: 0px 0px 2px rgba(255, 255, 255, 0.5);
  }

  .elder-thing-icon {
    color: var(--elder-thing);
    text-shadow: 0px 0px 2px rgba(255, 255, 255, 0.5);
  }

  button {
    width: 1em;
    border-radius: 0;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  button:hover {
    background: rgba(0, 0, 0, 0.2);
  }
}

/* A campaign's own token: it brings its own background and glyph color (see its
tokens.json), so nothing here may repaint them. */
.homebrew-token {
  button {
    background: transparent;
    color: inherit;
  }
  img {
    width: 1em;
    height: 1em;
  }
}

.close-button{
  background: var(--button);
  &:hover {
    background: var(--button-highlight);
  }
}

.in-the-shadows {
  background: rgba(0, 0, 0, 0.5);
  padding: 10px;
  min-width: 10vw;
  border-radius: 1vw;
  display: flex;
  flex-direction: row;
  gap: 10px;
  &:deep(.location) {
    min-width: unset;
  }
  &:deep(.location-container) {
    grid-template-columns: 0 1fr 0;
    min-height: unset;
    grid-column-gap: 0;
  }
}

.spoken-hastur-recorder {
  position: absolute;
  top: 4px;
  right: -42px;
  z-index: calc(var(--z-index-9999) + 1);
}

.spoken-hastur-button {
  position: relative;
  width: 34px;
  height: 34px;
  /* base.css gives every button `padding: 1px 11px`, which on a fixed-size
     round button adds 22px to the width and stretches it into an oval. */
  padding: 0;
  box-sizing: border-box;
  display: inline-grid;
  place-items: center;
  border: 1px solid rgba(241, 196, 15, 0.45);
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.28);
  cursor: pointer;

  img {
    width: 22px;
    height: 22px;
    filter: sepia(1) saturate(5) hue-rotate(350deg) brightness(1.15);
  }

  &:hover {
    background: rgba(241, 196, 15, 0.16);
    border-color: rgba(241, 196, 15, 0.75);
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
}

.concealed-card {
  width: calc(var(--card-width) * 0.55);
  border-radius: 3px;
}

.concealed-card-stack {
  position: relative;
  display: grid;
  grid-template-areas: "stack";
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

.concealed-card-group {
  display: grid;
  place-content: center;
}
.cthulhu-board-row {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  width: fit-content;
}

.resolving-cthulhu-card {
  flex: 0 0 auto;
  width: var(--card-width);

  img {
    display: block;
    width: 100%;
    border-radius: 6px;
    box-shadow: 0 3px 6px rgba(0, 0, 0, 0.23), 0 3px 6px rgba(0, 0, 0, 0.53);

    &.source-highlight {
      box-shadow:
        0 0 0 3px var(--important),
        0 0 12px 3px var(--important),
        0 0 22px 5px var(--important),
        var(--card-shadow);
      filter: brightness(1.08);
    }
  }
}


/* Board focus (A): everything but the choices falls back. On the map that is done
 * element by element (the map pans and zooms, so nothing may sit over it): every
 * card that is not a choice is darkened, and the map's own background is shaded
 * with an inset shadow, which paints over the background but under the cards.
 * The HUD column and the hand do not move, so a shade over them with the HUD's
 * target tiles lifted above it does the same there. */
.scenario--focus .location-cards-container {
  box-shadow: inset 0 0 0 100vmax rgba(6, 10, 16, 0.6);
}

.scenario--focus :deep(.location-cards .card-frame-inner:not(.focus-target)),
.scenario--focus-fight :deep(.location-cards .enemy--outer:not(.focus-target)),
.scenario--focus-move :deep(.location-cards .enemy--outer),
.scenario--focus-move :deep(.location-cards .investigator-mini-mover:not(.investigator-mini-mover--moving)),
.scenario--focus-fight :deep(.location-cards .engaged-enemy-thumb:not(.focus-target)),
.scenario--focus-move :deep(.location-cards .engaged-enemy-thumb) {
  filter: brightness(0.4) saturate(0.6);
}

.scenario--focus :deep(.connections-svg) {
  opacity: 0.35;
}

.scenario--focus .left-hud-column,
.scenario--focus #player-zone:not(.player-zone--fullscreen) {
  position: relative;
}
/* Phone: the column stays fixed above the hand (its ::after dim still covers it). */
@media (max-width: 1100px) {
  .scenario--focus .left-hud-column {
    position: fixed;
  }
}

.scenario--focus .left-hud-column::after,
.scenario--focus #player-zone::after {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 40;
  pointer-events: none;
  background: rgba(6, 10, 16, 0.6);
}

.scenario--focus :deep(.hud-tile--focus) {
  position: relative;
  z-index: 41;
}

.scenario--focus-move .location-cards-container::before,
.scenario--focus-fight .location-cards-container::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 945;
  pointer-events: none;
  border: 2.5px solid var(--gothic-gold-bright);
}
</style>
