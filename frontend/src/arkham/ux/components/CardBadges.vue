<script setup lang="ts">
/* What is on a card in play, drawn on its enlarged face (the phone's card view, a mouse's hover
 * preview) where it hides no text. A number the card prints is replaced where it is printed: a
 * place's shroud and clues by the map's discs, an asset's health and sanity by its meters (meterText). The
 * rest stands together on the picture, which an enemy prints under its text and others above it.
 * Laid over the card by its parent (position: relative); sizes are in card widths (cqw). */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import ModifierGlyph from '@/arkham/ux/components/ModifierGlyph.vue'
import SceneLocationDisc from '@/arkham/ux/components/SceneLocationDisc.vue'
import WillBeDefeatedStamp from '@/arkham/ux/components/WillBeDefeatedStamp.vue'
import { keyToImage } from '@/arkham/ux/components/Key.vue'
import { sealToImage } from '@/arkham/ux/components/Seal.vue'
import { tokenConfig } from '@/arkham/ux/components/TokenPool.vue'
import { poolItemImage } from '@/arkham/ux/components/PoolItem.vue'
import { cardImage, thumbOf } from '@/arkham/cardImages'
import { imgsrc } from '@/arkham/helpers'
import { sceneSeed } from '@/arkham/sceneDisc'
import { useIconSvg } from '@/arkham/useIcons'
import { chaosTokenImage } from '@/arkham/types/ChaosToken'
import type { Token } from '@/arkham/types/Token'
import { meterText, type CardState, type Meter } from '@/arkham/cardState'
import { useCardStore } from '@/stores/cards'
import { useSettings } from '@/stores/settings'

const props = defineProps<{
  state: CardState
  entityId: string
  /** Drawn on its side: the printed numbers are not where an upright card has them. */
  sideways?: boolean
}>()
const { t, te } = useI18n()
const cardStore = useCardStore()
const settings = useSettings()

const onPrint = computed(() => props.state.front && !props.sideways)
const name = (token: Token) => (te(`token.${token}`) ? t(`token.${token}`) : (tokenConfig(token).tooltip ?? token))

type Item = { key: string; label: string; image?: string; svg?: string | null; text?: string }
const meterItem = (key: 'damage' | 'horror', m: Meter): Item => ({
  key,
  label: name(key === 'damage' ? 'Damage' : 'Horror'),
  image: imgsrc(`tokens/${key}-token.png`),
  text: meterText(m, settings.showDamageTaken),
})
const meters = computed(() => [
  ...(props.state.health ? [{ item: meterItem('damage', props.state.health), m: props.state.health }] : []),
  ...(props.state.sanity ? [{ item: meterItem('horror', props.state.sanity), m: props.state.sanity }] : []),
])
// An asset's meters stand over its printed ones; until something is on them the print is right.
const printedMeters = computed(() => props.state.kind === 'asset' && onPrint.value)
const slots = computed(() => (printedMeters.value ? meters.value.filter(({ m }) => m.taken > 0 || m.changed) : []))
const discs = computed(() => (onPrint.value ? props.state.place : null))

// A card that prints uses shows them when they are spent, too.
const spent = computed<[Token, number][]>(() => {
  const use = cardStore.cards.find((d) => d.cardCode === props.state.code)?.uses?.type as Token | undefined
  return props.state.kind === 'asset' && use && !props.state.tokens.some(([token]) => token === use) ? [[use, 0]] : []
})
const items = computed<Item[]>(() => {
  const s = props.state
  const list: Item[] = printedMeters.value ? [] : meters.value.map(({ item }) => item)
  if (s.place && !discs.value && s.place.clues > 0) list.push({ key: 'clues', label: name('Clue'), image: poolItemImage('clue'), text: `${s.place.clues}` })
  for (const [token, n] of [...s.tokens, ...spent.value]) {
    const config = tokenConfig(token)
    list.push({ key: token, label: name(token), image: config.image ?? poolItemImage(config.type), svg: useIconSvg(token, name(token)), text: `${n}` })
  }
  // As the board's pool draws these two (Location.vue).
  if (s.breaches > 0) list.push({ key: 'breaches', label: '', image: poolItemImage('resource'), text: `${s.breaches}` })
  if (s.lit) list.push({ key: 'lit', label: '', image: poolItemImage('resource'), text: '1' })
  if (s.flood) list.push({ key: 'flood', label: '', image: imgsrc(`tokens/${s.flood === 'FullyFlooded' ? 'fully' : 'partially'}-flooded.png`) })
  s.sealed.forEach((c) => list.push({ key: `sealed-${c.id}`, label: '', image: chaosTokenImage(c.face) }))
  s.keys.forEach((k, i) => list.push({ key: `key-${i}`, label: '', image: keyToImage(k) }))
  s.seals.forEach((x) => list.push({ key: x.sealKind, label: '', image: sealToImage(x) }))
  if (s.under > 0) list.push({ key: 'under', label: t('gameUi.cardsUnderneath'), image: poolItemImage('card'), text: `${s.under}` })
  return list
})
const count = computed(() => items.value.length + props.state.stats.length + props.state.attached.length + (props.state.jammed ? 1 : 0))
</script>

<template>
  <div class="card-badges" :class="[`card-badges--${state.kind}`, { 'card-badges--many': count > 4 }]">
    <template v-if="discs">
      <SceneLocationDisc v-if="discs.shroud !== null" kind="shroud" :value="discs.shroud" :seed="sceneSeed(entityId)" class="card-badges__disc" />
      <SceneLocationDisc kind="clues" :value="discs.clues" :seed="sceneSeed(entityId)" class="card-badges__disc card-badges__disc--clues" />
    </template>
    <span v-for="{ item } in slots" :key="item.key" class="card-badge card-badges__print" :class="[`card-badges__print--${item.key}`, `card-badge--${item.key}`]" role="img" :aria-label="`${item.label} ${item.text}`">
      <img :src="item.image" alt="" /><b>{{ item.text }}</b>
    </span>

    <div class="card-badges__cluster">
      <div v-if="state.exhausted || state.doomed" class="card-badges__stamps">
        <span v-if="state.exhausted" class="card-badges__stamp">{{ t('hud.investigatorHud.exhaustedShort') }}</span>
        <WillBeDefeatedStamp v-if="state.doomed" class="card-badges__stamp--doomed" />
      </div>
      <span v-for="item in items" :key="item.key" class="card-badge" :class="`card-badge--${item.key.toLowerCase()}`" role="img" :aria-label="`${item.label} ${item.text ?? ''}`.trim() || undefined">
        <span v-if="item.svg" class="card-badge__coin" v-html="item.svg" />
        <img v-else :src="item.image" alt="" />
        <b v-if="item.text">{{ item.text }}</b>
      </span>
      <span v-if="state.jammed" class="card-badge"><span class="card-badge__coin"><font-awesome-icon :icon="['fas', 'wrench']" /></span></span>
      <span v-for="r in state.stats" :key="r.key" class="card-badge" role="img" :aria-label="`${t(`modifierTag.${r.labelKey}`)} ${r.printed} → ${r.modified}`">
        <span class="card-badge__coin"><ModifierGlyph :glyph="r.glyph" /></span>
        <b :class="r.modified > r.printed ? 'card-badge__up' : 'card-badge__down'">{{ r.modified }}</b>
      </span>
      <img v-for="a in state.attached" :key="a.id" :src="thumbOf(cardImage(a.code), 150)" alt="" class="card-badges__attached" />
    </div>
  </div>
</template>

<style scoped>
.card-badges {
  --badge: 18cqw;
  position: absolute;
  inset: 0;
  container-type: inline-size;
  pointer-events: none;
}
.card-badges__cluster {
  position: absolute;
  top: 31%;
  left: 4%;
  right: 4%;
  transform: translateY(-50%);
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  align-items: center;
  gap: 3cqw 2cqw;
}
.card-badges--enemy .card-badges__cluster,
.card-badges--story .card-badges__cluster {
  top: 80%;
}
/* More than one row holds: smaller, so the second row stays on the picture. */
.card-badges--many .card-badges__cluster {
  --badge: 14.5cqw;
}

/* Over the printed values: centres 67 / 680 by 559 of a 750x1050 card for a place's, 325 / 435 by
   963 for health and sanity, the two a little apart so their numbers clear each other. */
.card-badges__disc {
  top: 53.2%;
  left: 8.9%;
  translate: -50% -50%;
}
.card-badges__disc--clues {
  left: 90.7%;
}
.card-badge.card-badges__print {
  position: absolute;
  top: 91.2%;
  translate: -50% -50%;
}
.card-badges__print--damage {
  left: 40%;
}
.card-badges__print--horror {
  left: 61.5%;
}

.card-badge {
  position: relative;
  display: grid;
  place-items: center;
  width: var(--badge);
  height: var(--badge);
  filter: drop-shadow(0 1cqw 1.6cqw rgba(0, 0, 0, 0.85));
}
.card-badge > img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}
/* The damage token stands the badge's height; the horror token keeps its scale (tokens.css). */
.card-badge--damage,
.card-badge--horror {
  width: auto;
}
.card-badge--damage > img {
  width: auto;
  height: var(--badge);
}
.card-badge--horror > img {
  width: auto;
  height: calc(var(--badge) * var(--horror-token-height));
}
/* A use with no token art of its own: its icon on a dark coin. */
.card-badge__coin {
  display: grid;
  place-items: center;
  width: 92%;
  height: 92%;
  border-radius: 50%;
  background: var(--gothic-btn-bg);
  box-shadow: inset 0 0 0 0.6cqw var(--gothic-brass);
  color: var(--gothic-gold-bright);
  font-size: calc(var(--badge) * 0.5);
  line-height: 1;
}
.card-badge b {
  position: absolute;
  right: -6%;
  bottom: -12%;
  min-width: 8cqw;
  padding: 1cqw 1.8cqw 0.7cqw;
  border-radius: 999px;
  background: rgba(8, 9, 13, 0.96);
  box-shadow: 0 0 0 0.35cqw var(--gothic-brass);
  color: var(--gothic-gold-bright);
  font: 400 max(13px, calc(var(--badge) * 0.39)) / 1 Arkham;
  text-align: center;
  white-space: nowrap;
}
.card-badge b.card-badge__up {
  color: #6fd3bf;
}
.card-badge b.card-badge__down {
  color: #e8a33d;
}
.card-badges__attached {
  width: calc(var(--badge) * 0.68);
  border-radius: 1cqw;
  box-shadow: 0 0 0 0.35cqw var(--gothic-brass), 0 1cqw 2.6cqw rgba(0, 0, 0, 0.8);
}
/* A row of its own over the tokens. */
.card-badges__stamps {
  flex: 1 0 100%;
  display: flex;
  justify-content: center;
  gap: 3cqw;
}
.card-badges__stamp,
.card-badges__stamp--doomed {
  font-size: 5.6cqw;
}
.card-badges__stamp {
  padding: 0.6cqw 3.2cqw 0.4cqw;
  border: 0.6cqw solid rgba(217, 207, 184, 0.8);
  border-radius: 1.3cqw;
  background: rgba(8, 11, 18, 0.8);
  color: #e6dcc4;
  font-weight: 800;
  letter-spacing: 0.12em;
  white-space: nowrap;
  rotate: -8deg;
}
</style>
