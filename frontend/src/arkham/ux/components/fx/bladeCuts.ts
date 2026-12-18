/* A blade's cuts: where each strike cuts the card it hits, and how the two sides move. One
 * place for the blade FX's arc and line (AttackBladeFx), the copies a printed card is cut from,
 * and the scene card's own halves and plates (SceneEnemyFace), so the swing, the split and what
 * rides on each side agree.
 *
 * A cut runs through the card's box, from one edge point to another, in % of the box. The
 * first strike's is the harmony mockup's (top-right to bottom-left); the next ones go across,
 * along the other diagonal and down, so a strike train reads as separate swings, and whether
 * two plates part the same way or opposite ways follows from the cut, not from the plate. */
export type Pt = readonly [number, number]

export interface BladeCut {
  from: Pt
  to: Pt
}

const CUTS: readonly BladeCut[] = [
  { from: [100, 0], to: [0, 100] },
  { from: [0, 46], to: [100, 54] },
  { from: [0, 0], to: [100, 100] },
  { from: [54, 0], to: [46, 100] },
  { from: [100, 28], to: [0, 72] },
]

export const bladeCut = (strike: number): BladeCut => CUTS[strike % CUTS.length]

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
