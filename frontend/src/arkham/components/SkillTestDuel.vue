<script lang="ts" setup>
/* The skill test's middle row: the skill number, the chaos tokens, the difficulty.
 *
 * What it shows is the backend's: before the tokens resolve the number is
 * `modifiedSkillValue` (skill plus what is committed), after it the total of
 * `skillTestResults`; the tokens are the ones in the test. On top of that it plays,
 * for whoever is watching when the backend's update lands:
 *  - a slot reel for each token that appears, stopping left to right; a token
 *    revealed later in the same test (a bless's extra draw, a redraw) spins briefly;
 *  - when the results arrive: the number slides from skill-plus-committed down to
 *    the skill alone -- or to the printed skill when the modifiers on the source row
 *    account for the rest, and then each modifier fires its own stated value into it --
 *    then each committed card fires a shot into it, then each token does, and the count
 *    moves by the backend's own sums (`IconValue`, `ChaosTokensValue`) from the first hit
 *    to the last -- there is no per-card or per-token value to split it by, so none is
 *    made up;
 *  - the verdict.
 * A reload, or a seat that arrives late, sees the end state at once: nothing here
 * decides what the test is, only how fast its end state is shown (AGENTS.md). */
import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import Token from '@/arkham/components/Token.vue'
import type { Game } from '@/arkham/types/Game'
import type { SkillTest, SkillTestResults } from '@/arkham/types/SkillTest'
import type { ChaosBag } from '@/arkham/types/ChaosBag'
import { chaosTokenImage, type ChaosToken, type TokenFace } from '@/arkham/types/ChaosToken'
import {
  countSteps,
  duelTotal,
  motionTokenImage,
  newlyRevealed,
  reelFaces,
  signedValue,
  type BagFace,
} from '@/arkham/skillTestPlayback'

const props = defineProps<{
  game: Game
  skillTest: SkillTest
  chaosBag: ChaosBag
  playerId: string
  // The tokens in the test, or the drawn one still in its reveal window.
  tokens: ChaosToken[]
  // Where the sources are drawn: each `.st-source-mod` in it (a modifier, its value in
  // `data-value`) fires a shot, then each committed `.card-row-card`.
  committedRoot: HTMLElement | null
  // The skill before the modifiers, when they account for all of it (see the modal's
  // printedSkill); null when they don't, and the modifiers fire no shots.
  printedSkill: number | null
  // The question's "draw a token" choice, -1 when this seat has none.
  drawIndex: number
}>()
const emit = defineEmits<{
  choose: [index: number]
  playing: [busy: boolean]
  verdict: [verdict: 'success' | 'failure' | null]
}>()
const { t } = useI18n()

const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

const results = computed<SkillTestResults | null>(() => props.game.skillTestResults)
const resolvedIds = computed(() => new Set(props.skillTest.resolvedChaosTokens.map((tk) => tk.id)))
// Revealed but not resolved: a RevealAndChoose token left out. Only once the backend
// has said which ones resolve.
const isAside = (tk: ChaosToken) => resolvedIds.value.size > 0 && !resolvedIds.value.has(tk.id)
const liveTokens = computed(() => props.tokens.filter((tk) => !isAside(tk)))

const naturalNumber = computed(() => {
  const r = results.value
  return r
    ? duelTotal(r.skillTestResultsSkillValue, r.skillTestResultsIconValue, r.skillTestResultsChaosTokensValue)
    : Math.max(0, props.skillTest.modifiedSkillValue)
})
const noteSkill = computed(() => t('hud.skillTest.noteSkill'))
const noteWithCommits = computed(() => t('hud.skillTest.noteWithCommits'))
const noteFinal = computed(() => t('hud.skillTest.noteFinal'))
const naturalNote = computed(() =>
  results.value ? noteFinal.value : props.skillTest.committedCards.length > 0 ? noteWithCommits.value : noteSkill.value,
)
// While the playback runs, the number and its note are its own; null otherwise.
const shown = ref<number | null>(null)
const shownNote = ref<string | null>(null)
const displayNumber = computed(() => shown.value ?? naturalNumber.value)
const displayNote = computed(() => shownNote.value ?? naturalNote.value)

const verdictReady = ref(results.value !== null)
const verdict = computed(() =>
  results.value && verdictReady.value ? (results.value.skillTestResultsSuccess ? 'success' : 'failure') : null,
)
watch(verdict, (v) => emit('verdict', v), { immediate: true })

const playing = ref(false)
watch(playing, (v) => emit('playing', v))

const discSize = computed(() => {
  const n = props.tokens.length
  return n <= 1 ? 120 : n === 2 ? 104 : n === 3 ? 88 : 72
})

// The faces a reel scrolls past: the bag as it stands, in proportion.
const bag = computed<BagFace[]>(() => {
  const entries = props.skillTest.valueBreakdown?.tokens
  if (entries?.length) return entries.filter((e) => e.count > 0).map((e) => ({ face: e.face, count: e.count }))
  const counts = new Map<TokenFace, number>()
  for (const tk of props.chaosBag.chaosTokens) counts.set(tk.face, (counts.get(tk.face) ?? 0) + 1)
  return [...counts].map(([face, count]) => ({ face, count }))
})
const faceValue = (face: TokenFace) =>
  props.skillTest.valueBreakdown?.tokens.find((e) => e.face === face)?.value ?? 0

/* ---- what has been seen, and which reels are turning ---- */
let seen = new Set<string>(props.tokens.map((tk) => tk.id))
const spinning = reactive(new Set<string>())
let pendingReveal: Promise<unknown> = Promise.resolve()
// Bumped when the test changes or this goes away: older async steps stop.
let gen = 0
const discEls = new Map<string, HTMLElement>()
function setDisc(id: string, el: unknown) {
  if (el instanceof HTMLElement) discEls.set(id, el)
  else discEls.delete(id)
}

const numberEl = ref<HTMLElement | null>(null)
const noteEl = ref<HTMLElement | null>(null)
const flashEl = ref<HTMLElement | null>(null)
const diffEl = ref<HTMLElement | null>(null)
const bandEl = ref<HTMLElement | null>(null)

watch(
  () => props.skillTest.id,
  () => {
    gen++
    seen = new Set(props.tokens.map((tk) => tk.id))
    spinning.clear()
    pendingReveal = Promise.resolve()
    shown.value = null
    shownNote.value = null
    verdictReady.value = results.value !== null
    playing.value = false
  },
)

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const anim = (el: Element, frames: Keyframe[], ms: number, o: { easing?: string; delay?: number; fill?: FillMode } = {}) =>
  el.animate(frames, {
    duration: ms,
    easing: o.easing ?? 'cubic-bezier(.2,.7,.2,1)',
    delay: o.delay ?? 0,
    fill: o.fill ?? 'forwards',
  }).finished.catch(() => undefined)

watch(
  () => props.tokens.map((tk) => tk.id),
  async (ids) => {
    const fresh = newlyRevealed(seen, ids)
    // A token after the test's first reveal (an extra draw, a redraw) spins briefly.
    const again = seen.size > 0
    for (const id of ids) seen.add(id)
    if (fresh.length === 0 || reduce) return
    for (const id of fresh) spinning.add(id)
    await nextTick()
    const g = gen
    pendingReveal = Promise.all([pendingReveal, ...fresh.map((id, i) => spin(id, i, again, g))])
  },
)

/* A slot reel: the cells scroll up, smeared while fast, sharp for the last four,
 * slowing on a fourth-power curve, overshooting a little and settling back. Several
 * reels start together and stop left to right. */
const STOP_GAP = 300
async function spin(id: string, order: number, again: boolean, g: number) {
  const el = discEls.get(id)
  const tk = props.tokens.find((x) => x.id === id)
  const strip = el?.querySelector<HTMLElement>('.st-disc__strip')
  if (!el || !tk || !strip) {
    spinning.delete(id)
    return
  }
  const cell = el.offsetWidth
  const passing = again ? 8 : 21 + order * 3
  const faces = reelFaces(bag.value, passing, tk.face)
  const after = reelFaces(bag.value, 1, tk.face)[0]
  const n = faces.length
  strip.replaceChildren(
    ...[...faces, after].map((face, j) => {
      const img = document.createElement('img')
      const smeared = j < n - 4 ? motionTokenImage(face, j < n - 8 ? 'v' : 'vl') : null
      img.src = smeared ?? chaosTokenImage(face)
      img.alt = ''
      img.draggable = false
      return img
    }),
  )
  const dist = (n - 1) * cell
  const frames: Keyframe[] = []
  for (let j = 0; j <= 24; j++) {
    const u = j / 24
    frames.push({ offset: u * 0.9, transform: `translateY(${-dist * (1 - Math.pow(1 - u, 4))}px)` })
  }
  frames.push(
    { offset: 0.95, transform: `translateY(${-dist - cell * 0.08}px)` },
    { offset: 1, transform: `translateY(${-dist}px)` },
  )
  await anim(strip, frames, again ? 1000 : 2100 + order * STOP_GAP, { easing: 'linear' })
  if (g !== gen) return
  spinning.delete(id)
  await nextTick()
  await stopFx(el)
}

// The stop: the token lands (1.14 -> 0.96 -> 1), a ring spreads, sparks fly.
async function stopFx(el: HTMLElement) {
  const r = el.getBoundingClientRect()
  const cx = r.left + r.width / 2
  const cy = r.top + r.height / 2
  const rad = r.width / 2
  anim(el, [{ transform: 'scale(1.14)' }, { transform: 'scale(.96)', offset: 0.55 }, { transform: 'none' }], 240, {
    easing: 'ease-out',
    fill: 'none',
  })
  const ring = el.querySelector('.st-disc__ring')
  if (ring) anim(ring, [{ opacity: 1, transform: 'scale(.92)' }, { opacity: 0, transform: 'scale(1.42)' }], 380)
  for (let j = 0; j < 8; j++) {
    const a = (j / 8) * Math.PI * 2
    const d = (34 * rad) / 60
    const sp = fx('st-fx-spark', cx + Math.cos(a) * (rad + 3), cy + Math.sin(a) * (rad + 3))
    anim(sp, [{ transform: 'none', opacity: 1 }, { transform: `translate(${Math.cos(a) * d}px,${Math.sin(a) * d}px) scale(.3)`, opacity: 0 }], 360, {
      easing: 'ease-out',
    }).then(() => drop(sp))
  }
  await wait(380)
}

/* ---- the shots ---- */
const fxEls = new Set<HTMLElement>()
function fx(cls: string, x: number, y: number, tone?: 'neg', text?: string): HTMLElement {
  const e = document.createElement('div')
  e.className = `${cls}${tone ? ` ${cls}--neg` : ''}`
  e.style.left = `${x}px`
  e.style.top = `${y}px`
  if (text) e.textContent = text
  document.body.appendChild(e)
  fxEls.add(e)
  return e
}
function drop(e: HTMLElement) {
  fxEls.delete(e)
  e.remove()
}
const centre = (el: Element) => {
  const r = el.getBoundingClientRect()
  return [r.left + r.width / 2, r.top + r.height / 2] as const
}

// Light gathers at the source into an orb, which flies straight into the number.
const CHARGE = 260
const FLY = 170
const SHOT = CHARGE + FLY
const STAGGER = 240
function shoot(from: Element, to: Element, label: string, neg: boolean): Promise<unknown> {
  const [x0, y0] = centre(from)
  const [x1, y1] = centre(to)
  const dx = x1 - x0
  const dy = y1 - y0
  const ang = (Math.atan2(dy, dx) * 180) / Math.PI
  const tone = neg ? 'neg' : undefined
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + 0.3
    const rr = 46 + (i % 3) * 12
    const sp = fx('st-fx-spark', x0, y0, tone)
    anim(sp, [
      { transform: `translate(${Math.cos(a) * rr}px,${Math.sin(a) * rr}px) scale(.6)`, opacity: 0 },
      { opacity: 1, offset: 0.3 },
      { transform: 'translate(0,0) scale(1)', opacity: 1 },
    ], CHARGE, { delay: i * 12, easing: 'ease-in' }).then(() => drop(sp))
  }
  const orb = fx('st-fx-orb', x0, y0, tone)
  const tx = label ? fx('st-fx-orbtxt', x0, y0, tone, label) : null
  const beam = fx('st-fx-beam', x0, y0, tone)
  beam.style.width = `${Math.hypot(dx, dy)}px`
  beam.style.transform = `rotate(${ang}deg)`
  if (tx) anim(tx, [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], CHARGE)
  return anim(orb, [{ transform: 'scale(.2)', opacity: 0.4 }, { transform: 'scale(1.5)', opacity: 1 }], CHARGE, { easing: 'ease-in' }).then(() => {
    anim(beam, [
      { transform: `rotate(${ang}deg) scaleX(0)`, opacity: 1 },
      { transform: `rotate(${ang}deg) scaleX(1)`, opacity: 1, offset: 0.55 },
      { transform: `rotate(${ang}deg) scaleX(1)`, opacity: 0 },
    ], FLY * 2, { easing: 'ease-out' }).then(() => drop(beam))
    if (tx) anim(tx, [{ transform: 'none' }, { transform: `translate(${dx}px,${dy}px)`, opacity: 0.9 }], FLY, { easing: 'cubic-bezier(.6,0,.9,.6)' }).then(() => drop(tx))
    return anim(orb, [{ transform: 'scale(1.5)' }, { transform: `translate(${dx}px,${dy}px) scale(1)` }], FLY, { easing: 'cubic-bezier(.6,0,.9,.6)' }).then(() => drop(orb))
  })
}

function flash(neg: boolean) {
  if (!flashEl.value) return
  anim(flashEl.value, [{ opacity: 1, transform: 'scale(.5)', borderColor: neg ? 'var(--st-neg)' : 'var(--hovered)' }, { opacity: 0, transform: 'scale(1.6)' }], 420)
}
async function land(v: number, neg: boolean) {
  shown.value = Math.max(0, v)
  flash(neg)
  if (numberEl.value) await anim(numberEl.value, [{ transform: 'scale(1.3)' }, { transform: 'none' }], 260)
}

/* One volley: `els` fire in turn, STAGGER apart; the number moves from `a` to `b`
 * evenly from the first hit to the last. A label rides a shot only when the backend
 * gives that shot's own value (one token: its value is the tokens' sum). */
async function volley(els: Element[], a: number, b: number, label: (i: number) => string, neg: (i: number) => boolean, onFirstHit?: () => void) {
  const to = numberEl.value
  if (!to || els.length === 0) {
    shown.value = Math.max(0, b)
    return
  }
  const shots = els.map((el, i) =>
    wait(i * STAGGER)
      .then(() => {
        el.classList.remove('st-duel-armed')
        el.classList.add('st-duel-lit')
        return shoot(el, to, label(i), neg(i))
      })
      .then(() => {
        el.classList.remove('st-duel-lit')
        flash(neg(i))
      }),
  )
  await wait(SHOT)
  onFirstHit?.()
  const span = (els.length - 1) * STAGGER
  const steps = countSteps(a, b)
  if (span > 0 && steps.length > 1) {
    for (const v of steps.slice(0, -1)) {
      shown.value = Math.max(0, v)
      if (numberEl.value) anim(numberEl.value, [{ transform: 'scale(1.18)' }, { transform: 'none' }], 140)
      await wait(span / steps.length)
    }
  }
  await Promise.all([land(b, b < a), ...shots])
}

/* The number slides from skill-plus-committed down to the skill alone: out
 * downwards, in from above, never fully faded, so it reads as a move and not a
 * blink. The committed cards take a soft glow meanwhile -- they hold what left the
 * number -- and give it back when they fire. */
async function settle(to: number) {
  const from = shown.value ?? to
  const cards = [...modSources(), ...committedCards()]
  if (from === to) {
    shownNote.value = noteSkill.value
    return
  }
  for (const c of cards) c.classList.add('st-duel-armed')
  const num = numberEl.value
  const note = noteEl.value
  if (note) anim(note, [{ opacity: 1 }, { opacity: 0.3 }], 170, { easing: 'ease-in' })
  if (num) await anim(num, [{ transform: 'none', opacity: 1 }, { transform: 'translateY(18px)', opacity: 0.3 }], 170, { easing: 'ease-in' })
  shown.value = to
  shownNote.value = noteSkill.value
  if (note) anim(note, [{ opacity: 0.3 }, { opacity: 1 }], 220, { easing: 'ease-out' })
  if (num) await anim(num, [{ transform: 'translateY(-14px)', opacity: 0.3 }, { transform: 'none', opacity: 1 }], 220, { easing: 'ease-out' })
}

const committedCards = () => [...(props.committedRoot?.querySelectorAll<HTMLElement>('.card-row-card') ?? [])]
const modSources = () => [...(props.committedRoot?.querySelectorAll<HTMLElement>('.st-source-mod') ?? [])]
const liveDiscs = () => liveTokens.value.flatMap((tk) => discEls.get(tk.id) ?? [])

async function verdictFx(success: boolean) {
  if (success) {
    for (const el of liveDiscs()) {
      const b = document.createElement('div')
      b.className = 'st-disc__burst'
      el.appendChild(b)
      anim(b, [{ opacity: 1, transform: 'scale(.7)' }, { opacity: 0, transform: 'scale(2.1)' }], 650).then(() => b.remove())
    }
    if (bandEl.value) await anim(bandEl.value, [{ opacity: 0, transform: 'scaleX(0)' }, { opacity: 1, transform: 'scaleX(1)', offset: 0.6 }, { opacity: 0.55, transform: 'scaleX(1)' }], 600, { delay: 150, fill: 'none' })
  } else {
    if (diffEl.value) await anim(diffEl.value, [{ transform: 'none' }, { transform: 'translateX(-7px)' }, { transform: 'translateX(7px)' }, { transform: 'translateX(-3px)' }, { transform: 'none' }], 320, { fill: 'none' })
    await wait(250)
  }
}

async function play(r: SkillTestResults, g: number) {
  playing.value = true
  await pendingReveal
  if (g !== gen) return
  const live = liveDiscs()
  const autoFail = liveTokens.value.filter((tk) => tk.face === 'AutoFail').flatMap((tk) => discEls.get(tk.id) ?? [])
  const skill = r.skillTestResultsSkillValue
  const withIcons = skill + r.skillTestResultsIconValue
  const end = duelTotal(skill, r.skillTestResultsIconValue, r.skillTestResultsChaosTokensValue)
  if (autoFail.length > 0) {
    // Nothing adds up on an automatic failure: the token strikes the number to 0.
    shownNote.value = noteFinal.value
    await volley(autoFail, shown.value ?? end, end, () => '×', () => true)
  } else {
    const mods = props.printedSkill === null ? [] : modSources()
    await settle(mods.length > 0 ? props.printedSkill! : skill)
    if (g !== gen) return
    // Each modifier in turn, by its own value: they sum to `skill` (the modal checked).
    let at = props.printedSkill ?? skill
    for (const el of mods) {
      const v = Number(el.dataset.value ?? 0)
      await volley([el], at, at + v, () => signedValue(v), () => v < 0)
      if (g !== gen) return
      at += v
    }
    if (mods.length > 0) await wait(160)
    const cards = committedCards()
    if (cards.length > 0) {
      await volley(cards, skill, withIcons, () => '', () => false, () => {
        shownNote.value = noteWithCommits.value
      })
      if (g !== gen) return
      await wait(220)
    }
    const one = live.length === 1
    await volley(
      live,
      withIcons,
      end,
      () => (one ? signedValue(r.skillTestResultsChaosTokensValue) : ''),
      (i) => (one ? r.skillTestResultsChaosTokensValue < 0 : faceValue(liveTokens.value[i]?.face ?? '') < 0),
      () => {
        shownNote.value = noteFinal.value
      },
    )
  }
  if (g !== gen) return
  await verdictFx(r.skillTestResultsSuccess)
  if (g !== gen) return
  shown.value = null
  shownNote.value = null
  verdictReady.value = true
  playing.value = false
}

// `pre` flush: the number is pinned to what it showed before the results arrived,
// before the screen redraws with the total.
watch(results, (r, prev) => {
  if (!r) {
    verdictReady.value = false
    shown.value = null
    shownNote.value = null
    return
  }
  if (prev || reduce) {
    verdictReady.value = true
    return
  }
  shown.value = Math.max(0, props.skillTest.modifiedSkillValue)
  shownNote.value = props.skillTest.committedCards.length > 0 ? noteWithCommits.value : noteSkill.value
  void play(r, gen)
})

onBeforeUnmount(() => {
  gen++
  for (const e of [...fxEls]) drop(e)
  for (const c of [...modSources(), ...committedCards()]) c.classList.remove('st-duel-armed', 'st-duel-lit')
  if (playing.value) emit('playing', false)
})
</script>

<template>
  <div
    class="st-duel"
    :class="{ 'st-duel--win': verdict === 'success', 'st-duel--lose': verdict === 'failure' }"
  >
    <div class="st-duel__band" ref="bandEl" />
    <div class="st-duel__side">
      <span class="st-duel__label"><slot name="skill-label" /></span>
      <div class="st-duel__value-row">
        <slot name="skill-before" />
        <strong ref="numberEl" class="st-duel__number st-stat-number--skill">{{ displayNumber }}</strong>
        <slot name="skill-after" />
      </div>
      <span ref="noteEl" class="st-duel__note">{{ displayNote }}</span>
      <div ref="flashEl" class="st-duel__flash" />
    </div>

    <div class="st-duel__center">
      <TransitionGroup tag="div" name="st-disc" class="st-duel__reels" :style="{ '--d': `${discSize}px` }">
        <div
          v-for="tk in tokens"
          :key="tk.id"
          :ref="(el) => setDisc(tk.id, el)"
          class="st-disc"
          :class="{ 'st-disc--spinning': spinning.has(tk.id), 'st-disc--aside': isAside(tk) }"
        >
          <Token :game="game" :token="tk" :playerId="playerId" still @choose="(i: number) => emit('choose', i)" />
          <div v-if="spinning.has(tk.id)" class="st-disc__reel"><div class="st-disc__strip" /></div>
          <div class="st-disc__ring" />
        </div>
      </TransitionGroup>
      <template v-if="tokens.length === 0">
        <button
          v-if="drawIndex !== -1"
          type="button"
          class="st-duel__empty st-duel__empty--draw"
          @click="emit('choose', drawIndex)"
        >
          {{ t('hud.skillTest.emptyToken') }}
        </button>
        <div v-else class="st-duel__empty">{{ t('hud.skillTest.emptyToken') }}</div>
      </template>
      <slot name="center" />
    </div>

    <div class="st-duel__side">
      <span class="st-duel__label"><slot name="diff-label" /></span>
      <div class="st-duel__value-row">
        <slot name="diff-before" />
        <strong ref="diffEl" class="st-duel__number st-duel__number--diff st-stat-number--diff">{{ skillTest.modifiedDifficulty }}</strong>
        <slot name="diff-after" />
      </div>
      <span class="st-duel__note">&nbsp;</span>
    </div>
  </div>
</template>

<style scoped>
.st-duel {
  --st-neg: color-mix(in srgb, var(--threat) 45%, white);
  position: relative;
  display: grid;
  grid-template-columns: 1fr minmax(160px, auto) 1fr;
  align-items: center;
  gap: 12px;
  padding: 10px 16px;
  min-height: 190px;
}

/* The success band runs behind the tokens and both numbers. */
.st-duel__band {
  position: absolute;
  z-index: 0;
  left: 0;
  right: 0;
  top: 50%;
  height: 8px;
  margin-top: -4px;
  background: linear-gradient(90deg, transparent, var(--hovered), transparent);
  filter: drop-shadow(0 0 10px var(--hovered));
  opacity: 0;
  pointer-events: none;
}
.st-duel--win .st-duel__band { opacity: 0.55; }

.st-duel__side {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
}
.st-duel__label {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 0.85rem;
  letter-spacing: 0.04em;
  color: color-mix(in srgb, var(--usable) 75%, white);
}
.st-duel__value-row {
  display: flex;
  align-items: center;
  gap: 6px;
}
.st-duel__number {
  display: inline-block;
  font: 700 4.6rem/1 var(--font-serif, Georgia, serif);
  font-variant-numeric: tabular-nums;
  color: var(--hovered);
  text-shadow: 0 2px 8px rgba(0, 0, 0, 0.9);
  transition: color 0.4s;
}
.st-duel--win .st-duel__number:not(.st-duel__number--diff) { color: var(--hovered); text-shadow: 0 0 24px color-mix(in srgb, var(--usable) 70%, transparent); }
.st-duel--lose .st-duel__number--diff { color: color-mix(in srgb, var(--threat) 70%, white); }
.st-duel__note {
  font-size: 0.8rem;
  color: color-mix(in srgb, var(--usable) 65%, #999);
  min-height: 1.2em;
}
.st-duel__flash {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 110px;
  height: 110px;
  margin: -55px 0 0 -55px;
  border-radius: 50%;
  border: 3px solid var(--hovered);
  box-shadow: 0 0 30px 8px color-mix(in srgb, var(--usable) 55%, transparent);
  opacity: 0;
  pointer-events: none;
}

.st-duel__center {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
}
.st-duel__reels {
  display: flex;
  gap: 12px;
  align-items: center;
  justify-content: center;
}
.st-duel__empty {
  width: 120px;
  height: 120px;
  border-radius: 50%;
  border: 2px dashed color-mix(in srgb, var(--usable) 55%, transparent);
  display: grid;
  place-items: center;
  font-size: 0.85rem;
  color: color-mix(in srgb, var(--usable) 70%, #999);
  background: transparent;
}
.st-duel__empty--draw {
  cursor: pointer;
  border-style: solid;
  border-color: var(--usable);
  color: var(--hovered);
  box-shadow: 0 0 18px color-mix(in srgb, var(--usable) 35%, transparent);
}
.st-duel__empty--draw:hover { background: color-mix(in srgb, var(--usable) 12%, transparent); }

.st-disc {
  position: relative;
  flex: none;
  width: var(--d);
  height: var(--d);
  border-radius: 50%;
  transition: width 0.3s, height 0.3s, opacity 0.3s, filter 0.3s;
}
.st-disc :deep(.token-container) { width: 100%; }
.st-disc :deep(.token) { width: 100%; height: auto; margin: 0; display: block; }
.st-disc--spinning :deep(.token-container) { visibility: hidden; }
.st-disc--aside { opacity: 0.32; filter: grayscale(0.85); }

.st-disc__reel {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  overflow: hidden;
}
.st-disc__strip { position: absolute; left: 0; top: 0; width: 100%; }
.st-disc__strip :deep(img) { width: var(--d); height: var(--d); display: block; }

.st-disc__ring,
.st-disc :deep(.st-disc__burst) {
  position: absolute;
  inset: -9px;
  border-radius: 50%;
  border: 3px solid var(--hovered);
  box-shadow: 0 0 22px 4px color-mix(in srgb, var(--usable) 45%, transparent);
  opacity: 0;
  pointer-events: none;
}

/* A cancelled token (a redraw) drops back into the bag. */
.st-disc-leave-active { transition: transform 0.42s cubic-bezier(0.5, 0, 0.8, 0.4), opacity 0.42s; }
.st-disc-leave-to { transform: translateY(70px) scale(0.45); opacity: 0; }
.st-disc-enter-from { opacity: 0; }
.st-disc-enter-active { transition: opacity 0.3s; }
.st-disc-move { transition: transform 0.3s; }

@media (prefers-reduced-motion: reduce) {
  .st-disc, .st-disc-leave-active, .st-disc-enter-active, .st-disc-move, .st-duel__number { transition: none; }
}
</style>

<!-- The shots fly over the whole page and the committed cards are another
     component's, so these classes are global. -->
<style>
.st-fx-spark,
.st-fx-orb,
.st-fx-beam,
.st-fx-orbtxt {
  --st-fx: var(--usable);
  position: fixed;
  z-index: 2000;
  pointer-events: none;
}
.st-fx-spark--neg,
.st-fx-orb--neg,
.st-fx-beam--neg,
.st-fx-orbtxt--neg {
  --st-fx: color-mix(in srgb, var(--threat) 45%, white);
}
.st-fx-spark {
  width: 8px;
  height: 8px;
  margin: -4px 0 0 -4px;
  border-radius: 50%;
  background: var(--st-fx);
}
.st-fx-orb {
  width: 26px;
  height: 26px;
  margin: -13px 0 0 -13px;
  border-radius: 50%;
  background: radial-gradient(circle, #fffbe8 0 25%, var(--st-fx) 45%, transparent 72%);
  box-shadow: 0 0 22px 8px color-mix(in srgb, var(--st-fx) 60%, transparent);
}
.st-fx-beam {
  height: 6px;
  margin-top: -3px;
  transform-origin: 0 50%;
  border-radius: 3px;
  background: linear-gradient(90deg, transparent, var(--st-fx) 40%, #fffbe8);
  box-shadow: 0 0 16px 4px color-mix(in srgb, var(--st-fx) 55%, transparent);
  opacity: 0;
}
.st-fx-orbtxt {
  margin: -44px 0 0 -20px;
  font: 700 26px Georgia, serif;
  color: var(--st-fx);
  text-shadow: 0 0 12px rgba(0, 0, 0, 0.9);
}
.st-duel-armed {
  outline: 2px solid color-mix(in srgb, var(--usable) 75%, transparent);
  outline-offset: 2px;
  box-shadow: 0 0 12px color-mix(in srgb, var(--usable) 40%, transparent);
  border-radius: 6px;
  transition: box-shadow 0.3s, outline-color 0.3s;
}
.st-duel-lit {
  outline: 2px solid var(--hovered);
  outline-offset: 2px;
  box-shadow: 0 0 18px color-mix(in srgb, var(--usable) 60%, transparent);
  border-radius: 6px;
}
</style>
