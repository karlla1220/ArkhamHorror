<script lang="ts" setup>
import FocusStage from '@/arkham/ux/components/FocusStage.vue'
import PlaybackFx from '@/arkham/ux/components/PlaybackFx.vue'
import { BURST_MS } from '@/arkham/ux/components/fx/fxTiming'
import SplitTokens from '@/arkham/ux/components/fx/SplitTokens.vue'
import { pileToken } from '@/arkham/ux/components/fx/splitTokens'
import { computed, inject, nextTick, onBeforeUnmount, ref, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { cardArt, cardImage, portraitThumb, thumbOf } from '@/arkham/cardImages'
import { useActionHub } from '@/arkham/composables/useActionHub'
import { useBoardHighlight } from '@/arkham/composables/useBoardHighlight'
import { useLogPlayback } from '@/arkham/composables/useLogPlayback'
import { imgsrc } from '@/arkham/helpers'
import { assetWillBeDefeated } from '@/arkham/assetDefeat'
import WillBeDefeatedStamp from '@/arkham/ux/components/WillBeDefeatedStamp.vue'
import {
  formatChoiceTitle,
  lookupCardName,
  resolveEntityDisplayName,
  resolveEntityOverlayImageId,
  resolveEntityThumbnailUrl,
} from '@/arkham/interpreter/choiceDisplay'
import { choicesOf } from '@/arkham/interpreter'
import { hitFxOf } from '@/arkham/interpreter/logPlayback'
import { interpretSeatOf } from '@/arkham/interpreter/interpretGameChoices'
import { logHead, logRef } from '@/arkham/logNews'
import { localizedInvestigatorName } from '@/arkham/investigatorName'
import { playHit, playSfx } from '@/arkham/sfx'
import type { Game } from '@/arkham/types/Game'
import type { LogEntry } from '@/arkham/types/GameLog'
import { useDbCardStore } from '@/stores/dbCards'
import { useSettings } from '@/stores/settings'

const props = defineProps<{
  game: Game
  playerId: string
}>()

const emit = defineEmits<{
  choose: [index: number]
}>()

const { t } = useI18n()
const dbCards = useDbCardStore()
const settings = useSettings()
const { hub } = useActionHub(
  () => props.game,
  () => props.playerId,
)
const highlight = useBoardHighlight()
const playback = useLogPlayback()

const uiLock = inject<Ref<boolean>>('uiLock', ref(false))
const beforeApply = inject<Set<(next: Game) => void>>('beforeApply', new Set())
const gameLog = inject<Ref<readonly LogEntry[]>>('gameLog', ref([]))

const DAMAGE_LOG_KEYS = new Set([
  'log.takesDamage',
  'log.takesDamageFrom',
  'log.takesHorror',
  'log.takesHorrorFrom',
  'log.takesDamageAndHorror',
  'log.takesDamageAndHorrorFrom',
])

const recipientsEl = ref<HTMLElement | null>(null)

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
}

interface ResolvingRecipient extends SoakRecipient {
  willFallAfter: boolean
}

interface ResolvingSnapshot {
  heading: string
  eyebrow: string | undefined
  title: string
  cardCode: string | null
  sourceThumb: string | null
  sourceOverlay: string | undefined
  recipients: ResolvingRecipient[]
}

const resolving = ref<ResolvingSnapshot | null>(null)
// A point landing on a card: n tells two in a row apart.
interface Hit { damage: number; horror: number; n: number }
// The FX and ring on the card; and what the newest hit put down (its tokens, its meter's cells).
const hits = ref<Record<string, Hit>>({})
const landed = ref<Record<string, Hit>>({})
const fallen = ref<ReadonlySet<string>>(new Set())
const soakLock = ref(false)
let timers: ReturnType<typeof setTimeout>[] = []

function setSoakLock(on: boolean) {
  if (on && !uiLock.value) uiLock.value = soakLock.value = true
  else if (!on && soakLock.value) uiLock.value = soakLock.value = false
}

function finishResolution() {
  for (const timer of timers) clearTimeout(timer)
  timers = []
  resolving.value = null
  hits.value = {}
  landed.value = {}
  fallen.value = new Set()
  setSoakLock(false)
}

const damageSummary = computed(() => hub.value.damageAssignment)
const visible = computed(
  () =>
    resolving.value !== null ||
    (!uiLock.value && hub.value.surface === 'damageAssignment' && damageSummary.value !== null),
)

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
    /* AuxiliaryHorrorLabel ("all the horror left on your investigator") is not drawn: a shortcut
     * for pressing 공포 that many times, offered only now and then (DamageAny, two horror or more,
     * more than one target), with no damage twin. Drawn, it lengthened the investigator's card
     * alone and stood disabled through most attacks (the user's call, 2026-12-17). */
    if (item.auxiliary) continue
    if (item.tokenType === 'DamageToken') rec.damageChoiceIndex = item.index
    if (item.tokenType === 'HorrorToken') rec.horrorChoiceIndex = item.index
  }

  const rank = (r: SoakRecipient) => (r.kind === 'investigator' ? (r.entityId === self ? 0 : 1) : 2)
  return Array.from(map.values()).sort(
    (a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name) || a.entityId.localeCompare(b.entityId),
  )
})

const shownRecipients = computed<readonly (SoakRecipient | ResolvingRecipient)[]>(() =>
  resolving.value ? resolving.value.recipients : recipients.value,
)

/* Health and sanity count as the HUD does. What is left: a token per point left, then an empty slot
 * per point lost; the point landing now breaks. What was taken (settings.showDamageTaken): a token
 * per point taken, then the empty ones; the point landing now fills its slot. A point this
 * assignment has placed counts at once, its token on the card. */
type Slot = 'full' | 'breaking' | 'landing' | 'empty'
interface Meter {
  kind: 'health' | 'sanity'
  max: number
  left: number
  shown: number
  delta: number
  slots: Slot[]
}
function meter(kind: Meter['kind'], max: number | null, taken: number, hit: number): Meter | null {
  if (max === null) return null
  const lost = Math.min(taken, max)
  const fresh = Math.min(hit, lost)
  const left = max - lost
  const run = (n: number, slot: Slot) => Array<Slot>(n).fill(slot)
  const slots = settings.showDamageTaken
    ? [...run(lost - fresh, 'full'), ...run(fresh, 'landing'), ...run(left, 'empty')]
    : [...run(left, 'full'), ...run(fresh, 'breaking'), ...run(lost - fresh, 'empty')]
  return { kind, max, left, shown: settings.showDamageTaken ? taken : left, delta: fresh, slots }
}

const meters = (rec: SoakRecipient) => {
  const hit = landed.value[rec.key]
  return [
    meter('health', rec.maxHealth, rec.damage + rec.assignedDamage, hit?.damage ?? 0),
    meter('sanity', rec.maxSanity, rec.horror + rec.assignedHorror, hit?.horror ?? 0),
  ].filter((m): m is Meter => m !== null)
}
// This assignment takes the last of its health or sanity.
const emptied = (r: SoakRecipient) =>
  (r.maxHealth !== null && r.assignedDamage > 0 && r.damage + r.assignedDamage >= r.maxHealth) ||
  (r.maxSanity !== null && r.assignedHorror > 0 && r.horror + r.assignedHorror >= r.maxSanity)

// The tokens this assignment has put on a card: state's count, so an undo takes one off.
const pileOf = (rec: SoakRecipient) =>
  (['damage', 'horror'] as const).flatMap((kind) => {
    const count = kind === 'damage' ? rec.assignedDamage : rec.assignedHorror
    const fresh = landed.value[rec.key]?.[kind] ?? 0
    return Array.from({ length: count }, (_, k) =>
      pileToken(rec.entityId, rec.damage + rec.horror, kind, k, k >= count - fresh))
  })

// An asset this assignment already defeats: the HUD's and the board card's one rule (assetWillBeDefeated,
// which knows CannotBeDefeated and the spirits). An investigator has no such rule shared yet, so it
// is read off its meters: nothing left of one once this assignment is placed.
const willFall = (rec: SoakRecipient | ResolvingRecipient) => {
  if ('willFallAfter' in rec) return rec.willFallAfter
  if (rec.kind === 'asset') {
    const asset = props.game.assets?.[rec.entityId]
    return asset ? assetWillBeDefeated(asset) : false
  }
  return emptied(rec)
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
const STACK_MAX = 3
const poolStacks = computed(() => {
  if (resolving.value) {
    return [
      { kind: 'health' as const, count: 0 },
      { kind: 'sanity' as const, count: 0 },
    ]
  }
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
  resolving.value ? resolving.value.sourceThumb : resolveEntityThumbnailUrl(props.game, effectiveSourceRef.value),
)
const sourceOverlay = computed(() =>
  resolving.value ? resolving.value.sourceOverlay : resolveEntityOverlayImageId(props.game, effectiveSourceRef.value),
)
const sourceCardCode = computed(() =>
  resolving.value ? resolving.value.cardCode : (effectiveSourceRef.value?.cardCode ?? null),
)

// An explosion's points each go off on the card they are put on.
const hitKind = computed(() => hitFxOf(sourceCardCode.value))

const modalHeading = computed(() => {
  if (resolving.value) return resolving.value.heading
  if (sourceName.value) {
    return t('hud.damage.titleWithSource', { source: sourceName.value })
  }
  return t('hud.damage.defaultTitle')
})
// As a reveal's head: what happens above, the card it comes from as the title.
const eyebrow = computed(() =>
  resolving.value ? resolving.value.eyebrow : sourceName.value ? t('hud.damage.defaultTitle') : undefined,
)
const title = computed(() =>
  resolving.value ? resolving.value.title : sourceName.value || t('hud.damage.defaultTitle'),
)

const doneChoice = computed(() =>
  !resolving.value && damageSummary.value ? hub.value.allChoices.find((c) => c.isSkipOrDone) ?? null : null,
)

function recipientHitClasses(rec: SoakRecipient) {
  const h = hits.value[rec.key]
  if (!h) return null
  const dmg = h.damage > 0
  const hor = h.horror > 0
  return {
    'recipient-card--hit-dmg': dmg && !hor,
    'recipient-card--hit-hor': hor && !dmg,
    'recipient-card--hit-both': dmg && hor,
  }
}

/* Each point lands as it is placed (할당 피격): the hit is what the arriving state holds on a card
 * more than the one shown, so an undo (less) and a reload (nothing to compare) play none. The last
 * one holds uiLock (beforeApply, as SkillTestFocusModal holds it for the chaos-token draw) so it
 * is seen before the screen folds, with any asset it put down falling on its own card. That is read
 * off state too: the engine logs such an asset's discard, no damage and no defeat. The assignment's
 * own takesDamage / takesHorror rows are then told, so they are claimed in handledSeqs. */
const HIT_MS = 720
const FALL_AT_MS = 900
const FALL_MS = 700
const HOLD_MS = 900
let hitN = 0

const without = (m: Record<string, Hit>, key: string) => Object.fromEntries(Object.entries(m).filter(([k]) => k !== key))
function strike(key: string, damage: number, horror: number) {
  const hit = { damage, horror, n: ++hitN }
  landed.value = { ...landed.value, [key]: hit }
  // Vue proxies the stored hit. Compare its sequence so a second claw on
  // the same card restarts the wipe and its sound in the same render.
  const show = () => {
    if (landed.value[key]?.n !== hit.n) return
    hits.value = { ...hits.value, [key]: hit }
    void nextTick(() => {
      if (hits.value[key]?.n === hit.n) playHit(damage, horror, hitKind.value)
    })
  }
  if (hits.value[key]) {
    hits.value = without(hits.value, key)
    void nextTick(() => requestAnimationFrame(show))
  } else show()
  timers.push(setTimeout(() => {
    if (landed.value[key]?.n !== hit.n) return
    landed.value = without(landed.value, key)
    hits.value = without(hits.value, key)
  }, hitKind.value === 'blast' ? BURST_MS : HIT_MS))
}

// What `next` holds on this card more than `rec` shows; null once the card has left play.
function gained(rec: SoakRecipient, next: Game): { damage: number; horror: number } | null {
  const e = rec.kind === 'investigator' ? next.investigators?.[rec.entityId] : next.assets?.[rec.entityId]
  if (!e) return null
  return {
    damage: Math.max(0, (e.tokens?.Damage ?? 0) + e.assignedHealthDamage - rec.damage - rec.assignedDamage),
    horror: Math.max(0, (e.tokens?.Horror ?? 0) + e.assignedSanityDamage - rec.horror - rec.assignedHorror),
  }
}

// Set as the next state arrives, played as it is drawn: the hit and its token show in one render.
let arriving: { key: string; damage: number; horror: number }[] = []
// (The game prop is one live object, so its step is watched, not itself.)
watch(() => props.game.scenarioSteps, () => {
  for (const h of arriving) strike(h.key, h.damage, h.horror)
  arriving = []
})

// The button last pressed: where the last point went, when the card it went to has left play.
let pressed: { key: string; kind: 'damage' | 'horror' } | null = null

function onArrive(next: Game) {
  if (resolving.value || !recipientsEl.value || !damageSummary.value) return
  if (next.scenarioSteps <= props.game.scenarioSteps) return
  const shown = recipients.value
  const left = damageSummary.value
  const dealt = shown.map((r) => {
    const here = pressed?.key === r.key ? pressed.kind : null
    const got = gained(r, next) ?? { damage: here === 'damage' ? left.damage : 0, horror: here === 'horror' ? left.horror : 0 }
    return { r, ...got }
  })
  const hit = dealt.filter((d) => d.damage > 0 || d.horror > 0).map((d) => ({ key: d.r.key, damage: d.damage, horror: d.horror }))
  pressed = null
  /* Still this assignment: points are held as assigned until it is done. None held is the next one
   * (two attackers), asked in the same update and maybe word for word the same.
   * shortcut: an even split (DamageEvenly) places an asset's point at once, so it is held as a last
   * one each time; tell it apart if that ever feels slow. */
  const goesOn = interpretSeatOf(next, props.playerId).surface === 'damageAssignment'
    && [...Object.values(next.investigators), ...Object.values(next.assets)].some((e) => e.assignedHealthDamage > 0 || e.assignedSanityDamage > 0)
  if (goesOn) {
    arriving = hit
    return
  }
  // A reduced-motion seat reads the rows as the log plays them.
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return

  const snap: ResolvingRecipient[] = dealt.map(({ r, damage, horror }) => {
    const rec = {
      ...r,
      assignedDamage: r.assignedDamage + damage,
      assignedHorror: r.assignedHorror + horror,
      damageChoiceIndex: null,
      horrorChoiceIndex: null,
    }
    return { ...rec, willFallAfter: r.kind === 'asset' ? emptied(rec) && !next.assets?.[r.entityId] : emptied(rec) }
  })
  const falls = snap.filter((r) => r.kind === 'asset' && r.willFallAfter).map((r) => r.key)
  if (hit.length === 0 && falls.length === 0) return

  const lastSeq = gameLog.value.reduce((max, e) => Math.max(max, e.seq), -Infinity)
  const ids = new Set(shown.map((r) => r.entityId))
  for (const row of next.log) {
    if (row.tag !== 'LogRowStructured' || row.contents.seq <= lastSeq) continue
    const head = logHead(row.contents)
    if (!head || !DAMAGE_LOG_KEYS.has(head.contents[0])) continue
    const targetId = logRef(head.contents[1].target)?.entityId
    if (targetId && ids.has(targetId)) playback.handledSeqs.add(row.contents.seq)
  }

  resolving.value = {
    heading: modalHeading.value,
    eyebrow: eyebrow.value,
    title: title.value,
    cardCode: effectiveSourceRef.value?.cardCode ?? null,
    sourceThumb: sourceThumb.value,
    sourceOverlay: sourceOverlay.value,
    recipients: snap,
  }
  setSoakLock(true)
  for (const h of hit) strike(h.key, h.damage, h.horror)
  if (falls.length > 0) {
    timers.push(setTimeout(() => {
      fallen.value = new Set(falls)
      playSfx('loss')
    }, FALL_AT_MS))
  }
  timers.push(setTimeout(finishResolution, (falls.length > 0 ? FALL_AT_MS + FALL_MS : HIT_MS) + HOLD_MS))
}

beforeApply.add(onArrive)
onBeforeUnmount(() => {
  beforeApply.delete(onArrive)
  finishResolution()
})

function pick(index: number) {
  if (resolving.value) return
  const rec = recipients.value.find((r) => r.damageChoiceIndex === index || r.horrorChoiceIndex === index)
  pressed = rec ? { key: rec.key, kind: rec.damageChoiceIndex === index ? 'damage' : 'horror' } : null
  highlight.clearHover()
  emit('choose', index)
}
</script>

<template>
  <!-- The scenario acting on you, drawn as a reveal or a forced trigger is: the board steps back,
       the card it comes from in a red halo on the left, the recipients beside it. -->
  <FocusStage
    v-if="visible && (damageSummary || resolving)"
    class="damage-soak-backdrop"
    variant="scene"
    tone="threat"
    :z="960"
    :label="modalHeading"
    :eyebrow="eyebrow"
    :title="title"
    :card-code="sourceCardCode"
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

    <div ref="recipientsEl" class="soak-recipients" :style="slotArt">
      <div
        v-for="rec in shownRecipients"
        :key="rec.key"
        class="recipient-card"
        :class="[`recipient-card--${rec.kind}`, { 'recipient-card--falls': willFall(rec), 'recipient-card--fallen': fallen.has(rec.key) }, recipientHitClasses(rec)]"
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
            <span class="recipient-card__pile"><SplitTokens :tokens="pileOf(rec)" /></span>
            <template v-if="fallen.has(rec.key)">
              <span class="recipient-card__char" />
              <span class="recipient-card__epitaph">{{ t('hud.announce.verb.defeated') }}</span>
            </template>
            <!-- the HUD tile's stamp, across the card as there -->
            <WillBeDefeatedStamp v-else-if="willFall(rec)" class="recipient-card__falls" />
            <PlaybackFx
              v-if="hits[rec.key]"
              :key="hits[rec.key].n"
              :kind="hitKind"
              :damage="hits[rec.key].damage"
              :horror="hits[rec.key].horror"
              :show-tokens="false"
              :ghost-image="rec.image ? thumbOf(rec.image, 120) : null"
            />
          </span>
          <div class="recipient-card__who">
            <div class="recipient-card__role">
              {{ rec.kind === 'investigator' ? t('hud.damage.kindInvestigator') : t('hud.damage.kindAsset') }}
            </div>
            <div class="recipient-card__name">{{ rec.name }}</div>
          </div>
        </div>

        <div v-for="m in meters(rec)" :key="m.kind" class="meter" :class="`meter--${m.kind}`">
          <span class="meter__head">
            <span
              class="meter__left"
              :class="[
                { 'meter__left--zero': m.left === 0 },
                m.delta > 0 && (m.kind === 'health' ? 'meter__left--tick-dmg' : 'meter__left--tick-hor'),
              ]"
            >{{ m.shown }}<small>/{{ m.max }}</small></span>
            <span
              v-if="m.delta > 0"
              class="meter__delta"
              :class="m.kind === 'health' ? 'meter__delta--dmg' : 'meter__delta--hor'"
            >{{ settings.showDamageTaken ? '+' : '-' }}{{ m.delta }}</span>
          </span>
          <span
            class="meter__track"
            :class="{ 'meter__track--hor-pulse': m.kind === 'sanity' && m.delta > 0 }"
          >
            <span
              v-for="(slot, i) in m.slots"
              :key="i"
              class="meter__slot"
              :class="[
                `meter__slot--${slot}`,
                slot === 'breaking' && (m.kind === 'health' ? 'meter__slot--break-dmg' : 'meter__slot--break-hor'),
                slot === 'landing' && (m.kind === 'health' ? 'meter__slot--land-dmg' : 'meter__slot--land-hor'),
              ]"
              :style="slot === 'breaking' ? { '--sd': `${70 + i * 55}ms` } : undefined"
            />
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
            <span v-if="!resolving && lastOne(meters(rec).find((m) => m.kind === 'health'))" class="assign-btn__last">{{ t('hud.damage.last') }}</span>
          </button>
          <button
            v-if="rec.maxSanity !== null || rec.horrorChoiceIndex !== null"
            type="button"
            class="assign-btn assign-btn--horror"
            :disabled="rec.horrorChoiceIndex === null"
            @click="rec.horrorChoiceIndex !== null && pick(rec.horrorChoiceIndex)"
          >
            <img :src="tokenArt.sanity" alt="" />{{ t('hud.damage.addHorror') }}
            <span v-if="!resolving && lastOne(meters(rec).find((m) => m.kind === 'sanity'))" class="assign-btn__last">{{ t('hud.damage.last') }}</span>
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
  width: 78px;
}
.soak-stack--sanity {
  width: 94px;
}
.soak-stack img {
  width: auto;
  height: 26px;
  filter: drop-shadow(0 2px 3px rgba(0, 0, 0, 0.6));
}
.soak-stack img + img {
  margin-left: -9px;
}
/* The horror token keeps the damage token's scale, here and on its button (tokens.css). */
.soak-stack--sanity img {
  height: calc(26px * var(--horror-token-height));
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
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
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
/* Resolution beat: card recoil & crimson/indigo hit rings. */
.recipient-card--hit-dmg {
  border-color: var(--damage-token-ink);
  box-shadow: 0 0 0 2px var(--damage-token-ink), 0 0 20px 3px color-mix(in oklch, var(--threat) 75%, transparent);
  animation: soak-card-slash 460ms 0ms cubic-bezier(0.2, 0.9, 0.3, 1);
}
.recipient-card--hit-hor {
  border-color: #7498ff;
  box-shadow: 0 0 0 2px #7498ff, 0 0 20px 3px color-mix(in oklch, var(--horror-token-ink) 85%, transparent);
  animation: soak-card-shudder 520ms 30ms linear;
}
.recipient-card--hit-both {
  --horror-delay: 300ms;
  border-color: var(--damage-token-ink);
  animation:
    soak-card-slash 300ms 0ms cubic-bezier(0.2, 0.9, 0.3, 1),
    soak-card-shudder 520ms 330ms linear,
    soak-card-both-border 960ms 0ms ease-out forwards;
}
@keyframes soak-card-both-border {
  0%, 28% {
    border-color: var(--damage-token-ink);
    box-shadow: 0 0 0 2px var(--damage-token-ink), 0 0 20px 3px color-mix(in oklch, var(--threat) 75%, transparent);
  }
  34%, 78% {
    border-color: #7498ff;
    box-shadow: 0 0 0 2px #7498ff, 0 0 20px 3px color-mix(in oklch, var(--horror-token-ink) 85%, transparent);
  }
  100% {
    border-color: var(--gothic-brass-subtle);
    box-shadow: none;
  }
}
@keyframes soak-card-slash {
  0%, 10% { translate: 0 0; }
  18% { translate: -5px 3px; }
  36% { translate: 3.5px -2px; }
  56% { translate: -2.5px 1.5px; }
  78% { translate: 1px -0.5px; }
  100% { translate: 0 0; }
}
@keyframes soak-card-shudder {
  0%, 100% { translate: 0 0; }
  14% { translate: -2.5px 0; }
  28% { translate: 2.5px -1px; }
  42% { translate: -2px 1px; }
  56% { translate: 1.5px 0; }
  74% { translate: -1px 0; }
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
  border-radius: 5px;
  overflow: hidden;
}
/* An explosion stays on the portrait (the size is set inline for the map's): each point is one more,
   and the name and health beside it are read while they come. */
.recipient-card__art:has(> .playback-fx--blast) {
  overflow: visible;
}
.recipient-card__art :deep(.explosion-burst) {
  width: 150% !important;
}
/* Across the card's lower part, as on the HUD tile; out of the flow, so nothing moves. */
.recipient-card__falls {
  position: absolute;
  top: 68%;
  left: 50%;
  translate: -50% -50%;
  z-index: 7;
}
/* Over the slash, as the hit's own tokens are; cqw is the card art's width. */
.recipient-card__pile {
  position: absolute;
  inset: 0;
  z-index: 6;
  overflow: hidden;
  border-radius: 5px;
  container-type: inline-size;
  pointer-events: none;
}
/* An asset this assignment put down: OurDefeatStage's 재로 스러짐, on the card where it fell. */
.recipient-card--fallen {
  animation: soak-fallen 700ms cubic-bezier(0.22, 0.61, 0.36, 1) forwards;
}
.recipient-card--fallen .recipient-card__img {
  animation: soak-fallen-art 620ms ease-out forwards;
}
@keyframes soak-fallen {
  to {
    scale: 0.97;
    border-color: rgba(120, 90, 80, 0.35);
    filter: saturate(0.5) brightness(0.85);
    box-shadow: 0 2px 6px rgba(0, 0, 0, 0.6);
  }
}
@keyframes soak-fallen-art {
  to { filter: sepia(0.4) grayscale(0.75) brightness(0.75) contrast(1.06); transform: translateY(3px) scale(0.97); }
}
.recipient-card__char {
  position: absolute;
  inset: 0;
  z-index: 6;
  border-radius: 5px;
  background:
    radial-gradient(ellipse 75% 70% at 50% 42%, transparent 25%, rgba(8, 6, 8, 0.78) 85%, rgba(4, 4, 6, 0.94) 100%),
    linear-gradient(180deg, transparent 48%, color-mix(in srgb, var(--auto-fail) 85%, #050507) 100%);
  animation: soak-fade-in 520ms ease-out backwards;
}
.recipient-card__epitaph {
  position: absolute;
  left: 50%;
  bottom: 8%;
  z-index: 7;
  translate: -50% 0;
  padding: 2px 7px;
  border-block: 1px solid color-mix(in srgb, #f3b8b0 48%, transparent);
  background: rgba(8, 10, 15, 0.88);
  color: #f3b8b0;
  font: 800 0.72rem / 1.3 var(--gothic-serif);
  letter-spacing: 0.14em;
  white-space: nowrap;
  animation: soak-fade-in 300ms 160ms ease-out backwards;
}
@keyframes soak-fade-in {
  from { opacity: 0; }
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
.meter__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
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
.meter__left--tick-dmg { animation: soak-num-dmg 460ms 160ms ease-out; }
.meter__left--tick-hor { animation: soak-num-hor 520ms calc(160ms + var(--horror-delay, 0ms)) ease-out; }
@keyframes soak-num-dmg {
  0% { color: #fff; scale: 1.3; }
  45% { color: #ff6e5e; scale: 1.06; }
  100% { scale: 1; }
}
@keyframes soak-num-hor {
  0% { color: #fff; scale: 1.3; }
  45% { color: #8da8ff; scale: 1.06; }
  100% { scale: 1; }
}

.meter__delta {
  font-size: 0.72rem;
  font-weight: 800;
  opacity: 0;
  animation: soak-delta-rise 780ms 140ms ease-out forwards;
}
.meter__delta--dmg { color: #ff8e80; }
.meter__delta--hor {
  color: #9eb8ff;
  animation-delay: calc(140ms + var(--horror-delay, 0ms));
}
@keyframes soak-delta-rise {
  0% { opacity: 0; translate: 0 4px; }
  18% { opacity: 1; translate: 0 0; }
  72% { opacity: 1; translate: 0 -2px; }
  100% { opacity: 0; translate: 0 -6px; }
}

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
.meter__track--hor-pulse {
  animation: soak-track-hor 680ms calc(80ms + var(--horror-delay, 0ms)) ease-out;
}
@keyframes soak-track-hor {
  0% { box-shadow: inset 0 0 0 1.5px #7498ff, 0 0 10px rgba(84, 114, 240, 0.75); }
  100% { box-shadow: inset 0 1px 3px rgba(0, 0, 0, 0.7), inset 0 0 0 1px var(--gothic-brass-subtle); }
}

.meter__slot {
  width: var(--slot-w);
  height: var(--slot-h);
  background: center / contain no-repeat;
}
.meter--health .meter__slot--full,
.meter--health .meter__slot--landing,
.meter--health .meter__slot--breaking {
  background-image: var(--token-health);
}
.meter--sanity .meter__slot--full,
.meter--sanity .meter__slot--landing,
.meter--sanity .meter__slot--breaking {
  background-image: var(--token-sanity);
}
.meter__slot--break-dmg {
  animation: soak-slot-shatter 390ms var(--sd, 70ms) cubic-bezier(0.18, 0.9, 0.25, 1) forwards;
}
.meter__slot--break-hor {
  animation: soak-slot-ghost 440ms calc(var(--sd, 70ms) + var(--horror-delay, 0ms)) ease-out forwards;
}
/* Filling a slot is the same blow run backwards: it ends as the token at rest. */
.meter__slot--land-dmg {
  animation: soak-slot-shatter 390ms 70ms ease-in reverse backwards;
}
.meter__slot--land-hor {
  animation: soak-slot-ghost 440ms calc(70ms + var(--horror-delay, 0ms)) ease-in reverse backwards;
}
@keyframes soak-slot-shatter {
  0% { opacity: 1; transform: scale(1); filter: brightness(1); }
  24% { opacity: 1; transform: scale(1.42) rotate(-14deg); filter: brightness(2.1) drop-shadow(0 0 5px #ff4f3d); }
  100% { opacity: 0; transform: scale(0.3) translateY(6px) rotate(22deg); filter: brightness(0.4); }
}
@keyframes soak-slot-ghost {
  0% { opacity: 1; transform: translateX(0) scale(1); filter: brightness(1); }
  28% { opacity: 0.9; transform: translateX(-5px) scale(1.24); filter: brightness(1.8) drop-shadow(5px 0 3px rgba(108, 146, 255, 0.9)); }
  65% { opacity: 0.4; transform: translateX(4px) scale(0.95); }
  100% { opacity: 0; transform: translateX(0) scale(0.5); }
}

/* Empty: the kind's line drawing, pale on the dark strip. */
.meter__slot--empty {
  background: #d8c7b0;
  opacity: 0.5;
  mask: var(--line-health) center / contain no-repeat;
}
.meter--sanity .meter__slot--empty {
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
  height: calc(22px * var(--horror-token-height));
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
  .recipient-card--hit-dmg,
  .recipient-card--hit-hor,
  .recipient-card--hit-both,
  .meter__left--tick-dmg,
  .meter__left--tick-hor,
  .meter__delta,
  .meter__track--hor-pulse,
  .meter__slot--break-dmg,
  .meter__slot--break-hor,
  .meter__slot--land-dmg,
  .meter__slot--land-hor { animation: none; }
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
  .meter--sanity { --slot-w: 15px; --slot-h: 13px; }
  .meter__track { padding: 3px 5px; gap: 1px; }
  .recipient-card__img { width: 40px; height: 51px; }
  .recipient-card__actions { grid-template-columns: 1fr; }
}
/* A short phone: the card above smaller still, so the recipients and their buttons fit. */
@media (max-width: 640px) and (max-height: 720px) {
  .soak-source-card { width: 76px; }
}
</style>
