/* A blade's cuts: where each strike cuts the card it hits, and how the two sides move. One
 * place for the blade FX's arc and line (AttackBladeFx), the copies a printed card is cut from,
 * and the scene card's own halves and plates (SceneEnemyFace), so the swing, the split and what
 * rides on each side agree.
 *
 * A cut runs through the card's box, from one edge point to another, in % of the box. Each
 * strike's goes a random way through the card's middle, seeded by the attack's log row: every
 * seat draws the same swings for the same attack (playback is the same on every seat), and the
 * next attack swings differently. Whether two plates part the same way or opposite ways follows
 * from the cut, not from the plate. */
export type Pt = readonly [number, number]

export interface BladeCut {
  from: Pt
  to: Pt
}

// mulberry32: a small seeded generator, the same numbers everywhere for the same seed.
export function seeded(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const round = (v: number) => Math.round(v * 100) / 100

/** The cut through `p` (% of the box) at `angle` (radians), edge to edge. */
export function cutThrough(p: Pt, angle: number): BladeCut {
  const d: Pt = [Math.cos(angle), Math.sin(angle)]
  // How far from p, going `sign` along d, before the line leaves the box.
  const reach = (sign: 1 | -1) =>
    Math.min(
      ...[0, 1].flatMap((k) => {
        const v = d[k] * sign
        return v > 1e-9 ? [(100 - p[k]) / v] : v < -1e-9 ? [-p[k] / v] : []
      }),
    )
  const ahead = reach(1)
  const behind = reach(-1)
  return {
    from: [round(p[0] - d[0] * behind), round(p[1] - d[1] * behind)],
    to: [round(p[0] + d[0] * ahead), round(p[1] + d[1] * ahead)],
  }
}

/** Strike `strike`'s cut of the attack seeded `seed`: a random way through the card's middle. */
export function bladeCut(seed: number, strike: number): BladeCut {
  const next = seeded(Math.imul(seed + 1, 2654435761) + strike * 40503)
  const angle = next() * Math.PI
  return cutThrough([42 + next() * 16, 42 + next() * 16], angle)
}

const CORNERS: readonly Pt[] = [[0, 0], [100, 0], [100, 100], [0, 100]]

const cross = (c: BladeCut, p: Pt) =>
  (c.to[0] - c.from[0]) * (p[1] - c.from[1]) - (c.to[1] - c.from[1]) * (p[0] - c.from[0])

/** The side of the cut a point lies on (% of the box): 1 or -1. Scaling the box keeps the sign. */
export const cutSide = (c: BladeCut, p: Pt): 1 | -1 => (cross(c, p) >= 0 ? 1 : -1)

/** One side of the cut as a clip-path polygon. */
export function cutHalf(c: BladeCut, side: 1 | -1): string {
  const pts: Pt[] = [c.from, c.to, ...CORNERS.filter((k) => cross(c, k) !== 0 && cutSide(c, k) === side)]
  const mx = pts.reduce((s, p) => s + p[0], 0) / pts.length
  const my = pts.reduce((s, p) => s + p[1], 0) / pts.length
  pts.sort((a, b) => Math.atan2(a[1] - my, a[0] - mx) - Math.atan2(b[1] - my, b[0] - mx))
  return `polygon(${pts.map(([x, y]) => `${x}% ${y}%`).join(', ')})`
}

/** How far side 1 moves at the split's widest, for a box `w` x `h` (any one unit): `slide`
 * along the cut (toward `to`) and `apart` off it. Side -1 moves the opposite way. */
export function cutShift(c: BladeCut, w: number, h: number, slide: number, apart: number): [number, number] {
  let dx = ((c.to[0] - c.from[0]) * w) / 100
  let dy = ((c.to[1] - c.from[1]) * h) / 100
  const len = Math.hypot(dx, dy) || 1
  dx /= len
  dy /= len
  // (-dy, dx) points to side 1: its cross with the cut's direction is dx² + dy² > 0.
  return [dx * slide - dy * apart, dy * slide + dx * apart]
}

/** The blade's arc along a cut in a 100 x 100 box (its outer crescent and its white core), and
 * the line it leaves: the swing runs well past the card's edges, as a sword's would. */
export function cutStroke(c: BladeCut) {
  let dx = c.to[0] - c.from[0]
  let dy = c.to[1] - c.from[1]
  const len = Math.hypot(dx, dy) || 1
  dx /= len
  dy /= len
  const nx = -dy
  const ny = dx
  const at = (p: Pt, along: number, off = 0): string =>
    `${(p[0] + dx * along + nx * off).toFixed(1)},${(p[1] + dy * along + ny * off).toFixed(1)}`
  const mid: Pt = [(c.from[0] + c.to[0]) / 2, (c.from[1] + c.to[1]) / 2]
  const PAST = 32
  const a = at(c.from, -PAST)
  const b = at(c.to, PAST)
  return {
    line: { x1: c.from[0] - dx * PAST, y1: c.from[1] - dy * PAST, x2: c.to[0] + dx * PAST, y2: c.to[1] + dy * PAST },
    outer: `M${a} Q${at(mid, -8, 18)} ${b} Q${at(mid, -4, 7)} ${a} Z`,
    core: `M${at(c.from, -PAST + 3)} Q${at(mid, -6, 13)} ${at(c.to, PAST - 4)} Q${at(mid, -3, 9)} ${at(c.from, -PAST + 3)} Z`,
    gradient: { x1: c.from[0] / 100, y1: c.from[1] / 100, x2: c.to[0] / 100, y2: c.to[1] / 100 },
  }
}

export interface NeedleOptions {
  /** Half its width at the thickest, in px. */
  width: number
  /** How fast it thins toward its ends: higher, a shorter thick middle. */
  taper?: number
  /** How far past the card it runs at each end, in % of the cut's length through it. */
  past?: number
  /** Beside the cut, in px (a hairline next to the blade). */
  off?: number
  /** The part of its length it covers, 0..1. */
  from?: number
  to?: number
}

/** A blade's line along a cut, filled, thick in the middle and coming to a point at each end
 * (an SVG stroke can't change its width along its length), in px of a `w` x `h` box (the SVG's
 * viewBox). Along the cut itself, so the picture parts exactly where the blade went. Its ends run
 * only a little past the card: further, and the thinning falls where nothing shows. */
export function cutNeedle(c: BladeCut, w: number, h: number, o: NeedleOptions): string {
  const { width, taper = 1.5, past = 14, off = 0, from = 0, to = 1 } = o
  const ax = (c.from[0] * w) / 100
  const ay = (c.from[1] * h) / 100
  let dx = ((c.to[0] - c.from[0]) * w) / 100
  let dy = ((c.to[1] - c.from[1]) * h) / 100
  const len = Math.hypot(dx, dy) || 1
  dx /= len
  dy /= len
  const ext = (len * past) / 100
  const total = len + 2 * ext
  const nx = -dy
  const ny = dx
  const left: string[] = []
  const right: string[] = []
  const steps = 32
  for (let i = 0; i <= steps; i++) {
    const t = from + ((to - from) * i) / steps
    const along = -ext + total * t
    const half = width * Math.pow(Math.sin(Math.PI * t), taper)
    const cx = ax + dx * along + nx * off
    const cy = ay + dy * along + ny * off
    left.push(`${(cx + nx * half).toFixed(2)},${(cy + ny * half).toFixed(2)}`)
    right.push(`${(cx - nx * half).toFixed(2)},${(cy - ny * half).toFixed(2)}`)
  }
  return `M${left.join(' L')} L${right.reverse().join(' L')} Z`
}
