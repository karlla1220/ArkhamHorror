<script lang="ts" setup>
import { computed, onMounted, ref, watch } from 'vue'
import { Dropdown } from 'floating-vue'
import { BugAntIcon } from '@heroicons/vue/20/solid'
import { useI18n } from 'vue-i18n'
import { handleEmbeddedI18n } from '@/arkham/i18n'
import { CARD_FLIGHT_ATTR, useCardFlight } from '@/arkham/cardFlight'
import { useDebug } from '@/arkham/debug'
import { Game } from '@/arkham/types/Game'
import { keyToId } from '@/arkham/types/Key'
import { TokenType } from '@/arkham/types/Token'
import { imgsrc } from '@/arkham/helpers'
import { cardArt, cardImage, sourceCardCode } from '@/arkham/cardImages'
import { useGameChoices, useStickyChoicesSource, useGameChoicesTooltip } from '@/arkham/composables/useGameChoices'
import { useBoardHighlight } from '@/arkham/composables/useBoardHighlight'
import { useCardFlip } from '@/arkham/composables/useCardFlip'
import { AbilityLabel, AbilityMessage, Message, MessageType } from '@/arkham/types/Message'
import AbilitiesMenu from '@/arkham/components/AbilitiesMenu.vue'
import { isBoardSurface } from '@/arkham/interpreter/interpretGameChoices'
import MissingCardBadge from '@/arkham/components/MissingCardBadge.vue';
import ModifierPip from '@/arkham/components/ModifierPip.vue'
import PlaybackFx from '@/arkham/components/PlaybackFx.vue'
import { enemyStatReadings, presentableModifiers, toWireModifiers, wireModifierRows } from '@/arkham/modifierDisplay'
import DebugEnemy from '@/arkham/components/debug/Enemy.vue'
import PoolItem from '@/arkham/components/PoolItem.vue'
import TokenPool from '@/arkham/components/TokenPool.vue'
import KeyToken from '@/arkham/components/Key.vue'
import Treachery from '@/arkham/components/Treachery.vue'
import Asset from '@/arkham/components/Asset.vue'
import Event from '@/arkham/components/Event.vue'
import Skill from '@/arkham/components/Skill.vue'
import SealedChaosTokens from '@/arkham/components/SealedChaosTokens.vue'
import EnemyHealthBar from '@/arkham/components/EnemyHealthBar.vue'
import { enemyHealthReading } from '@/arkham/enemyHealth'
import SceneEnemyFace from '@/arkham/components/SceneEnemyFace.vue'
import SceneEnemyStats from '@/arkham/components/SceneEnemyStats.vue'
import { enemyTarget, cardDropHandlers } from '@/arkham/debugCardDrop'
import Story from '@/arkham/components/Story.vue'
import { useActionHub } from '@/arkham/composables/useActionHub'
import { useFinePointer } from '@/arkham/composables/useLayout'
import CardSheet from '@/arkham/components/CardSheet.vue'
import ScarletKey from '@/arkham/components/ScarletKey.vue';
import * as Arkham from '@/arkham/types/Enemy'
import { Source } from '@/arkham/types/Source'
import { isManifestedSpiritEnemy } from '@/arkham/spiritVisuals';
import { type Card as ArkhamCard, toCardContents } from '@/arkham/types/Card';
import { isUnvaluedCalculation } from '@/arkham/types/Calculation'
import { useCardStore } from '@/stores/cards'

const props = withDefaults(defineProps<{
  game: Game
  enemy: Arkham.Enemy
  playerId: string
  atLocation?: boolean
  attached?: boolean
  sourceHighlighted?: boolean
}>(), { atLocation: false, attached: false, sourceHighlighted: false })

// Where a revealed enemy lands when the revelation overlay hands it over.
const cardFlightStyle = useCardFlight(() => props.enemy.cardId)

const emits = defineEmits<{
  choose: [value: number]
  'abilities-hover': [value: boolean]
}>()


const frame = ref(null)
const debugging = ref(false)
const dragging = ref(false)
const enemyStory = computed(() => {
  const { stories } = props.game
  return Object.values(stories).find((s) => s.otherSide?.contents === props.enemy.id)
})

const isTrueForm = computed(() => {
  const { cardCode } = props.enemy
  return cardCode === 'cxnyarlathotep'
})

/* An enemy's art is normally its card code, but a def can name a different one
 * -- the Roman Soldier has no number in the pack, so its art is
 * `:ages-unwound:xsoldier` after the core `xpolyp`/`xreanimated`. Read the def
 * when the store has it; the code is the right answer for every other enemy
 * and the right fallback before the store loads. */
const cardStore = useCardStore()
onMounted(() => {
  if (!cardStore.loaded) cardStore.fetchCards()
})
const enemyCardDef = computed(() => cardStore.cards.find((c) => c.cardCode === props.enemy.cardCode))
const artCode = computed(() => enemyCardDef.value?.art ?? props.enemy.cardCode)

/* A def naming art other than its own card code is giving an enemy with no
 * printed card a face of its own, the way the core special enemies have one
 * (`xpolyp`, `xreanimated`). That face belongs on the table, not just in the
 * hover magnifier. A swarm card and The Myriad Gentleman's copies name no art
 * of their own, so they are untouched by this. */
const hasOwnArt = computed(
  () => !!enemyCardDef.value && enemyCardDef.value.art !== props.enemy.cardCode.replace(/^c/, '')
)

const imageId = computed(() => cardArt(artCode.value, props.enemy.flipped ? 'b' : ''))

const image = computed(() => cardImage(artCode.value, props.enemy.flipped ? 'b' : ''))

// A story placed on an enemy is its other side (e.g. the Squamous Parasite's
// glyph back), so turn it over on the enemy's own <img> rather than swapping
// components outright. The Story component only takes over once the flip has
// landed, by which point it is already showing the same art.
const storyImage = computed(() => {
  const story = enemyStory.value
  if (!story) return null
  return cardImage(story.flipped ? story.flippedArt : story.art)
})
const faceImage = computed(() => storyImage.value ?? image.value)
const { displayedImage, flipping } = useCardFlip(faceImage)

const id = computed(() => props.enemy.id)

const boardHighlight = useBoardHighlight()
const { hub, openEnemyPicker, openEntityPicker, choicesForEnemy, choicesForEntity } = useActionHub(() => props.game, () => props.playerId)
// A finger has no hover overlay to read an enemy by: a tap that answers nothing opens its card
// view, as a place's tap does (Location.vue). An enemy off the map (pursuit) had no other way.
const finePointer = useFinePointer()
const sheetOpen = ref(false)
const choicesSource = useStickyChoicesSource(() => props.game, () => props.playerId)
// A threat row playing back on this enemy wears the threat ring instead of the hovered one.
const isPlayingThreat = computed(() => boardHighlight.isPlayingThreat(props.enemy.id) || boardHighlight.isPlayingThreat(props.enemy.cardId))
// A gunshot row playing back on this enemy: the damage it deals, drawn as PlaybackFx.
const shot = computed(() => boardHighlight.shotOf(props.enemy.id, props.enemy.cardId))
const isHovered = computed(() => !isPlayingThreat.value && !shot.value && (boardHighlight.isHighlighted(props.enemy.id) || boardHighlight.isHighlighted(props.enemy.cardId)))
// The source of the pending question; a hovered choice wears the hub look instead.
const isSourceHighlighted = computed(() => {
  if (props.sourceHighlighted) return true
  const source = choicesSource.value
  return source !== null && 'contents' in source && source.contents === props.enemy.id
})
const isHighlighted = computed(() => isHovered.value || isSourceHighlighted.value)
const isAttacking = computed(() => hub.value.attackingEnemyIds.includes(props.enemy.id))

// On a location an enemy shows as its small scene card (SceneEnemyFace, the engaged token's face
// too). Its frame <img> takes the card's classes, data attributes and handlers, so they stay where
// boardAnchor and the overlay look for them. Story sides, player backs, the flip and the True Form
// keep the card.
const showsScene = computed(() =>
  props.atLocation && !props.attached && !isTrueForm.value && !showsPlayerBack.value && !enemyStory.value && !flipping.value,
)
const { t } = useI18n()
const choicesTooltip = useGameChoicesTooltip(() => props.game, () => props.playerId)
const sourceTooltip = computed<string | false>(() => {
  const raw = isHighlighted.value ? choicesTooltip.value : null
  return raw ? handleEmbeddedI18n(raw, t as (key: string, params: { [key: string]: any }) => string) : false
})

const choices = useGameChoices(() => props.game, () => props.playerId)

function isCardActionForId(c: Message, enemyId: string): boolean {
  return c.tag === MessageType.TARGET_LABEL && c.target.contents === enemyId
}

function isCardAction(c: Message): boolean {
  return isCardActionForId(c, id.value)
}

const cardAction = computed(() => choices.value.findIndex(isCardAction))
const canInteract = computed(() => abilities.value.length > 0 || cardAction.value !== -1)
// An enemy in an investigator's hand (as Player.vue counts it): pressed and marked as an encounter card in hand (Treachery.vue).
const inHand = computed(() => props.enemy.placement.tag === 'HiddenInHand' || props.enemy.placement.tag === 'StillInHand')

const inVoid = computed(() => props.enemy.placement.tag === 'OutOfPlay' && props.enemy.placement.contents === 'VoidZone')
const global = computed(() => props.enemy.placement.tag === 'OtherPlacement' && props.enemy.placement.contents === 'Global')

const swarmEnemies = computed(() =>
  Object.values(props.game.enemies).filter((e) => e.placement.tag === 'AsSwarm' && e.placement.swarmHost === props.enemy.id)
)

const swarmCards = computed<ArkhamCard[]>(() =>
  swarmEnemies.value.flatMap((e) => e.placement.tag === 'AsSwarm' ? [e.placement.swarmCard] : [])
)

const swarmCardsShown = ref(false)
const swarmTooltip = computed(() => `Swarm cards (${swarmCards.value.length}) — click to view`)
const swarmBackImage = imgsrc('backs/back_player.jpg')
const swarmEnemyDamage = (enemy: typeof props.enemy) => (enemy.tokens[TokenType.Damage] || 0) + enemy.assignedDamage

const isSwarm = computed(() => props.enemy.placement.tag === 'AsSwarm')
/* An enemy standing on a card out of someone's deck: its entity sits on that
 * card's id while being a different card, so game.cards answers with the deck
 * card. A swarm card and The Myriad Gentleman's copies both work this way, and
 * both show a player back on the table. A weakness enemy IS its player card --
 * the codes match -- so its own art still shows. */
const standsOnDeckCard = computed(() => {
  const physical = props.game.cards[props.enemy.cardId]
  if (!physical) return false
  return physical.tag === 'PlayerCard' && toCardContents(physical).cardCode !== props.enemy.cardCode
})
/* `isSwarm` stands alone and is checked first, so a swarm card keeps its player
 * back whatever its def says. A deck-card enemy yields the back only when it has
 * no face of its own -- see `hasOwnArt`. */
const showsPlayerBack = computed(
  () => isSwarm.value || (standsOnDeckCard.value && !hasOwnArt.value)
)

const referenceCards = computed(() => props.enemy.referenceCards)
const hasSpiritAura = computed(() => isManifestedSpiritEnemy(props.enemy, props.game))

function isAbilityForId(v: Message, enemyId: string): v is AbilityLabel {
  if (v.tag === MessageType.FIGHT_LABEL && v.enemyId === enemyId) {
    return true
  }

  if (v.tag === MessageType.FIGHT_LABEL_WITH_SKILL && v.enemyId === enemyId) {
    return true
  }

  if (v.tag === MessageType.EVADE_LABEL && v.enemyId === enemyId) {
    return true
  }

  if (v.tag === MessageType.EVADE_LABEL_WITH_SKILL && v.enemyId === enemyId) {
    return true
  }

  if (v.tag === MessageType.ENGAGE_LABEL && v.enemyId === enemyId) {
    return true
  }

  if (v.tag !== MessageType.ABILITY_LABEL) {
    return false
  }

  const { source } = v.ability

  if (source.sourceTag === 'ProxySource') {
    if ("contents" in source.source) {
      return source.source.contents === enemyId
    }
  } else if (source.tag === 'EnemySource') {
    return source.contents === enemyId
  }

  return false
}

function isAbility(v: Message): v is AbilityLabel {
  return isAbilityForId(v, id.value)
}

function isChoiceForEnemyId(v: Message, enemyId: string): boolean {
  return isAbilityForId(v, enemyId) || isCardActionForId(v, enemyId)
}

const swarmHasAvailableActions = computed(() =>
  swarmEnemies.value.some((enemy) => choices.value.some((choice) => isChoiceForEnemyId(choice, enemy.id)))
)

const swarmIsOnlyChoiceSource = computed(() =>
  swarmHasAvailableActions.value
    && choices.value.length > 0
    && choices.value.every((choice) => swarmEnemies.value.some((enemy) => isChoiceForEnemyId(choice, enemy.id)))
)

watch(swarmIsOnlyChoiceSource, (isOnlySource) => {
  if (isOnlySource) swarmCardsShown.value = true
}, { immediate: true })

const abilities = computed<AbilityMessage[]>(() => {
  return choices.value
    .reduce<AbilityMessage[]>((acc, v, i) =>
      isAbility(v) ? [...acc, { contents: v, displayAsAction: false, index: i}] : acc
    , [])
})

const hasObjective = computed(() =>
  abilities.value.some(
    ({ contents }) => 'ability' in contents && contents.ability.type.tag === 'Objective',
  ),
)

const isExhausted = computed(() => props.enemy.exhausted)

const keys = computed(() => props.enemy.keys)

const debug = useDebug()
// Debug: a chaos token dragged from the bag seals here; a token from the debug
// token panel is placed here.
const cardDrop = cardDropHandlers(props.game.id, () => enemyTarget(props.enemy.id))

// Health left, damage on it and damage about to land, as every enemy surface reads them.
const healthReading = computed(() => enemyHealthReading(props.enemy))
const enemyTokens = computed(() => {
  const { Damage, ...rest } = props.enemy.tokens
  return rest
})
const omnipotent = computed(() => {
  const {modifiers} = props.enemy

  return modifiers.some(modifier =>
    modifier.type.tag === "OtherModifier" && modifier.type.contents === "Omnipotent"
  )
})

const important = computed(() => {
  const {modifiers} = props.enemy
  return modifiers.some((m) => m.type.tag === "UIModifier" && typeof m.type.contents === 'object' && m.type.contents.tag === "ImportantToScenario") ?? false
})

const oversized = computed(() => {
  const {modifiers} = props.enemy
  return modifiers.some((m) => m.type.tag === "UIModifier" && m.type.contents === "Oversized")
})

const uiRotation = computed(() => {
  const modifier = props.enemy.modifiers.find((m) => {
    const t = m.type
    return t.tag === 'UIModifier' && typeof t.contents === 'object' && t.contents.tag === 'Rotated'
  })

  if (!modifier || modifier.type.tag !== 'UIModifier' || typeof modifier.type.contents !== 'object') return 0
  if (modifier.type.contents.tag !== 'Rotated') return 0
  return modifier.type.contents.contents
})

function sourceIsSelf(source: Source): boolean {
  if (source.sourceTag === 'ProxySource') return sourceIsSelf(source.source)
  if (source.tag === 'AbilitySource') {
    const [inner] = (source.contents as unknown) as [Source, number]
    return sourceIsSelf(inner)
  }
  if (source.tag === 'EnemySource') return source.contents === id.value
  return false
}

const cannotBeDamagedModifier = computed(() => {
  const modifiers = props.enemy.modifiers ?? []
  return modifiers.find(
    (m) =>
      (m.type.tag === "CannotBeDamaged"
        || (m.type.tag === "OtherModifier" && m.type.contents === "CannotBeDamaged"))
      && !sourceIsSelf(m.source)
  ) ?? null
})

const isCannotBeDamaged = computed(() => cannotBeDamagedModifier.value !== null)

/* An enemy with no health at all (Cthulhu (Ancient Evil) prints a dash) has no bar worth
 * showing. Still show the damage if some has somehow landed, so nothing is ever silently
 * hidden. One that cannot be damaged keeps its bar, greyed (locked). */
const showDamage = computed(() =>
  healthReading.value.dealt + healthReading.value.pending > 0 || !isUnvaluedCalculation(props.enemy.health)
)

const cannotBeDamagedCardCode = computed<string | null>(() => {
  const m = cannotBeDamagedModifier.value
  if (!m) return null
  if (m.card) return cardArt(toCardContents(m.card).cardCode)
  return sourceCardCode(m.source, props.game)
})

const health = computed(() => {
  return props.enemy.health?.tag == "Fixed" ? props.enemy.health.contents : null
})

/* Every modifier on this enemy that is worth showing, and the same list in the
 * compact form the global magnifier reads off `data-modifiers`. */
const modifierWire = computed(() =>
  toWireModifiers(presentableModifiers(props.enemy.modifiers), props.game)
)

/* Printed vs. actual fight/health/evade, both resolved server-side. A stat the
 * card prints as a dash or an X is not a number, and `isUnvaluedCalculation`
 * is how the client already tells those apart. */
const statRows = computed(() =>
  enemyStatReadings(props.enemy, {
    fight: isUnvaluedCalculation(props.enemy.fight),
    health: isUnvaluedCalculation(props.enemy.health),
    evade: isUnvaluedCalculation(props.enemy.evade),
  })
)
const wireStats = computed(() => (statRows.value.length ? JSON.stringify(statRows.value) : undefined))
const modifierDisplayRows = computed(() => wireModifierRows(modifierWire.value))
const wireModifiers = computed(() =>
  modifierWire.value.length ? JSON.stringify(modifierWire.value) : undefined
)

const evade = computed(() => {
  return props.enemy.evade?.tag == "Fixed" ? props.enemy.evade.contents : null
})

const fight = computed(() => {
  return props.enemy.fight?.tag == "Fixed" ? props.enemy.fight.contents : null
})

const gainedVictory = computed(() => {
  const {modifiers} = props.enemy

  return modifiers.reduce((acc, modifier) =>
    acc + (modifier.type.tag === "GainVictory" ? modifier.type.contents : 0)
  , 0)
})

function mapMaybe<T, U>(arr: T[], fn: (item: T) => U | null | undefined): U[] {
  return arr.reduce((acc: U[], item: T) => {
    const result = fn(item);
    if (result !== null && result !== undefined) {
      acc.push(result);
    }
    return acc;
  }, []);
}

const addedKeywords = computed(() => {
  const {modifiers} = props.enemy
  return mapMaybe(modifiers, modifier => modifier.type.tag === "AddKeyword" ? modifier.type.contents : null).join(". ")
})

const choose = (index: number) => emits('choose', index)

const showAbilities = ref<boolean>(false)

async function clicked() {
  // Fight focus (A): picking the enemy opens its attack list instead of acting at once.
  const enemyFocus = boardHighlight.activeCategory.value === 'fight' || boardHighlight.activeCategory.value === 'evade'
  if (enemyFocus && boardHighlight.isFocusedTarget(props.enemy.id)) {
    openEnemyPicker(props.enemy.id)
    return
  }
  if (inHand.value) {
    // As a hand card is pressed (HandCard.vue, Treachery.vue): the card view for a finger, the
    // action list beside it for a mouse when it has an ability. A question asking for it: one press.
    const board = isBoardSurface(hub.value.surface)
    if (!finePointer.value && (board || cardAction.value === -1)) sheetOpen.value = true
    else if (finePointer.value && abilities.value.length > 0 && (board || cardAction.value === -1)) openEntityPicker(props.enemy.id)
    else if (cardAction.value !== -1) emits('choose', cardAction.value)
    return
  }
  if(cardAction.value !== -1) {
    emits('choose', cardAction.value)
    showAbilities.value = false
  } else if (abilities.value.length > 0 && isBoardSurface(hub.value.surface) && choicesForEnemy(props.enemy.id).length > 0) {
    // The board's action list, as for a location and an engaged enemy: each row says
    // what it does, and the enemy's attacks are listed with it.
    showAbilities.value = false
    openEnemyPicker(props.enemy.id)
  } else if (abilities.value.length > 0) {
    showAbilities.value = !showAbilities.value
  } else {
    showAbilities.value = false
    if (!finePointer.value) sheetOpen.value = true
  }
}

async function chooseAbility(ability: number) {
  showAbilities.value = false
  emits('choose', ability)
}

function startDrag(event: DragEvent, enemy: Arkham.Enemy) {
  dragging.value = true
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', JSON.stringify({ "tag": "EnemyTarget", "contents": enemy.id }))
  }
}


const dragover = (e: DragEvent) => {
  e.preventDefault()
  if (e.dataTransfer) {
    e.dataTransfer.dropEffect = 'move'
  }
}

function onDrop(event: DragEvent) {
  event.preventDefault()
  if (event.dataTransfer) {
    const data = event.dataTransfer.getData('text/plain')
    if (data) {
      const json = JSON.parse(data)
      if (json.tag === "KeyTarget") {
        debug.send(props.game.id, {tag: 'PlaceKey', contents: [{tag: 'EnemyTarget', contents: id.value}, json.contents]})
      }
    }
  }
}

</script>

<template>
  <div class="enemy--outer" :class="{showAbilities, oversized, 'focus-target': boardHighlight.isFocusedTarget(enemy.id)}" :data-enemy-id="enemy.id" v-bind="cardDrop">
    <div class="enemy">
      <Story v-if="enemyStory && !flipping" :story="enemyStory" :game="game" :playerId="playerId" @choose="choose"/>
      <template v-else>
        <!-- The flight lands on the card frame, not the root: Location.vue and
             Player.vue already put `enemy-<id>` on the root for board movement,
             and one element can only carry one view-transition-name. -->
        <div
          class="card-frame"
          ref="frame"
          :[CARD_FLIGHT_ATTR]="enemy.cardId"
          :style="cardFlightStyle"
          @drop="onDrop"
          @dragover.prevent="dragover"
          @dragenter.prevent
        >
          <div
            class="card-wrapper"
            :class="{ exhausted: isExhausted && !showsScene, 'enemy--objective': hasObjective, 'objective-ring': hasObjective }"
            :style="{ '--ui-rotation': `${uiRotation}deg` }"
          >
            <MissingCardBadge :card-code="enemy.cardCode" />
            <font-awesome-icon v-if="hasSpiritAura" :icon="['fas', 'ghost']" class="spirit-icon" />
            <span class="important" v-if="important">
              <font-awesome-icon :icon="['fa', 'circle-exclamation']" />
            </span>
            <span v-if="isCannotBeDamaged" class="cannot-be-damaged-badge" :data-image-id="cannotBeDamagedCardCode">
              <font-awesome-icon icon="shield-heart" />
            </span>
            <ModifierPip :rows="modifierDisplayRows" :stats="statRows" />

            <img v-if="isTrueForm" :src="displayedImage"
              class="card enemy"
              v-tooltip="sourceTooltip"
              :class="{ dragging, 'enemy--can-interact': canInteract && !hasObjective, 'enemy--in-hand': inHand, 'enemy--can-interact-cursor': canInteract, attached, 'enemy--highlighted': isHovered, 'source-highlight': isSourceHighlighted, 'enemy--attacking': isAttacking, 'enemy--playing-threat': isPlayingThreat, 'playback-anchor': boardHighlight.isPlayingPrimary(enemy.id, enemy.cardId), 'card--flipping': flipping }"
              :data-id="id"
              :data-card-code="enemy.cardCode"
              :data-game-id="game.id"
              :data-player-id="playerId"
              :data-is-spirit="hasSpiritAura || undefined"
              :data-fight="fight"
              :data-evade="evade"
              :data-health="health"
              :data-damage="enemy.healthDamage"
              :data-horror="enemy.sanityDamage"
              :data-victory="gainedVictory"
              :data-keywords="addedKeywords"
              :data-swarm="isSwarm"
              :data-modifiers="wireModifiers"
              :data-stats="wireStats"
              @click="clicked"
            />
            <!-- The scene card, the same face as an engaged enemy's (SceneEnemyFace): these classes,
                 data attributes and handlers land on its frame <img>, where they always were. -->
            <SceneEnemyFace
              v-else-if="showsScene"
              :image="image"
              :enemy="enemy"
              :shot="shot"
              :locked="isCannotBeDamaged"
              :exhausted="isExhausted"
              :playingThreat="isPlayingThreat"
              :hovered="isHovered"
              :attacking="isAttacking"
              :source="isSourceHighlighted"
              :usable="canInteract && !hasObjective"
              v-tooltip="sourceTooltip"
              :draggable="debug.active"
              @dragstart="startDrag($event, enemy)"
              class="card enemy card--scene"
              :class="{ 'enemy--can-interact': canInteract && !hasObjective, 'enemy--in-hand': inHand, 'enemy--can-interact-cursor': canInteract, attached, 'enemy--highlighted': isHovered, 'source-highlight': isSourceHighlighted, 'enemy--attacking': isAttacking, 'enemy--playing-threat': isPlayingThreat, 'playback-anchor': boardHighlight.isPlayingPrimary(enemy.id, enemy.cardId) }"
              :data-id="id"
              :data-card-code="enemy.cardCode"
              :data-game-id="game.id"
              :data-player-id="playerId"
              :data-is-spirit="hasSpiritAura || undefined"
              :data-image-id="imageId"
              :data-swarm="isSwarm || undefined"
              :data-modifiers="wireModifiers"
              :data-stats="wireStats"
              @click="clicked"
            >
              <template #tokens><TokenPool :tokens="enemyTokens" :target="enemyTarget(enemy.id)" /></template>
            </SceneEnemyFace>
            <img v-else
              :draggable="debug.active"
              @dragstart="startDrag($event, enemy)"
              :src="showsPlayerBack ? imgsrc('backs/back_player.jpg') : displayedImage"
              class="card enemy"
              v-tooltip="sourceTooltip"
              :class="{ 'enemy--can-interact': canInteract && !hasObjective, 'enemy--in-hand': inHand, 'enemy--can-interact-cursor': canInteract, attached, 'enemy--highlighted': isHovered, 'source-highlight': isSourceHighlighted, 'enemy--attacking': isAttacking, 'enemy--playing-threat': isPlayingThreat, 'playback-anchor': boardHighlight.isPlayingPrimary(enemy.id, enemy.cardId), 'card--flipping': flipping }"
              :data-id="id"
              :data-card-code="enemy.cardCode"
              :data-game-id="game.id"
              :data-player-id="playerId"
              :data-is-spirit="hasSpiritAura || undefined"
              :data-image-id="imageId"
              :data-swarm="isSwarm || undefined"
              :data-modifiers="wireModifiers"
              :data-stats="wireStats"
              @click="clicked"
            />
            <PlaybackFx v-if="shot" kind="gunshot" :amount="shot" />
            <!-- A card that is not a scene card (True Form, a swarm card's back, off the map…) wears the
                 scene card's diamonds over its printed fight/health/evade, health ring and all, so every
                 enemy shows its health the same way. Only an enemy with no health value keeps the bar's
                 bare damage count. -->
            <span v-if="!showsScene && !omnipotent && !attached && showDamage" class="enemy-card-gems">
              <SceneEnemyStats
                :fight="enemy.modifiedFight"
                :health="enemy.modifiedHealth"
                :evade="enemy.modifiedEvade"
                :printedFight="enemy.printedFight"
                :printedEvade="enemy.printedEvade"
                :reading="healthReading"
                :shot="shot"
                :locked="isCannotBeDamaged"
              />
            </span>
            <EnemyHealthBar
              v-if="!showsScene && !omnipotent && !attached && healthReading.max === null && showDamage"
              :reading="healthReading"
              :shot="shot"
              :locked="isCannotBeDamaged"
            />
          </div>

          <div class="pool">
            <div class="keys" v-if="keys.length > 0">
              <KeyToken v-for="k in keys" :key="keyToId(k)" :keyToken="k" :game="game" :playerId="playerId" @choose="choose" />
            </div>
            <!-- a scene card carries its tokens on its own rail -->
            <TokenPool v-if="!showsScene" :tokens="enemyTokens" :target="enemyTarget(enemy.id)" />
            <PoolItem v-if="enemy.cardsUnderneath.length > 0" type="card" :amount="enemy.cardsUnderneath.length" />
            <SealedChaosTokens
              :tokens="enemy.sealedChaosTokens"
              :game="game"
              :playerId="playerId"
              @choose="choose"
            />
          </div>

          <AbilitiesMenu
            :frame="frame"
            v-model="showAbilities"
            :abilities="abilities"
            :position="atLocation ? 'right' : (inVoid || global) ? 'left' : 'top'"
            :game="game"
            :host-has-swarm="swarmEnemies.length > 0"
            @choose="chooseAbility"
            @hover="(value) => emits('abilities-hover', value)"
            />
        </div>

      </template>
      <!-- Keys come first: they are pulled up over whatever precedes them (see
           the negative margin below), so they must overlap the enemy card
           itself rather than hiding an attached treachery/asset/event. -->
      <ScarletKey
        v-for="(skId, idx) in enemy.scarletKeys"
        :scarletKey="game.scarletKeys[skId]"
        :game="game"
        :playerId="playerId"
        :key="skId"
        @choose="choose"
        :attached="true"
        :style="{ 'z-index': enemy.scarletKeys.length - idx }"
      />
      <img v-for="card in referenceCards" :src="cardImage(card)" :key="card" class="attached card" />
      <Treachery
        v-for="treacheryId in enemy.treacheries"
        :key="treacheryId"
        :treachery="game.treacheries[treacheryId]"
        :game="game"
        :playerId="playerId"
        :attached="true"
        :class="{ 'small-treachery': atLocation }"
        @choose="$emit('choose', $event)"
      />
      <Asset
        v-for="assetId in enemy.assets"
        :key="assetId"
        :asset="game.assets[assetId]"
        :game="game"
        :playerId="playerId"
        :attached="true"
        @choose="$emit('choose', $event)"
      />
      <Event
        v-for="eventId in enemy.events"
        :key="eventId"
        :event="game.events[eventId]"
        :game="game"
        :playerId="playerId"
        :attached="true"
        @choose="$emit('choose', $event)"
      />
      <Skill
        v-for="skillId in enemy.skills"
        :key="skillId"
        :skill="game.skills[skillId]"
        :game="game"
        :playerId="playerId"
        :attached="true"
        @choose="$emit('choose', $event)"
      />
      <Story
        v-for="storyId in enemy.stories"
        :key="storyId"
        :story="game.stories[storyId]"
        :game="game"
        :playerId="playerId"
        :atLocation="true"
        @choose="choose"
      />

      <template v-if="debug.active">
        <button class="debug-open" @click="debugging = true">{{ $t('enemy.debug') }}</button>
      </template>
    </div>

    <div
      v-if="swarmEnemies.length > 0"
      class="swarm-card-stack"
      :style="{ '--swarm-count-for-width': swarmEnemies.length }"
      aria-hidden="true"
    >
      <span
        v-for="(swarmEnemy, index) in swarmEnemies"
        :key="swarmEnemy.id"
        class="swarm-card-stack__card"
        :style="{ '--swarm-index': index }"
      >
        <img class="swarm-card-stack__back" :src="swarmBackImage" />
        <BugAntIcon class="swarm-card-stack__icon" aria-hidden="true" />
        <span v-if="swarmEnemyDamage(swarmEnemy) > 0" class="swarm-card-stack__damage">{{ swarmEnemyDamage(swarmEnemy) }}</span>
      </span>
    </div>

    <div v-if="swarmCards.length > 0" class="swarm-button-wrap">
      <Dropdown
        v-model:shown="swarmCardsShown"
        :triggers="['click']"
        :auto-hide="true"
        :distance="8"
        placement="bottom"
        theme="cards-under-popover"
      >
        <button
          type="button"
          class="swarm-indicator"
          :class="{ 'swarm-indicator--highlighted': swarmHasAvailableActions }"
          :aria-label="swarmTooltip"
          v-tooltip="swarmTooltip"
        >
          <BugAntIcon class="swarm-indicator__icon" aria-hidden="true" />
          <span class="swarm-indicator__count">{{ swarmCards.length }}</span>
        </button>

        <template #popper>
        <div class="swarm-popover">
          <div class="swarm-popover__header">{{ $t('gameUi.swarmCards', { count: swarmCards.length }) }}</div>
          <div class="swarm-popover__cards">
            <Enemy
              v-for="swarmEnemy in swarmEnemies"
              :key="swarmEnemy.id"
              :enemy="swarmEnemy"
              :game="game"
              :playerId="playerId"
              :atLocation="false"
              class="swarm-popover__enemy"
              @choose="$emit('choose', $event)"
            />
          </div>
        </div>
        </template>
      </Dropdown>
    </div>
    <DebugEnemy v-if="debugging" :game="game" :enemy="enemy" :playerId="playerId" @close="debugging = false" />
    <CardSheet
      v-if="sheetOpen"
      :game="game"
      :code="cardArt(artCode)"
      :flipped="enemy.flipped"
      :choices="choicesForEntity(enemy.id)"
      @choose="(idx) => { sheetOpen = false; choose(idx) }"
      @close="sheetOpen = false"
    />
  </div>
</template>

<style scoped>
.small-treachery :deep(.card) {
  height: calc(var(--card-width) * 0.35);
}

:deep(.event) img {
  object-fit: cover;
  object-position: bottom;
  height: calc(var(--card-width) * 0.6);
  margin-top: 2px;
}

:deep(.scarletKey) {
  margin-top: calc(var(--card-width) * -0.4);
}

.enemy--can-interact {
  border: var(--ring) solid var(--select);
  box-shadow: var(--select-glow);
  border-radius: 5px;
  cursor: pointer;
}

.enemy--can-interact-cursor {
  cursor: pointer;
}

/* In a hand: the scenario's card among the investigator's own, so marked in the threat colour. */
.enemy--in-hand.enemy--can-interact {
  border-color: var(--threat);
  box-shadow: var(--threat-glow);
}

img.card.source-highlight {
  box-shadow: 0 0 0 2px var(--important), 0 0 6px 1px var(--important), var(--card-shadow);
}

img.card.enemy--attacking {
  box-shadow: var(--threat-glow), var(--card-shadow);
}

img.card.enemy--playing-threat {
  box-shadow: var(--threat-glow-strong), var(--card-shadow);
}

img.card.enemy--highlighted,
.enemy--outer.focus-target img.card:hover {
  border-color: var(--hovered);
  box-shadow: var(--hovered-glow), var(--card-shadow);
}

.enemy {
  display: flex;
  flex-direction: column;
  position: relative;
  z-index: var(--z-index-5);
  isolation: isolate;
}

.card {
  width: var(--card-width);
  max-width: var(--card-width);
  border-radius: 5px;
}

/* The scene card (SceneEnemyFace) draws itself, rings and exhaustion included; a focus target
   under the pointer wears the hovered ring there as the card does here. */
.enemy--outer.focus-target :deep(.scene-face__frame:hover) {
  box-shadow: 0 0 0 var(--ring) var(--hovered), var(--hovered-glow);
}

.pool {
  position: absolute;
  top: 10%;
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  align-self: flex-start;
  align-items: flex-end;
  z-index: var(--z-index-15);
  :deep(img) {
    width: var(--card-token-width);
    height: auto;
  }

  :deep(.token-container) {
    width: var(--card-token-width);
  }

  &:not(:has(.key--can-interact)) {
    pointer-events: none;
  }
}

/* A fanned-open sealed-token group reaches well past the card, so lift the
   enemy above its neighbours while it is expanded. */
.enemy--outer:has(.sealed-chaos-tokens--expanded),
.enemy--outer:has(.sealed-chaos-tokens--expanded) > .enemy,
.card-frame:has(.sealed-chaos-tokens--expanded) {
  z-index: var(--z-index-30000);
}

/* The scene card's diamonds over the card's printed fight/health/evade row. The health
   diamond's centre (53.07% across, 26.14% of the width down in SceneEnemyStats' box) goes on the
   printed one's: the card's centre line, about 17.5% of its width from the top (measured 16-19% on
   enemy cards). Percent margins and offsets here count the card's width. */
.enemy-card-gems {
  position: absolute;
  left: -3.07%;
  top: 0;
  margin-top: -8.64%;
  width: 100%;
  aspect-ratio: 765 / 821;
  pointer-events: none;
  z-index: 6;
}

/* With the diamonds on top, the card's doom, clues and the like hang on its left edge
   below them, at the scene card's token size, as on the scene card (SceneEnemyFace). */
.card-frame:has(.enemy-card-gems) > .pool {
  top: 24%;
  left: calc(var(--scene-enemy-token) * -0.55);
  flex-direction: column;
  flex-wrap: nowrap;
  align-items: flex-start;
  gap: 2px;
}

/* --width too: a clue's picture sizes itself by it (PoolItem), not by the item's width */
.card-frame:has(.enemy-card-gems) > .pool :deep(.poolItem) {
  --width: var(--scene-enemy-token);
  width: var(--scene-enemy-token) !important;
  font-size: calc(var(--scene-enemy-token) * 0.62);
}

/* TokenPool lays exactly two tokens in a row: on the rail they stack like the rest */
.card-frame:has(.enemy-card-gems) > .pool :deep(.token-pool--row) {
  flex-direction: column;
  gap: 2px;
}

.card-frame:has(.enemy-card-gems) > .pool :deep(.token-pool--clumped) {
  --token-size: var(--scene-enemy-token) !important;
}

.card-wrapper {
  --ui-rotation: 0deg;
  --exhaust-rotation: 0deg;
  position: relative;
  isolation: isolate;
  width: fit-content;
  border-radius: 5px;
  transition: transform 0.2s linear;
  transform: rotate(calc(var(--ui-rotation) + var(--exhaust-rotation)));
  transform-origin: center;
}

.card-wrapper.exhausted {
  --exhaust-rotation: 90deg;
  transform: rotate(calc(var(--ui-rotation) + var(--exhaust-rotation))) translateX(-10px);
}

.spirit-icon {
  position: absolute;
  bottom: 8%;
  right: 6%;
  z-index: var(--z-index-3);
  font-size: 0.9em;
  color: rgba(180, 230, 255, 0.95);
  filter:
    drop-shadow(0 0 1px rgba(0, 0, 0, 0.9))
    drop-shadow(0 1px 2px rgba(0, 0, 0, 0.8))
    drop-shadow(0 0 5px rgba(130, 200, 255, 0.7));
  pointer-events: none;
}

:deep(.token) {
  width: 30px;
}

.card-frame {
  z-index: var(--z-index-10);
  isolation: isolate;
  position: relative;
  display: flex;
  /* Attachment debug controls can widen the stack beyond the card art. */
  align-self: flex-start;
  align-items: center;
  justify-content: center;
}

.abilities {
  position: absolute;
  padding: 10px;
  background: rgba(0, 0, 0, 0.8);
  border-radius: 10px;
  display: grid;
  gap: 5px;
  bottom:100%;
  left: 0;
  z-index: var(--z-index-20000000000);

  &.right {
    bottom:50%;
    left: 100%;
    transform: translateY(50%) translateZ(0);
    z-index: var(--z-index-20000000000);
    /*z-index: var(--z-index-0);*/
  }

  &.left {
    bottom:0%;
    right: 100%;
    left: unset;
    transform: unset;
  }
}

.enemy--outer {
  isolation: isolate;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-start;
  gap: 3px;
  position: relative;
}

.enemy--outer > .enemy {
  position: relative;
  z-index: var(--z-index-20);
}

.swarm-card-stack {
  --swarm-card-width: calc(var(--card-width) * 0.8);
  --swarm-tuck: 0.78;
  --swarm-peek: 0.025;
  position: absolute;
  top: 0;
  left: 50%;
  transform: translateX(-50%);
  z-index: var(--z-index-10);
  width: var(--swarm-card-width);
  height: calc(var(--swarm-card-width) / var(--card-aspect));
  pointer-events: none;
}

.swarm-card-stack__card {
  position: absolute;
  top: 0;
  left: 0;
  width: var(--swarm-card-width);
  height: calc(var(--swarm-card-width) / var(--card-aspect));
  border-radius: 6px;
  box-shadow: 1px 0 0 rgba(255, 255, 255, 0.22), 2px 1px 4px rgba(0, 0, 0, 0.45);
  transform: translateX(calc(var(--swarm-card-width) * var(--swarm-peek) * var(--swarm-index)));
  z-index: calc(var(--swarm-count-for-width, 1) - var(--swarm-index));
}

.swarm-card-stack__back {
  width: 100%;
  height: 100%;
  display: block;
  object-fit: fill;
  border-radius: 6px;
}

.swarm-card-stack__icon {
  position: absolute;
  inset: 0;
  width: 58%;
  height: 58%;
  margin: auto;
  color: rgba(255, 255, 255, 0.88);
  filter: drop-shadow(0 1px 1px #000) drop-shadow(0 0 3px #000);
  pointer-events: none;
}

.swarm-card-stack__damage,
.swarm-popover__damage {
  position: absolute;
  right: -5px;
  bottom: -5px;
  min-width: 1.35em;
  height: 1.35em;
  display: inline-grid;
  place-items: center;
  border-radius: 999px;
  border: 2px solid rgba(255, 255, 255, 0.92);
  background: var(--health);
  color: #fff;
  font-size: 0.78rem;
  font-weight: 900;
  line-height: 1;
  text-shadow: 0 1px 1px #000;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.65);
}

.swarm-button-wrap {
  margin-top: 3px;
  position: relative;
  z-index: var(--z-index-20);
}

.swarm-indicator {
  display: flex !important;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-width: var(--card-width);
  height: 22px;
  padding: 0 7px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(0, 0, 0, 0.46);
  color: #fff;
  line-height: 1;
  cursor: pointer;
  backdrop-filter: blur(4px);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.35);
  transition: background 0.15s ease, border-color 0.15s ease, transform 0.15s ease;
}

.swarm-indicator:hover {
  background: rgba(0, 0, 0, 0.68);
  border-color: rgba(255, 255, 255, 0.32);
  transform: translateY(-1px);
}

.swarm-indicator--highlighted {
  border-color: color-mix(in srgb, var(--select) 65%, black);
  background: color-mix(in srgb, var(--select) 55%, black);
  box-shadow: 0 0 8px color-mix(in srgb, var(--select) 45%, transparent), 0 2px 8px rgba(0, 0, 0, 0.35);
}

.swarm-indicator--highlighted:hover {
  border-color: color-mix(in srgb, var(--select) 75%, black);
  background: color-mix(in srgb, var(--select) 65%, black);
}

.swarm-indicator__icon {
  width: 15px;
  height: 15px;
  color: rgba(255, 255, 255, 0.9);
  filter: drop-shadow(0 1px 1px rgba(0, 0, 0, 0.65));
}

.swarm-indicator__count {
  min-width: 1.35em;
  height: 1.35em;
  display: inline-grid;
  place-items: center;
  border-radius: 999px;
  font-size: 0.72rem;
  font-weight: 800;
  line-height: 1;
  background: rgba(255, 255, 255, 0.14);
  border: 1px solid rgba(255, 255, 255, 0.22);
  font-variant-numeric: tabular-nums;
}

.swarm-popover {
  min-width: 0;
  max-width: max(50vw, 300px);
  padding: 10px;
}

.swarm-popover__header {
  margin: 0 0 8px;
  color: rgba(255, 255, 255, 0.82);
  font-size: 0.85rem;
  font-weight: 700;
  letter-spacing: 0.02em;
  text-transform: uppercase;
}

.swarm-popover__cards {
  display: flex;
  flex-direction: row;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 6px;
  max-height: 50vh;
  overflow: auto;
}

.swarm-popover__card-wrap {
  position: relative;
  flex: 0 0 auto;
}

.swarm-popover__card {
  width: calc(var(--card-width, 100px) * 1.1);
  border-radius: 6px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.6);
}

.attached.card {
  object-fit: cover;
  object-position: left bottom;
  height: calc(var(--card-width)*0.6);
}

.important {
  position: absolute;
  bottom: 10%;
  border-radius: 1000px;
  font-size: 2.6em;
  color: var(--important);
  filter: drop-shadow(0px 0px 1px #000) drop-shadow(0px 0px 2px #000);
  pointer-events: none;
  left: 50%;
  transform: translateX(-50%);
  z-index: var(--z-index-1);
  max-width: 40%;
  max-height: min-content;
  aspect-ratio: 1 / 1;
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: var(--z-index-6);
}

.cannot-be-damaged-badge {
  position: absolute;
  right: 8px;
  bottom: 8px;
  width: 28px;
  height: 28px;
  color: #e05252;
  font-size: 22px;
  line-height: 1;
  filter:
    drop-shadow(0 0 1px #000)
    drop-shadow(0 0 2px #000)
    drop-shadow(0 1px 3px rgba(0, 0, 0, 0.9));
  cursor: default;
  z-index: var(--z-index-7);
  display: flex;
  align-items: center;
  justify-content: center;

  :deep(svg) {
    display: block;
    width: 1em;
    height: 1em;
  }
}

.oversized img {
  transition: width 0.8s ease;
  width: calc(var(--card-width) * 3);
  max-width: calc(var(--card-width) * 3);
}
</style>

<style>
.v-popper__popper.v-popper--theme-cards-under-popover {
  z-index: calc(var(--z-card-hover-overlay) - 1);
}

.v-popper--theme-cards-under-popover .v-popper__inner {
  background: rgba(15, 15, 20, 0.92);
  backdrop-filter: blur(8px);
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 10px;
  color: #fff;
  box-shadow: 0 8px 30px rgba(0, 0, 0, 0.5);
}

.v-popper--theme-cards-under-popover .v-popper__arrow-outer {
  border-color: rgba(255, 255, 255, 0.12);
}

.v-popper--theme-cards-under-popover .v-popper__arrow-inner {
  border-color: rgba(15, 15, 20, 0.92);
}
</style>
