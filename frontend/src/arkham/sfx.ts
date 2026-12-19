/*
 * Sound effects: public/audio/sfx/<name>[-n].m4a (CC0, see CREDITS.txt there).
 *
 * One AudioContext for every sound on the page (the music and the rain borrow it, see
 * audioContext), each file fetched and decoded once, then played as a buffer source so
 * a sound can start on time and overlap itself. AAC in .m4a because every browser,
 * Safari included, decodes it.
 *
 * What plays when is decided where the thing it sounds is shown: the playback of a log
 * row (logSound), the skill test's reels and beams, a reveal, an answer sent. Sound only
 * follows what is on screen; nothing waits on it.
 */

/** Each effect and how many variants it has (name.m4a, name-2.m4a, ...). */
const VARIANTS = {
  select: 3,
  pen: 3,
  page: 1,
  cardDraw: 4,
  cardPlay: 3,
  cardFlip: 1,
  cardDiscard: 2,
  encounter: 1,
  step: 2,
  enemyStep: 2,
  door: 1,
  resign: 1,
  clue: 1,
  token: 3,
  coins: 1,
  spend: 2,
  hit: 3,
  horror: 1,
  gunshot: 1,
  swing: 2,
  engage: 1,
  evade: 1,
  spawn: 1,
  treachery: 1,
  phase: 1,
  doom: 1,
  agenda: 1,
  act: 1,
  stamp: 1,
  loss: 1,
  ability: 3,
  forced: 1,
  haunted: 1,
  heal: 1,
  calm: 1,
  cancel: 1,
  remove: 1,
  tokenRattle: 1,
  reelStop: 1,
  stream: 1,
  pluck: 1,
  riser: 1,
  pass: 1,
  glow: 1,
  fail: 1,
} as const

export type Sfx = keyof typeof VARIANTS
export const SFX_NAMES = Object.keys(VARIANTS) as Sfx[]

/* Every file peaks at -3 dBFS (the build normalises them); how loud each sits in the
 * mix is here. 1 when not listed. */
const GAIN: Partial<Record<Sfx, number>> = {
  select: 0.45,
  pen: 0.7,
  tokenRattle: 0.55,
  reelStop: 0.7,
  stream: 0.6,
  pluck: 0.8,
  riser: 0.6,
  pass: 0.8,
  glow: 0.55,
  fail: 1,
  step: 0.6,
  token: 0.6,
  ability: 0.75,
  forced: 0.5,
  spawn: 0.8,
  phase: 0.7,
}
const MASTER = 0.7
const KEY = 'arkhamSoundsDisabled'

type WindowWithWebkitAudio = Window & { webkitAudioContext?: typeof AudioContext }
let ctx: AudioContext | null | undefined
const buffers = new Map<string, Promise<AudioBuffer | null>>()
// When each effect last started (context time): the same one twice at once is one sound.
const lastAt = new Map<Sfx, number>()

/** The page's one AudioContext, made on first use; null without Web Audio. */
export function audioContext(): AudioContext | null {
  if (ctx !== undefined) return ctx
  const Ctx = window.AudioContext ?? (window as WindowWithWebkitAudio).webkitAudioContext
  try {
    ctx = Ctx ? new Ctx() : null
  } catch {
    ctx = null
  }
  if (ctx) {
    // Made outside a click it starts suspended: the next click or key wakes it. A finger's
    // pointerdown is not a user activation (it may become a scroll), its pointerup/touchend is.
    const wake = () => void ctx?.resume()
    for (const type of ['pointerdown', 'pointerup', 'touchend', 'keydown']) window.addEventListener(type, wake, { capture: true })
    // iOS mutes Web Audio under the silent switch while the YouTube music plays on; as media, both sound.
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession
    if (session) session.type = 'playback'
    // A press sounds at once: its sounds are fetched before the first one.
    for (const name of ['select', 'ability'] as const) for (let n = 0; n < VARIANTS[name]; n++) void load(ctx, variant(name, n))
  }
  return ctx
}

const variant = (name: Sfx, n: number) => (n === 0 ? name : `${name}-${n + 1}`)

function load(c: AudioContext, file: string): Promise<AudioBuffer | null> {
  let p = buffers.get(file)
  if (!p) {
    p = fetch(`/audio/sfx/${file}.m4a`)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`${r.status}`))))
      .then((data) => c.decodeAudioData(data))
      .catch((error) => {
        console.warn(`Unable to load sound ${file}`, error)
        return null
      })
    buffers.set(file, p)
  }
  return p
}

export function soundsDisabled(): boolean {
  try {
    return localStorage.getItem(KEY) === 'true'
  } catch {
    return false
  }
}

interface SfxOptions {
  /** Seconds from now. */
  delay?: number
  /** Of the effect's own level. */
  gain?: number
  /** Playback rate: 2 an octave up, 0.5 an octave down (pitch and length together). */
  rate?: number
  /** Seconds into the file to start from. */
  offset?: number
  /** Seconds to play, fading over the last 0.15. */
  duration?: number
}

/* Dev only: every sound as it starts, on the page's clock (window.__sfxTrace), so a recording
 * can lay the exact sounds under its frames (the e2e recorder renders them offline: a headless
 * browser's audio clock can't be trusted against its screencast). */
export function trace(entry: { file: string; at: number; gain: number; rate?: number; offset?: number; duration?: number; loop?: boolean; fade?: number }) {
  if (!import.meta.env.DEV) return
  const w = window as unknown as { __sfxTrace?: unknown[] }
  ;(w.__sfxTrace ??= []).push(entry)
}

/** Plays an effect (see SfxOptions). */
export function playSfx(name: Sfx | null | undefined, { delay = 0, gain = 1, rate = 1, offset = 0, duration }: SfxOptions = {}) {
  if (!name || soundsDisabled()) return
  const c = audioContext()
  if (!c || c.state === 'closed') return
  const at = c.currentTime + delay
  if (Math.abs(at - (lastAt.get(name) ?? -1)) < 0.03) return
  lastAt.set(name, at)
  const n = Math.floor(Math.random() * VARIANTS[name])
  void load(c, variant(name, n)).then((buffer) => {
    if (!buffer) return
    const source = c.createBufferSource()
    source.buffer = buffer
    source.playbackRate.value = rate
    const level = c.createGain()
    const peak = MASTER * (GAIN[name] ?? 1) * gain
    level.gain.value = peak
    source.connect(level).connect(c.destination)
    const start = Math.max(at, c.currentTime)
    source.start(start, offset)
    trace({ file: variant(name, n), at: performance.now() + (start - c.currentTime) * 1000, gain: peak, rate, offset, duration })
    if (duration !== undefined) {
      const end = start + Math.max(0.05, duration)
      level.gain.setValueAtTime(peak, Math.max(start, end - 0.15))
      level.gain.linearRampToValueAtTime(0, end)
      source.stop(end + 0.02)
    }
  })
}
