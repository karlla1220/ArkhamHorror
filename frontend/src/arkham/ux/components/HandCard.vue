<script lang="ts" setup>
import { computed, inject, onMounted, Ref, ref } from 'vue'
import { CardContents, type Card } from '@/arkham/types/Card'
import type { Game } from '@/arkham/types/Game'
import type { AbilityLabel, AbilityMessage, Message } from '@/arkham/types/Message'
import { MessageType } from '@/arkham/types/Message'
import { imgsrc } from '@/arkham/helpers'
import { cardImage, thumbOf } from '@/arkham/cardImages'
import { cardProhibition, isProhibited } from '@/arkham/cardProhibitions'
import ProhibitedBadge from '@/arkham/components/ProhibitedBadge.vue'
import { BellSlashIcon } from '@heroicons/vue/20/solid'
import { isMuted } from '@/arkham/muteCard'
import * as ArkhamGame from '@/arkham/types/Game'
import { shareUnchanged } from '@/arkham/shareUnchanged'
import { useFinePointer } from '@/arkham/composables/useLayout'
import { useDebug } from '@/arkham/debug'
import { useCardStore } from '@/stores/cards'
import { CARD_FLIGHT_ATTR, useCardFlight } from '@/arkham/cardFlight'
import { useBoardHighlight } from '@/arkham/composables/useBoardHighlight'
import { useActionHub } from '@/arkham/composables/useActionHub'
import { isBoardSurface } from '@/arkham/interpreter/interpretGameChoices'

export interface Props {
  game: Game
  card: Card
  playerId: string
  ownerId: string
  mobileHandOpen?: boolean
  /** In the skill test: marked, in its place in the hand until the engine takes it out. */
  committed?: boolean
}

const props = defineProps<Props>()
const debug = useDebug()
const cardStore = useCardStore()
const highlight = useBoardHighlight()

onMounted(() => {
  if (!cardStore.loaded) cardStore.fetchCards()
})

// A finger has no hover: a tap opens the card view (its buttons: this card's choices).
const finePointer = useFinePointer()
const cardFrame = ref<HTMLElement | null>(null)
const investigator = computed(() =>
  Object.values(props.game.investigators).find((i) => i.playerId === props.playerId),
)
const investigatorId = computed(() => investigator.value?.id)

const cardContents = computed<CardContents>(() =>
  props.card.tag == 'VengeanceCard' ? props.card.contents.contents : props.card.contents,
)

const id = computed(() => cardContents.value.id)
// Muted by its owner (🔕): its fast play is passed without asking.
const muted = computed(() => isMuted(props.game, props.ownerId, cardContents.value.cardCode))
const choices = computed(() => ArkhamGame.choices(props.game, props.playerId))

const revealed = computed(() => {
  const meta = investigator.value?.meta
  if (meta && typeof meta === 'object' && 'revealedCards' in meta) {
    return Object.values(meta.revealedCards).some((v) => (v as string[]).includes(id.value))
  }

  return false
})

const cardAction = computed(() => {
  return choices.value.findIndex((choice) => {
    if (choice.tag === MessageType.TARGET_LABEL) {
      return choice.target.contents === id.value
    }

    return false
  })
})

const solo = inject<Ref<boolean>>('solo')
const showOtherPlayersHands = inject<Ref<boolean>>('showOtherPlayersHands')

// Where a drawn card lands when the spotlight hands it over.
const cardFlightStyle = useCardFlight(id)

function isAbility(v: Message): v is AbilityLabel {
  if (v.tag !== 'AbilityLabel') {
    return false
  }

  const { source } = v.ability

  if (source.sourceTag === 'ProxySource') {
    if ('contents' in source.source) {
      return source.source.contents === id.value
    }
  } else if (source.tag === 'CardIdSource') {
    return source.contents === id.value
  } else if (source.tag === 'EventSource') {
    return source.contents === id.value
  } else if (source.tag === 'AssetSource') {
    if (source.contents === id.value) {
      return true
    }
    if (!source.contents) return false
    const asset = props.game.assets[source.contents]
    if (asset) {
      return asset.cardId === id.value && asset.placement.tag === 'StillInHand'
    }
  } else if (source.tag === 'SkillSource') {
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

/* Whether the game is offering this card right now, for whatever purpose.
 *
 * A ban on one use of a card says nothing about another: Antarctic Wind stops you
 * playing cards and leaves committing to a skill test open, and the commit is on
 * offer in the same breath (#5959). Marking the card then reads as "you cannot do
 * this" over the one thing you can -- so a card the game is offering is not
 * marked, which is the same reasoning that keeps cost and timing out of the
 * prohibition list in the first place. */
const onOffer = computed(() => cardAction.value !== -1)

/* Greyed as well as badged, so a card an effect has taken away reads as spent
 * at a glance rather than only on hover. ProhibitedBadge owns the mark itself. */
const prohibited = computed(
  () => !onOffer.value && !props.committed && isProhibited(cardProhibition(props.game, props.ownerId, id.value)),
)

const hubHighlighted = computed(() => highlight.isHighlighted(id.value))

const classObject = computed(() => {
  return {
    'card--can-interact': cardAction.value !== -1 || abilities.value.length > 0,
    'card--prohibited': prohibited.value,
    'card--hub-highlighted': hubHighlighted.value,
    'playback-anchor': highlight.isPlayingPrimary(id.value),
  }
})

const { hub, openEntityPicker } = useActionHub(() => props.game, () => props.playerId)

/* A finger always opens the card view (it has no hover to read the card by). A mouse plays a
 * card at once, unless the card offers something besides being played (an ability from the
 * hand: Hand Hook's fight, a Tarot's reaction): then the action list beside it (the 대상
 * 시트), where playing and each ability are rows of their own -- as a place or an enemy is
 * pressed. A question that asks for the card itself (a commit, a discard) is still answered
 * with one press. */
function handleCardClick() {
  if (!finePointer.value) {
    emit('view')
    return
  }
  if (abilities.value.length > 0 && (isBoardSurface(hub.value.surface) || cardAction.value === -1)) {
    openEntityPicker(id.value)
    return
  }
  emit('choose', cardAction.value)
}

const emit = defineEmits<{ choose: [value: number]; view: [] }>()

const cardBack = computed(() => {
  return imgsrc('backs/back_player.jpg')
})

const image = computed(() => {
  const { cardCode, mutated } = cardContents.value
  return cardImage(cardCode, mutated ? `_${mutated}` : '')
})

const cardDef = computed(() =>
  cardStore.cards.find((c) => c.cardCode === cardContents.value.cardCode),
)
const canDebugCustomize = computed(
  () => debug.active && (cardDef.value?.customizations?.length ?? 0) > 0,
)

function debugCustomize() {
  debug.send(props.game.id, { tag: 'DebugCustomize', contents: [props.ownerId, id.value] })
}

/*
const painted = computed(() => {
  return true
})

const canvas = ref<HTMLCanvasElement | null>(null)



watch(canvas, (painted) => {
  let c = canvas.value
  if (c === null || c === undefined) {
    return
  }
  if (painted) {
    const ctx = c.getContext('2d') as CanvasRenderingContext2D
    const img = new Image()
    img.addEventListener('load', () => {
      c.width = img.width
      c.height = img.height
      ctx.drawImage(img, 0, 0, c.width, c.height)
      oilPaintEffect(c, 4, 55);
    })
    img.src = image.value
  }
})



function oilPaintEffect(canvas, radius, intensity) {
    const ctx = canvas.getContext('2d') as CanvasRenderingContext2D
    var width = canvas.width,
        height = canvas.height,
        imgData = ctx.getImageData(0, 0, width, height),
        pixData = imgData.data,
        pixelIntensityCount = [];

    var centerX = canvas.width / 2,
        centerY = canvas.height / 4;

    var intensityLUT = [],
        rgbLUT = [];

    for (var y = 0; y < height; y++) {
        intensityLUT[y] = [];
        rgbLUT[y] = [];
        for (var x = 0; x < width; x++) {
            var idx = (y * width + x) * 4,
                r = pixData[idx],
                g = pixData[idx + 1],
                b = pixData[idx + 2],
                avg = (r + g + b) / 3;

            intensityLUT[y][x] = Math.round((avg * intensity) / 255);
            rgbLUT[y][x] = {
                r: r,
                g: g,
                b: b
            };
        }
    }


    for (y = 0; y < height; y++) {
        for (x = 0; x < width; x++) {
            pixelIntensityCount = [];

            // Find intensities of nearest pixels within radius.
            for (var yy = -radius; yy <= radius; yy++) {
                for (var xx = -radius; xx <= radius; xx++) {
                    if (y + yy > 0 && y + yy < height && x + xx > 0 && x + xx < width) {
                        var intensityVal = intensityLUT[y + yy][x + xx];

                        if (!pixelIntensityCount[intensityVal]) {
                            pixelIntensityCount[intensityVal] = {
                                val: 1,
                                r: rgbLUT[y + yy][x + xx].r,
                                g: rgbLUT[y + yy][x + xx].g,
                                b: rgbLUT[y + yy][x + xx].b
                            }
                        } else {
                            pixelIntensityCount[intensityVal].val++;
                            pixelIntensityCount[intensityVal].r += rgbLUT[y + yy][x + xx].r;
                            pixelIntensityCount[intensityVal].g += rgbLUT[y + yy][x + xx].g;
                            pixelIntensityCount[intensityVal].b += rgbLUT[y + yy][x + xx].b;
                        }
                    }
                }
            }

            pixelIntensityCount.sort(function (a, b) {
                return b.val - a.val;
            });

            var curMax = pixelIntensityCount[0].val,
                dIdx = (y * width + x) * 4;


            const ry = canvas.width / 3;
            const rx = canvas.height / 3.7;

            if ((Math.pow(x - centerX, 2)/Math.pow(rx, 2)) + (Math.pow(y - centerY, 2)/Math.pow(ry, 2)) <= 1) {
              pixData[dIdx] = ~~ (pixelIntensityCount[0].r / curMax);
              pixData[dIdx + 1] = ~~ (pixelIntensityCount[0].g / curMax);
              pixData[dIdx + 2] = ~~ (pixelIntensityCount[0].b / curMax);
              pixData[dIdx + 3] = 255;
            }

        }
    }

    // change this to ctx to instead put the data on the original canvas
    ctx.putImageData(imgData, 0, 0);
}

    <canvas v-show="painted" ref="canvas" class="card" :data-index="id" :data-card-code="cardContents.cardCode" :data-image="image">
    </canvas>
*/
</script>

<template>
  <div
    class="card-container"
    :class="{ 'card-container--committed': committed }"
    :data-index="id"
    :[CARD_FLIGHT_ATTR]="id"
    :style="cardFlightStyle"
    v-if="solo || showOtherPlayersHands || investigatorId == ownerId || revealed"
    @mouseenter="highlight.setHoverIds([id])"
    @mouseleave="highlight.clearHover()"
  >
    <img
      ref="cardFrame"
      :class="classObject"
      class="card in-hand"
      :src="thumbOf(image, 200)"
      :data-customizations="JSON.stringify(cardContents.customizations)"
      :data-chained="cardContents.chained || undefined"
      :data-playability-game-id="cardAction === -1 ? game.id : undefined"
      :data-playability-investigator-id="cardAction === -1 ? investigatorId : undefined"
      :data-playability-card-id="cardAction === -1 ? id : undefined"
      @click="handleCardClick"
    />

    <ProhibitedBadge :game="game" :ownerId="ownerId" :cardId="id" :suppressed="onOffer || committed" />
    <span v-if="committed" class="hand-card-check" aria-hidden="true">✓</span>
    <BellSlashIcon v-if="muted" class="hand-card-muted" :aria-label="$t('hud.mute.badge')" />

    <button
      v-if="canDebugCustomize"
      class="debug-customize"
      type="button"
      :title="$t('debugUi.debugCustomize')"
      @click.stop="debugCustomize"
    >
      <font-awesome-icon icon="bug" />
    </button>


  </div>
  <div class="card-container" :class="{ 'card-container--committed': committed }" v-else>
    <img class="card in-hand" :src="cardBack" />
  </div>
</template>

<style scoped>
/* Bottom left, clear of the prohibited mark (top right): its owner muted it. */
.hand-card-muted {
  position: absolute;
  left: 4px;
  bottom: 6px;
  width: 18px;
  height: 18px;
  padding: 2px;
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.7);
  color: #fff;
  pointer-events: none;
}

.card {
  width: var(--card-width);
  min-width: var(--card-width);
  border-radius: 6px;
}

/* The check a committed card wears on the test screen (SkillTestFocusModal), on the side the fan leaves uncovered. */
.hand-card-check {
  position: absolute;
  top: 5px;
  left: 5px;
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: var(--usable);
  color: #1d1608;
  font-size: 0.75rem;
  font-weight: 900;
  pointer-events: none;
}

/* Usable, in the HUD's own gold (HudCardTile's usable tile) rather than a second, pink
   frame around the same glow. */
.card--can-interact {
  border: 2px solid var(--usable);
  box-shadow:
    var(--usable-glow),
    0 4px 10px rgba(0, 0, 0, 0.55);
  cursor: pointer;
}

.card--hub-highlighted {
  border-color: var(--hovered);
  box-shadow: var(--hovered-glow);
  transform: translateY(-4px);
  transition: transform 0.12s ease, box-shadow 0.12s ease;
}

/* Readable at a glance without hiding the card: the art stays identifiable, it
   just stops looking live. */
.card--prohibited {
  filter: grayscale(0.6) brightness(0.8);
}

.card-container {
  display: flex;
  flex-direction: column;
  position: relative;
}

.debug-customize {
  position: absolute;
  top: 4px;
  left: 4px;
  z-index: var(--z-index-20);
  display: flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  padding: 0;
  border: 1px solid #111;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.9);
  color: #111;
  font-size: 11px;
  cursor: pointer;
}

.debug-customize:hover {
  background: #fff;
}
</style>
