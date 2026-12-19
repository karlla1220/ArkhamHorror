/* 주술's tentacles: thorned arms of the dark rising inside the card a spell hits, drawn on a canvas
 * that the card's own box cuts (their roots stay past its edge, so they come from somewhere). The
 * shapes, the layout (a frame: in from the four edges, the middle open) and the timing are the
 * tentacle v5 mock-up's, the one picked on 2026-12-11 (the side thread "적 처치 시 사라지는 효과
 * 목업"); the spell mock-up of 2026-12-18 put them on the map and in the face-off:
 * - lash (A, the map, 1 damage): a fast rise, a shivering hold, one lash to the middle, a sink.
 * - grip (A′, the map at 2+ damage, and every kill): a slow creep in, a grip held as pulses.
 * Each attack's row seeds where each arm roots and how long it is (the same on every seat).
 *
 * Cheap on purpose: no shadow blur and no mask -- the glow is one wider translucent stroke under
 * each arm. One rAF loop per canvas, stopped when the play is over. */

export type TentacleMotion = 'lash' | 'grip' | 'gripKill'

/** When the hit lands (the lash, the grip), ms after the tentacles start. */
export const TENTACLE_HIT_MS: Readonly<Record<TentacleMotion, number>> = { lash: 644, grip: 600, gripKill: 600 }
/** When they have all sunk back, ms after they start. */
export const TENTACLE_END_MS: Readonly<Record<TentacleMotion, number>> = { lash: 1900, grip: 2300, gripKill: 3200 }

const PAL = { fill: '#06030b', gap: '#bfa8ff', glow: 'rgba(130, 90, 255, 0.28)', back: 'rgba(96, 72, 160, 0.55)' }

// mulberry32, as bladeCuts': the same numbers everywhere for the same seed.
function seeded(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

interface Arm {
  back: boolean
  x: number
  y: number
  angle: number
  len: number
  r0: number
  p: number
  curl: number
  s: number
  side: number
  lean: number
  sPhase: number
  phase: number
  tOff: number
  tSide: number[]
  delay: number
}

interface Pt {
  x: number
  y: number
  a: number
  r: number
}

const N = 64
const ease3 = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3)

// A whip tapering to a needle, its hook at the end, shivering while raised, bent by `strike`.
function spine(T: Arm, grow: number, strike: number, time: number): Pt[] {
  const pts: Pt[] = []
  const hide = (1 - grow) * T.len * 1.05 - strike * T.len * 0.1
  let x = T.x - Math.cos(T.angle) * hide
  let y = T.y - Math.sin(T.angle) * hide
  let a = T.angle
  const seg = T.len / N
  for (let i = 0; i <= N; i++) {
    const u = i / N
    pts.push({ x, y, a, r: T.r0 * Math.pow(1 - u, 1.05) * (1 + 0.6 * Math.pow(1 - u, 6)) + 0.2 })
    const sBend = T.s * Math.sin(u * Math.PI * 1.4 + T.sPhase) * (1 - u * 0.6)
    const hook = T.curl * 14 * Math.pow(u, T.p)
    const lunge = T.lean * strike * (0.4 + u) * 7.8
    const shiver = 0.55 * Math.sin(time * 19 + T.phase + u * 10) * u * grow
    a += (sBend * 2 + hook + lunge + shiver) / N
    x += Math.cos(a) * seg
    y += Math.sin(a) * seg
  }
  return pts
}

function bodyPath(P: Pt[], rootRun: number): Path2D {
  const L: [number, number][] = []
  const R: [number, number][] = []
  for (const p of P) {
    const nx = -Math.sin(p.a)
    const ny = Math.cos(p.a)
    L.push([p.x + nx * p.r, p.y + ny * p.r])
    R.push([p.x - nx * p.r, p.y - ny * p.r])
  }
  const tip = P[P.length - 1]
  const a0 = P[0].a
  const path = new Path2D()
  path.moveTo(L[0][0] - Math.cos(a0) * rootRun, L[0][1] - Math.sin(a0) * rootRun)
  for (const [x, y] of L) path.lineTo(x, y)
  path.lineTo(tip.x + Math.cos(tip.a) * 3, tip.y + Math.sin(tip.a) * 3)
  for (let i = R.length - 1; i >= 0; i--) path.lineTo(R[i][0], R[i][1])
  path.lineTo(R[0][0] - Math.cos(a0) * rootRun, R[0][1] - Math.sin(a0) * rootRun)
  path.closePath()
  return path
}

// Sparse claws raked back on the outer edge, a few small teeth on the inner edge (v5's thinned density).
function spikes(T: Arm, P: Pt[]): Path2D {
  const path = new Path2D()
  let i = 5 + T.tOff * 2
  while (i < N - 6) {
    const p = P[i]
    const tx = Math.cos(p.a)
    const ty = Math.sin(p.a)
    const sd = T.tSide[i % T.tSide.length]
    const nx = -ty * sd
    const ny = tx * sd
    const bw = p.r * 0.9 + 1.2
    const len = p.r * 1.1 + 2.5
    const ex = p.x + nx * p.r * 0.7
    const ey = p.y + ny * p.r * 0.7
    path.moveTo(ex + (tx * bw) / 2, ey + (ty * bw) / 2)
    path.quadraticCurveTo(ex + nx * len * 0.9 + tx * len * 0.2, ey + ny * len * 0.9 + ty * len * 0.2, ex + nx * len - tx * len * 0.55, ey + ny * len - ty * len * 0.55)
    path.lineTo(ex - (tx * bw) / 2, ey - (ty * bw) / 2)
    path.closePath()
    i += 9 + ((i * 7) % 5)
  }
  for (let j = 4; j < N - 8; j += 5) {
    const p = P[j]
    const tx = Math.cos(p.a)
    const ty = Math.sin(p.a)
    const nx = -ty * T.side
    const ny = tx * T.side
    const b = Math.max(0.7, p.r * 0.22)
    const h = Math.max(1, p.r * 0.34)
    const ex = p.x + nx * p.r * 0.92
    const ey = p.y + ny * p.r * 0.92
    path.moveTo(ex - tx * b, ey - ty * b)
    path.lineTo(ex + nx * h + tx * b * 0.6, ey + ny * h + ty * b * 0.6)
    path.lineTo(ex + tx * b, ey + ty * b)
    path.closePath()
  }
  return path
}

function draw(ctx: CanvasRenderingContext2D, T: Arm, grow: number, strike: number, time: number) {
  if (grow <= 0.01) return
  const P = spine(T, grow, strike, time)
  // The root runs on past the box by a share of the arm's length, not a fixed size: the grip draws
  // the arm in by up to 0.13 of it (spine's `hide`), and a big face-off showed the cut-off root.
  const body = bodyPath(P, 30 + T.len * 0.25)
  const sp = spikes(T, P)
  if (T.back) {
    ctx.fillStyle = PAL.back
    ctx.fill(body)
    ctx.fill(sp)
    return
  }
  ctx.lineJoin = 'miter'
  // the glow: one wide translucent stroke, not a shadow blur
  ctx.strokeStyle = PAL.glow
  ctx.lineWidth = 9
  ctx.stroke(body)
  ctx.strokeStyle = PAL.gap
  ctx.lineWidth = 2
  ctx.stroke(body)
  ctx.stroke(sp)
  ctx.fillStyle = PAL.fill
  ctx.fill(body)
  ctx.fill(sp)
}

const KIND = {
  whip: { K: 0.045, p: 7, curl: 1.3, s: 1, back: false },
  tall: { K: 0.075, p: 6, curl: 1.6, s: 1.3, back: false },
  thick: { K: 0.12, p: 5, curl: 1.7, s: 0.8, back: false },
  bg: { K: 0.05, p: 6, curl: 1.5, s: 1.4, back: true },
} as const

// v5's B layout, in a w×h box; the seed nudges each root and length.
function layout(w: number, h: number, seed: number): Arm[] {
  const rnd = seeded(Math.imul(seed + 1, 2654435761))
  const k = w / 180
  const tg = [w / 2, h / 2]
  const down = Math.PI / 2
  const up = -Math.PI / 2
  const arm = (kind: keyof typeof KIND, x0: number, y: number, angle: number, len0: number, dir: number): Arm => {
    const K = KIND[kind]
    const x = x0 + (rnd() - 0.5) * w * 0.08
    const len = len0 * k * (0.88 + rnd() * 0.24)
    const cross = Math.cos(angle) * (tg[1] - y) - Math.sin(angle) * (tg[0] - x)
    return {
      back: K.back, x, y, angle, len, r0: len * K.K, p: K.p, curl: K.curl * dir, s: K.s * -dir, side: dir,
      lean: (cross >= 0 ? 1 : -1) * (0.17 + rnd() * 0.1) * (K.back ? 0.5 : 1),
      sPhase: rnd() * 1.2, phase: rnd() * 6, tOff: Math.floor(rnd() * 4),
      tSide: [1, -1, 1, 1, -1, -1, 1].map((s) => (rnd() < 0.5 ? s : -s)),
      delay: (K.back ? 0 : 0.04) + rnd() * 0.1,
    }
  }
  return [
    arm('bg', w * 0.12, h + 2, up + 0.15, 130, 1), arm('bg', w * 0.5, h + 2, up - 0.1, 150, -1), arm('bg', w * 0.85, h + 2, up - 0.15, 120, 1),
    arm('bg', w * 0.28, -2, down - 0.1, 120, -1), arm('bg', w * 0.66, -2, down + 0.12, 135, 1),
    arm('bg', -2, h * 0.55, 0.2, 100, 1), arm('bg', w + 2, h * 0.3, Math.PI - 0.2, 105, -1),
    arm('tall', w * 0.3, h + 2, up + 0.05, 140, 1), arm('whip', w * 0.68, h + 2, up - 0.1, 165, -1),
    arm('thick', w * 0.08, h + 2, up + 0.3, 80, -1), arm('thick', w * 0.92, h + 2, up - 0.3, 75, 1),
    arm('whip', w * 0.82, -2, down + 0.12, 150, 1), arm('tall', w * 0.4, -2, down - 0.08, 110, -1), arm('thick', w * 0.12, -2, down + 0.2, 70, 1),
    arm('whip', -2, h * 0.35, 0.3, 120, 1), arm('tall', w + 2, h * 0.7, Math.PI + 0.3, 100, 1),
  ]
}

// v5's lash: a fast rise, a shivering hold, one lash (a snap, then a damped shudder), a sink.
const RISE = [0.08, 0.34]
const STRIKE = [0.5, 1.4]
const SINK = [1.35, 1.75]
const SNAP = 0.16
const lash = (w: number) => (w <= 0 || w >= 1 ? 0 : w < SNAP ? Math.sin(((w / SNAP) * Math.PI) / 2) : Math.exp(-(w - SNAP) * 4.5) * Math.cos((w - SNAP) * 14))

/** grow (0 hidden, 1 risen) and strike (the bend toward the middle) at `k` s into an arm's play. */
function phaseOf(motion: TentacleMotion, k: number): { grow: number; strike: number } {
  switch (motion) {
    case 'lash':
      return { grow: ease3((k - RISE[0]) / (RISE[1] - RISE[0])) * (1 - ease3((k - SINK[0]) / (SINK[1] - SINK[0]))), strike: lash((k - STRIKE[0]) / (STRIKE[1] - STRIKE[0])) }
    case 'grip':
      // a creep in (0.45 s), the grip from 0.6 s held, released from 1.6 s, gone by 2.25 s
      return { grow: ease3((k - 0.05) / 0.45) * (1 - ease3((k - 1.8) / 0.45)), strike: k < 0.6 ? 0 : Math.min(1, (k - 0.6) * 6) * (1 - ease3((k - 1.6) / 0.3)) * 0.6 }
    case 'gripKill':
      // the grip tightening while the picture is crushed, then a sink back past the card's edge
      return { grow: ease3((k - 0.05) / 0.45) * (1 - ease3((k - 2.7) / 0.5)), strike: k < 0.6 ? 0 : Math.min(1.3, (k - 0.6) * 1.1) }
    default: {
      const never: never = motion
      throw new Error(`unhandled tentacle motion ${never}`)
    }
  }
}

/** Plays the tentacles on `canvas` (sized to its own layout box), starting `delayMs` from now.
 * Returns a stop function. Draws nothing under reduced motion. */
export function playTentacles(canvas: HTMLCanvasElement, motion: TentacleMotion, seed: number, delayMs = 0): () => void {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return () => {}
  // layout size, not the bounding box: the board may be zoomed
  const w = canvas.offsetWidth
  const h = canvas.offsetHeight
  if (w === 0 || h === 0) return () => {}
  // a big face-off canvas at full retina density costs more than it shows
  const dpr = Math.min(window.devicePixelRatio || 1, w * h > 200_000 ? 1.5 : 2)
  canvas.width = Math.round(w * dpr)
  canvas.height = Math.round(h * dpr)
  const ctx = canvas.getContext('2d')
  if (!ctx) return () => {}
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  const arms = layout(w, h, seed)
  const end = TENTACLE_END_MS[motion] / 1000
  const t0 = performance.now() + delayMs
  let frame = 0
  const tick = (now: number) => {
    const e = (now - t0) / 1000
    ctx.clearRect(0, 0, w, h)
    if (e >= 0) for (const arm of arms) {
      const p = phaseOf(motion, e - arm.delay)
      draw(ctx, arm, p.grow, p.strike, e)
    }
    frame = e < end ? requestAnimationFrame(tick) : 0
  }
  frame = requestAnimationFrame(tick)
  return () => {
    if (frame) cancelAnimationFrame(frame)
    frame = 0
  }
}

/** The motion a map hit of `damage` plays: one lash at 1, the grip at 2 or more (the user's pick). */
export function spellHitMotion(damage: number): TentacleMotion {
  return damage >= 2 ? 'grip' : 'lash'
}
