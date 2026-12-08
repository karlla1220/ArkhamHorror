<script lang="ts" setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import SealedChaosTokens from '@/arkham/components/SealedChaosTokens.vue'
import TokenPool from '@/arkham/components/TokenPool.vue'
import { CARD_FLIGHT_ATTR, useCardFlight } from '@/arkham/cardFlight'
import { useBoardHighlight } from '@/arkham/composables/useBoardHighlight'
import type { RemoveTarget } from '@/arkham/debugCardDrop'
import type { Card } from '@/arkham/types/Card'
import type { ChaosToken } from '@/arkham/types/ChaosToken'
import type { Game } from '@/arkham/types/Game'
import type { Tokens } from '@/arkham/types/Token'

export interface HudPile {
  key: string
  label: string
  cards: Card[]
  title: string
}

export interface HudAttachments {
  cards: Array<{ key: string; entityId: string; name: string; artId: string; thumbUrl: string; clickable: boolean }>
  sealedTokens: ChaosToken[]
  keys: string[]
  piles: HudPile[]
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
  stats?: string[]
  tokens?: Tokens
  tokenTarget?: RemoveTarget
  soak?: string | null
  attack?: string | null
  attachments?: HudAttachments
}

const props = defineProps<{ tile: HudTile; game: Game; playerId: string }>()

const emit = defineEmits<{
  activate: [entityId: string]
  openPile: [pile: HudPile]
  choose: [index: number]
}>()

const { t } = useI18n()
const highlight = useBoardHighlight()
const flightStyle = useCardFlight(() => props.tile.cardId)
const tagTone = computed(() => (props.tile.resolving ? 'resolving' : props.tile.kind))
const hasTokens = computed(() => Object.values(props.tile.tokens ?? {}).some(Boolean))

function activate() {
  if (props.tile.id && props.tile.actionable) emit('activate', props.tile.id)
}
</script>

<template>
  <div class="hud-tile" :class="{ 'hud-tile--span2': tile.span2 }">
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
          'hud-threat-card--resolving': tile.resolving,
        },
      ]"
      :data-image-id="tile.artId"
      :data-card-overlay-above="tile.artId ? 'true' : undefined"
      :[CARD_FLIGHT_ATTR]="tile.cardId"
      :style="flightStyle"
      :title="tile.title ?? tile.name"
      @mouseenter="tile.id && highlight.setHoverIds([tile.id])"
      @mouseleave="highlight.clearHover()"
      @click="activate"
      @keydown.enter.prevent="activate"
    >
      <img :src="tile.image" :alt="tile.name ?? ''" class="hud-slot-cell__thumb" draggable="false" />
      <div class="hud-slot-cell__scrim" aria-hidden="true" />
      <div class="hud-slot-cell__top">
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
        <span v-else aria-hidden="true" />
        <div class="hud-slot-cell__top-right">
          <span v-if="tile.actionable" class="hud-slot-cell__ready-dot" :title="t('hud.investigatorHud.usable')" />
          <span v-for="stat in tile.stats" :key="stat" class="hud-slot-cell__stat">{{ stat }}</span>
          <div v-if="hasTokens" class="hud-slot-cell__tokens">
            <TokenPool :tokens="tile.tokens" :target="tile.tokenTarget" />
          </div>
        </div>
      </div>
      <div v-if="tile.name" class="hud-slot-cell__footer">
        <span class="hud-slot-cell__name">{{ tile.name }}</span>
        <span v-if="tile.soak" class="hud-slot-cell__soak">{{ tile.soak }}</span>
        <span v-if="tile.attack" class="hud-slot-cell__soak hud-slot-cell__soak--attack">{{ tile.attack }}</span>
      </div>
    </div>

    <div v-if="tile.attachments" class="hud-attach-strip">
      <button
        v-for="att in tile.attachments.cards"
        :key="att.key"
        type="button"
        class="hud-attach-chip"
        :class="{ 'hud-attach-chip--clickable': att.clickable }"
        :disabled="!att.clickable"
        :data-image-id="att.artId"
        data-card-overlay-above="true"
        @mouseenter="highlight.setHoverIds([att.entityId])"
        @mouseleave="highlight.clearHover()"
        @click.stop="emit('activate', att.entityId)"
      >
        <img :src="att.thumbUrl" alt="" class="hud-attach-chip__thumb" draggable="false" />
        <span>{{ att.name }}</span>
      </button>
      <span v-for="(k, i) in tile.attachments.keys" :key="`key-${i}`" class="hud-attach-chip hud-attach-chip--key">
        🔑 {{ k }}
      </span>
      <button
        v-for="pile in tile.attachments.piles"
        :key="pile.key"
        type="button"
        class="hud-attach-chip hud-attach-chip--clickable"
        @click.stop="emit('openPile', pile)"
      >
        {{ pile.label }}
      </button>
      <SealedChaosTokens
        v-if="tile.attachments.sealedTokens.length > 0"
        :tokens="tile.attachments.sealedTokens"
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
  height: 74px;
}

.hud-slot-cell--slotless {
  border-color: rgba(196, 169, 118, 0.44);
}

.hud-slot-cell--pending {
  border-color: #f5b642;
  box-shadow: 0 0 8px rgba(245, 182, 66, 0.55);
}

.hud-slot-cell--usable {
  cursor: pointer;
  border-color: rgba(243, 217, 153, 0.88);
  box-shadow: 0 0 8px rgba(243, 217, 153, 0.3);
}

.hud-threat-card--enemy {
  border-color: rgba(214, 104, 96, 0.56);
}

.hud-threat-card--enemy.hud-slot-cell--exhausted {
  opacity: 0.76;
}

.hud-threat-card--treachery {
  border-color: rgba(166, 126, 214, 0.54);
}

.hud-threat-card--resolving {
  border-color: rgba(245, 198, 92, 0.85);
  box-shadow: 0 0 10px rgba(245, 198, 92, 0.35);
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

.hud-threat-card--enemy .hud-slot-cell__thumb {
  object-position: center 84%;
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

.hud-slot-cell__slot-tag--resolving {
  border-color: rgba(245, 198, 92, 0.72);
  color: #ffe8a8;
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

.hud-slot-cell__stat {
  padding: 0 4px;
  border-radius: 3px;
  background: rgba(12, 16, 24, 0.9);
  border: 1px solid rgba(214, 104, 96, 0.56);
  color: #ffe2dc;
  font-size: 0.6rem;
  font-weight: 800;
  line-height: 1.35;
}

/* TokenPool is sized for full cards; shrink it to fit the tile's top row. */
.hud-slot-cell__tokens {
  --pool-token-width: 16px;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  font-size: 0.6rem;
  pointer-events: auto;
}

.hud-slot-cell__tokens :deep(.token-pool--clumped) {
  --token-size: 16px !important;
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

.hud-slot-cell__soak--attack {
  border-color: rgba(214, 104, 96, 0.45);
  color: #ffc2ba;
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
</style>
