<script lang="ts" setup>
/* The skill test's middle row: the skill number, the chaos tokens, the difficulty.
 *
 * What it shows is the backend's: before the tokens resolve the number is
 * `modifiedSkillValue` (skill plus what is committed), after it the total of
 * `skillTestResults`; the tokens are the ones in the test. On top of that it plays,
 * for whoever is watching when the backend's update lands:
 *  - a slot reel for each token that appears, stopping left to right; a token
 *    revealed later in the same test (a bless's extra draw, a redraw) spins briefly,
 *    after the one before it has landed even when both came in one update
 *    (revealedTogether says which came out together);
 *  - when the results arrive (the reels may still be turning): the number slides from
 *    skill-plus-what-adds down to the skill alone -- or to the printed skill when the
 *    modifiers on the source row account for the rest -- then each source fires a beam
 *    into it (skillTestBeam.ts), 0.24s apart: the modifiers and the committed cards while
 *    the reels turn, then each token once it has landed. The number turns as each beam lands, by that source's own value when
 *    something says it (a modifier's stated value; a card's printed icons, which the modal
 *    gives only when they add up to the backend's IconValue; the token faces when they
 *    add up to ChaosTokensValue), else evenly across the landings by the backend's sum --
 *    no share is made up beyond that;
 *  - the verdict.
 * A reload, or a seat that arrives late, sees the end state at once: nothing here
 * decides what the test is, only how fast its end state is shown (AGENTS.md). */
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import Token from '@/arkham/ux/components/Token.vue'
import { audioContext, playSfx, preloadSfx, sfxUrl } from '@/arkham/sfx'
import { useSoundsDisabled } from '@/composable/useSoundsDisabled'
import { duckMusic } from '@/arkham/music'
import { createRainAudio, type RainAudioInstance } from '@/arkham/rainAudio'
import type { Game } from '@/arkham/types/Game'
import type { SkillTest, SkillTestResults } from '@/arkham/types/SkillTest'
import type { ChaosBag } from '@/arkham/types/ChaosBag'
import { chaosTokenImage, type ChaosToken, type TokenFace } from '@/arkham/types/ChaosToken'
import {
  duelTotal,
  motionTokenImage,
  newlyRevealed,
  reelFaces,
  reelPosition,
  REEL_TRAVEL,
  type BagFace,
} from '@/arkham/skillTestPlayback'
import { createBeamLayer, STEP } from '@/arkham/skillTestBeam'
import { revealBatch, revealedTogether } from '@/arkham/interpreter/chaosTokenReveal'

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
  // Something adds to the skill before the tokens (a modifier on the source row, a
  // committed card): the number's note says so.
  boosted: boolean
  // The question's "draw a token" choice, -1 when this seat has none.
  drawIndex: number
}>()
const emit = defineEmits<{
  choose: [index: number]
  playing: [busy: boolean]
  verdict: [verdict: 'success' | 'failure' | null]
  reeling: [busy: boolean]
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
  results.value ? noteFinal.value : props.boosted ? noteWithCommits.value : noteSkill.value,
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
// A later "reveal another" waits off the row (and counts as spinning) until the reveal
// before it has landed.
const waiting = reactive(new Set<string>())
const shownTokens = computed(() => props.tokens.filter((tk) => !waiting.has(tk.id)))
let pendingReveal: Promise<unknown> = Promise.resolve()
// Sync, so the screen hears it in the same flush the token arrives: nothing names the face before its reel lands.
watch(() => spinning.size > 0, (v) => emit('reeling', v), { flush: 'sync' })
// Bumped when the test changes or this goes away: older async steps stop.
let gen = 0
const discEls = new Map<string, HTMLElement>()
function setDisc(id: string, el: unknown) {
  if (el instanceof HTMLElement) discEls.set(id, el)
  else discEls.delete(id)
}

const numberEl = ref<HTMLElement | null>(null)
const noteEl = ref<HTMLElement | null>(null)
const diffEl = ref<HTMLElement | null>(null)
const bandEl = ref<HTMLElement | null>(null)

watch(
  () => props.skillTest.id,
  () => {
    gen++
    beams.clear()
    seen = new Set(props.tokens.map((tk) => tk.id))
    spinning.clear()
    waiting.clear()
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
  (ids) => {
    const fresh = newlyRevealed(seen, ids)
    // A token after the test's first reveal (an extra draw, a redraw) spins briefly.
    const again = seen.size > 0
    for (const id of ids) seen.add(id)
    if (fresh.length === 0 || reduce) return
    const together = revealedTogether(props.skillTest.revealStrategy)
    const byBatch: string[][] = []
    for (const id of fresh) (byBatch[revealBatch(ids.indexOf(id), together)] ??= []).push(id)
    const batches = byBatch.filter(Boolean)
    for (const id of fresh) spinning.add(id)
    for (const batch of batches.slice(1)) for (const id of batch) waiting.add(id)
    const g = gen
    const reveal = async () => {
      for (const [k, batch] of batches.entries()) {
        if (k > 0) {
          await wait(REVEAL_GAP)
          if (g !== gen) return
          for (const id of batch) waiting.delete(id)
        }
        await nextTick()
        await Promise.all(batch.map((id, i) => spin(id, i, again || k > 0, g)))
        if (g !== gen) return
      }
    }
    // Set before the reels mount: the results watcher runs in the same flush, right after
    // this one, and its playback must wait for these reels to stop.
    pendingReveal = Promise.all([pendingReveal, reveal()])
  },
)

/* A slot reel: the cells scroll up, smeared while fast, sharp for the last four,
 * slowing on a quadratic curve, overshooting a little and settling back. Several
 * reels start together and stop left to right. */
const STOP_GAP = 300
// A beat to see a landed token before the one it made the test reveal next.
const REVEAL_GAP = 450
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
    const offset = (j / 24) * REEL_TRAVEL
    frames.push({ offset, transform: `translateY(${-cell * reelPosition(offset, passing)}px)` })
  }
  frames.push(
    { offset: 0.95, transform: `translateY(${-dist - cell * 0.08}px)` },
    { offset: 1, transform: `translateY(${-dist}px)` },
  )
  const ms = again ? 1000 : 2100 + order * STOP_GAP
  const roll = strip.animate(frames, { duration: ms, easing: 'linear', fill: 'forwards' })
  // Together the reels share one ratchet. Read the painted strip's timeline:
  // a dropped frame skips teeth instead of playing a backlog of clicks.
  let last = 0
  let frame = 0
  function tick() {
    if (g !== gen || !strip?.isConnected) return
    const tooth = Math.round(reelPosition(Number(roll.currentTime) / ms, passing))
    if (tooth > last) {
      last = tooth
      const progress = tooth / passing
      playSfx('reelTick', { rate: 1.13 - 0.32 * progress, gain: 0.58 + 0.42 * progress })
    }
    if (tooth < passing) frame = requestAnimationFrame(tick)
  }
  if (order === 0) frame = requestAnimationFrame(tick)
  await roll.finished.catch(() => undefined)
  cancelAnimationFrame(frame)
  if (g !== gen) return
  spinning.delete(id)
  await nextTick()
  if (g === gen && el.isConnected) await stopFx(el)
}

// The reel's stop sparks fly over the page.
const fxEls = new Set<HTMLElement>()
function fx(cls: string, x: number, y: number): HTMLElement {
  const e = document.createElement('div')
  e.className = cls
  e.style.left = `${x}px`
  e.style.top = `${y}px`
  document.body.appendChild(e)
  fxEls.add(e)
  return e
}
function drop(e: HTMLElement) {
  fxEls.delete(e)
  e.remove()
}

// The stop: the token lands (1.14 -> 0.96 -> 1), a ring spreads, sparks fly.
async function stopFx(el: HTMLElement) {
  playSfx('reelStop')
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

/* ---- the beams ---- */
const beams = createBeamLayer()

/* The number turns as a stream lands: the new value comes in a little large and bright
 * and settles while the old one lifts away over it (a ~130ms crossfade, not a cut), so
 * each source reads as one step. */
const ghost = ref('')
const ghostEl = ref<HTMLElement | null>(null)
async function turn(v: number, note?: string) {
  const before = displayNumber.value
  shown.value = Math.max(0, v)
  if (note !== undefined) shownNote.value = note
  ghost.value = String(before)
  await nextTick()
  if (ghostEl.value)
    anim(ghostEl.value, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-8px) scale(.94)' }], 150, {
      easing: 'ease-out',
      fill: 'none',
    })
  if (numberEl.value)
    anim(
      numberEl.value,
      [
        { opacity: 0, transform: 'scale(1.22)', filter: 'brightness(1.6)' },
        { opacity: 1, offset: 0.35 },
        { opacity: 1, transform: 'none', filter: 'none' },
      ],
      260,
      { easing: 'ease-out', fill: 'none' },
    )
}

// A source, what the number turns to when its stream lands, and how it fires.
interface Source {
  el: HTMLElement
  to: number
  // From the source row: a gentle curve, and the source greys once spent. A token: straight.
  row: boolean
  note?: string
  // Red whatever the step (an automatic failure striking a number already at 0).
  red?: boolean
  // The last before the verdict.
  last?: boolean
}

/* The sources fire STEP apart, the next charging while the previous stream is still in
 * flight; the number turns on each landing. A step down is red, with the laser.
 * Each landing plucks an upright bass, a rung higher on a minor-pentatonic ladder for a
 * step up, a tritone under the current rung for a step down -- the number heard climbing
 * (BG3's rising chime per modifier, in a 1920s bass). */
const LADDER = [0, 3, 5, 7, 10, 12, 15, 17, 19, 22, 24]
let rung = 0
const pluck = (semitones: number) => playSfx('pluck', { rate: Math.pow(2, semitones / 12) })
async function fireAll(list: Source[], from: number, g: number) {
  const target = numberEl.value
  if (!target) return
  await Promise.all(
    list.map((s, i) =>
      wait(i * STEP).then(() => {
        if (g !== gen) return
        const down = s.red || s.to < (i === 0 ? from : list[i - 1].to)
        // The last source to fire swells into the verdict, which lands skillTestBeam's TO_HIT + 220ms on (play): the riser is that long.
        if (s.last) playSfx('riser')
        const shot = beams.fire(s.el, target, { palette: down ? 'red' : 'gold', curved: s.row, laser: down, spend: s.row })
        return shot.hit.then(() => {
          if (g !== gen) return
          if (down) pluck(LADDER[rung] - 6)
          else pluck(LADDER[(rung = Math.min(rung + 1, LADDER.length - 1))])
          void turn(s.to, s.note)
        })
      }),
    ),
  )
}

/* `n` parts of `total`, as running sums from `a`, when nothing says what each part is:
 * the number then moves evenly from the first landing to the last. */
const evenly = (a: number, total: number, n: number) => Array.from({ length: n }, (_, i) => a + Math.round((total * (i + 1)) / n))
const sums = (a: number, parts: number[]) => parts.map((p) => (a += p))

/* The number slides from skill-plus-what-adds down to where the sources start: out
 * downwards, in from above, never fully faded, so it reads as a move and not a blink. */
async function settle(to: number) {
  const from = shown.value ?? to
  if (from === to) {
    shownNote.value = noteSkill.value
    return
  }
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

async function verdictFx(success: boolean, discs: HTMLElement[]) {
  stopBed()
  if (success) {
    playSfx('pass')
    playSfx('glow')
    for (const el of discs) {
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
  rung = 0
  // The token of this update reaches here through the parent, possibly later in the same
  // flush than the results: let the flush end; then the reels may still be turning.
  await nextTick()
  if (g !== gen) return
  const reelsStopped = (async () => {
    for (let p = null as Promise<unknown> | null; p !== pendingReveal && g === gen; ) {
      p = pendingReveal
      await p
    }
  })()
  const tokenDiscs = () =>
    liveTokens.value.flatMap((tk) => {
      const el = discEls.get(tk.id)
      return el ? [{ tk, el }] : []
    })
  let discs = tokenDiscs()
  const skill = r.skillTestResultsSkillValue
  const icons = r.skillTestResultsIconValue
  const tokensValue = r.skillTestResultsChaosTokensValue
  const withIcons = skill + icons
  const end = duelTotal(skill, icons, tokensValue)
  if (discs.some((d) => d.tk.face === 'AutoFail')) {
    // Nothing adds up on an automatic failure: once it has landed, the token strikes the
    // number to 0.
    await reelsStopped
    if (g !== gen) return
    discs = tokenDiscs()
    const autoFail = discs.filter((d) => d.tk.face === 'AutoFail')
    await fireAll(autoFail.map((d, i) => ({ el: d.el, to: end, row: false, red: true, note: noteFinal.value, last: i === autoFail.length - 1 })), shown.value ?? end, g)
  } else {
    // The source row fires while the reels turn: the number climbs as the token is drawn,
    // and the token fires once it has landed.
    const mods = props.printedSkill === null ? [] : modSources()
    const start = mods.length > 0 ? props.printedSkill! : skill
    await settle(start)
    if (g !== gen) return
    // The modifiers by their own values (they sum to `skill`: the modal checked), then the
    // committed cards by theirs when the modal could tell them (`data-value`), else evenly.
    const modTo = sums(start, mods.map((el) => Number(el.dataset.value ?? 0)))
    const cards = committedCards()
    const own = cards.map((el) => el.dataset.value)
    const cardTo = own.every((v) => v !== undefined)
      ? sums(skill, own.map(Number))
      : evenly(skill, icons, cards.length)
    const rowSources: Source[] = [
      ...mods.map((el, i) => ({ el, to: modTo[i], row: true, note: '' })),
      ...cards.map((el, i) => ({ el, to: cardTo[i], row: true, note: '' })),
    ]
    await fireAll(rowSources, start, g)
    if (g !== gen) return
    await Promise.all([reelsStopped, rowSources.length > 0 ? wait(300) : null])
    if (g !== gen) return
    discs = tokenDiscs()
    // The tokens: one token is the tokens' sum; several, by their faces when those add up.
    const faces = discs.map((d) => faceValue(d.tk.face))
    const tokenTo =
      discs.length === 1
        ? [end]
        : faces.reduce((a, b) => a + b, 0) === tokensValue
          ? sums(withIcons, faces)
          : evenly(withIcons, tokensValue, discs.length)
    await fireAll(
      discs.map((d, i) => ({
        el: d.el,
        to: i === discs.length - 1 ? end : tokenTo[i],
        row: false,
        note: i === discs.length - 1 ? noteFinal.value : '',
        last: i === discs.length - 1,
      })),
      withIcons,
      g,
    )
  }
  if (g !== gen) return
  await wait(220)
  if (g !== gen) return
  await verdictFx(r.skillTestResultsSuccess, discs.map((d) => d.el))
  if (g !== gen) return
  beams.restore()
  shown.value = null
  shownNote.value = null
  if (!r.skillTestResultsSuccess) playSfx('fail', { delay: 0.12 })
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
    stopBed()
    verdictReady.value = true
    return
  }
  shown.value = Math.max(0, props.skillTest.modifiedSkillValue)
  shownNote.value = props.boosted ? noteWithCommits.value : noteSkill.value
  void play(r, gen)
})

// A decided test on reload gets neither the drone nor a replay of its verdict.
const { soundsDisabled } = useSoundsDisabled()
let bed: RainAudioInstance | null = null
function stopBed() {
  if (!bed) return
  const b = bed
  bed = null
  b.stop()
  setTimeout(() => b.destroy(), 2000)
  duckMusic(false, 'skillTest')
}
function startBed() {
  if (soundsDisabled.value || results.value || bed) return
  preloadSfx('reelTick', 'reelStop', 'riser', 'stream', 'pluck', 'glow', 'pass', 'fail')
  bed = createRainAudio({ src: sfxUrl('testBed'), volume: 0.22, fade: 1.2, context: audioContext() })
  if (!bed) return
  void bed.start()
  duckMusic(true, 'skillTest')
}
onMounted(startBed)
watch([soundsDisabled, () => props.skillTest.id], () => {
  stopBed()
  startBed()
})

onBeforeUnmount(() => {
  stopBed()
  gen++
  beams.clear()
  for (const e of [...fxEls]) drop(e)
  if (playing.value) emit('playing', false)
  // A reel cut off mid-turn (the screen minimised) still lets go of the question it held.
  if (spinning.size > 0) emit('reeling', false)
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
        <span class="st-duel__num-wrap">
          <strong ref="numberEl" class="st-duel__number st-stat-number--skill">{{ displayNumber }}</strong>
          <!-- The value a step leaves, lifting away over the new one (turn). -->
          <strong ref="ghostEl" class="st-duel__number st-duel__ghost" aria-hidden="true">{{ ghost }}</strong>
        </span>
        <slot name="skill-after" />
      </div>
      <span ref="noteEl" class="st-duel__note">{{ displayNote }}</span>
    </div>

    <div class="st-duel__center">
      <TransitionGroup tag="div" name="st-disc" class="st-duel__reels" :style="{ '--d': `${discSize}px` }">
        <div
          v-for="tk in shownTokens"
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
/* The label above and the note below take the same fixed height on both sides, so each
   number sits at its column's middle: on one line with the token (and the success band)
   whatever the label holds -- a large skill icon, or plain text. */
.st-duel__label {
  height: 2.6rem;
  display: flex;
  /* One line: a long name stands out into the room beside the token rather than wrapping. */
  white-space: nowrap;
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
  /* Arkham, the face of the skill values on an investigator card. Every digit's ink spans
     -76..625 of 1000 (Georgia's 3 4 5 7 9 hang ~180 below), so they all sit level; its
     middle (275) is 0.025em above a line-height 1 box's (hhea 750/-250), hence the nudge. */
  font: 400 4.6rem/1 Arkham, Georgia, serif;
  translate: 0 0.025em;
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
  height: 2.6rem;
}
/* The number and, over it, the value a step leaves as it fades (turn). */
.st-duel__num-wrap {
  display: inline-grid;
  place-items: center;
}
.st-duel__num-wrap > * {
  grid-area: 1 / 1;
}
.st-duel__ghost {
  opacity: 0;
  pointer-events: none;
}

/* No gap: before a token shows, the reels' row is empty above the empty ring, and a gap
   would push the ring off the numbers' line. */
.st-duel__center {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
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

<!-- The beams fly over the whole page and the sources are another component's, so these
     classes are global (skillTestBeam.ts). -->
<style>
.st-fx-spark {
  position: fixed;
  z-index: 2000;
  pointer-events: none;
  width: 8px;
  height: 8px;
  margin: -4px 0 0 -4px;
  border-radius: 50%;
  background: var(--usable);
}

.st-beam-layer {
  position: fixed;
  inset: 0;
  z-index: 2000;
  pointer-events: none;
  overflow: visible;
}
.st-beam-head {
  position: absolute;
  left: 0;
  top: 0;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  offset-anchor: center;
  mix-blend-mode: plus-lighter;
  opacity: 0;
}
.st-beam-head--gold {
  background: #fff3d1;
  box-shadow: 0 0 6px 2px #fff3d1, 0 0 16px 6px rgba(245, 197, 66, 0.6);
}
.st-beam-head--red {
  background: #f0644c;
  box-shadow: 0 0 6px 2px #f0644c, 0 0 16px 6px rgba(179, 48, 47, 0.7);
  mix-blend-mode: normal;
}
.st-beam-tuft,
.st-beam-rtuft {
  position: absolute;
  width: 48px;
  height: 24px;
  /* The sheet (skillTestBeam.ts): the cell's column is set inline, the row by palette. */
  background: var(--st-tuft-sheet) 0 0 / 800% 200% no-repeat;
  mix-blend-mode: plus-lighter;
  opacity: 0;
}
.st-beam-tuft {
  left: 0;
  top: 0;
  offset-anchor: center;
  offset-rotate: auto;
}
/* Dark reds add next to nothing under plus-lighter on the dark stage: they blend normally. */
.st-beam-tuft.st-beam-tuft--red,
.st-beam-rtuft.st-beam-tuft--red {
  mix-blend-mode: normal;
  background-position-y: 100%;
}
.st-beam-ring {
  position: absolute;
  width: 0;
  height: 0;
}
.st-beam-laser {
  position: absolute;
  height: 6px;
  transform-origin: 0 50%;
}
.st-beam-laser__bar {
  width: 100%;
  height: 100%;
  border-radius: 3px;
  background: #8c1713;
  box-shadow: 0 0 14px 3px rgba(176, 32, 28, 0.85), inset 0 0 3px 1px rgba(255, 140, 120, 0.5);
  opacity: 0;
}

/* A source charging: the hovered look's halo without its ring, no brightening. Spent:
   greyed until the verdict. Playback classes on another component's elements, whose own
   scoped filter and transition would otherwise win, hence !important. */
.st-duel-charge {
  box-shadow: var(--hovered-halo) !important;
  transition: box-shadow 0.12s ease-out, filter 0.24s ease !important;
}
.card-row-card.st-duel-charge {
  border-radius: 6px;
}
.st-duel-spent {
  filter: brightness(0.5) saturate(0.5) !important;
  transition: box-shadow 0.24s ease, filter 0.24s ease !important;
}
</style>
