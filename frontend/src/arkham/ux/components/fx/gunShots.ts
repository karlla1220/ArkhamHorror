import { GUN_AIM_MS, strikeGapMs } from '@/arkham/ux/components/fx/fxTiming'

/* A gun's shots (the chosen A, 관통): where each bullet goes through the picture it hits, how big
 * the hole is, and what flies out the back. One place for the tracer that brings it (AttackShotFx,
 * drawn by the board cut-in or the face-off), the hole the picture gets (AttackFirearmFx, and
 * FinisherFirearmFx for the killing one), so the line ends where the hole opens.
 *
 * Seeded by the attack's log row, as a blade's cuts are (bladeCuts): every seat sees the same
 * holes for the same attack, the next attack lands elsewhere. */

// mulberry32, the same generator bladeCuts seeds its cuts with.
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

/** What is shot: a card on the board (its art under the frame) or a face-off's illustration. */
export type GunPicture = 'card' | 'art'

// Where holes may land, in % of the picture [left, top, right, bottom]: round the middle, off the
// frame's bars on a card.
const HOLE_BOX: Record<GunPicture, readonly [number, number, number, number]> = {
  card: [28, 28, 72, 78],
  art: [30, 24, 70, 66],
}

/** Shot `i` of the attack seeded `seed`: where it goes through, in % of the picture. */
export function gunHole(seed: number, i: number, picture: GunPicture): [number, number] {
  const next = seeded(Math.imul(seed + 1, 2654435761) + i * 40503)
  const [l, t, r, b] = HOLE_BOX[picture]
  return [l + next() * (r - l), t + next() * (b - t)]
}

/** A hole's radius, in the picture's width: a board card's (small on the screen, so a larger
 * share), a face-off's and the killing shot's. Its scorched rim is four radii wide (the hole is its middle half). */
export const HOLE_RADIUS = { card: 0.0385, art: 0.022, final: 0.0495 } as const
export const RIM_PER_RADIUS = 4

/** A tracer reaches its hole this long after it leaves the muzzle (AttackShotFx's impact). */
export const GUN_TRAVEL_MS = 60

/** When each of a gun's `strikes` shots goes through, in ms after its FX mounts: its tracer left
 * GUN_TRAVEL_MS before (fxTiming's shotTimesMs). */
export function gunImpactsMs(strikes: number): number[] {
  const gap = strikeGapMs('firearm', strikes)
  return Array.from({ length: strikes }, (_, i) => GUN_AIM_MS + i * gap + GUN_TRAVEL_MS)
}

/** One shot's line, in px of the host that draws it: from (x, y) of AttackShotFx, `length` long
 * at `angle` (radians); `at` ms after the host mounts it; what flies out the back: `bits` scraps
 * up to `reach` px, behind a `spark` px wide. */
export interface GunShot {
  at: number
  length: number
  angle: number
  reach: number
  spark: number
  bits: number
}

/** The line from (x, y) to `to`, both in the host's px. */
export function shotLine(from: readonly [number, number], to: readonly [number, number]) {
  const dx = to[0] - from[0]
  const dy = to[1] - from[1]
  return { length: Math.hypot(dx, dy), angle: Math.atan2(dy, dx) }
}

/** What a hole in a picture `width` px wide sends out the back: a board card's, a face-off's,
 * the killing shot's. */
export function exitSpray(width: number, kind: 'card' | 'art' | 'final') {
  const k = { card: [0.6, 0.3, 7], art: [0.27, 0.12, 9], final: [0.53, 0.23, 22] }[kind]
  return { reach: width * k[0], spark: width * k[1], bits: k[2] }
}

export interface Scrap {
  /** Where it ends, in px from the hole, and how it turns. */
  dx: number
  dy: number
  rot: number
  w: number
  h: number
  ms: number
  color: number
}

/** The scraps out of shot `i`'s hole: torn card and brass, thrown along the shot's `angle`,
 * spreading and dropping a little. */
export function scraps(seed: number, i: number, angle: number, reach: number, n: number): Scrap[] {
  const next = seeded(Math.imul(seed + 7, 2246822519) + i * 3266489917)
  return Array.from({ length: n }, (_, k) => {
    const a = angle + (next() - 0.5) * 0.9
    const d = reach * (0.5 + next() * 0.7)
    const w = 2 + next() * 3.5
    return {
      dx: Math.cos(a) * d,
      dy: Math.sin(a) * d + reach * 0.25,
      rot: (next() - 0.5) * 720,
      w,
      h: w * (0.6 + next()),
      ms: 420 + next() * 160,
      color: k % 4,
    }
  })
}

/** A picture's mask with these holes cut through it (each at x, y px of the picture, r px). */
export function holeMask(holes: readonly { x: number; y: number; r: number }[]): string {
  return holes.map(({ x, y, r }) => `radial-gradient(circle ${r}px at ${x}px ${y}px, transparent 98%, #000 100%)`).join(', ')
}

/** Lays the holes (in % of `ref`'s box, radius in its width) on `el`, which may be another box
 * (the scene card's art under its frame) and may be scaled (the board's camera): in el's own px. */
export function maskFor(el: Element, ref: DOMRect, holes: readonly { at: readonly [number, number]; radius: number }[]): Keyframe {
  const box = el.getBoundingClientRect()
  const scale = box.width / ((el as HTMLElement).offsetWidth || box.width || 1)
  const px = holes.map(({ at, radius }) => ({
    x: (ref.left + (ref.width * at[0]) / 100 - box.left) / scale,
    y: (ref.top + (ref.height * at[1]) / 100 - box.top) / scale,
    r: (ref.width * radius) / scale,
  }))
  const mask = holeMask(px)
  return { maskImage: mask, webkitMaskImage: mask, maskComposite: 'intersect', webkitMaskComposite: 'source-in' } as Keyframe
}
