import { bladeCut, cutHalf, cutShift, cutSide } from '@/arkham/ux/components/fx/bladeCuts'

/* A blade's cleave of the picture it strikes, once a strike (bladeCuts): what keeps one side of
 * the cut and what keeps the other part along it and close again. One motion for the map's scene
 * card (SceneEnemyFace) and the defeat's art (EnemyDefeatArt), so a strike reads the same in both.
 * Plates ride the side their centre is on and are not cut. As the blade lands, 25 ms before the
 * parting, the picture flashes once in high contrast (the impact frame, as anime cuts do).
 * Web Animations: each strike has its own cut. Nothing plays under reduced motion. */
const SPLIT_MS = 560
// How far each side moves at the widest, in the picture's width: along the cut and off it.
const SLIDE = 0.08
const APART = 0.03
const EASE = 'cubic-bezier(0.2, 0.9, 0.3, 1)'

export interface CleaveParts {
  /** The picture's box: the cut and the shifts are measured in it. */
  box: Element
  sideA: readonly Element[]
  sideB: readonly Element[]
  /** Not cut, each moved whole with its side. */
  plates?: readonly (readonly Element[])[]
  /** Side B is hidden but while it moves (a copy laid over the picture). */
  revealB?: boolean
}

/** Strikes `0 .. strikes-1` of the attack seeded `seed`, the first `firstMs` from now, then
 * `gapMs` apart. */
export function playCleaves(parts: CleaveParts, seed: number, strikes: number, firstMs: number, gapMs: number): Animation[] {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return []
  const box = parts.box.getBoundingClientRect()
  if (box.width === 0 || box.height === 0) return []
  const moves = ([x, y]: [number, number]) =>
    [0, 1, 0.6, 0, 0].map((k, i) => ({ offset: [0, 0.16, 0.55, 0.88, 1][i], translate: `${x * k}px ${y * k}px` }))
  const running: Animation[] = []
  for (let i = 0; i < strikes; i++) {
    const cut = bladeCut(seed, i)
    const shift = cutShift(cut, box.width, box.height, box.width * SLIDE, box.width * APART)
    const back: [number, number] = [-shift[0], -shift[1]]
    const timing: KeyframeAnimationOptions = { duration: SPLIT_MS, delay: firstMs + i * gapMs, easing: EASE }
    for (const el of parts.sideA) running.push(el.animate(moves(shift).map((k) => ({ ...k, clipPath: cutHalf(cut, 1) })), timing))
    for (const el of parts.sideB)
      running.push(el.animate(moves(back).map((k) => ({ ...k, clipPath: cutHalf(cut, -1), ...(parts.revealB ? { opacity: 1 } : {}) })), timing))
    const flash = [
      { filter: 'none' },
      { filter: 'brightness(2.6) contrast(1.6) saturate(0)', offset: 0.15 },
      { filter: 'brightness(1.25)', offset: 0.4 },
      { filter: 'none' },
    ]
    for (const el of parts.sideA) running.push(el.animate(flash, { duration: 180, delay: Math.max(0, firstMs - 25) + i * gapMs }))
    for (const els of parts.plates ?? []) {
      const r = els[0].getBoundingClientRect()
      const at: [number, number] = [((r.left + r.width / 2 - box.left) / box.width) * 100, ((r.top + r.height / 2 - box.top) / box.height) * 100]
      const side = cutSide(cut, at) === 1 ? shift : back
      for (const el of els) running.push(el.animate(moves(side), timing))
    }
  }
  return running
}
