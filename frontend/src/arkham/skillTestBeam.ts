/* One beam of the skill-test playback: from a source (a modifier chip, a committed card,
 * a chaos token) into the skill number. Per source:
 *   charge   the source takes the hovered halo (tokens.css --hovered-halo, no ring);
 *   stream   a bright head runs the path, and ~20 dust tufts set at fixed points on it
 *            light as the head passes them, then drift and fade;
 *   hit      the caller turns the number (`hit` resolves);
 *   ring     9–11 tufts on uneven arcs light around the number, the ring turning one way;
 *   spent    the source greys (cards and chips; a token keeps its face readable).
 * There is no flying "+N": the stepping number, the ring and the greyed source say which
 * source added what.
 *
 * Head, tufts and laser share one ease-in-out over the whole path. A strong ease-out
 * shows the head at full speed on its first frame and then crawls, which reads as a
 * jerk; and a keyframe in the middle of the motion splits the easing so the dust clumps
 * halfway. Each tuft lights at the inverse of that easing for its place on the path.
 * Only opacity and transform (with the motion-path offset) animate.
 *
 * A + or 0 is gold dust; a − is red dust with a one-tone dark-red laser alongside it,
 * revealed by clip-path (scaleX squashes its glow into a knot). Red dust blends normally:
 * plus-lighter adds next to nothing on the dark stage, so it would vanish.
 *
 * Sound follows the same phases in this window (sfx.ts): the stream's light sounds as it
 * leaves (a shimmer, lower and darker for red); the caller sounds the hit.
 *
 * This is playback only (AGENTS.md): nothing here decides a value; the caller says what
 * the number turns to on each hit. */
import tuftSheet from '@/assets/beam-tufts.png'
import { playSfx } from '@/arkham/sfx'

/** The dust tufts are one sheet baked by scripts/bake-beam-tufts.mjs: a row per palette
 *  (gold for a + or 0, red for a −), eight sprites each. */
export type TuftPalette = 'gold' | 'red'
const TUFTS_PER_PALETTE = 8

const EASE: [number, number, number, number] = [0.45, 0.05, 0.25, 1]
const EASE_CSS = `cubic-bezier(${EASE.join(',')})`
/** How long the source charges, and the pause before its stream leaves. */
export const CHARGE = 300
const LEAD = 120
/** The stream's travel, from leaving the source to reaching the number. */
export const TRAVEL = 400
/** From a source starting to its stream landing. */
export const TO_HIT = CHARGE + LEAD + TRAVEL
/** The next source starts while the previous stream is still in flight. */
export const STEP = 240
const RING_AT = 60
const RING_TURN = 900
const TUFTS = 20
const RING_RADIUS = 42
const BEND = 30

function bezier(u: number, a: number, b: number) {
  return 3 * (1 - u) ** 2 * u * a + 3 * (1 - u) * u * u * b + u ** 3
}
/** Progress of EASE at time fraction t. */
function progressAt(t: number) {
  let lo = 0
  let hi = 1
  for (let i = 0; i < 30; i++) {
    const u = (lo + hi) / 2
    if (bezier(u, EASE[0], EASE[2]) < t) lo = u
    else hi = u
  }
  return bezier((lo + hi) / 2, EASE[1], EASE[3])
}
/** The time fraction at which the head passes path fraction d: EASE's inverse. */
export function reachTime(d: number) {
  let lo = 0
  let hi = 1
  for (let i = 0; i < 30; i++) {
    const m = (lo + hi) / 2
    if (progressAt(m) < d) lo = m
    else hi = m
  }
  return (lo + hi) / 2
}

type Pt = readonly [number, number]
const centre = (el: Element): Pt => {
  const r = el.getBoundingClientRect()
  return [r.left + r.width / 2, r.top + r.height / 2]
}

/** A straight line, or a quadratic bowed away from the number's column toward the
 *  source's side: a gentle curve, no wobble (tufts set along a wavy path look wrong). */
function beamPath([x0, y0]: Pt, [x1, y1]: Pt, curved: boolean) {
  if (!curved) return `M${x0} ${y0} L${x1} ${y1}`
  const dx = x1 - x0
  const dy = y1 - y0
  const ln = Math.hypot(dx, dy) || 1
  const px = -dy / ln
  const py = dx / ln
  const side = x0 < x1 ? -1 : 1
  const bend = BEND * side * (Math.sign(px) || 1)
  const cx = (x0 + x1) / 2 + px * bend
  const cy = (y0 + y1) / 2 + py * bend
  return `M${x0} ${y0} Q${cx.toFixed(1)} ${cy.toFixed(1)} ${x1} ${y1}`
}

const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

export interface BeamShot {
  /** The stream reaches the number: turn it now. */
  hit: Promise<void>
  /** The ring has faded. */
  done: Promise<void>
}

export interface BeamOptions {
  palette: TuftPalette
  /** From the source row below: a gentle curve. From a token: straight. */
  curved: boolean
  /** A − also fires the dark-red laser. */
  laser: boolean
  /** Grey the source once it has fired (not a token: its face stays readable). */
  spend: boolean
}

/** A fixed layer over the page for one duel's beams; `clear` takes everything away. */
export function createBeamLayer() {
  // Fetch the sheet while the screen waits for commits, so the first shot's tufts aren't blank.
  if (typeof Image !== 'undefined') new Image().src = tuftSheet
  let root: HTMLElement | null = null
  const marked = new Set<HTMLElement>()
  // Bumped by `clear`: a shot still waiting on a timer then does nothing more.
  let epoch = 0

  function layer() {
    if (!root) {
      root = document.createElement('div')
      root.className = 'st-beam-layer'
      root.setAttribute('aria-hidden', 'true')
      root.style.setProperty('--st-tuft-sheet', `url(${tuftSheet})`)
      document.body.appendChild(root)
    }
    return root
  }
  function part(cls: string, parent: HTMLElement = layer()) {
    const e = document.createElement('div')
    e.className = cls
    parent.appendChild(e)
    return e
  }
  const play = (el: Element, frames: Keyframe[], o: KeyframeAnimationOptions) =>
    el.animate(frames, { fill: 'both', ...o }).finished.then(
      () => undefined,
      () => undefined,
    )
  // One of the eight cells in the palette's row (the row is the tuft's palette class).
  const sprite = () => `${(Math.floor(Math.random() * TUFTS_PER_PALETTE) / (TUFTS_PER_PALETTE - 1)) * 100}%`

  function stream(path: string, palette: TuftPalette) {
    const head = part(`st-beam-head st-beam-head--${palette}`)
    head.style.setProperty('offset-path', `path('${path}')`)
    const arrived = play(head, [{ offsetDistance: '0%' }, { offsetDistance: '100%' }], { duration: TRAVEL, easing: EASE_CSS })
    const moves: Promise<unknown>[] = [
      arrived,
      // Opacity on its own animation, so its keyframes don't split the motion's easing.
      play(head, [{ opacity: 0 }, { opacity: 1, offset: 60 / TRAVEL }, { opacity: 1, offset: 1 - 50 / TRAVEL }, { opacity: 0 }], {
        duration: TRAVEL,
      }),
    ]
    for (let i = 0; i < TUFTS; i++) {
      const d = Math.min(0.97, (i + 0.3 + Math.random() * 0.5) / TUFTS)
      const life = 260 + (1 - d) * 300 + Math.random() * 150
      const j = gauss() * (2 + (1 - d) * 6)
      const r = gauss() * 25
      const curl = gauss() * 30
      const s = 0.75 + (1 - d) * 0.45 + Math.random() * 0.2 // wider at the tail
      const dx = gauss() * 8
      const dy = gauss() * 8 + 3
      const tuft = part(`st-beam-tuft st-beam-tuft--${palette}`)
      tuft.style.setProperty('offset-path', `path('${path}')`)
      tuft.style.setProperty('offset-distance', `${(d * 100).toFixed(1)}%`)
      tuft.style.backgroundPositionX = sprite()
      moves.push(
        play(
          tuft,
          [
            { opacity: 0, transform: `translateY(${j}px) rotate(${r}deg) scale(${s})` },
            { opacity: 1, offset: 0.08 },
            { opacity: 0.75, offset: 0.55 },
            { opacity: 0, transform: `translate(${dx}px, ${dy}px) translateY(${j}px) rotate(${r + curl}deg) scale(${s * 0.75})` },
          ],
          { duration: life, delay: reachTime(d) * TRAVEL, easing: 'ease-out' },
        ).then(() => tuft.remove()),
      )
    }
    return { arrived, done: Promise.all(moves).then(() => head.remove()) }
  }

  function laserBeam([x0, y0]: Pt, [x1, y1]: Pt) {
    const box = part('st-beam-laser')
    box.style.left = `${x0}px`
    box.style.top = `${y0 - 3}px`
    box.style.width = `${Math.hypot(x1 - x0, y1 - y0)}px`
    box.style.transform = `rotate(${Math.atan2(y1 - y0, x1 - x0)}rad)`
    const bar = part('st-beam-laser__bar', box)
    const shut = 'inset(-20px 100% -20px -20px)'
    const open = 'inset(-20px -20px -20px -20px)'
    return Promise.all([
      play(bar, [{ clipPath: shut }, { clipPath: open }], { duration: TRAVEL, easing: EASE_CSS }),
      play(bar, [{ opacity: 0 }, { opacity: 1, offset: 60 / (TRAVEL + 280) }, { opacity: 1, offset: TRAVEL / (TRAVEL + 280) }, { opacity: 0 }], {
        duration: TRAVEL + 280,
      }),
    ]).then(() => box.remove())
  }

  /** Tufts around the number, lit from the stream's side first; the ring turns 70°. */
  function ring([x, y]: Pt, [fx, fy]: Pt, palette: TuftPalette) {
    const spin = part('st-beam-ring')
    spin.style.left = `${x}px`
    spin.style.top = `${y}px`
    const entry = Math.atan2(fy - y, fx - x)
    const n = 9 + Math.floor(Math.random() * 3)
    let ang = entry + Math.random() * 0.6
    const fades: Promise<unknown>[] = [
      play(spin, [{ transform: 'rotate(0deg)' }, { transform: 'rotate(70deg)' }], { duration: RING_TURN, easing: 'cubic-bezier(.2,.7,.3,1)' }),
    ]
    for (let i = 0; i < n; i++) {
      ang += ((2 * Math.PI) / n) * (0.55 + Math.random() * 0.9) // uneven spacing
      const rad = RING_RADIUS + gauss() * 4
      const off = Math.abs(Math.atan2(Math.sin(ang - entry), Math.cos(ang - entry)))
      const delay = (off / Math.PI) * 170 + Math.random() * 50
      const life = 420 + Math.random() * 300
      const r = ((ang + Math.PI / 2) * 180) / Math.PI + gauss() * 20
      const curl = 8 + Math.random() * 20
      const s = 0.6 + Math.random() * 0.45
      const dx = Math.cos(ang + Math.PI / 2) * (4 + Math.random() * 6)
      const dy = Math.sin(ang + Math.PI / 2) * (4 + Math.random() * 6)
      const tuft = part(`st-beam-rtuft st-beam-tuft--${palette}`, spin)
      tuft.style.left = `${Math.cos(ang) * rad}px`
      tuft.style.top = `${Math.sin(ang) * rad}px`
      tuft.style.backgroundPositionX = sprite()
      fades.push(
        play(
          tuft,
          [
            { opacity: 0, transform: `translate(-50%, -50%) rotate(${r}deg) scale(${s * 0.7})` },
            { opacity: 1, transform: `translate(-50%, -50%) rotate(${r}deg) scale(${s})`, offset: 0.14 },
            { opacity: 0, transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) rotate(${r + curl}deg) scale(${s * 0.8})` },
          ],
          { duration: life, delay, easing: 'ease-out' },
        ),
      )
    }
    return Promise.all(fades).then(() => spin.remove())
  }

  /** Fire one source into `target`. The caller staggers sources by STEP. */
  function fire(source: HTMLElement, target: Element, o: BeamOptions): BeamShot {
    const e = epoch
    marked.add(source)
    source.classList.add('st-duel-charge')
    const leaves = wait(CHARGE).then(() => {
      if (e !== epoch) return
      source.classList.remove('st-duel-charge')
      if (o.spend) source.classList.add('st-duel-spent')
      return wait(LEAD)
    })
    const flight = leaves.then(() => {
      if (e !== epoch || !source.isConnected || !target.isConnected) return undefined
      const from = centre(source)
      const to = centre(target)
      const path = beamPath(from, to, o.curved)
      const beam = stream(path, o.palette)
      playSfx('stream', { rate: o.palette === 'gold' ? 1 : 0.62 })
      const parts: Promise<unknown>[] = [beam.done]
      if (o.laser) parts.push(laserBeam(from, to))
      return { from, to, parts, arrived: beam.arrived }
    })
    // The head reaching the number drives both its sound and the turn.
    const hit = flight.then((f) => f?.arrived)
    const done = flight.then(async (f) => {
      await hit
      await wait(RING_AT)
      if (!f || e !== epoch) return
      await Promise.all([...f.parts, ring(f.to, f.from, o.palette)])
    })
    return { hit, done }
  }

  /** The sources take their own look back (after the verdict). */
  function restore() {
    for (const el of marked) el.classList.remove('st-duel-charge', 'st-duel-spent')
    marked.clear()
  }

  function clear() {
    epoch++
    restore()
    root?.remove()
    root = null
  }

  return { fire, restore, clear }
}
