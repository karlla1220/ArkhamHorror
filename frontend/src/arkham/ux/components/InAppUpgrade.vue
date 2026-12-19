<script lang="ts" setup>
/* Upgrading a deck inside the app, as swaps over the campaign deck: one card for
 * another, or only a card in (a Permanent takes no place in the deck).
 * Two tabs share one swap list: 추천 교체안 (upgrades of the deck's own cards, and
 * AI recommendations from advisor/) and 직접 고치기 (edit either side of any swap;
 * no AI). Prices and rules come from deckUpgrade/, never from a recommendation. */
import { computed, onMounted, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { AdviceError, streamUpgradeAdvice, upgradeDeck } from '@/arkham/api'
import { campaignStepName } from '@/arkham/types/CampaignStep'
import { useDbCardStore } from '@/stores/dbCards'
import { cardArt, cardImage } from '@/arkham/cardImages'
import HudCardTile, { type HudTile } from '@/arkham/ux/components/HudCardTile.vue'
import CardSheet from '@/arkham/ux/components/CardSheet.vue'
import type { Game } from '@/arkham/types/Game'
import type { Investigator } from '@/arkham/types/Investigator'
import type { ArkhamDbDecklist, Deck } from '@/arkham/types/Deck'
import type { DeckValidationError } from '@/arkham/deckUpgrade/deckValidation'
import { adviceRequest, campaignInfo as campaignInfoOf, deckGuide, nextStepAfterUpgrade, savedDeckOf, savedSideSlots, unavailableReason, upgradeSession } from '@/arkham/deckUpgrade/adviceRequest'
import { loadUpgradeData, type UpgradeData } from '@/arkham/deckUpgrade/upgradeData'
import {
  blockedBy, finished, fitSwap, inOptions, newErrors, nextDecklist, outOptions, reasonFor, rowCosts, upgradePairs, xpSpent,
  type Blocked, type Recommendation, type Swap,
} from '@/arkham/deckUpgrade/swapSession'

const props = defineProps<{ game: Game; investigator: Investigator }>()
const tab = defineModel<'rec' | 'edit'>('tab', { required: true })
const emit = defineEmits<{ submitted: [] }>()
const { t, locale } = useI18n()

const recommendations = ref<Recommendation[]>([])
const asking = ref(false)
// 'off': no advisor behind /advisor/ (or it is not configured), so the AI part hides.
const aiState = ref<'idle' | 'off' | 'error'>('idle')
const aiError = ref<string | null>(null)
const progress = ref<string | null>(null)

/* Where the campaign stands, for the advice. Read once here: campaignStepName needs
 * the component's i18n, which a click handler does not have. The continue screen's
 * prefetch builds the same (ContinueCampaign.vue). */
const campaignInfo = campaignInfoOf(props.game, nextStepAfterUpgrade(props.game.campaign?.step), (step) => campaignStepName(props.game, step))

async function askAdvice() {
  const s = session.value
  if (!s || asking.value) return
  asking.value = true
  aiError.value = null
  recommendations.value = []
  progress.value = t('upgrade.inApp.ai.asking')
  let got = 0
  try {
    const body = adviceRequest(props.game, props.investigator, savedDeck.value ?? null, s, {
      lang: locale.value,
      guide: await deckGuide(props.investigator.deckUrl),
      campaign: campaignInfo,
    })
    await streamUpgradeAdvice(body, (e) => {
      switch (e.type) {
        case 'pick':
          got += 1
          recommendations.value = [...recommendations.value, { id: e.id, in: e.in, outs: [{ out: e.out, reason: '' }], pending: true }]
          progress.value = t('upgrade.inApp.ai.received', { n: got })
          break
        case 'detail':
          recommendations.value = recommendations.value.map((r) => (r.id !== e.id ? r : {
            ...r,
            how: e.how,
            outs: [{ out: r.outs[0].out, reason: e.reason }, ...e.alternatives.map((a) => ({ out: a.out, reason: '', note: a.note }))],
            pending: false,
          }))
          break
        case 'retry':
          progress.value = t('upgrade.inApp.ai.retrying', { n: got, retry: e.n })
          break
        case 'dropped':
          // A pick already shown that the advisor took back.
          if (e.id !== undefined) {
            recommendations.value = recommendations.value.filter((r) => r.id !== e.id)
            got = recommendations.value.length
          }
          break
        case 'done':
          recommendations.value = recommendations.value.map((r) => ({ ...r, pending: false }))
          progress.value = got > 0 ? null : t('upgrade.inApp.ai.none')
          break
        case 'error':
          aiError.value = e.errorMsg
          progress.value = null
          break
        default: {
          const never: never = e
          return never
        }
      }
    })
    aiState.value = 'idle'
  } catch (e) {
    const status = e instanceof AdviceError ? e.status : 0
    progress.value = null
    // No advisor behind /advisor/ (or a network failure): the AI part hides.
    if (!status || status === 404 || status === 502 || status === 503) aiState.value = 'off'
    else {
      aiState.value = 'error'
      aiError.value = (e as Error).message || t('upgrade.inApp.ai.failed')
    }
  } finally {
    asking.value = false
  }
}

const dbCards = useDbCardStore()
const data = shallowRef<UpgradeData | null>(null)
const savedDeck = shallowRef<Deck | null | undefined>(undefined)
const loadError = ref(false)

onMounted(async () => {
  try {
    data.value = await loadUpgradeData()
    savedDeck.value = savedDeckOf(data.value.decks, props.investigator)
  } catch {
    loadError.value = true
    return
  }
  // Asked once on open, no button: the continue screen's prefetch has usually
  // cached the answer, and a button invites repeated paid calls while it streams.
  if (session.value && session.value.xp > 0 && !unavailable.value) void askAdvice()
})

const unavailable = computed(() => {
  if (loadError.value) return t('upgrade.inApp.loadFailed')
  if (savedDeck.value === undefined) return null
  const why = unavailableReason(props.game, props.investigator, savedDeck.value)
  return why === 'overlay' ? t('upgrade.inApp.overlay') : why === 'noSavedDeck' ? t('upgrade.inApp.noSavedDeck') : null
})

const session = computed(() => (data.value && savedDeck.value !== undefined
  ? upgradeSession(props.game, props.investigator, savedDeck.value, data.value.source, data.value.implemented)
  : null))

const swaps = ref<Swap[]>([])
const edit = ref<{ i: number; side: 'in' | 'out' } | null>(null)
const query = ref('')
const submitting = ref(false)
const submitError = ref<string | null>(null)

const card = (code: string) => session.value?.source.card(code)
const cardName = (code: string | null) => {
  if (!code) return t('upgrade.inApp.choose')
  const c = card(code)
  return `${dbCards.getDbCard(code)?.name ?? c?.real_name ?? code}${c?.xp != null ? ` (${c.xp})` : ''}`
}
// One HUD cell per card: its data-image-id lets CardOverlay show the whole card on hover.
const tileOf = (code: string): HudTile => ({ key: code, artId: cardArt(code), image: cardImage(code), name: cardName(code), tag: '' })
// Touch has no hover: a tap on a tile opens the card view (HudCardTile's view), closed by its button.
const viewing = ref<string | null>(null)
const factionStyle = (code: string | null) => ({ '--faction': `var(--${(code && card(code)?.faction_code) || 'neutral'})` })

const spent = computed(() => session.value ? xpSpent(session.value, swaps.value) : 0)
const xpLeft = computed(() => (session.value?.xp ?? 0) - spent.value)
const done = computed(() => new Set(session.value ? finished(session.value, swaps.value) : []))
const incomplete = computed(() => swaps.value.some((s) => !done.value.has(s)))
const errors = computed(() => session.value ? newErrors(session.value, swaps.value) : [])
const costs = computed(() => (session.value ? rowCosts(session.value, swaps.value) : []))
const isPermanent = (code: string | null) => !!code && !!card(code)?.permanent

const upgrades = computed(() => session.value ? upgradePairs(session.value) : [])
const pairCost = (p: Swap) => (session.value ? xpSpent(session.value, [p]) : 0)
const openRec = ref<string | null>(null)
const isApplied = (p: Swap) => swaps.value.some((s) => s.out === p.out && s.in === p.in)
const pairBlocked = (p: Swap) => !session.value || !!blockedBy(session.value, [...swaps.value, p])
/* Applied once, a pair stays open while the deck can take it again (both copies of a card). */
const applyText = (p: Swap) => t(!isApplied(p) ? 'upgrade.inApp.apply' : pairBlocked(p) ? 'upgrade.inApp.applied' : 'upgrade.inApp.applyAgain')
function addPair(p: Swap) {
  swaps.value = [...swaps.value, { out: p.out, in: p.in }]
}
function addEmpty() {
  swaps.value = [...swaps.value, { out: null, in: null }]
  edit.value = { i: swaps.value.length - 1, side: 'in' }
}
function removeSwap(i: number) {
  swaps.value = swaps.value.filter((_, j) => j !== i)
  edit.value = null
}
function setSlot(code: string) {
  const e = edit.value
  const now = session.value
  if (!e || !now) return
  swaps.value = swaps.value.map((s, j) => (j === e.i ? fitSwap(now, { ...s, [e.side]: code }) : s))
  edit.value = null
}

// Cards the recommendations named come first when picking a card to put in.
const recommendedIns = computed(() => [...new Set([...recommendations.value.map((r) => r.in), ...upgrades.value.map((p) => p.in)])])
const inPicks = computed(() => session.value && edit.value?.side === 'in'
  ? inOptions(session.value, swaps.value, edit.value.i, recommendedIns.value)
  : [])
const otherInPicks = computed(() => {
  const q = query.value.trim().toLowerCase()
  return inPicks.value.filter((o) => !o.recommended && (!q
    || cardName(o.code).toLowerCase().includes(q)
    || (card(o.code)?.real_name ?? '').toLowerCase().includes(q)))
})
const outPicks = computed(() => session.value && edit.value?.side === 'out'
  ? outOptions(session.value, swaps.value, edit.value.i)
  : [])

const blockedText = (b: Blocked) => (b ? t(`upgrade.inApp.blocked.${b}`) : '')

function errorText(e: DeckValidationError): string {
  switch (e.type) {
    case 'TOO_FEW_CARDS':
      return t('upgrade.inApp.error.deckShort', { n: e.details.countRequired - e.details.count })
    case 'TOO_MANY_CARDS':
      return t('upgrade.inApp.error.deckSize', { count: e.details.count, required: e.details.countRequired })
    case 'INVALID_DECK_OPTION':
      return t('upgrade.inApp.error.deckOption', { error: e.details.error, count: e.details.count })
    case 'INVALID_CARD_COUNT':
      return t('upgrade.inApp.error.cardCount', { cards: e.details.map((d) => cardName(d.code)).join(', ') })
    case 'DECK_REQUIREMENTS_NOT_MET':
      return t('upgrade.inApp.error.requirements')
    case 'FORBIDDEN':
      return t('upgrade.inApp.error.forbidden', { cards: e.details.map((d) => cardName(d.code)).join(', ') })
    case 'INVALID_INVESTIGATOR':
      return t('upgrade.inApp.error.investigator')
    default: {
      const never: never = e
      return never
    }
  }
}

const status = computed(() => {
  if (incomplete.value) return { ok: false, text: t('upgrade.inApp.status.incomplete') }
  if (xpLeft.value < 0) return { ok: false, text: t('upgrade.inApp.status.overXp', { n: -xpLeft.value }) }
  if (errors.value.length > 0) return { ok: false, text: errors.value.map(errorText).join(' · ') }
  return { ok: true, text: t('upgrade.inApp.status.ok') }
})
const canSubmit = computed(() => !!session.value && swaps.value.length > 0 && status.value.ok && !submitting.value)

async function submit() {
  const s = session.value
  if (!s || !canSubmit.value) return
  const next = nextDecklist(s, swaps.value)
  const deckList: ArkhamDbDecklist = {
    id: '',
    name: savedDeck.value?.name ?? '',
    // The game's own deck url: the server keeps it on the investigator and moves the saved deck forward with it.
    url: props.investigator.deckUrl ?? null,
    investigator_code: next.investigator_code ?? '',
    investigator_name: props.investigator.name.title,
    slots: next.slots,
    sideSlots: savedSideSlots(savedDeck.value ?? null),
    meta: typeof next.meta === 'string' ? next.meta : JSON.stringify(next.meta ?? {}),
    taboo_id: next.taboo_id ?? null,
  }
  submitting.value = true
  submitError.value = null
  try {
    await upgradeDeck(props.game.id, props.investigator.id, undefined, deckList, spent.value)
    emit('submitted')
  } catch (e) {
    const msg = (e as { response?: { data?: { errorMsg?: string } } })?.response?.data?.errorMsg
    submitError.value = msg || t('upgrade.upgradeFailed')
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <div class="in-app-upgrade">
    <p v-if="unavailable" class="error">{{ unavailable }}</p>
    <p v-else-if="!session" class="info">{{ t('upgrade.inApp.loading') }}</p>
    <template v-else>
      <!-- A deck still loaded from a deck builder may have XP left there, which this
           game never saw; the roster's debug XP + adds it, like ArkhamDB's xp_adjustment.
           An in-app upgrade clears deckUrl, so this shows only on the switch. -->
      <p v-if="investigator.deckUrl" class="hint">{{ t('upgrade.inApp.deckBuilderXp') }}</p>
      <div class="in-app-body">
        <div class="in-app-main">
          <template v-if="tab === 'rec'">
            <section class="in-app-section">
              <h3>{{ t('upgrade.inApp.upgradesTitle') }} <span class="hint">{{ t('upgrade.inApp.upgradesHint') }}</span></h3>
              <p v-if="upgrades.length === 0" class="hint">{{ t('upgrade.inApp.noUpgrades') }}</p>
              <div v-for="p in upgrades" :key="`${p.out}>${p.in}`" class="pair-row">
                <HudCardTile class="swap-card out" :style="factionStyle(p.out)" :tile="tileOf(p.out)" :game="game" :playerId="investigator.playerId" @view="(tl) => (viewing = tl.artId ?? null)" />
                <span aria-hidden="true">→</span>
                <HudCardTile class="swap-card" :style="factionStyle(p.in)" :tile="tileOf(p.in)" :game="game" :playerId="investigator.playerId" @view="(tl) => (viewing = tl.artId ?? null)" />
                <span class="xp">{{ t('upgrade.inApp.xp', { n: p.cost }) }}</span>
                <button class="apply" :disabled="pairBlocked(p)" @click="addPair(p)">{{ applyText(p) }}</button>
              </div>
            </section>
            <section class="in-app-section">
              <h3>{{ t('upgrade.inApp.aiTitle') }}</h3>
              <p v-if="aiState === 'off'" class="hint">{{ t('upgrade.inApp.ai.off') }}</p>
              <template v-else>
                <p v-if="progress" class="hint" role="status">{{ progress }}</p>
                <p v-if="aiError" class="error">{{ aiError }}</p>
                <div v-if="aiError && !asking" class="ask-row">
                  <button class="primary ask" @click="askAdvice">{{ t('upgrade.inApp.ai.retry') }}</button>
                </div>
                <section v-if="recommendations.length > 0" class="in-app-section">
                  <div v-for="r in recommendations" :key="r.id ?? `${r.outs[0].out}>${r.in}`" class="rec-row">
                    <template v-for="(o, k) in r.outs" :key="o.out ?? ''">
                      <div v-if="k === 0 || openRec === r.in" class="pair-row" :class="{ alt: k > 0 }">
                        <span v-if="k > 0" class="hint">{{ o.note }}</span>
                        <template v-if="o.out">
                          <HudCardTile class="swap-card out" :style="factionStyle(o.out)" :tile="tileOf(o.out)" :game="game" :playerId="investigator.playerId" @view="(tl) => (viewing = tl.artId ?? null)" />
                          <span aria-hidden="true">→</span>
                        </template>
                        <span v-else class="hint">{{ t('upgrade.inApp.addOnly') }}</span>
                        <HudCardTile class="swap-card" :style="factionStyle(r.in)" :tile="tileOf(r.in)" :game="game" :playerId="investigator.playerId" @view="(tl) => (viewing = tl.artId ?? null)" />
                        <span class="xp">{{ t('upgrade.inApp.xp', { n: pairCost({ out: o.out, in: r.in }) }) }}</span>
                        <button class="apply" :disabled="pairBlocked({ out: o.out, in: r.in })" @click="addPair({ out: o.out, in: r.in })">{{ applyText({ out: o.out, in: r.in }) }}</button>
                        <p v-if="k === 0 && r.pending" class="reason hint">{{ t('upgrade.inApp.ai.writing') }}</p>
                        <p v-else-if="o.reason" class="reason">{{ o.reason }}</p>
                      </div>
                    </template>
                    <p v-if="r.how" class="hint">{{ t('upgrade.inApp.ai.how', { card: cardName(r.in) }) }} {{ r.how }}</p>
                    <button v-if="r.outs.length > 1" class="link" @click="openRec = openRec === r.in ? null : r.in">
                      {{ openRec === r.in ? t('upgrade.inApp.ai.hideAlternatives') : t('upgrade.inApp.ai.alternatives', { n: r.outs.length - 1 }) }}
                    </button>
                  </div>
                </section>
              </template>
            </section>
          </template>

          <template v-else>
            <h3>{{ t('upgrade.inApp.swapsTitle') }} <span class="hint">{{ t('upgrade.inApp.swapsHint') }}</span></h3>
            <p v-if="swaps.length === 0" class="hint">{{ t('upgrade.inApp.noSwaps') }}</p>
            <div v-for="(s, i) in swaps" :key="i" class="swap-row" :class="{ editing: edit?.i === i }">
              <div class="swap-line">
                <button class="slot out" :class="{ active: edit?.i === i && edit.side === 'out' }" :style="factionStyle(s.out)" @click="edit = { i, side: 'out' }">
                  <span class="slot-label">{{ t('upgrade.inApp.out') }}</span>
                  <HudCardTile v-if="s.out" class="swap-card out" :tile="tileOf(s.out)" :game="game" :playerId="investigator.playerId" @view="(tl) => (viewing = tl.artId ?? null)" />
                  <span v-else>{{ done.has(s) ? t('upgrade.inApp.noOut') : cardName(null) }}</span>
                </button>
                <span aria-hidden="true">→</span>
                <button class="slot" :class="{ active: edit?.i === i && edit.side === 'in' }" :style="factionStyle(s.in)" @click="edit = { i, side: 'in' }">
                  <span class="slot-label">{{ t('upgrade.inApp.in') }}</span>
                  <HudCardTile v-if="s.in" class="swap-card" :tile="tileOf(s.in)" :game="game" :playerId="investigator.playerId" @view="(tl) => (viewing = tl.artId ?? null)" />
                  <span v-else>{{ cardName(null) }}</span>
                </button>
                <span class="xp">{{ done.has(s) ? t('upgrade.inApp.xp', { n: costs[i] }) : '' }}</span>
                <button class="remove" :aria-label="t('upgrade.inApp.remove')" @click="removeSwap(i)">×</button>
              </div>
              <p class="hint">{{ reasonFor(recommendations, s) ?? (s.out && s.in ? t('upgrade.inApp.noReason') : isPermanent(s.in) ? t('upgrade.inApp.permanent') : '') }}</p>
            </div>
            <button class="add" @click="addEmpty">+ {{ t('upgrade.inApp.add') }}</button>
          </template>
        </div>

        <aside v-if="tab === 'edit' && edit" class="in-app-picker">
          <h3>{{ edit.side === 'in' ? t('upgrade.inApp.pickIn') : t('upgrade.inApp.pickOut') }}</h3>
          <template v-if="edit.side === 'in'">
            <template v-if="inPicks.some((o) => o.recommended)">
              <h4>{{ t('upgrade.inApp.fromRecommendations') }}</h4>
              <template v-for="o in inPicks" :key="o.code">
                <button v-if="o.recommended" class="pick" :class="{ upgrade: o.upgrade }" :disabled="!!o.blocked" :style="factionStyle(o.code)" :data-image-id="cardArt(o.code)" @click="setSlot(o.code)">
                  <span class="pick-name">{{ cardName(o.code) }}</span>
                  <span class="blocked">{{ blockedText(o.blocked) }}</span>
                  <span class="xp">{{ o.cost != null ? t('upgrade.inApp.xp', { n: o.cost }) : '' }}</span>
                </button>
              </template>
            </template>
            <h4>{{ t('upgrade.inApp.otherCards') }}</h4>
            <input v-model="query" class="search" type="search" :placeholder="t('upgrade.inApp.search')" :aria-label="t('upgrade.inApp.search')" />
            <button v-for="o in otherInPicks" :key="o.code" class="pick" :class="{ upgrade: o.upgrade }" :disabled="!!o.blocked" :style="factionStyle(o.code)" :data-image-id="cardArt(o.code)" @click="setSlot(o.code)">
              <span class="pick-name">{{ cardName(o.code) }}</span>
              <span class="blocked">{{ blockedText(o.blocked) }}</span>
              <span class="xp">{{ o.cost != null ? t('upgrade.inApp.xp', { n: o.cost }) : '' }}</span>
            </button>
          </template>
          <template v-else>
            <button v-for="o in outPicks" :key="o.code" class="pick" :disabled="!!o.blocked" :style="factionStyle(o.code)" :data-image-id="cardArt(o.code)" @click="setSlot(o.code)">
              <span class="pick-name">{{ cardName(o.code) }}</span>
              <span class="blocked">{{ o.blocked ? blockedText(o.blocked) : t('upgrade.inApp.copiesLeft', { n: o.left }) }}</span>
              <span class="xp">{{ o.cost != null ? t('upgrade.inApp.xp', { n: o.cost }) : '' }}</span>
            </button>
          </template>
        </aside>
      </div>

      <div class="summary-bar">
        <span>{{ t('upgrade.inApp.summary', { count: swaps.length, spent, total: session.xp, left: xpLeft }) }}</span>
        <span class="status" :class="{ ok: status.ok }">{{ status.text }}</span>
        <p v-if="submitError" class="error">{{ submitError }}</p>
        <button class="primary" :disabled="!canSubmit" @click="submit">{{ t('upgrade.inApp.submit') }}</button>
      </div>
    </template>
    <CardSheet v-if="viewing" :game="game" :code="viewing" @close="viewing = null" />
  </div>
</template>

<style scoped>
.in-app-upgrade {
  display: flex;
  flex-direction: column;
  gap: 12px;
  width: 100%;
  max-width: 1100px;
  box-sizing: border-box;
  padding: 0 16px;
  color: var(--text);
}
.in-app-body {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
  align-items: flex-start;
}
.in-app-main {
  flex: 999 1 420px;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.in-app-picker {
  flex: 1 1 280px;
  max-width: 420px;
  max-height: 70vh;
  overflow: auto;
  display: flex;
  flex-direction: column;
  gap: 6px;
  background: var(--box-background);
  border: 1px solid var(--box-border);
  border-radius: 10px;
  padding: 12px;
}
h3, h4 {
  margin: 4px 0;
}
.hint {
  margin: 0;
  font-size: 0.85em;
  font-weight: normal;
  color: var(--title);
}
.in-app-section {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.pair-row, .swap-line, .summary-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.ask-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.ask-row .search {
  flex: 1 1 220px;
}
.chip {
  min-height: 36px;
  padding: 4px 12px;
  border-radius: 999px;
  border: 1px solid var(--background-mid);
  background: transparent;
  color: var(--text);
  cursor: pointer;
}
.chip[aria-pressed="true"] {
  border-color: var(--button-1);
  background: var(--button-1);
}
.rec-row {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.pair-row.alt {
  margin-left: 16px;
}
.reason {
  flex: 1 1 100%;
  margin: 0;
  font-size: 0.9em;
}
.link {
  align-self: flex-start;
  min-height: 36px;
  border: none;
  background: transparent;
  color: var(--title);
  text-decoration: underline;
  cursor: pointer;
}
.primary.ask {
  margin-left: 0;
}
.pair-row, .swap-row {
  background: var(--box-background);
  border: 1px solid var(--box-border);
  border-radius: 10px;
  padding: 8px 10px;
}
.swap-row.editing {
  border-color: var(--usable);
}
.slot, .pick {
  border-left: 4px solid var(--faction);
}
/* One HUD cell, its faction on the left edge as the picker rows have it. */
.swap-card {
  flex: none;
  width: 128px;
}
.swap-card :deep(.hud-slot-cell) {
  border-left: 4px solid var(--faction);
}
.swap-card.out {
  opacity: 0.55;
  filter: grayscale(0.6);
}
.slot {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  min-width: 140px;
  min-height: 44px;
  padding: 4px 10px;
  border-radius: 6px;
  border-top: 2px dashed var(--background-mid);
  border-right: 2px dashed var(--background-mid);
  border-bottom: 2px dashed var(--background-mid);
  background: var(--background);
  color: var(--text);
  cursor: pointer;
}
.slot.active {
  border-color: var(--usable);
}
.slot-label {
  font-size: 0.75em;
  color: var(--title);
  text-decoration: none;
}
.xp {
  margin-left: auto;
  font-weight: bold;
  color: var(--stat-modified);
  white-space: nowrap;
}
.pick {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 40px;
  padding: 4px 10px;
  border-radius: 6px;
  border-top: 1px solid var(--box-border);
  border-right: 1px solid var(--box-border);
  border-bottom: 1px solid var(--box-border);
  background: var(--background);
  color: var(--text);
  text-align: left;
  cursor: pointer;
}
.pick.upgrade {
  border-color: var(--usable);
}
.pick:disabled, .apply:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.pick-name {
  flex: 1 1 auto;
}
.blocked {
  font-size: 0.8em;
  color: var(--title);
}
.apply, .add, .remove, .primary {
  min-height: 40px;
  padding: 6px 14px;
  border: none;
  border-radius: 6px;
  background: var(--button);
  color: var(--text);
  cursor: pointer;
}
.add {
  align-self: flex-start;
  border: 1px dashed var(--background-mid);
  background: transparent;
}
.remove {
  min-width: 40px;
}
.primary {
  margin-left: auto;
  background: var(--button-1);
  font-weight: bold;
}
.primary:disabled {
  background: var(--button);
  opacity: 0.6;
  cursor: not-allowed;
}
.search {
  min-height: 36px;
  padding: 4px 10px;
  border-radius: 6px;
  border: 1px solid var(--background-mid);
  background: var(--background);
  color: var(--text);
}
.summary-bar {
  position: sticky;
  bottom: 0;
  /* Over the names on the card tiles that scroll under it. */
  z-index: 2;
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--background-dark);
  border: 1px solid var(--box-border);
}
.status {
  color: var(--outcome-lost);
}
.status.ok {
  color: var(--outcome-won);
}
.error {
  color: var(--outcome-lost);
}
.info {
  color: var(--title);
}
</style>
