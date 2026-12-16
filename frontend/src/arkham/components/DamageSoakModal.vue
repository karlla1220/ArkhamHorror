<script lang="ts" setup>
import FocusStage from '@/arkham/components/FocusStage.vue'
import { computed, inject, ref, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { cardArt, cardImage, portraitThumb, thumbOf } from '@/arkham/cardImages'
import { useActionHub } from '@/arkham/composables/useActionHub'
import { useBoardHighlight } from '@/arkham/composables/useBoardHighlight'
import { imgsrc } from '@/arkham/helpers'
import { assetWillBeDefeated } from '@/arkham/assetDefeat'
import WillBeDefeatedStamp from '@/arkham/components/WillBeDefeatedStamp.vue'
import {
  formatChoiceTitle,
  lookupCardName,
  resolveEntityDisplayName,
  resolveEntityOverlayImageId,
  resolveEntityThumbnailUrl,
} from '@/arkham/interpreter/choiceDisplay'
import { choicesOf } from '@/arkham/interpreter'
import { localizedInvestigatorName } from '@/arkham/investigatorName'
import type { Game } from '@/arkham/types/Game'
import { useDbCardStore } from '@/stores/dbCards'

const props = defineProps<{
  game: Game
  playerId: string
}>()

const emit = defineEmits<{
  choose: [index: number]
}>()

const { t } = useI18n()
const dbCards = useDbCardStore()
const { hub } = useActionHub(
  () => props.game,
  () => props.playerId,
)
const highlight = useBoardHighlight()

const uiLock = inject<Ref<boolean>>('uiLock', ref(false))

const damageSummary = computed(() => hub.value.damageAssignment)
const visible = computed(
  () => !uiLock.value && hub.value.surface === 'damageAssignment' && damageSummary.value !== null,
)

interface SoakRecipient {
  key: string
  kind: 'investigator' | 'asset'
  entityId: string
  name: string
  image: string | null
  overlayId: string | undefined
  /** Placed before this assignment, and dealt by it but not placed until it is done. */
  damage: number
  assignedDamage: number
  maxHealth: number | null
  horror: number
  assignedHorror: number
  maxSanity: number | null
  damageChoiceIndex: number | null
  horrorChoiceIndex: number | null
  horrorAllChoiceIndex: number | null
}

function investigatorRecipient(id: string): SoakRecipient {
  const inv = props.game.investigators?.[id]
  return {
    key: `inv:${id}`,
    kind: 'investigator',
    entityId: id,
    name: inv?.name?.title ? localizedInvestigatorName(inv.name.title) : id,
    image: inv ? portraitThumb(inv.cardCode, '', 130) : null,
    overlayId: inv ? cardArt(inv.cardCode) : undefined,
    damage: inv?.tokens?.Damage ?? 0,
    assignedDamage: inv?.assignedHealthDamage ?? 0,
    maxHealth: inv?.health ?? null,
    horror: inv?.tokens?.Horror ?? 0,
    assignedHorror: inv?.assignedSanityDamage ?? 0,
    maxSanity: inv?.sanity ?? null,
    damageChoiceIndex: null,
    horrorChoiceIndex: null,
    horrorAllChoiceIndex: null,
  }
}

function assetRecipient(id: string): SoakRecipient {
  const asset = props.game.assets?.[id]
  return {
    key: `asset:${id}`,
    kind: 'asset',
    entityId: id,
    name: asset ? lookupCardName(dbCards, asset.cardCode, asset.cardCode) : id,
    image: asset ? cardImage(asset.cardCode) : null,
    overlayId: asset ? cardArt(asset.cardCode) : undefined,
    damage: asset?.tokens?.Damage ?? 0,
    assignedDamage: asset?.assignedHealthDamage ?? 0,
    maxHealth: asset ? (asset.modifiedHealth ?? asset.health) : null,
    horror: asset?.tokens?.Horror ?? 0,
    assignedHorror: asset?.assignedSanityDamage ?? 0,
    maxSanity: asset ? (asset.modifiedSanity ?? asset.sanity) : null,
    damageChoiceIndex: null,
    horrorChoiceIndex: null,
    horrorAllChoiceIndex: null,
  }
}

/* The recipients as the commit grid is drawn (SkillTestFocusModal: every card that is in or can
 * go in, its button on only while offered): read from state, so a pick never adds or drops a card.
 * The seat's investigator and every asset it controls that has health or sanity, then any other
 * card a choice names (another's ally); the choices only switch buttons on. Order is state's own
 * (the investigator, then assets by name, then id), never which choices are left. */
const recipients = computed<SoakRecipient[]>(() => {
  const summary = damageSummary.value
  if (!summary) return []

  const map = new Map<string, SoakRecipient>()
  const self = hub.value.investigatorId
  if (self && props.game.investigators?.[self]) map.set(`inv:${self}`, investigatorRecipient(self))
  for (const asset of Object.values(props.game.assets ?? {})) {
    if (self && asset.controller === self && (asset.health !== null || asset.sanity !== null)) {
      map.set(`asset:${asset.id}`, assetRecipient(asset.id))
    }
  }

  for (const item of choicesOf(hub.value, 'soak')) {
    // A soak choice names an investigator or an asset and a damage or horror token.
    const target = item.targetRef
    if (!target) continue
    const key = `${target.kind === 'investigator' ? 'inv' : 'asset'}:${target.id}`
    let rec = map.get(key)
    if (!rec) {
      rec = target.kind === 'investigator' ? investigatorRecipient(target.id) : assetRecipient(target.id)
      map.set(key, rec)
    }
    if (item.auxiliary && rec.kind === 'investigator') {
      // AuxiliaryHorrorLabel = "assign all remaining horror here"; keep it apart from the +1 choice
      if (item.tokenType === 'HorrorToken') rec.horrorAllChoiceIndex = item.index
    } else {
      if (item.tokenType === 'DamageToken') rec.damageChoiceIndex = item.index
      if (item.tokenType === 'HorrorToken') rec.horrorChoiceIndex = item.index
    }
  }

  const rank = (r: SoakRecipient) => (r.kind === 'investigator' ? (r.entityId === self ? 0 : 1) : 2)
  return Array.from(map.values()).sort(
    (a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name) || a.entityId.localeCompare(b.entityId),
  )
})

/* Health and sanity count what is left, as the HUD does: a token per point left, the ones this
 * assignment takes blinking (dealt, not placed until it is done, so a reload shows them the same),
 * then an empty slot per point already lost. */
type Slot = 'left' | 'going' | 'lost'
interface Meter { kind: 'health' | 'sanity'; max: number; left: number; slots: Slot[] }
function meter(kind: Meter['kind'], max: number | null, placed: number, assigned: number): Meter | null {
  if (max === null) return null
  const lost = Math.min(placed, max)
  const going = Math.min(assigned, max - lost)
  const left = max - lost - going
  const slots: Slot[] = [
    ...Array<Slot>(left).fill('left'),
    ...Array<Slot>(going).fill('going'),
    ...Array<Slot>(lost).fill('lost'),
  ]
  return { kind, max, left, slots }
}
const meters = (rec: SoakRecipient) =>
  [
    meter('health', rec.maxHealth, rec.damage, rec.assignedDamage),
    meter('sanity', rec.maxSanity, rec.horror, rec.assignedHorror),
  ].filter((m): m is Meter => m !== null)
// An asset this assignment already defeats: the HUD's and the board card's one rule (assetWillBeDefeated,
// which knows CannotBeDefeated and the spirits). An investigator has no such rule shared yet, so it
// is read off its meters: nothing left of one once this assignment is placed.
const willFall = (rec: SoakRecipient) => {
  if (rec.kind === 'asset') {
    const asset = props.game.assets?.[rec.entityId]
    return asset ? assetWillBeDefeated(asset) : false
  }
  return meters(rec).some((m) => m.left === 0 && m.slots.includes('going'))
}
// One point left: the next token takes the last.
const lastOne = (m: Meter | undefined) => m?.left === 1

const tokenArt = { health: imgsrc('tokens/damage-token.png'), sanity: imgsrc('tokens/horror-token.png') }
const slotArt = {
  '--token-health': `url(${tokenArt.health})`,
  '--token-sanity': `url(${tokenArt.sanity})`,
  '--line-health': `url(${imgsrc('icons/health-icon.png')})`,
  '--line-sanity': `url(${imgsrc('icons/horror-icon.png')})`,
}
// The tokens still to place, drawn as a stack (at most a few: the number says the rest).
const STACK_MAX = 5
const poolStacks = computed(() => {
  const d = damageSummary.value
  if (!d) return []
  // Both kinds always, an empty one faded: the head does not move when one runs out.
  return [
    { kind: 'health' as const, count: d.damage },
    { kind: 'sanity' as const, count: d.horror },
  ]
})

const effectiveSourceRef = computed(() => hub.value.promptSourceRef)

const sourceName = computed(() =>
  resolveEntityDisplayName(props.game, dbCards, effectiveSourceRef.value, t),
)
const sourceThumb = computed(() =>
  resolveEntityThumbnailUrl(props.game, effectiveSourceRef.value),
)
const sourceOverlay = computed(() =>
  resolveEntityOverlayImageId(props.game, effectiveSourceRef.value),
)

const modalHeading = computed(() => {
  if (sourceName.value) {
    return t('hud.damage.titleWithSource', { source: sourceName.value })
  }
  return t('hud.damage.defaultTitle')
})
// As a reveal's head: what happens above, the card it comes from as the title.
const eyebrow = computed(() => (sourceName.value ? t('hud.damage.defaultTitle') : undefined))
const title = computed(() => sourceName.value || t('hud.damage.defaultTitle'))

const doneChoice = computed(() => (damageSummary.value ? hub.value.allChoices.find((c) => c.isSkipOrDone) ?? null : null))

function pick(index: number) {
  highlight.clearHover()
  emit('choose', index)
}
</script>

<template>
  <!-- The scenario acting on you, drawn as a reveal or a forced trigger is: the board steps back,
       the card it comes from in a red halo on the left, the recipients beside it. -->
  <FocusStage
    v-if="visible && damageSummary"
    class="damage-soak-backdrop"
    variant="scene"
    tone="threat"
    :z="960"
    :label="modalHeading"
    :eyebrow="eyebrow"
    :title="title"
    :card-code="effectiveSourceRef?.cardCode ?? null"
    :game="game"
    :question="game.question?.[playerId]"
  >
    <!-- the whole card, not the scene card: the player needs its text to choose where damage goes -->
    <template v-if="sourceThumb" #card>
      <div class="soak-card-pane">
        <img
          :src="sourceThumb"
          :data-image-id="sourceOverlay"
          data-card-overlay-above="true"
          alt=""
          class="soak-source-card"
          draggable="false"
        />
      </div>
    </template>
    <template #heading>
      <div class="soak-pool" :aria-label="t('hud.damage.pool')">
        <span class="soak-pool__label">{{ t('hud.damage.pool') }}</span>
        <span
          v-for="p in poolStacks"
          :key="p.kind"
          class="soak-stack"
          :class="[`soak-stack--${p.kind}`, { 'soak-stack--empty': p.count === 0 }]"
          :aria-label="t(p.kind === 'health' ? 'hud.damage.remainingDamage' : 'hud.damage.remainingHorror', { count: p.count })"
        >
          <img v-for="i in Math.max(1, Math.min(p.count, STACK_MAX))" :key="i" :src="tokenArt[p.kind]" alt="" />
          <b>{{ p.count }}</b>
        </span>
      </div>
    </template>

    <p class="soak-hint">{{ t('hud.damage.hint') }}</p>

    <div class="soak-recipients" :style="slotArt">
      <div
        v-for="rec in recipients"
        :key="rec.key"
        class="recipient-card"
        :class="[`recipient-card--${rec.kind}`, { 'recipient-card--falls': willFall(rec) }]"
        @mouseenter="highlight.setHoverIds([rec.entityId])"
        @mouseleave="highlight.clearHover()"
      >
        <div class="recipient-card__top">
          <span class="recipient-card__art">
            <img
              v-if="rec.image"
              :src="thumbOf(rec.image, 120)"
              :data-image-id="rec.overlayId"
              data-card-overlay-above="true"
              alt=""
              class="recipient-card__img"
              draggable="false"
            />
            <!-- the HUD tile's stamp, across the card as there -->
            <WillBeDefeatedStamp v-if="willFall(rec)" class="recipient-card__falls" />
          </span>
          <div class="recipient-card__who">
            <div class="recipient-card__role">
              {{ rec.kind === 'investigator' ? t('hud.damage.kindInvestigator') : t('hud.damage.kindAsset') }}
            </div>
            <div class="recipient-card__name">{{ rec.name }}</div>
          </div>
        </div>

        <div v-for="m in meters(rec)" :key="m.kind" class="meter" :class="`meter--${m.kind}`">
          <span class="meter__left" :class="{ 'meter__left--zero': m.left === 0 }">{{ m.left }}<small>/{{ m.max }}</small></span>
          <span class="meter__track">
            <span v-for="(slot, i) in m.slots" :key="i" class="meter__slot" :class="`meter__slot--${slot}`" />
          </span>
        </div>

        <div class="recipient-card__actions">
          <!-- Kept in place, disabled, once the engine no longer offers it (nothing left to place, or
               this one full): the card's layout only changes when the question does. -->
          <button
            v-if="rec.maxHealth !== null || rec.damageChoiceIndex !== null"
            type="button"
            class="assign-btn assign-btn--damage"
            :disabled="rec.damageChoiceIndex === null"
            @click="rec.damageChoiceIndex !== null && pick(rec.damageChoiceIndex)"
          >
            <img :src="tokenArt.health" alt="" />{{ t('hud.damage.addDamage') }}
            <span v-if="lastOne(meters(rec).find((m) => m.kind === 'health'))" class="assign-btn__last">{{ t('hud.damage.last') }}</span>
          </button>
          <button
            v-if="rec.maxSanity !== null || rec.horrorChoiceIndex !== null"
            type="button"
            class="assign-btn assign-btn--horror"
            :disabled="rec.horrorChoiceIndex === null"
            @click="rec.horrorChoiceIndex !== null && pick(rec.horrorChoiceIndex)"
          >
            <img :src="tokenArt.sanity" alt="" />{{ t('hud.damage.addHorror') }}
            <span v-if="lastOne(meters(rec).find((m) => m.kind === 'sanity'))" class="assign-btn__last">{{ t('hud.damage.last') }}</span>
          </button>
          <!-- The investigator's own: there while it can take horror, off once none is left. -->
          <button
            v-if="rec.kind === 'investigator' && rec.entityId === hub.investigatorId && (rec.maxSanity !== null || rec.horrorAllChoiceIndex !== null)"
            type="button"
            class="assign-btn assign-btn--horror assign-btn--all"
            :disabled="rec.horrorAllChoiceIndex === null"
            @click="rec.horrorAllChoiceIndex !== null && pick(rec.horrorAllChoiceIndex)"
          >
            {{ t('resourcesAria.assignAllHorror') }}
          </button>
        </div>
      </div>
    </div>

    <template v-if="doneChoice" #actions>
      <div class="soak-footer">
        <button type="button" class="fs-primary soak-done" @click="pick(doneChoice.index)">
          {{ formatChoiceTitle(doneChoice, game, dbCards, t) }}
        </button>
      </div>
    </template>
  </FocusStage>
</template>

<style scoped>
/* As the reveal's and the forced trigger's threat card: a static red halo and a red ring. */
.soak-card-pane {
  position: relative;
  isolation: isolate;
  display: flex;
}
.soak-card-pane::before {
  content: '';
  position: absolute;
  inset: -44px -48px;
  z-index: -1;
  background: radial-gradient(
    closest-side,
    color-mix(in oklch, var(--threat) 55%, transparent) 30%,
    rgba(0, 0, 0, 0.74) 64%,
    transparent 100%
  );
  pointer-events: none;
}
.soak-source-card {
  display: block;
  width: 260px;
  height: auto;
  border-radius: 14px;
  border: 2px solid var(--threat);
  box-shadow: 0 6px 14px rgba(0, 0, 0, 0.55);
}

/* The tokens still to place, as a small stack each, one fewer for every one placed. */
.soak-pool {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 14px;
  margin-top: 4px;
}
.soak-pool__label {
  font-size: 0.8rem;
  color: var(--gothic-brass);
}
/* A fixed slot each, the tokens overlapping in it: a stack that shrinks moves nothing beside it. */
.soak-stack {
  display: inline-flex;
  align-items: center;
  width: 118px;
}
.soak-stack--sanity {
  width: 140px;
}
.soak-stack img {
  width: auto;
  height: 26px;
  filter: drop-shadow(0 2px 3px rgba(0, 0, 0, 0.6));
}
.soak-stack img + img {
  margin-left: -9px;
}
.soak-stack--sanity img {
  height: 22px;
}
.soak-stack--empty {
  opacity: 0.3;
  filter: grayscale(1);
}
.soak-stack b {
  margin-left: 6px;
  font: 400 1.3rem / 1 Arkham, Georgia, serif;
  font-variant-numeric: lining-nums tabular-nums;
}

.soak-hint {
  margin: 0;
  font-size: 0.86rem;
  color: var(--gothic-brass);
  text-align: left;
  word-break: keep-all;
}

.soak-recipients {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  overflow-y: auto;
  padding: 2px;
}

/* Dark glass with a brass edge, as the reveal's stat line: the scene is dark, and the kind of
   each meter and button is told by its token, not by a red or blue panel. */
.recipient-card {
  width: 214px;
  padding: 10px;
  border-radius: 10px;
  border: 1px solid var(--gothic-brass-subtle);
  background:
    radial-gradient(ellipse 90% 60% at 50% 0%, rgba(255, 186, 104, 0.08), transparent 70%),
    linear-gradient(180deg, var(--gothic-obsidian-top), var(--gothic-obsidian-bottom));
  color: #eadfc6;
  text-shadow: none;
  position: relative;
  transition: border-color 0.15s ease;
  display: flex;
  flex-direction: column;
  gap: 7px;
  box-shadow: 0 8px 20px rgba(0, 0, 0, 0.45);
}
/* Nothing left once this assignment is placed: the card is marked as going. */
.recipient-card--falls {
  border-color: var(--threat);
  box-shadow: 0 0 0 1px var(--threat), 0 0 18px color-mix(in oklch, var(--threat) 55%, transparent), 0 8px 20px rgba(0, 0, 0, 0.45);
}

.recipient-card__top {
  display: flex;
  gap: 9px;
  align-items: center;
}
.recipient-card__img {
  width: 52px;
  height: 66px;
  object-fit: cover;
  border-radius: 5px;
  border: 1px solid var(--gothic-brass-subtle);
}
.recipient-card__who {
  min-width: 0;
}
.recipient-card:hover {
  border-color: var(--gothic-brass-strong);
}
.recipient-card__role {
  font-size: 0.68rem;
  font-weight: 700;
  color: var(--gothic-brass);
}
.recipient-card__name {
  font-size: 0.9rem;
  font-weight: 800;
  line-height: 1.25;
  word-break: keep-all;
}
.recipient-card__art {
  position: relative;
  flex: 0 0 auto;
  display: flex;
}
/* Across the card's lower part, as on the HUD tile; out of the flow, so nothing moves. */
.recipient-card__falls {
  position: absolute;
  top: 68%;
  left: 50%;
  translate: -50% -50%;
  z-index: 1;
}

/* A meter: what is left in Arkham, then a slot per point on an obsidian strip. */
.meter {
  --slot-w: 16px;
  --slot-h: 20px;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
/* Whole pixels: a fractional slot (the horror token's scale, 20.6 x 16.8) rounds differently
   slot by slot and the tokens alternated in size. 21 x 17 is the horror token's 236 x 192. */
.meter--sanity {
  --slot-w: 21px;
  --slot-h: 17px;
}
.meter__left {
  font: 400 1.4rem / 1 Arkham, Georgia, serif;
  font-variant-numeric: lining-nums tabular-nums;
}
.meter__left small {
  font-size: 0.68em;
  opacity: 0.6;
}
.meter__left--zero { color: var(--threat) !important; }

.meter__track {
  align-self: flex-start;
  display: flex;
  flex-wrap: wrap;
  gap: 2px;
  padding: 4px 8px;
  border-radius: 4px;
  /* a groove cut into the panel, lit from below as by the candle */
  background:
    radial-gradient(ellipse at 50% 130%, rgba(255, 170, 80, 0.16), transparent 60%),
    rgba(0, 0, 0, 0.38);
  box-shadow:
    inset 0 1px 3px rgba(0, 0, 0, 0.7),
    inset 0 0 0 1px var(--gothic-brass-subtle);
}
.meter__slot {
  width: var(--slot-w);
  height: var(--slot-h);
  background: center / contain no-repeat;
}
.meter--health .meter__slot--left,
.meter--health .meter__slot--going {
  background-image: var(--token-health);
}
.meter--sanity .meter__slot--left,
.meter--sanity .meter__slot--going {
  background-image: var(--token-sanity);
}
/* Dealt by this assignment, not placed until it is done: it blinks, as an enemy bar's pending cells. */
.meter__slot--going {
  animation: soak-going 0.9s ease-in-out infinite;
}
@keyframes soak-going {
  50% { opacity: 0.15; }
}
/* Lost: the kind's line drawing, pale on the dark strip. */
.meter__slot--lost {
  background: #d8c7b0;
  opacity: 0.5;
  mask: var(--line-health) center / contain no-repeat;
}
.meter--sanity .meter__slot--lost {
  background: #c4c1ba;
  mask-image: var(--line-sanity);
}

.recipient-card__actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
}
.assign-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  position: relative;
  height: 40px;
  padding: 0 6px;
  white-space: nowrap;
  border-radius: 7px;
  font-size: 0.82rem;
  font-weight: 800;
  cursor: pointer;
  border: 1px solid var(--gothic-brass-subtle);
  background: var(--gothic-btn-bg);
  color: #eadfc6;
  transition: transform 0.12s ease, background 0.12s ease, border-color 0.12s ease;
}
.assign-btn img {
  width: auto;
  height: 22px;
}
.assign-btn--horror img {
  height: 18px;
}
.assign-btn:disabled {
  opacity: 0.35;
  cursor: default;
}
.assign-btn:hover:not(:disabled) {
  transform: translateY(-1px);
  background: var(--gothic-btn-hover);
  border-color: var(--gothic-brass-strong);
}
.assign-btn--all {
  grid-column: 1 / -1;
  height: 34px;
  font-size: 0.78rem;
}
/* A badge on the corner, over the edge: it never changes the button's size. */
.assign-btn__last {
  position: absolute;
  top: -8px;
  right: -4px;
  line-height: 16px;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.6);
  padding: 0 6px;
  border-radius: 99px;
  background: color-mix(in oklch, var(--threat) 70%, black);
  color: #fff3ec;
  font-size: 0.7rem;
  font-weight: 600;
}

.soak-done {
  min-width: 170px;
}

@media (prefers-reduced-motion: reduce) {
  .meter__slot--going { animation: none; opacity: 0.45; }
}

@media (max-width: 1100px) {
  .soak-source-card { width: 200px; }
}
/* A phone: the card stands above (FocusStage), small; two recipients side by side, smaller slots. */
@media (max-width: 640px) {
  .soak-source-card { width: 110px; }
  .soak-card-pane::before { inset: -20px -24px; }
  .soak-recipients { justify-content: center; }
  .recipient-card { width: calc(50% - 6px); min-width: 158px; padding: 8px; }
  .meter { --slot-w: 12px; --slot-h: 15px; }
  .meter--sanity { --slot-w: 16px; --slot-h: 13px; }
  .meter__track { padding: 3px 5px; gap: 1px; }
  .recipient-card__img { width: 40px; height: 51px; }
  .recipient-card__actions { grid-template-columns: 1fr; }
}
</style>
