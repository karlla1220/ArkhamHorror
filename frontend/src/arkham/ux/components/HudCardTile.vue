<script lang="ts" setup>
import { useDebug } from '@/arkham/debug'
import { computed } from 'vue'
import { EyeSlashIcon, BellSlashIcon } from '@heroicons/vue/20/solid'
import { useI18n } from 'vue-i18n'
import { imgsrc } from '@/arkham/helpers'
import { artCrop, thumbOf } from '@/arkham/cardImages'
import SealedChaosTokens from '@/arkham/ux/components/SealedChaosTokens.vue'
import ModifierPip from '@/arkham/ux/components/ModifierPip.vue'
import WillBeDefeatedStamp from '@/arkham/ux/components/WillBeDefeatedStamp.vue'
import type { ModifierRow, StatReading } from '@/arkham/modifierDisplay'
import TokenPool, { type TokenPoolOverride } from '@/arkham/ux/components/TokenPool.vue'
import { CARD_FLIGHT_ATTR, useCardFlight } from '@/arkham/cardFlight'
import { useBoardHighlight } from '@/arkham/composables/useBoardHighlight'
import { useFinePointer } from '@/arkham/composables/useLayout'
import type { RemoveTarget } from '@/arkham/debugCardDrop'
import type { Card } from '@/arkham/types/Card'
import type { ChaosToken } from '@/arkham/types/ChaosToken'
import type { Game } from '@/arkham/types/Game'
import type { Token, Tokens } from '@/arkham/types/Token'

export interface HudPile {
  key: string
  label: string
  cards: Card[]
  title: string
}

export interface HudAttachments {
  cards: HudTile[]
  sealedTokens: ChaosToken[]
  keys: string[]
  piles: HudPile[]
}

/* An enemy's fight / evade, drawn with the Arkham icon font like the investigator's skills. */
export interface HudStat {
  icon: string
  label: string
  value: number | string
}

export interface HudMeter {
  kind: 'health' | 'sanity'
  value: string
}

/* One card in the investigator HUD: an asset, threat, resolving card or in-play
 * special, normalized by InvestigatorHudDock. */
export interface HudTile {
  key: string
  /** Entity id for hover highlight and `activate`. Absent for facedown cards. */
  id?: string
  /** Card id a reveal flies to. Absent where another element already carries it. */
  cardId?: string
  /** CardOverlay art id. Absent keeps a facedown card's face hidden. */
  artId?: string
  /** A customizable card's checked boxes (JSON) and chained card, for CardOverlay's upgrade sheet. */
  customizations?: string
  chained?: string
  image: string
  name?: string
  title?: string
  tag: string
  tagIcon?: string | null
  tagIconWide?: boolean
  kind?: 'enemy' | 'treachery'
  resolving?: boolean
  span2?: boolean
  slotless?: boolean
  pending?: boolean
  exhausted?: boolean
  actionable?: boolean
  stats?: HudStat[]
  tokens?: Tokens
  tokenOverrides?: Partial<Record<Token, TokenPoolOverride>>
  tokenTarget?: RemoveTarget
  /** The card's code: a card view's mute toggle reads it. */
  cardCode?: string
  /** Muted by its investigator (🔕): its reactions and fast plays are passed without asking. */
  muted?: boolean
  /** Translated traits / rules text (HTML) from the card database. */
  traits?: string | null
  text?: string | null
  meters?: HudMeter[]
  /** An enemy's attack: the damage and horror it deals. */
  attack?: { damage: number; horror: number } | null
  attachments?: HudAttachments
  /** Every modifier on the card and its stats as printed and now, for its ModifierPip. */
  modifierRows?: ModifierRow[]
  modifierStats?: StatReading[]
  /** Damage or horror assigned is already enough to defeat it (assetWillBeDefeated). */
  doomed?: boolean
}

// compact: a low strip of the same tile, for somewhere it only names the card.
// hideLabel: the tile can go into the Hidden stack; a mouse gets this button on hover
// (a finger gets it in the card view, InvestigatorHudDock).
const props = defineProps<{ tile: HudTile; game: Game; playerId: string; compact?: boolean; hideLabel?: string }>()

const emit = defineEmits<{
  activate: [entityId: string]
  /** A tap on touch: open the card view of this tile (InvestigatorHudDock). */
  view: [tile: HudTile]
  openPile: [pile: HudPile]
  choose: [index: number]
  hide: [tile: HudTile]
  /** Debug: open this card's debug window (InvestigatorHudDock, EntityDebugWindow). */
  debug: [tile: HudTile]
}>()
const debug = useDebug()

const { t } = useI18n()
const highlight = useBoardHighlight()
const flightStyle = useCardFlight(() => props.tile.cardId)
const tagTone = computed(() => (props.tile.resolving ? 'resolving' : props.tile.kind))
const showsTokens = (tile: HudTile) => Object.values(tile.tokens ?? {}).some(Boolean) || Object.keys(tile.tokenOverrides ?? {}).length > 0
const attachedExtras = computed(() => {
  const a = props.tile.attachments
  return a && a.keys.length + a.piles.length + a.sealedTokens.length > 0 ? a : null
})
const meterIcon = { health: imgsrc('tokens/damage-token.png'), sanity: imgsrc('tokens/horror-token.png') }

// A finger has no hover overlay to read the card by: a tap opens the card view, whose
// buttons are this card's choices. A mouse answers on click, as before.
const finePointer = useFinePointer()
function activate() {
  if (!finePointer.value && props.tile.artId) return // the tile's own click opens the card view
  if (props.tile.id && props.tile.actionable) emit('activate', props.tile.id)
}
// A card attached to this one: its card view for a finger, its choices for a mouse, as the tile's own.
function pressAttached(card: HudTile) {
  if (!finePointer.value) emit('view', card)
  else if (card.id && card.actionable) emit('activate', card.id)
}
</script>

<template>
  <!-- On touch the whole tile opens the card view (a strip may squeeze the cell inside it). -->
  <div class="hud-tile" :class="{ 'hud-tile--span2': tile.span2, 'hud-tile--focus': highlight.isFocusedTarget(tile.id), 'hud-tile--compact': compact }" :data-entity-id="tile.id" @click="!finePointer && tile.artId && emit('view', tile)">
    <div
      :role="tile.actionable ? 'button' : undefined"
      :tabindex="tile.actionable ? 0 : undefined"
      class="hud-slot-cell"
      :class="[
        tile.kind && `hud-threat-card--${tile.kind}`,
        {
          'hud-slot-cell--span2': tile.span2,
          'hud-slot-cell--slotless': tile.slotless,
          'hud-slot-cell--pending': tile.pending,
          'hud-slot-cell--exhausted': tile.exhausted,
          'hud-slot-cell--usable': tile.actionable,
          'hud-slot-cell--hub-highlighted': highlight.isHighlighted(tile.id, tile.cardId) && !highlight.isPlayingThreat(tile.id, tile.cardId),
          'hud-threat-card--resolving': tile.resolving,
          'hud-threat-card--playing-threat': highlight.isPlayingThreat(tile.id, tile.cardId),
          'playback-anchor': highlight.isPlayingPrimary(tile.id, tile.cardId),
        },
      ]"
      :data-id="tile.id"
      :data-image-id="tile.artId"
      :data-card-overlay-above="tile.artId ? 'true' : undefined"
      :data-customizations="tile.customizations"
      :data-chained="tile.chained"
      data-delay="600"
      :[CARD_FLIGHT_ATTR]="tile.cardId"
      :style="flightStyle"
      :aria-label="tile.title ?? tile.name"
      @mouseenter="tile.id && highlight.setHoverIds([tile.id])"
      @mouseleave="highlight.clearHover()"
      @click="activate"
      @keydown.enter.prevent="activate"
    >
      <!-- The log's card chip (a tiny art token and the name). Hidden here; the phone's
           threat strip shows it in place of the art (InvestigatorHudDock). -->
      <span class="hud-slot-cell__chip" aria-hidden="true"
        ><span class="card-chip-thumb"
          ><img :src="thumbOf(tile.image, 48)" alt="" class="card-token-art" :style="{ '--art-crop': artCrop(tile.kind, tile.image) }" draggable="false" /></span
        >{{ tile.name ?? tile.title ?? tile.tag }}</span
      >
      <div class="hud-slot-cell__art">
        <img :src="thumbOf(tile.image, 300)" :alt="tile.name ?? ''" class="hud-slot-cell__thumb" :style="{ objectPosition: artCrop(tile.kind, tile.image) }" draggable="false" />
        <div class="hud-slot-cell__scrim" aria-hidden="true" />
        <span v-if="tile.tag" class="hud-slot-cell__slot-tag" :class="tagTone && `hud-slot-cell__slot-tag--${tagTone}`">
          <img
            v-if="tile.tagIcon"
            :src="tile.tagIcon"
            alt=""
            class="hud-slot-icon"
            :class="{ 'hud-slot-icon--wide': tile.tagIconWide }"
            draggable="false"
          />
          <span>{{ tile.tag }}</span>
        </span>
        <span v-if="tile.exhausted" class="hud-slot-cell__stamp">{{ t('hud.investigatorHud.exhaustedShort') }}</span>
        <WillBeDefeatedStamp v-if="tile.doomed" class="hud-slot-cell__stamp--doomed" />
        <div v-if="tile.name" class="hud-slot-cell__ribbon">
          <span class="hud-slot-cell__name"
            ><BellSlashIcon v-if="tile.muted" class="hud-slot-cell__muted" :aria-label="t('hud.mute.badge')" />{{ tile.name }}</span
          >
          <span class="hud-slot-cell__subline">
            <span v-if="tile.traits" class="hud-slot-cell__traits">{{ tile.traits }}</span>
            <template v-if="!tile.span2">
              <span v-for="m in tile.meters" :key="m.kind" class="hud-slot-cell__meter" :class="`hud-slot-cell__meter--${m.kind}`">
                <img :src="meterIcon[m.kind]" alt="" />{{ m.value }}
              </span>
            </template>
          </span>
        </div>
      </div>

      <!-- span2: the art keeps a single tile's shape and the freed width carries the card text. -->
      <div v-if="tile.span2" class="hud-slot-cell__side">
        <div v-if="tile.text" class="hud-slot-cell__text" v-html="tile.text" />
      </div>

      <div class="hud-slot-cell__status">
        <!-- First in the corner's row, beside the tokens: a board card's pip sits on its corner,
             which a tile clips. -->
        <ModifierPip
          v-if="tile.modifierRows?.length && !compact"
          :rows="tile.modifierRows"
          :stats="tile.modifierStats"
          class="hud-slot-cell__pip"
        />
        <span v-for="stat in tile.stats" :key="stat.icon" class="hud-slot-cell__skill" :title="stat.label">
          <i :class="stat.icon" role="img" :aria-label="stat.label" />{{ stat.value }}
        </span>
        <div v-if="showsTokens(tile)" class="hud-slot-cell__tokens">
          <TokenPool :tokens="tile.tokens ?? {}" :overrides="tile.tokenOverrides" :target="tile.tokenTarget" />
        </div>
        <template v-if="tile.span2">
          <span v-for="m in tile.meters" :key="m.kind" class="hud-slot-cell__meter" :class="`hud-slot-cell__meter--${m.kind}`">
            <img :src="meterIcon[m.kind]" alt="" />{{ m.value }}
          </span>
        </template>
        <span v-if="tile.attack" class="hud-slot-cell__attack">
          {{ t('hud.investigatorHud.attackShort') }}
          <span class="hud-slot-cell__meter hud-slot-cell__meter--health"><img :src="meterIcon.health" alt="" />{{ tile.attack.damage }}</span>
          <span class="hud-slot-cell__meter hud-slot-cell__meter--sanity"><img :src="meterIcon.sanity" alt="" />{{ tile.attack.horror }}</span>
        </span>
      </div>

      <div v-if="tile.text && !tile.span2" class="hud-slot-cell__hover" aria-hidden="true">
        <b>{{ tile.name }}</b>
        <div v-html="tile.text" />
      </div>
      <!-- After the hover text and above it: the pointer is on the tile exactly when that text shows. -->
      <button
        v-if="hideLabel && finePointer"
        type="button"
        class="hud-slot-cell__hide"
        :title="hideLabel"
        :aria-label="hideLabel"
        @click.stop="emit('hide', tile)"
      >
        <EyeSlashIcon aria-hidden="true" />
      </button>
      <!-- Debug: the card's window, as a board card's Debug button opens it. Always shown, so a
           finger reaches it as a mouse does. -->
      <button v-if="debug.active && tile.id && !compact" type="button" class="hud-slot-cell__debug" @click.stop="emit('debug', tile)">DBG</button>
    </div>

    <!-- The cards attached to it, each a thin strip of its art with its name, as they hang on the map (AttachmentName.vue). -->
    <div v-if="tile.attachments?.cards.length" class="hud-attach-cards">
      <button
        v-for="card in tile.attachments.cards"
        :key="card.key"
        type="button"
        class="hud-attach-card"
        :class="{ 'hud-attach-card--usable': card.actionable, 'hud-attach-card--exhausted': card.exhausted }"
        :data-id="card.id"
        :data-image-id="card.artId"
        data-card-overlay-above="true"
        @mouseenter="card.id && highlight.setHoverIds([card.id])"
        @mouseleave="highlight.clearHover()"
        @click.stop="pressAttached(card)"
      >
        <img :src="thumbOf(card.image, 300)" alt="" :style="{ objectPosition: artCrop(card.kind, card.image) }" draggable="false" />
        <span class="hud-attach-card__name">{{ card.name }}</span>
        <span v-if="showsTokens(card)" class="hud-slot-cell__tokens">
          <TokenPool :tokens="card.tokens ?? {}" :overrides="card.tokenOverrides" />
        </span>
      </button>
    </div>
    <div v-if="attachedExtras" class="hud-attach-strip">
      <span v-for="(k, i) in attachedExtras.keys" :key="`key-${i}`" class="hud-attach-chip hud-attach-chip--key">
        🔑 {{ k }}
      </span>
      <button
        v-for="pile in attachedExtras.piles"
        :key="pile.key"
        type="button"
        class="hud-attach-chip hud-attach-chip--clickable"
        @click.stop="emit('openPile', pile)"
      >
        {{ pile.label }}
      </button>
      <SealedChaosTokens
        v-if="attachedExtras.sealedTokens.length > 0"
        :tokens="attachedExtras.sealedTokens"
        :game="game"
        :playerId="playerId"
        @choose="(idx) => emit('choose', idx)"
      />
    </div>
  </div>
</template>

<style scoped>
.hud-tile {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.hud-tile--span2 {
  grid-column: span 2;
}

.hud-slot-cell {
  position: relative;
  border-radius: 7px;
  border: 1px solid rgba(196, 169, 118, 0.4);
  background: rgba(14, 18, 26, 0.94);
  color: #f5ebd4;
  overflow: hidden;
  cursor: default;
  transition: border-color 0.14s ease, box-shadow 0.14s ease, transform 0.12s ease;
}

.hud-slot-cell__chip {
  display: none;
}

.hud-slot-cell:hover {
  border-color: color-mix(in oklch, var(--usable) 80%, transparent);
}

/* A double-width tile keeps a single tile's art box; the second column holds the text. */
.hud-slot-cell--span2 {
  display: grid;
  grid-template-columns: calc(50% - 2.5px) 1fr;
  grid-template-rows: 1fr auto;
}

.hud-slot-cell--span2 .hud-slot-cell__art {
  grid-row: 1 / span 2;
}

.hud-slot-cell--pending {
  border-color: #f5b642;
  box-shadow: 0 0 8px rgba(245, 182, 66, 0.55);
}

.hud-slot-cell--usable {
  cursor: pointer;
  border-color: var(--usable);
  box-shadow: var(--usable-glow);
}

.hud-slot-cell--hub-highlighted {
  border-color: var(--hovered);
  box-shadow: var(--hovered-glow);
  /* Grows in place, never rises: a lifted tile leaves a pointer that came in from below. */
  transform: scale(1.03);
}

.hud-threat-card--enemy {
  border-color: rgba(214, 104, 96, 0.56);
}

.hud-threat-card--treachery {
  border-color: rgba(166, 126, 214, 0.54);
}

.hud-threat-card--resolving {
  border-color: var(--threat);
  box-shadow: var(--threat-glow);
}

/* A threat row playing back on this card (재생): louder than the resolving ring. */
.hud-threat-card--playing-threat {
  border-color: var(--threat);
  box-shadow: var(--threat-glow-strong);
}

.hud-slot-cell__art {
  position: relative;
  aspect-ratio: 1.9;
  overflow: hidden;
}
/* A fixed height, whatever width it is given, so a narrow place still reads. */
.hud-tile--compact .hud-slot-cell__art {
  aspect-ratio: auto;
  height: 50px;
}

/* Overscan left so the card's printed commit icons don't read as UI badges. */
.hud-slot-cell__thumb {
  position: absolute;
  inset: 0 0 0 -14%;
  width: 114%;
  height: 100%;
  object-fit: cover;
  display: block;
  transition: filter 0.2s ease;
}

.hud-slot-cell--exhausted .hud-slot-cell__thumb {
  filter: grayscale(0.85) brightness(0.55);
}

.hud-slot-cell__scrim {
  position: absolute;
  inset: 0;
  background: linear-gradient(
    180deg,
    rgba(6, 8, 13, 0.5) 0%,
    rgba(6, 8, 13, 0) 30%,
    rgba(6, 8, 13, 0.15) 50%,
    rgba(6, 8, 13, 0.94) 100%
  );
  pointer-events: none;
}

/* Parchment pill: the slot PNGs are black glyphs and read as-is on it. */
.hud-slot-cell__slot-tag {
  position: absolute;
  top: 4px;
  left: 4px;
  z-index: 2;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  max-width: 52%;
  padding: 1px 7px 1px 4px;
  border-radius: 999px;
  border: 1px solid #b49a6a;
  background: #e9dcc0;
  color: #2b2217;
  font-size: 0.62rem;
  font-weight: 700;
  line-height: 1.3;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.55);
  pointer-events: none;
}

.hud-slot-cell__slot-tag--enemy {
  border-color: #b5544b;
  color: #7a1c16;
}

.hud-slot-cell__slot-tag--treachery {
  border-color: #8f6dbb;
  color: #4a2c72;
}

.hud-slot-cell__slot-tag--resolving {
  border-color: #c99a3a;
  color: #6b4708;
}

.hud-slot-icon {
  width: 12px;
  height: 12px;
  object-fit: contain;
  flex-shrink: 0;
}

.hud-slot-icon--wide {
  width: 18px;
}

/* 🔕 before the name: its reactions and fast plays are passed without asking. */
.hud-slot-cell__muted {
  width: 0.85em;
  height: 0.85em;
  margin-right: 3px;
  vertical-align: -0.1em;
  opacity: 0.85;
}

/* Bottom left, clear of the slot tag, the hide button and the token pool's right side. */
.hud-slot-cell__debug {
  position: absolute;
  left: 4px;
  bottom: 4px;
  z-index: 6;
  padding: 2px 6px;
  font-size: 0.6rem;
  border-radius: 3px;
  border: 1px solid rgba(255, 255, 255, 0.3);
  background: rgba(60, 20, 60, 0.85);
  color: #ffd6ff;
  cursor: pointer;
}

/* Top right, opposite the slot tag, over the hover text; only while the pointer is on the tile. */
.hud-slot-cell__hide {
  position: absolute;
  top: 4px;
  right: 4px;
  z-index: 5;
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  padding: 0;
  border: 1px solid rgba(255, 255, 255, 0.25);
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.65);
  color: rgba(255, 255, 255, 0.8);
  cursor: pointer;
  opacity: 0;
  transition: opacity 0.15s ease;
}
/* A single tile's top-right corner is its modifier pip's. */
.hud-slot-cell:not(.hud-slot-cell--span2) .hud-slot-cell__hide {
  top: auto;
  bottom: 4px;
}
.hud-slot-cell__hide svg {
  width: 13px;
  height: 13px;
}
.hud-tile:hover .hud-slot-cell__hide,
.hud-slot-cell__hide:focus-visible {
  opacity: 1;
}
.hud-slot-cell__hide:hover {
  border-color: var(--usable);
  color: #fff;
}

.hud-slot-cell .hud-slot-cell__pip {
  position: relative;
  transform: none;
  top: auto;
  right: auto;
}
/* Over the hover text, where it stood: a press on it lists what changed the card. The rest of the
   corner stays under the text. */
:where(html:not(.finger-input)) .hud-slot-cell:is(:hover, :focus-visible):has(> .hud-slot-cell__hover) .hud-slot-cell__status {
  z-index: 5;
}
:where(html:not(.finger-input)) .hud-slot-cell:is(:hover, :focus-visible):has(> .hud-slot-cell__hover) .hud-slot-cell__status > :not(.hud-slot-cell__pip) {
  opacity: 0;
}

.hud-slot-cell__stamp {
  position: absolute;
  top: 46%;
  left: 50%;
  z-index: 2;
  transform: translate(-50%, -50%) rotate(-8deg);
  padding: 1px 8px;
  border-radius: 3px;
  border: 1px solid rgba(217, 207, 184, 0.6);
  background: rgba(8, 11, 18, 0.6);
  color: #d9cfb8;
  font-size: 0.66rem;
  font-weight: 800;
  letter-spacing: 0.2em;
  pointer-events: none;
}

/* Where the stamp sits; its look and tilt are WillBeDefeatedStamp's own (shared with the
   assignment screen), so this is not a .hud-slot-cell__stamp, whose look would override it. */
.hud-slot-cell__stamp--doomed {
  position: absolute;
  top: 66%;
  left: 50%;
  z-index: 3;
  translate: -50% -50%;
}

.hud-slot-cell__ribbon {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 2;
  padding: 2px 6px 4px;
  pointer-events: none;
}

.hud-slot-cell__name {
  display: block;
  font-size: 0.76rem;
  font-weight: 700;
  line-height: 1.15;
  color: #fff;
  text-shadow: 0 1px 3px rgba(0, 0, 0, 0.95);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.hud-slot-cell__subline {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
}

.hud-slot-cell__traits {
  flex: 1;
  min-width: 0;
  font-size: 0.58rem;
  color: #c9c2ae;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.hud-slot-cell__meter {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  flex-shrink: 0;
  padding: 0 4px;
  border-radius: 3px;
  background: rgba(8, 11, 18, 0.86);
  color: #f5e9d4;
  /* damage and horror numbers are set in Arkham, as on the HUD foot */
  font: 400 0.78rem / 1.3 Arkham, Georgia, serif;
  font-variant-numeric: lining-nums tabular-nums;
  white-space: nowrap;
}

.hud-slot-cell__meter img {
  width: auto;
  height: var(--meter-token, 12px);
}

/* The damage token sets the height; the horror token keeps its scale (tokens.css). */
.hud-slot-cell__meter--sanity img {
  height: calc(var(--meter-token, 12px) * var(--horror-token-height));
}

/* contain: size keeps the text from growing the row past the art box's height. */
.hud-slot-cell__side {
  contain: size;
  min-width: 0;
  overflow: hidden;
  padding: 5px 7px 2px;
}

.hud-slot-cell__text {
  height: 100%;
  overflow: hidden;
  mask-image: linear-gradient(180deg, #000 70%, transparent);
  font-size: 0.6rem;
  line-height: 1.4;
  color: #ddd3bd;
  word-break: keep-all;
}

/* Top-right on a single tile; bottom row of the text column on a double one. */
.hud-slot-cell__status {
  position: absolute;
  top: 4px;
  right: 4px;
  z-index: 3;
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  align-items: center;
  gap: 3px 6px;
  max-width: 46%;
  pointer-events: none;
}

.hud-slot-cell--span2 .hud-slot-cell__slot-tag {
  max-width: calc(100% - 8px);
}

.hud-slot-cell--span2 .hud-slot-cell__status {
  position: static;
  grid-column: 2;
  justify-content: flex-start;
  max-width: none;
  padding: 0 6px 5px;
}

.hud-slot-cell__skill {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  color: #f5ebd4;
  font-size: 0.68rem;
  font-weight: 800;
  line-height: 1;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.9);
  white-space: nowrap;
}

.hud-slot-cell__skill i {
  font-size: 0.9rem;
  font-style: normal;
}

.hud-slot-cell__attack {
  --meter-token: 9px;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  color: #ffc2ba;
  font-size: 0.6rem;
  font-weight: 700;
  white-space: nowrap;
}

/* The double tile's text column is solid, so its meters need no plate. */
.hud-slot-cell--span2 .hud-slot-cell__meter {
  padding: 0;
  background: none;
}

.hud-slot-cell__tokens {
  --pool-token-width: 18px;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  font-size: 0.6rem;
  pointer-events: auto;
}

.hud-slot-cell__tokens :deep(.token-pool--clumped) {
  --token-size: 18px !important;
}

/* Translated rules text on hover; the full card overlay follows after data-delay. */
.hud-slot-cell__hover {
  position: absolute;
  inset: 0;
  z-index: 4;
  padding: 5px 7px;
  background: rgba(9, 12, 16, 0.95);
  color: #ece6d6;
  font-size: 0.6rem;
  line-height: 1.4;
  word-break: keep-all;
  overflow: hidden;
  mask-image: linear-gradient(180deg, #000 72%, transparent);
  opacity: 0;
  transition: opacity 0.15s ease;
  pointer-events: none;
}

.hud-slot-cell__hover b {
  display: block;
  margin-bottom: 1px;
  color: #e8d6a3;
  font-size: 0.66rem;
}

:where(html:not(.finger-input)) .hud-slot-cell:hover .hud-slot-cell__hover,
.hud-slot-cell:focus-visible .hud-slot-cell__hover {
  opacity: 1;
}

/* Flush under the tile, a little narrower: hanging from it, not a tile of its own. */
.hud-attach-cards {
  display: flex;
  flex-direction: column;
  gap: 1px;
  margin: -3px 3px 0;
}

.hud-attach-card {
  position: relative;
  display: flex;
  align-items: center;
  gap: 6px;
  height: 26px;
  padding: 0 6px 0 8px;
  overflow: hidden;
  border: 1px solid var(--gothic-brass);
  border-radius: 0 0 5px 5px;
  background: #0c1018;
  color: #f3e6c6;
  text-align: left;
  cursor: default;
}

/* A finger's press lands on the strip itself: nothing here is scaled down, as the map is. */
@media (pointer: coarse) {
  .hud-attach-card {
    height: 36px;
  }
}

.hud-attach-card > img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

/* Dark under the name, the art clear at the right. */
.hud-attach-card::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 1;
  background: linear-gradient(90deg, rgba(8, 6, 5, 0.88), rgba(8, 6, 5, 0.55) 55%, transparent);
}

.hud-attach-card__name {
  position: relative;
  z-index: 1;
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font: 700 0.7rem / 1.25 'GyeonggiBatang', var(--gothic-serif);
  text-shadow: 0 0 2px #000, 0 1px 1px #000;
}

.hud-attach-card .hud-slot-cell__tokens {
  position: relative;
  z-index: 1;
  flex: none;
  pointer-events: none;
}

.hud-attach-card--usable {
  border-color: var(--usable);
  cursor: pointer;
}

.hud-attach-card--usable:hover::before {
  background: linear-gradient(90deg, rgba(58, 48, 22, 0.88), rgba(58, 48, 22, 0.45) 55%, transparent);
}

.hud-attach-card--exhausted > img {
  filter: grayscale(1) brightness(0.85);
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
  border-color: color-mix(in oklch, var(--usable) 78%, transparent);
  color: #fff2cc;
}

.hud-attach-chip--clickable:hover {
  background: rgba(58, 48, 22, 0.9);
}

.hud-attach-chip--key {
  border-color: rgba(236, 196, 112, 0.48);
  color: #f6df9e;
}
</style>
