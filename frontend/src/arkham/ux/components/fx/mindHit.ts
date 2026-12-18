/* 정신 피해 on an enemy a spell hits: the investigators' horror hit (fx/HitFx.vue) with its own values --
 * the picture twice more as screen-blended indigo ghosts drifting apart and the shudder -- but no
 * sapphire edge (the user dropped it for enemies, 2026-12-18). And the grip's squeeze (tentacles,
 * A′): a hard squeeze, then pulses. Played on the elements (Web Animations), so the scene card can
 * move its picture and frame and leave its diamonds where they are. Nothing under reduced motion. */

const reduced = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

// HitFx's fx-ghost-left / fx-ghost-right and playback-fx-shudder, as keyframes
const GHOSTS: readonly (readonly [number, number, number, number])[][] = [
  [[0, 0, 0, 0], [0.2, 0.56, -7, -2], [0.55, 0.34, -3.5, 1], [1, 0, 0, 0]],
  [[0, 0, 0, 0], [0.2, 0.48, 7, 2], [0.55, 0.28, 3.5, -1], [1, 0, 0, 0]],
]
const SHUDDER: Keyframe[] = [
  { offset: 0, translate: '0 0' },
  { offset: 0.14, translate: '-2.5px 0' },
  { offset: 0.28, translate: '2.5px -1px' },
  { offset: 0.42, translate: '-2px 1px' },
  { offset: 0.56, translate: '1.5px 0' },
  { offset: 0.74, translate: '-1px 0' },
  { offset: 1, translate: '0 0' },
]
const SQUEEZE: Keyframe[] = [
  { offset: 0, scale: '1 1' },
  { offset: 0.12, scale: '0.95 0.98' },
  { offset: 0.3, scale: '0.97 0.988' },
  { offset: 0.45, scale: '0.95 0.98' },
  { offset: 0.6, scale: '0.965 0.986' },
  { offset: 1, scale: '1 1' },
]

/** The mind hit `delayMs` from now: `picture` copied twice as ghosts (placed right after it, so
 * whatever lies over the picture stays over them) and `moving` shuddering. */
export function playMindHit(picture: Element, moving: readonly Element[], delayMs: number): Animation[] {
  if (reduced()) return []
  const running: Animation[] = []
  for (const drift of GHOSTS) {
    const ghost = picture.cloneNode(true) as HTMLElement
    ghost.setAttribute('aria-hidden', 'true')
    Object.assign(ghost.style, {
      position: 'absolute', inset: '0', pointerEvents: 'none', mixBlendMode: 'screen', opacity: '0', visibility: 'visible',
      filter: 'hue-rotate(195deg) saturate(2.2) brightness(0.95)',
    })
    picture.after(ghost)
    const a = ghost.animate(
      drift.map(([offset, opacity, x, y]) => ({ offset, opacity, translate: `${x}px ${y}px` })),
      { duration: 620, delay: delayMs + 20, easing: 'ease-out', fill: 'both' },
    )
    a.finished.then(() => ghost.remove(), () => ghost.remove())
    running.push(a)
  }
  for (const el of moving) running.push(el.animate(SHUDDER, { duration: 520, delay: delayMs + 30 }))
  return running
}

/** The grip's squeeze on `moving`, `delayMs` from now. */
export function playSqueeze(moving: readonly Element[], delayMs: number): Animation[] {
  if (reduced()) return []
  return moving.map((el) => el.animate(SQUEEZE, { duration: 1200, delay: delayMs, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1)' }))
}
