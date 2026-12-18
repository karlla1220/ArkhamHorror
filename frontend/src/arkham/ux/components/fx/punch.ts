import { seeded, type Pt } from '@/arkham/ux/components/fx/bladeCuts'

/* A blow (blunt: a fist, a club, anything not a gun, blade or spell), as the chosen mockup A
 * draws it: the picture squashes where it is struck and holds there (a hitstop), is knocked
 * along the blow, wobbles home; a thin shockwave ring spreads from the spot past the card's edge
 * (PunchRing, in AttackBluntFx). One motion for the map's scene card (SceneEnemyFace), a printed
 * card (AttackBluntFx) and the defeat's art before its finisher (EnemyDefeatArt).
 *
 * Where each strike lands and which way it travels is seeded by the attack's log row, as a
 * blade's cuts are (bladeCuts): every seat plays the same blows. Strikes alternate sides, a jab
 * and a cross. Nothing plays under reduced motion. */
export const PUNCH_MS = 540
const EASE = 'cubic-bezier(0.2, 0.9, 0.3, 1)'

export interface Punch {
  /** Where the fist lands, in % of the picture. */
  at: Pt
  /** The way it travels (a unit vector in screen axes). */
  dir: Pt
}

/** Strike `strike` of the attack seeded `seed`. `rightward`: it travels left to right (the
 *  face-off's last blow, from the investigator's side, never back toward them). */
export function punchAt(seed: number, strike: number, rightward = false): Punch {
  const next = seeded(Math.imul(seed + 1, 2654435761) + strike * 40503)
  const angle = (next() * 2 - 1) * Math.PI * 0.35 + (strike % 2 ? Math.PI : 0)
  let dx = Math.cos(angle)
  const dy = Math.sin(angle) * 0.6
  if (rightward) dx = Math.abs(dx)
  const len = Math.hypot(dx, dy)
  const dir: Pt = [dx / len, dy / len]
  const round = (v: number) => Math.round(v * 100) / 100
  return { at: [round(50 - dir[0] * 14 + (next() - 0.5) * 10), round(50 - dir[1] * 14 + (next() - 0.5) * 10)], dir }
}

export interface PunchParts {
  /** The picture's box: the blow's spot is in % of it. */
  box: Element
  /** What squashes and is knocked (the art and its frame), each about the struck spot. */
  body: readonly Element[]
  /** Moved whole along the blow, a beat behind (the discs, the token rail). */
  plates?: readonly Element[]
}

/** Strikes `0 .. strikes-1` of the attack seeded `seed`, the first `firstMs` from now, then
 *  `gapMs` apart. */
export function playPunches(parts: PunchParts, seed: number, strikes: number, firstMs: number, gapMs: number): Animation[] {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return []
  const w = parts.box.getBoundingClientRect().width
  if (w === 0) return []
  const running: Animation[] = []
  for (let i = 0; i < strikes; i++) {
    const { at, dir: [dx, dy] } = punchAt(seed, i)
    const m = w * 0.07
    const px = (k: number) => `${dx * m * k}px ${dy * m * k}px`
    // Squashed along the blow's main axis, about the struck spot.
    const squash = Math.abs(dx) > Math.abs(dy) ? '0.88 1.06' : '1.06 0.88'
    const origin = `${at[0]}% ${at[1]}%`
    const timing: KeyframeAnimationOptions = { duration: PUNCH_MS, delay: firstMs + i * gapMs }
    const body = [
      { translate: '0 0', scale: '1 1', rotate: '0deg', filter: 'none' },
      // the hit: squashed and lit, held (hitstop, ~60 ms)
      { translate: px(0.4), scale: squash, rotate: `${dx * 2}deg`, filter: 'brightness(1.5)', offset: 0.04 },
      { translate: px(0.4), scale: squash, rotate: `${dx * 2}deg`, filter: 'brightness(1.3)', offset: 0.15 },
      // knocked along the blow, then a wobble home
      { translate: px(1), scale: '1.03 0.98', rotate: `${dx * 3}deg`, filter: 'none', offset: 0.32 },
      { translate: px(-0.3), scale: '0.99 1.01', rotate: `${-dx}deg`, filter: 'none', offset: 0.55 },
      { translate: px(0.1), scale: '1 1', rotate: '0deg', filter: 'none', offset: 0.75 },
      { translate: '0 0', scale: '1 1', rotate: '0deg', filter: 'none' },
    ].map((k) => ({ ...k, transformOrigin: origin }))
    // Lit on top of the element's own filter (an exhausted card's grey), not in its place.
    for (const el of parts.body) {
      const own = getComputedStyle(el).filter
      const lit = (f: string) => (f === 'none' ? own : own === 'none' ? f : `${own} ${f}`)
      running.push(el.animate(body.map((k) => ({ ...k, filter: lit(k.filter) })), timing))
    }
    const plate: Keyframe[] = [
      { translate: '0 0' },
      { translate: px(1), offset: 0.4 },
      { translate: px(-0.3), offset: 0.7 },
      { translate: '0 0' },
    ]
    for (const el of parts.plates ?? []) running.push(el.animate(plate, { ...timing, delay: timing.delay! + 40, easing: EASE }))
  }
  return running
}
