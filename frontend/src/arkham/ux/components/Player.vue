<script lang="ts" setup>
import type { CardContents } from '@/arkham/types/Card';
import * as CardT from '@/arkham/types/Card';
import gsap from 'gsap';
import { computed, inject, Ref, ref, ComputedRef, reactive } from 'vue';
import { storeToRefs } from 'pinia';
import { useSettings } from '@/stores/settings';
import { useDebug } from '@/arkham/debug'
import * as DebugMove from '@/arkham/debugCardMove';
import { discardRandomMessage } from '@/arkham/debugPlayer';
import { cardDropInFlight } from '@/arkham/debugCardDrop';
import * as DebugInPlay from '@/arkham/debugInPlay';
import { Game } from '@/arkham/types/Game';
import { toCardContents } from '@/arkham/types/Card';
import { imgsrc } from '@/arkham/helpers';
import * as ArkhamCard from '@/arkham/types/Card';
import EnemyView from '@/arkham/ux/components/Enemy.vue';
import Treachery from '@/arkham/ux/components/Treachery.vue';
import HandCard from '@/arkham/ux/components/HandCard.vue';
import CardSheet from '@/arkham/ux/components/CardSheet.vue';
import { useActionHub } from '@/arkham/composables/useActionHub';
import { useCardPages } from '@/arkham/composables/useCardPages';
import { useCompactLayout } from '@/arkham/composables/useLayout';
import { usePointerSwipe } from '@/arkham/composables/usePointerSwipe';
import { choicesForEntity } from '@/arkham/interpreter';
import ProhibitedBadge from '@/arkham/components/ProhibitedBadge.vue';
import CardRow from '@/arkham/ux/components/CardRow.vue';
import CardsUnderIndicator from '@/arkham/ux/components/CardsUnderIndicator.vue';
import CustomCardPicker from '@/arkham/components/debug/CustomCardPicker.vue';
import { useEscape } from '@/composable/escape';
import ChoiceModal from '@/arkham/ux/components/ChoiceModal.vue';
import { TarotCard } from '@/arkham/types/TarotCard';
import * as Arkham from '@/arkham/types/Investigator';
import { useI18n } from 'vue-i18n';
import { localizedInvestigatorName } from '@/arkham/investigatorName';
import BottomDeckDock from '@/arkham/ux/components/BottomDeckDock.vue'
import GroupItem from '@/arkham/ux/components/GroupItem.vue'
import { sameKeys } from '@/arkham/ux/components/groupKeys'
import { Modifier } from '@/arkham/types/Modifier';
import { Enemy } from '@/arkham/types/Enemy';
import type { Source } from '@/arkham/types/Source';
import * as Api from '@/arkham/api';
import type { CardDef } from '@/arkham/types/CardDef';
import { fullName } from '@/arkham/types/Name';
const { t, te } = useI18n();
/* Card-row titles arrive as English labels from the cards that open them
 * ("Cards Underneath") or as a scenario deck's key ("ExplorationDeck"). */
const cardRowLabel = (title: string) => {
  if (title === 'Cards Underneath') return t('gameUi.cardsUnderneath')
  const deck = `gameUi.scenarioDeck.${title}`
  return te(deck) ? t(deck) : title
}


interface RefWrapper<T> {
  ref: ComputedRef<T>
}

export interface Props {
  game: Game
  investigator: Arkham.Investigator
  playerId: string
  tarotCards: TarotCard[]
}

const props = defineProps<Props>()
const solo = inject<Ref<boolean>>('solo')
const showOtherPlayersHands = inject<Ref<boolean>>('showOtherPlayersHands')

const investigatorId = computed(() => props.investigator.id)
const ENCOUNTER_BACK = imgsrc("backs/back_encounter.jpg")
const PLAYER_BACK = imgsrc("backs/back_player.jpg")

function backForEnemy(enemy: Enemy) {
  const card = props.game.cards[enemy.cardId]
  if (!card) return ENCOUNTER_BACK
  if (card.tag === 'PlayerCard') return PLAYER_BACK
  return ENCOUNTER_BACK
}


const settings = useSettings()

const inHandEnemies = computed(() =>
  Object.values(props.game.enemies).filter((e) => (e.placement.tag === "StillInHand" || e.placement.tag === "HiddenInHand") && e.placement.contents === investigatorId.value)
)

const hunchDeck = computed(() => {
  const match = props.investigator.decks.find(([k,]) => k === "HunchDeck")
  if (match) {
    return match[1]
  }

  return null
})

const showHunchDeck = (e: Event) => {
  e.preventDefault()
  if (hunchDeck.value) {
    doShowCards(e, hunchDeck as ComputedRef<CardT.Card[]>, t("investigators.joeDiamond.hunchDeck"), false)
  }
}

const topOfHunchDeckRevealed = computed(() => {
  const { revealedHunchCard } = props.investigator
  const hunchCard = topOfHunchDeck.value
  if (hunchCard) {
    return toCardContents(hunchCard).id === revealedHunchCard
  }

  return false
})

const topOfHunchDeck = computed(() => {
  if (hunchDeck.value) {
    return hunchDeck.value[0]
  }

  return null
})

const viewingDiscard = ref(false)

const id = computed(() => props.investigator.id)

const noCards = computed<ArkhamCard.Card[]>(() => [])

// eslint-disable-next-line
const showCards = reactive<RefWrapper<any>>({ ref: noCards })
const cardRowTitle = ref("")

const inHandTreacheries = computed(() => Object.values(props.game.treacheries).
  filter((t) => t.placement.tag === "HiddenInHand" && t.placement.contents === id.value))
const inHandEnemyKeys = computed<string[]>((prev) => sameKeys(prev, inHandEnemies.value.map((e) => e.id)))
const inHandTreacheryKeys = computed<string[]>((prev) => sameKeys(prev, inHandTreacheries.value.map((t) => t.id)))

const totalHandSize = computed(() => {
  const onlyCountFirstCopy = props.investigator.modifiers?.some((m: Modifier) => m.type.tag === 'OtherModifier' && m.type.contents === "OnlyFirstCopyCardCountsTowardMaximumHandSize")

  const sizeModifiers: Record<string, number> = props.game.modifiers.reduce((a, m) => {
    if (m[1][0].type?.tag === "HandSizeCardCount") {
      if (m[0].tag === "CardIdTarget") {
        if(typeof m[0].contents === 'string') {
          return {...a, [m[0].contents]: m[1][0].type.contents}
        }
      }
    }
    return a
  }, {})

  // if onlyCountFirstCopy is true, we need to filter the hand to only count the first copy of each card
  const hand = onlyCountFirstCopy
    ? playerHand.value.filter((c, i) => {
        return playerHand.value.findIndex(cc => CardT.asCardCode(cc) === CardT.asCardCode(c)) === i
      })
    : playerHand.value

  const playerHandSize = hand.reduce((a, c) => {
    return a + (sizeModifiers[toCardContents(c).id] ?? 1)
  }, 0)

  const treacheryHandSize = inHandTreacheries.value.reduce((a, c) => {
    return a + (sizeModifiers[c.cardId] ?? 1)
  }, 0)

  const enemyHandSize = inHandEnemies.value.reduce((a, c) => {
    return a + (sizeModifiers[c.cardId] ?? 1)
  }, 0)

  return playerHandSize + treacheryHandSize + enemyHandSize
})

const handSizeClasses = computed(() => ({
  'hand-size-ok': (props.investigator.handSize ?? 8) > totalHandSize.value,
  'hand-size-warn': (props.investigator.handSize ?? 8) == totalHandSize.value,
  'hand-size-alert': (props.investigator.handSize ?? 8) < totalHandSize.value,
}))

const doShowCards = (event: Event, cards: ComputedRef<ArkhamCard.Card[]>, title: string, isDiscards: boolean) => {
  cardRowTitle.value = cardRowLabel(title)
  showCards.ref = cards
  viewingDiscard.value = isDiscards
}

const hideCards = () => {
  showCards.ref = noCards
  viewingDiscard.value = false
}

const committedIds = computed<string[]>((prev) => sameKeys(prev, (props.game.skillTest?.committedCards ?? []).map(c => toCardContents(c).id)))
const committedIdSet = computed(() => new Set(committedIds.value))

// The same array while it holds the same cards, so a hand card's GroupItem re-renders only when the hand changes.
const playerHand = computed<CardT.Card[]>((prev) =>
  sameKeys(prev, props.investigator.hand.filter(card => !committedIdSet.value.has(toCardContents(card).id)))
)
const handCardIdSet = computed(() => new Set(playerHand.value.map(card => toCardContents(card).id)))
// What the hand's TransitionGroup reads: keys that keep their array while unchanged (GroupItem.vue).
const handKeys = computed<string[]>((prev) => sameKeys(prev, playerHand.value.map(card => toCardContents(card).id)))
const handById = computed(() => new Map(playerHand.value.map(card => [toCardContents(card).id, card])))
const hasAsIfInHand = computed(() => asIfInHandCards.value.length > 0)

function asIfInHandCardId(contents: unknown): string | null {
  if (typeof contents === 'string') return contents
  if (Array.isArray(contents)) {
    const cardId = [...contents].reverse().find((value): value is string => typeof value === 'string')
    return cardId ?? null
  }
  return null
}

function sourceCard(source: Source): CardT.Card | null {
  switch (source.sourceTag) {
    case 'ProxySource':
      return sourceCard(source.source)
    case 'IndexedSource':
      return source.contents ? sourceCard(source.contents[1]) : null
    case 'AbilitySource':
      return sourceCard(source.contents[0])
    case 'UseAbilitySource':
      return sourceCard(source.contents[1])
    case 'PaymentSource':
      return sourceCard(source.contents)
    case 'BothSource':
      return sourceCard(source.contents[0]) ?? sourceCard(source.contents[1])
    case 'TarotSource':
      return null
    case 'OtherSource': {
      const id = source.contents
      if (!id) return null
      switch (source.tag) {
        case 'AssetSource':
          return props.game.cards[props.game.assets[id]?.cardId]
        case 'EventSource':
          return props.game.cards[props.game.events[id]?.cardId]
        case 'SkillSource':
          return props.game.cards[props.game.skills[id]?.cardId]
        case 'TreacherySource':
          return props.game.cards[props.game.treacheries[id]?.cardId]
        case 'CardIdSource':
          return props.game.cards[id]
        default:
          return null
      }
    }
  }
}

const asIfInHandCards = computed<CardT.Card[]>(() => {
  const cards: CardT.Card[] = []
  const seen = new Set<string>()

  for (const [target, modifiers] of props.game.modifiers) {
    if (target.tag !== 'InvestigatorTarget' || target.contents !== props.investigator.id) continue

    for (const modifier of modifiers) {
      const modifierType = modifier.type
      if (modifierType.tag === 'AsIfInHand') {
        const card = modifierType.contents
        const cardId = toCardContents(card).id
        if (!handCardIdSet.value.has(cardId) && !seen.has(cardId)) {
          cards.push(card)
          seen.add(cardId)
        }
      } else if (modifierType.tag === 'AsIfInHandFor' || modifierType.tag === 'AsIfInHandForPlay') {
        const cardId = asIfInHandCardId(modifierType.contents)
        if (!cardId || handCardIdSet.value.has(cardId) || seen.has(cardId)) continue
        const card = props.game.cards[cardId] ?? modifier.card
        if (card) {
          cards.push(card)
          seen.add(cardId)
        }
      }
    }
  }

  return cards
})

const asIfInHandPhantomCards = computed<CardT.Card[]>(() => {
  const cards: CardT.Card[] = []
  const seen = new Set<string>()
  const playableIds = new Set(asIfInHandCards.value.map(card => toCardContents(card).id))

  for (const [target, modifiers] of props.game.modifiers) {
    if (target.tag !== 'InvestigatorTarget' || target.contents !== props.investigator.id) continue

    for (const modifier of modifiers) {
      const modifierType = modifier.type
      if (modifierType.tag !== 'AsIfInHand' && modifierType.tag !== 'AsIfInHandFor' && modifierType.tag !== 'AsIfInHandForPlay') continue

      const card = sourceCard(modifier.source) ?? modifier.card
      if (!card) continue
      const cardId = toCardContents(card).id
      if (playableIds.has(cardId) || seen.has(cardId)) continue
      cards.push(card)
      seen.add(cardId)
    }
  }

  return cards
})

const showDebugAddCard = ref(false)
useEscape(() => { showDebugAddCard.value = false }, showDebugAddCard)
const showCustomCardPicker = ref(false)
const { customCardsEnabled } = storeToRefs(settings)
const debugPlayerCards = ref<CardDef[]>([])
const debugCardSearch = ref('')
const debugAddCardError = ref<string | null>(null)
const debugAddCardLoading = ref(false)

const campaignCardPrefixes: Record<string, string[]> = {
  'nightofthezealot': ['01'],
  '01': ['01'],
  'thedunwichlegacy': ['02'],
  '02': ['02'],
  'thepathtocarcosa': ['03'],
  '03': ['03'],
  'theforgottenage': ['04'],
  '04': ['04'],
  'thecircleundone': ['05'],
  '05': ['05'],
  'thedreameaters': ['06'],
  '06': ['06'],
  'theinnsmouthconspiracy': ['07'],
  '07': ['07'],
  'edgeoftheearth': ['08'],
  '08': ['08'],
  'thescarletkeys': ['09'],
  '09': ['09'],
  'thefeastofhemlockvale': ['10'],
  '10': ['10'],
  'thedrownedcity': ['11'],
  '11': ['11'],
  'returntonightofthezealot': ['01', '50'],
  '50': ['01', '50'],
  'returntothedunwichlegacy': ['02', '51'],
  '51': ['02', '51'],
  'returntothepathtocarcosa': ['03', '52'],
  '52': ['03', '52'],
  'returntotheforgottenage': ['04', '53'],
  '53': ['04', '53'],
  'returntothecircleundone': ['05', '54'],
  '54': ['05', '54'],
}

const playerCardTypes = new Set(['AssetType', 'EventType', 'SkillType', 'PlayerTreacheryType', 'PlayerEnemyType'])
const debugCardTypes = new Set([...playerCardTypes, 'InvestigatorType'])
const standaloneSideStoryPlayerCardPrefixes = ['70', '71', '72', '81', '82', '83', '84', '85', '86', '87', '88', '89']
const standaloneSideStoryPlayerCardCodes = new Set(['90045a', '90045b', '90073', '90074', '90075', '90076'])

const currentCampaignPlayerCardCodes = computed(() => new Set([
  ...Object.values(props.game.campaign?.storyCards ?? {}).flat().map(CardT.asCardCode),
  ...Object.values(props.game.campaign?.decks ?? {}).flat().map(CardT.asCardCode),
]))

const filteredDebugPlayerCards = computed(() => {
  const query = debugCardSearch.value.trim().toLocaleLowerCase()
  const cards = [...debugPlayerCards.value].sort((a, b) =>
    debugCardLabel(a).localeCompare(debugCardLabel(b)),
  )

  if (!query) return cards.slice(0, 50)

  return cards
    .filter((card) => {
      const haystack = [
        card.cardCode,
        fullName(card.name),
        card.cardType,
        ...card.classSymbols,
        ...card.cardTraits,
      ]
        .join(' ')
        .toLocaleLowerCase()

      return haystack.includes(query)
    })
    .slice(0, 50)
})

function debugCardCode(card: CardDef) {
  return card.cardCode.replace(/^c/, '')
}

function debugCardLabel(card: CardDef) {
  const level = card.level == null ? '' : ` (${card.level})`
  return `${fullName(card.name)}${level} [${debugCardCode(card)}]`
}

function campaignKey(value: string) {
  return value.toLocaleLowerCase().replace(/[^a-z0-9]/g, '')
}

/* Whatever names the content this game is playing: a campaign by id and name, or the
 * scenario alone when there is no campaign (a standalone). */
function currentContentIds(): string[] {
  const { campaign, scenario } = props.game
  return [campaign?.id, campaign?.name, scenario?.id].filter((id): id is string => id != null)
}

/* The card-code prefixes that belong to this game's content.
 *
 * Official content is numbered, so an id maps through campaignCardPrefixes. Homebrew
 * is keyed by a `:slug:` in the code instead, which that table cannot express, so the
 * slug is taken straight off the id. Both go in the same list: one keying mechanism,
 * whether the game is an official campaign, a homebrew campaign or a standalone. */
function currentContentPrefixes(): string[] {
  const ids = currentContentIds()
  const homebrew = ids.flatMap((id) => {
    const match = id.match(/^c?(:[^:]+:)/)
    return match ? [match[1]] : []
  })
  const official = ids
    .map((id) => campaignKey(id.replace(/^c/, '')))
    .flatMap((key) => campaignCardPrefixes[key] ?? [key])

  return [...homebrew, ...official]
}

function isCurrentContentPlayerCard(card: CardDef) {
  if (currentCampaignPlayerCardCodes.value.has(card.cardCode)) return true
  if (card.encounterSet == null || !playerCardTypes.has(card.cardType)) return false

  const cardCode = card.cardCode.replace(/^c/, '')
  return currentContentPrefixes().some((prefix) => cardCode.startsWith(prefix))
}

function isStandaloneSideStoryPlayerCard(card: CardDef) {
  if (card.encounterSet == null || !playerCardTypes.has(card.cardType)) return false

  const cardCode = card.cardCode.replace(/^c/, '')
  return standaloneSideStoryPlayerCardCodes.has(cardCode)
    || standaloneSideStoryPlayerCardPrefixes.some((prefix) => cardCode.startsWith(prefix))
}

function isDebugPlayerCard(card: CardDef) {
  return (card.encounterSet == null && debugCardTypes.has(card.cardType))
    || isCurrentContentPlayerCard(card)
    || isStandaloneSideStoryPlayerCard(card)
}

async function openDebugAddCard() {
  if (!debug.active) return
  showDebugAddCard.value = true
  debugAddCardError.value = null

  if (debugPlayerCards.value.length === 0) {
    debugAddCardLoading.value = true
    try {
      const allCards = await Api.fetchCards(true, true)
      debugPlayerCards.value = allCards.filter(isDebugPlayerCard)
    } catch (error) {
      console.error(error)
      debugAddCardError.value = t('debugUi.unableToLoadPlayerCards')
    } finally {
      debugAddCardLoading.value = false
    }
  }
}

async function debugAddCardToHand(card: CardDef) {
  debugAddCardError.value = null
  const cardId = crypto.randomUUID()

  try {
    await debug.send(props.game.id, { tag: 'CreateCard', contents: [cardId, card.cardCode] })
    await debug.send(props.game.id, {
      tag: 'DebugAddToHand',
      contents: [props.investigator.id, cardId],
    })
    debugCardSearch.value = ''
    showDebugAddCard.value = false
  } catch (error) {
    console.error(error)
    debugAddCardError.value = t('debugUi.unableToAddToHand', { name: fullName(card.name) })
  }
}

const debug = useDebug()

const discardRandom = () => debug.send(props.game.id, discardRandomMessage(props.investigator.id))
// global position information for animation
const rectMap = new Map<string, DOMRect>()

function isHtmlElement(el: Element): el is HTMLElement { return el instanceof HTMLElement }

function onBeforeEnter(el: Element) {
  if (!isHtmlElement(el)) return
  if (el.hasAttribute('data-card-movement')) return
  const idx = el.dataset.index
  if (!idx || !rectMap.has(idx)) return
  el.style.opacity = '0'
  el.style.width = '0'
}

/* The card's inline style is Vue's (the fan's --fan-* variables, the flight's
 * name) and is set again only when the card re-renders: clear just what these
 * hooks set, never the whole attribute, or a card drawn or searched in last
 * keeps no fan place until some later update. */
function onEnter(el: Element, done: () => void) {
  if (!isHtmlElement(el)) return
  if (el.hasAttribute('data-card-movement')) { done(); return }

  const idx = el.dataset.index
  const finalRect = el.getBoundingClientRect()

  if (!idx) {
    const width = window.getComputedStyle(el).width
    gsap.to(el, { opacity: 1, width, clearProps: 'opacity,width', onComplete: done })
    return
  }

  const rect = rectMap.get(idx)
  rectMap.delete(idx)
  if (!rect) { done(); return }

  const startX = rect.left - finalRect.left
  const startY = rect.top - finalRect.top

  const c = el.cloneNode(true) as HTMLElement
  c.style.position = 'fixed'
  c.style.width = rect.width + 'px'
  el.parentNode?.insertBefore(c, el)

  const cRect = c.getBoundingClientRect()
  const finalX = finalRect.left - cRect.left

  gsap.timeline()
    .add('start')
    .to(el, { startAt: { opacity: 0, width: 0 }, width: rect.width, clearProps: 'width', duration: 0.3 }, 'start')
    .to(c, {
      startAt: { x: startX, y: startY, opacity: 1 },
      x: finalX, y: 0, duration: 0.3,
      onComplete: () => { c.remove(); el.style.removeProperty('opacity'); done() }
    }, 'start')
}

function onLeave(el: Element, done: () => void) {
  if (!isHtmlElement(el)) return
  if (el.hasAttribute('data-card-movement')) { done(); return }
  const idx = el.dataset.index
  if (!idx) { done(); return }
  rectMap.set(idx, el.getBoundingClientRect())
  gsap.to(el, { startAt: { opacity: 0 }, width: 0, margin: 0, duration: 0.3, onComplete: done })
}

/* Whether the hand would take whatever is in the air: a card from another zone
 * (deck, discard, victory display) or an entity in play on its way back to hand.
 * `null` means nothing of ours is being dragged, so the area stays unlit. */
const handDropAccepts = computed(() => {
  if (!debug.active) return null
  if (cardDropInFlight()) return false
  if (DebugInPlay.draggedInPlay.value) return true
  // Any card may go to a hand, so the id alone is enough -- no back to check.
  return DebugMove.draggedCardId.value === null ? null : true
})

const handDraggedOver = ref(false)

function onDragOverHand(event: DragEvent) {
  event.preventDefault()
  if (!event.dataTransfer) return
  // Tokens seal onto cards in play, never into a hand.
  if (handDropAccepts.value !== true) {
    event.dataTransfer.dropEffect = 'none'
    return
  }
  // Must sit inside the drag's effectAllowed or the browser drops the drop: the
  // card drags declare 'copy', the in-play ones 'copyMove'.
  event.dataTransfer.dropEffect = 'copy'
  handDraggedOver.value = true
}

function onDragLeaveHand(event: DragEvent) {
  const from = event.currentTarget
  const to = event.relatedTarget
  if (from instanceof Node && to instanceof Node && from.contains(to)) return
  handDraggedOver.value = false
}

function onDropHand(event: DragEvent) {
  event.preventDefault()
  handDraggedOver.value = false
  if (!debug.active || !event.dataTransfer) return
  const inPlay = DebugInPlay.droppedInPlayTarget()
  if (inPlay) {
    debug.send(props.game.id, DebugInPlay.returnToHandMessage(id.value, inPlay))
    return
  }
  const data = event.dataTransfer.getData('text/plain')
  if (data) {
    const json = JSON.parse(data)
    if (json.tag === "CardTarget") {
      DebugMove.debugMoveCard(props.game.id, json.contents, DebugMove.toHand(id.value))
    }
  }
}

function startHandDrag(event: DragEvent, card: (CardContents | CardT.Card)) {
  if (!debug.active) {
    event.preventDefault()
    return
  }
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'copy'
    const cardId = CardT.toCardContents(card).id
    event.dataTransfer.setData('text/plain', JSON.stringify({ "tag": "CardTarget", "contents": cardId }))
    DebugMove.beginCardDrag(cardId)
  }
}

// Desktop HandFan geometry: permanently freed vertical space from migrating .in-play to HUD,
// generous card size, gentle fan arc, smooth overlap on larger hands, zero hover clipping.
const fanCardCount = computed(
  () => playerHand.value.length + inHandEnemies.value.length + inHandTreacheries.value.length,
)

/* One hand, two layouts, chosen in CSS. The wide layout fans every card on a shallow
 * arc (--fan-rotate, --fan-lift). The phone (--layout-compact-max) centres one card,
 * the focus, raised a little, and leans the rest away from it (--fan-dx/-dy/-turn/
 * -scale); a sideways drag moves the focus. The focus is screen state only. */
const compact = useCompactLayout()
// A phone shows the selected seat's deck dock in the portrait's sheet (InvestigatorHudDock).
const selectedSeatPlayerId = inject<Ref<string> | null>('selectedSeatPlayerId', null)
const deckDockInSheet = computed(() => compact.value && (selectedSeatPlayerId?.value ?? props.playerId) === props.investigator.playerId)
const handFocusRaw = ref<number | null>(null)
const handFocus = computed(() => {
  const n = fanCardCount.value
  if (n === 0) return 0
  const f = handFocusRaw.value ?? Math.floor((n - 1) / 2)
  return Math.max(0, Math.min(n - 1, f))
})
const FAN_STEP = 40
let swipeFrom = 0
const handSwipe = usePointerSwipe({
  enabled: () => compact.value,
  onMove: (dx) => {
    if (Math.abs(dx) <= 10) swipeFrom = handFocus.value
    else handFocusRaw.value = swipeFrom - Math.round(dx / FAN_STEP)
  },
})

function handFanCardStyle(index: number): Record<string, string> {
  const n = fanCardCount.value
  const d = index - handFocus.value
  const a = Math.abs(d)
  const phone = {
    '--fan-dx': `${d * FAN_STEP + Math.sign(d) * 14}px`,
    '--fan-dy': `${d === 0 ? -10 : a * 6}px`,
    '--fan-turn': `${d * 7}deg`,
    '--fan-scale': d === 0 ? '1.05' : '0.92',
    '--fan-show': a > 3 ? '0' : '1',
    '--fan-zc': String(20 - a),
  }
  if (n <= 1) {
    return {
      ...phone,
      '--fan-rotate': '0deg',
      '--fan-lift': '0px',
      '--fan-z': String(index + 1),
    }
  }
  const mid = (n - 1) / 2
  const offset = index - mid
  const stepDeg = Math.min(2.4, 14 / Math.max(n - 1, 1))
  const angle = Math.max(-8.5, Math.min(8.5, offset * stepDeg))
  const arcY = Math.min(18, offset * offset * 1.35)
  return {
    ...phone,
    '--fan-rotate': `${angle.toFixed(2)}deg`,
    '--fan-lift': `${arcY.toFixed(1)}px`,
    '--fan-z': String(index + 1),
  }
}

/* The card view of a hand card (a tap on touch), paged as every card view (useCardPages):
 * opened on a card the question lets be chosen, through the hand's other such cards; opened
 * on one only to read, through the whole hand. It keeps the fan's focus on the card shown. */
const { hub } = useActionHub(() => props.game, () => props.playerId)
// The hand's count folds the hand down to a strip on a phone (screen state; CSS acts on it only there).
const handCollapsed = ref(false)
const choosableInHand = (c: CardT.Card) => choicesForEntity(hub.value, toCardContents(c).id).length > 0
const handPagesChoosable = ref(false)
const handPageList = computed(() =>
  playerHand.value.flatMap((card, i) => (!handPagesChoosable.value || choosableInHand(card) ? [{ card, i }] : [])),
)
const handPages = useCardPages(() => handPageList.value, (p) => toCardContents(p.card).cardCode)
const handView = computed(() => handPages.current.value?.i ?? null)
const handViewCard = computed(() => handPages.current.value?.card ?? null)
const handViewChoices = computed(() => {
  const c = handViewCard.value
  return c ? choicesForEntity(hub.value, toCardContents(c).id) : []
})
function openHandView(i: number) {
  const card = playerHand.value[i]
  if (!card) return
  handPagesChoosable.value = choosableInHand(card)
  handPages.open(Math.max(0, handPageList.value.findIndex((p) => p.i === i)))
  handFocusRaw.value = i
}
function pageHand(step: 1 | -1) {
  handPages.page(step)
  if (handView.value !== null) handFocusRaw.value = handView.value
}

</script>

<template>
  <div class="player-cards">
    <!-- On desktop, all assets, threats, attachments, and special in-play items live in InvestigatorHudDock,
         permanently freeing the bottom strip for a larger HandFan + BottomDeckDock. -->

    <ChoiceModal
      v-if="playerId === investigator.playerId"
      :game="game"
      :playerId="playerId"
      @choose="$emit('choose', $event)"
    />

    <div
      v-if="debug.active && showDebugAddCard"
      class="debug-add-card-overlay"
      @click.self="showDebugAddCard = false"
    >
      <div class="debug-add-card-modal">
        <h3>{{ $t('debugUi.addCardToHandTitle', { name: localizedInvestigatorName(fullName(investigator.name)) }) }}</h3>
        <label>
          {{ $t('debugUi.searchCard') }}
          <input
            v-model="debugCardSearch"
            type="search"
            autofocus
            :placeholder="$t('debugUi.playerCardPlaceholder')"
            @keydown.stop
          />
        </label>
        <p v-if="debugAddCardLoading" class="debug-add-card-status">{{ $t('debugUi.loadingPlayerCards') }}</p>
        <p v-if="debugAddCardError" class="debug-add-card-error">{{ debugAddCardError }}</p>
        <div v-else class="debug-add-card-results">
          <button
            v-for="card in filteredDebugPlayerCards"
            :key="card.cardCode"
            type="button"
            @click="debugAddCardToHand(card)"
          >
            <span>{{ debugCardLabel(card) }}</span>
            <small>{{ card.cardType }} · {{ card.classSymbols.join(', ') || $t('classNames.neutral') }}</small>
          </button>
        </div>
        <button type="button" @click="showDebugAddCard = false">{{ $t('close') }}</button>
      </div>
    </div>

    <CustomCardPicker
      v-if="debug.active && customCardsEnabled && showCustomCardPicker"
      :game="game"
      :investigatorId="investigator.id"
      @close="showCustomCardPicker = false"
    />

    <div class="player player--desktop">
      <div v-if="hunchDeck" class="hunch-deck">
        <div class="top-of-deck">
          <HandCard
            v-if="topOfHunchDeck && topOfHunchDeckRevealed"
            :card="topOfHunchDeck"
            :game="game"
            :ownerId="investigator.id"
            :playerId="playerId"
            @choose="$emit('choose', $event)"
          />
          <img
            v-else
            class="deck card"
            :src="imgsrc('backs/back_player.jpg')"
            width="150px"
          />
          <span class="deck-size">{{hunchDeck.length}}</span>
        </div>
        <button v-if="debug.active" @click="showHunchDeck">{{ $t('player.viewDeck') }}</button>
      </div>

      <!-- defer: the sheet's target is drawn by the HUD column, ahead of this in the page. -->
      <Teleport defer to="#hud-sheet-decks" :disabled="!deckDockInSheet">
        <div class="investigator-and-deck">
          <BottomDeckDock
            :game="game"
            :playerId="playerId"
            :investigator="investigator"
            @choose="$emit('choose', $event)"
          />
        </div>
      </Teleport>
      <!-- The drop zone is this whole area rather than the card row inside it:
           `.hand` is `flex: 0`, so its box stops at the last card and a drop in
           the empty space beside the hand hit nothing. -->
      <div
        class="hand hand-area"
        :class="{
          'hand-area--droppable': handDropAccepts === true,
          'hand-area--collapsed': handCollapsed,
          'hand-area--drop-target': handDraggedOver && handDropAccepts === true,
        }"
        @drop="onDropHand($event)"
        @dragover.prevent="onDragOverHand($event)"
        @dragleave="onDragLeaveHand($event)"
        @dragend="handDraggedOver = false"
        @dragenter.prevent
      >
        <transition-group
          tag="section"
          class="hand hand-fan"
          v-on="handSwipe.handlers"
          @enter="onEnter"
          @leave="onLeave"
          @before-enter="onBeforeEnter"
        >
          <!-- The group reads only key lists; each child is drawn in its own GroupItem (why: GroupItem.vue). -->
          <GroupItem v-if="hasAsIfInHand" key="as-if-in-hand">
          <div class="special-hand-card-stack">
            <span
              v-for="card in asIfInHandPhantomCards"
              :key="toCardContents(card).id"
              class="phantom-hand-card-frame"
            >
              <img
                class="card phantom-hand-card"
                :src="imgsrc(CardT.cardImage(card))"
                :data-image="imgsrc(CardT.cardImage(card))"
              />
            </span>
            <CardsUnderIndicator
              key="as-if-in-hand-cards"
              class="special-hand-cards"
              :cards="asIfInHandCards"
              :label="$t('gameUi.playableAsIfInHand')"
              placement="top"
              :game="game"
              :playerId="playerId"
              @choose="$emit('choose', $event)"
            >
              <template #cardOverlay="{ card }">
                <ProhibitedBadge
                  :game="game"
                  :ownerId="investigator.id"
                  :cardId="toCardContents(card).id"
                />
              </template>
            </CardsUnderIndicator>
          </div>
          </GroupItem>
          <GroupItem v-for="(cardId, idx) in handKeys" :key="cardId">
          <HandCard
            :card="handById.get(cardId)!"
            :game="game"
            :playerId="playerId"
            :ownerId="id"
            :style="handFanCardStyle(idx)"
            @choose="$emit('choose', $event)"
            @view="openHandView(idx)"
            :draggable="debug.active"
            @dragstart="startHandDrag($event, handById.get(cardId)!)"
          />
          </GroupItem>

          <!-- An encounter card in hand stands in a .card-container as a hand card does: the fan's rules position
               that, and the enter/leave hooks read its data-index (the card's id, as a hand card's). -->
          <GroupItem v-for="(enemyId, eIdx) in inHandEnemyKeys" :key="enemyId">
            <div class="card-container" :data-index="game.enemies[enemyId].cardId" :style="handFanCardStyle(playerHand.length + eIdx)">
              <EnemyView
                v-if="solo || showOtherPlayersHands || (playerId == investigator.playerId)"
                :enemy="game.enemies[enemyId]"
                :game="game"
                :playerId="playerId"
                @choose="$emit('choose', $event)"
              />
              <img v-else class="card" :src="backForEnemy(game.enemies[enemyId])" />
            </div>
          </GroupItem>

          <GroupItem v-for="(treacheryId, tIdx) in inHandTreacheryKeys" :key="treacheryId">
            <div class="card-container" :data-index="game.treacheries[treacheryId].cardId" :style="handFanCardStyle(playerHand.length + inHandEnemies.length + tIdx)">
              <Treachery
                v-if="solo || showOtherPlayersHands || (playerId == investigator.playerId)"
                :treachery="game.treacheries[treacheryId]"
                :game="game"
                :playerId="playerId"
                :isInHand="true"
                @choose="$emit('choose', $event)"
              />
              <img v-else class="card" :src="ENCOUNTER_BACK" />
            </div>
          </GroupItem>

        </transition-group>
        <div class="hand-meta-row">
          <div class="hand-debug-actions" v-if="debug.active">
            <button type="button" @click="openDebugAddCard">{{ $t('debugUi.cardToHand') }}</button>
            <button v-if="customCardsEnabled" type="button" @click="showCustomCardPicker = true">{{ $t('debugUi.customCard') }}</button>
            <button type="button" :disabled="investigator.hand.length === 0" @click="discardRandom">{{ $t('debug.hand.discardRandom') }}</button>
          </div>
          <button
            v-if="investigator.handSize"
            type="button"
            class="hand-size"
            :class="handSizeClasses"
            :current-length="totalHandSize"
            :aria-expanded="!handCollapsed"
            @click="handCollapsed = !handCollapsed"
          >
            {{ t('hud.bottomDock.handCount', { count: totalHandSize, max: investigator.handSize }) }}
          </button>
        </div>
      </div>
    </div>
    <CardSheet
      v-if="handViewCard"
      :game="game"
      :code="toCardContents(handViewCard).cardCode"
      :eyebrow="localizedInvestigatorName(investigator.name.title)"
      :choices="handViewChoices"
      :pos="handPages.sheet.value?.pos ?? ''"
      :prevCode="handPages.sheet.value?.prevCode ?? null"
      :nextCode="handPages.sheet.value?.nextCode ?? null"
      @choose="$emit('choose', $event)"
      @prev="pageHand(-1)"
      @next="pageHand(1)"
      @close="handPages.close()"
    />
    <CardRow
      v-if="showCards.ref.length > 0"
      :game="game"
      :playerId="playerId"
      :cards="showCards.ref"
      :isDiscards="viewingDiscard"
      :title="cardRowTitle"
      @choose="$emit('choose', $event)"
      @close="hideCards"
    />
  </div>
</template>

<style scoped>
.player {
  display: flex;
  gap: 5px;
  align-self: safe center;
  align-items: flex-start;
  padding: 10px;
  background: var(--background-dark);
  @media (max-width: 1100px) and (orientation: portrait) {
    padding-bottom: 0;
  }
}

.player--desktop {
  width: 100%;
  box-sizing: border-box;
  gap: 14px;
  align-items: flex-end;
  padding: 6px 12px 10px;
  background: linear-gradient(
    180deg,
    rgba(11, 15, 23, 0.86) 0%,
    rgba(9, 12, 19, 0.96) 100%
  );
  border-top: 1px solid rgba(196, 169, 118, 0.24);
}

.player--desktop > .hand-area {
  order: 1;
  flex: 1;
  min-width: 0;
  align-items: center;
  gap: 2px;
  overflow: visible;
}

.player--desktop > .investigator-and-deck {
  order: 2;
  flex-shrink: 0;
  margin-left: auto;
  align-self: flex-end;
}

.player--desktop > .hunch-deck {
  order: 3;
  flex-shrink: 0;
}

.player--desktop .hand-fan {
  --card-width: clamp(108px, 7.2vw, 138px);
  display: flex;
  align-items: flex-end;
  justify-content: center;
  gap: 6px;
  min-width: 0;
  max-width: 100%;
  padding: 26px 24px 10px;
  margin-top: -16px;
  overflow: visible;
}

.player--desktop .hand-fan > :deep(.card-container),
.player--desktop .hand-fan > .special-hand-card-stack {
  position: relative;
  flex: 0 1 var(--card-width);
  min-width: 28px;
  transform: translateY(var(--fan-lift, 0px)) rotate(var(--fan-rotate, 0deg));
  transform-origin: center 125%;
  z-index: var(--fan-z, 1);
  transition:
    transform 0.16s cubic-bezier(0.22, 1, 0.36, 1),
    filter 0.14s ease;
}

.player--desktop .hand-fan > :deep(.card-container:last-child),
.player--desktop .hand-fan > .special-hand-card-stack:last-child {
  flex-shrink: 0;
}

.player--desktop .hand-fan > :deep(.card-container:has(.card--can-interact)) {
  transform: translateY(calc(var(--fan-lift, 0px) - 7px)) rotate(var(--fan-rotate, 0deg));
}

.player--desktop .hand-fan > :deep(.card-container:hover),
.player--desktop .hand-fan > :deep(.card-container:focus-within) {
  /* Stands up and grows a little about the fan's pivot below it (transform-origin: center 125%),
     so its foot barely moves: the card stays under a pointer resting anywhere on it, and so does
     its hover, rather than rising away from it. */
  transform: translateY(calc(var(--fan-lift, 0px) - 7px)) rotate(0deg) scale(1.08);
  z-index: 40;
}

/* What the foot still rises (a few px, more for a card the fan lifted): its hit area reaches back
   down over it, or a pointer on the very edge would drop it, hover it again, over and over. */
.player--desktop .hand-fan > :deep(.card-container:hover)::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  top: 100%;
  height: 16px;
}

.split-view .player--desktop .hand-fan {
  --card-width: clamp(72px, 5vw, 90px);
  flex-wrap: wrap;
  padding: 8px 6px;
  margin-top: 0;
}

.split-view .player--desktop .hand-fan > :deep(.card-container) {
  transform: none;
  margin-left: 0;
}

/* Phone: the hand is a fan along the foot of the screen, one card in the middle. */
@media (max-width: 1100px) {
  /* Everything here is fixed (the hand) or in the HUD's sheet (the deck dock): no room in the page. */
  .player {
    padding: 0;
  }
  .player > .hand-area {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    /* Over the floating action dock (880) until the dock moves into the investigator row. */
    z-index: 890;
    height: var(--foot-hand);
    overflow: visible;
    background: radial-gradient(70% 90% at 50% 100%, #1a2030 0%, rgba(10, 13, 20, 0.96) 75%);
    border-top: 1px solid rgba(196, 169, 118, 0.24);
  }
  .player > .hand-area > .hand-fan {
    --card-width: 72px;
    position: relative;
    flex: 1;
    width: 100%;
    height: 100%;
    overflow: visible;
    touch-action: none;
  }
  .player > .hand-area > .hand-fan > :deep(.card-container),
  .player > .hand-area > .hand-fan > .special-hand-card-stack {
    position: absolute;
    left: 50%;
    bottom: -14px;
    width: var(--card-width);
    margin-left: calc(var(--card-width) / -2);
    transform-origin: 50% 100%;
    transform: translateX(var(--fan-dx, 0px)) translateY(var(--fan-dy, 0px)) rotate(var(--fan-turn, 0deg)) scale(var(--fan-scale, 1));
    opacity: var(--fan-show, 1);
    z-index: var(--fan-zc, 1);
    transition: transform 0.22s ease, opacity 0.22s ease;
  }
  .player > .hand-area > .hand-meta-row {
    position: absolute;
    right: 8px;
    top: 4px;
    z-index: 40;
  }
  /* Folded (the count was tapped): a 48px strip with the cards' tops showing; the HUD
     column and the map follow it down (Scenario.vue). */
  .player > .hand-area .hand-size {
    cursor: pointer;
  }
  .player > .hand-area.hand-area--collapsed {
    height: 48px;
    overflow: hidden;
  }
  .player > .hand-area.hand-area--collapsed > .hand-fan > :deep(.card-container),
  .player > .hand-area.hand-area--collapsed > .hand-fan > .special-hand-card-stack {
    bottom: -66px;
  }
}

.hand-meta-row {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  gap: 8px;
}

:deep(.location) {
  .location-container {
    margin: 0 10px;
  }

  .location-investigator-column {
    position: unset;
  }

  .location-asset-column {
    position: unset;
    width: auto;
    min-width: unset;
  }

  .location-asset-column .exhausted{
    margin-left: calc(var(--card-width) - (var(--card-width) * 7 / 9));
    margin-right: 10px;
    transform: rotate(90deg) translateX(-10px);
  }
}

.deck {
  width: auto;
  box-shadow: var(--card-shadow);
}

.in-play {
  display: flex;
  flex-wrap: nowrap;
  overflow: auto;
  gap: 5px;
  background: var(--background-dark);
  padding: 10px;
  border-bottom: 1px solid var(--background);
  border-top: 1px solid var(--background);
  max-height: 300px;
  transition: max-height 0.15s cubic-bezier(0.4, 0, 0.2, 1), padding 0.15s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.1s ease;

  > * {
    flex-shrink: 0;
  }

  .threat-divider,
  .pending-divider {
    width: 2px;
    align-self: stretch;
    margin: 0 8px;
    background: rgba(255, 255, 255, 0.15);
    border-radius: 1px;
  }

  .drawn-card {
    margin-right: 8px;
  }

  /* The receiver's cyan: this card is what a cancel played from hand is aimed
     at, which is the `ability-target` treatment Asset.vue and Investigator.vue
     use. On the image rather than the container, because the container is wider
     than the card inside it (Card.vue gives the image a 2px margin) and a glow
     out there reads as a dark border around the art. */
  .drawn-card :deep(img.card) {
    box-shadow: 0 0 0 2px var(--highlight), 0 0 6px 1px var(--highlight), var(--card-shadow);
  }

  .spawning-enemy {
    border-radius: 8px;
    box-shadow: 0 0 12px 3px var(--important);
    margin-right: 8px;
  }

  .revelation-asset {
    border-radius: 8px;
    box-shadow: 0 0 12px 3px var(--important);
    margin-right: 8px;
  }

  &.in-play--collapsed {
    max-height: 0;
    padding-top: 0;
    padding-bottom: 0;
    opacity: 0;
    overflow: hidden;
  }
}

.hand {
  flex: 0;
  display: flex;
  gap: 5px;
  overflow-x: auto;
}

.special-hand-card-stack {
  align-self: flex-start;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  margin-top: 3px;
  min-width: var(--card-width);
}

.phantom-hand-card-frame {
  position: relative;
  display: block;
  width: var(--card-width);
  min-width: var(--card-width);
  line-height: 0;
}

.phantom-hand-card-frame::after {
  content: '';
  position: absolute;
  inset: 0;
  border: 2px dashed rgba(160, 185, 210, 0.38);
  border-radius: 6px;
  pointer-events: none;
}

.phantom-hand-card {
  width: var(--card-width);
  min-width: var(--card-width);
  border-radius: 6px;
  opacity: 0.45;
  filter: saturate(0.45) contrast(0.9) drop-shadow(0 0 7px rgba(120, 170, 220, 0.28));
  mask-image: linear-gradient(to bottom, black 68%, rgba(0, 0, 0, 0.22));
}

.phantom-hand-card:hover {
  opacity: 0.72;
  filter: saturate(0.65) contrast(0.98) drop-shadow(0 0 9px rgba(120, 170, 220, 0.42));
}

.special-hand-cards {
  align-self: center;
}

.special-hand-cards:deep(.cards-under-indicator) {
  height: 18px;
  min-width: 30px;
  padding: 0 5px;
  gap: 3px;
  border-style: dashed;
  border-color: rgba(160, 185, 210, 0.38);
  background: rgba(10, 18, 28, 0.58);
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.04), 0 0 7px rgba(110, 160, 210, 0.18);
}

.special-hand-cards:deep(.cards-under-indicator--highlighted) {
  border-color: color-mix(in srgb, var(--select) 78%, white 8%);
  background: color-mix(in srgb, var(--select) 26%, rgba(10, 18, 28, 0.72));
  box-shadow: 0 0 8px color-mix(in srgb, var(--select) 42%, transparent);
}

.special-hand-cards:deep(.cards-under-indicator__icon) {
  transform: scale(0.78);
}

.special-hand-cards:deep(.cards-under-indicator__count) {
  font-size: 0.62rem;
}

.hand-move,
.hand-enter-active,
.hand-leave-active {
  transition: all 0.3s ease;
}

.hand-enter-from,
.hand-leave-to {
  opacity: 0;
  transform: translateY(-40px);
}

.hand-leave-active {
  position: absolute;
}

.in-play-move,
.in-play-enter-active,
.in-play-leave-active {
  transition: all 0.3s ease;
}

.in-play-enter-from,
.in-play-leave-to {
  opacity: 0;
  transform: translateY(-40px);
}

.in-play-leave-active {
  position: absolute;
}

.deck-label {
  text-transform: uppercase;
  width: 80px;
  font-size: 12px;
  background: hsla(255 100% 100% / 0.5)
}

.hunch-deck {
  display: flex;
  flex-direction: column;
  .top-of-deck {
    display: grid;
    grid: 1fr / 1fr;
    justify-items: center;
    > * {
      grid-area: 1 / 1;
    }
    .deck-size {
      font-size: 1.2rem;
      font-weight: bold;
      width: 1.5rem;
      height: auto;
      color: white;
      background: rgba(0, 0, 0, 0.5);
      border-radius: 50%;
      aspect-ratio: 1;
      line-height: 1.2rem;
      text-align: center;
      display: grid;
      align-self: center;
      place-items: center;
      transform: translateY(-34%);
    }
  }
  img {
    width: var(--card-width);
    border-radius: 2px;
  }
}


.slot {
  width: var(--card-width);
  background: rgba(0,0,0,0.2);
  aspect-ratio: 5 / 7;
  height: calc(var(--card-width) * 7 / 5);
  border-radius: 6px;
  overflow: hidden;
  display: grid;
  place-items: center;
  border: 1px solid rgba(255, 255, 255, 0.3);
  img {
    width: calc(var(--card-width) / 2);
    filter: invert(75%);
  }
}

.debug-add-slots {
  display: flex;
  flex-direction: column;
  gap: 6px;
  width: var(--card-width);

  &.expanded {
    width: min(calc(var(--card-width) * 2.4), 320px);
  }

  button {
    border: 1px solid rgba(255, 255, 255, 0.35);
    border-radius: 5px;
    background: rgba(0, 0, 0, 0.42);
    color: white;
    cursor: pointer;

    &:hover {
      border-color: var(--select);
    }
  }
}

.debug-add-slots-toggle {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 32px;
  padding: 0 8px;
  font-size: 0.75rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.debug-add-slots-menu {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;

  button {
    display: grid;
    grid-template-columns: 24px 1fr;
    align-items: center;
    gap: 6px;
    min-height: 38px;
    padding: 6px 8px;
    text-align: left;
    font-size: 0.75rem;
    font-weight: 600;

    img {
      width: 22px;
      filter: invert(75%);
    }
  }
}

.tarot-card {
  width: var(--card-width);
  &.can-interact {
    border: 2px solid var(--select);
  }

  &.Reversed {
    transform: rotate(180deg);
  }
}

.split-view .hand {
  flex-wrap: wrap;
  min-height: fit-content;
  overflow: unset;
}

.investigator-and-deck {
  display: flex;
  flex-direction: row;
  flex-wrap: wrap;
  gap: 5px;
  @media (max-width: 600px) {
      width: 100%;
  }
}

.hand-size {
  padding: 2px 10px;
  border-radius: 999px;
  border: 1px solid rgba(196, 169, 118, 0.34);
  background: rgba(14, 18, 28, 0.88);
  color: #e9dec4;
  font-size: 0.68rem;
  font-weight: 700;
  letter-spacing: 0.02em;
  font-variant-numeric: tabular-nums;
  line-height: 1.45;
  width: fit-content;
}

.hand-size-ok {
  border-color: rgba(114, 184, 134, 0.5);
  color: #cfead6;
}

.hand-size-warn {
  border-color: rgba(240, 190, 92, 0.65);
  background: rgba(54, 40, 14, 0.88);
  color: #ffe3a3;
}

.hand-size-alert {
  border-color: rgba(236, 102, 102, 0.78);
  background: rgba(66, 20, 24, 0.9);
  color: #ffd0d0;
}

.hand-area {
  display: flex;
  flex-direction: column;
  gap: 5px;
  align-items: flex-start;
  flex: 1;
  max-width: 100%;
}

/* An empty hand has nothing to give the area height, so there would be nowhere
   to aim. Held only while a drag is actually in flight, so the resting layout is
   untouched. */
.hand-area--droppable {
  min-height: calc(var(--card-width) * 1.4);
}

/* Matches the deck and discard drop zones in Draw.vue. */
.hand-area--drop-target {
  outline: 3px solid var(--highlight);
  outline-offset: 3px;
}

.hand-debug-actions button,
.hand-debug-add-button {
  border: 1px solid var(--button-highlight);
  border-radius: 4px;
  background: rgba(0, 0, 0, 0.65);
  color: white;
  cursor: pointer;
  padding: 4px 8px;
}

.hand-debug-actions button:hover,
.hand-debug-add-button:hover {
  background: rgba(255, 255, 255, 0.12);
}

/* The mobile hand's debug buttons, top-left over the hand. */
.hand-debug-actions button:disabled,
.hand-debug-add-button:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.card {
  width: var(--card-width);
  min-width: var(--card-width);
  border-radius: 2px;
}

.debug-add-card-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.7);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: var(--z-index-max);
}

.debug-add-card-modal {
  background: #1a1a2e;
  border: 1px solid var(--button-highlight);
  border-radius: 8px;
  color: #eee;
  max-width: 700px;
  min-width: 300px;
  padding: 1.5rem;
  width: min(700px, 90vw);

  h3 {
    color: #adf;
    font-size: 1.1rem;
    margin: 0 0 1rem;
  }

  label {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    margin-bottom: 0.75rem;
  }

  input {
    background: #111827;
    border: 1px solid #4b5563;
    border-radius: 4px;
    color: #eee;
    padding: 0.5rem;
  }
}

.debug-add-card-results {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  max-height: 50vh;
  overflow: auto;

  button {
    align-items: flex-start;
    background: rgba(255, 255, 255, 0.06);
    border: 1px solid transparent;
    color: #eee;
    cursor: pointer;
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
    margin: 0;
    padding: 0.5rem;
    text-align: left;

    &:hover {
      background: rgba(255, 255, 255, 0.12);
      border-color: var(--button-highlight);
    }
  }

  small {
    opacity: 0.75;
  }
}

.debug-add-card-error {
  color: #f88;
}

.debug-add-card-status {
  opacity: 0.8;
}
</style>
