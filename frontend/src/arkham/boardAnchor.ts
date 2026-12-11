/* Where an entity is drawn right now -- the one lookup for everything that points at a
 * card on screen (a peer's focus, the action picker's anchored panel, a test's cause).
 *
 * Order: an explicit anchor (the act/agenda cards in the top bar), its HUD tile, its
 * card in hand (a card's entity takes its card's id), an enemy on the map or in a threat
 * area (an engaged enemy is drawn in both), a location, then anything else carrying its
 * id. Only what lies within the viewport counts; one drawing found by two selectors, or
 * a card inside its own wrapper, counts once. */
export function entityElements(entityId: string | null | undefined): Element[] {
  if (!entityId) return []
  const id = CSS.escape(entityId)
  const found = [
    ...document.querySelectorAll(`[data-anchor-id="${id}"]`),
    ...document.querySelectorAll(`.hud-tile[data-entity-id="${id}"]`),
    ...document.querySelectorAll(`.card-container[data-index="${id}"]`),
    ...document.querySelectorAll(`[data-enemy-id="${id}"], [data-engaged-enemy-id="${id}"]`),
    ...document.querySelectorAll(`.card--locations[data-id="${id}"]`),
    ...document.querySelectorAll(`[data-entity-id="${id}"], [data-id="${id}"]`),
  ]
  const kept: Element[] = []
  for (const e of found) {
    if (kept.some((k) => k === e || k.contains(e) || e.contains(k))) continue
    const r = e.getBoundingClientRect()
    if (r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < window.innerHeight) kept.push(e)
  }
  return kept
}

/* The card's own picture inside its element, cut to the element: a HUD panel paints a
 * cropped art larger than itself, and that overflow is not where the card is. */
function drawnRect(e: Element): DOMRect {
  const box = e.getBoundingClientRect()
  const img = e.querySelector('img')?.getBoundingClientRect()
  if (!img) return box
  const left = Math.max(box.left, img.left)
  const top = Math.max(box.top, img.top)
  const right = Math.min(box.right, img.right)
  const bottom = Math.min(box.bottom, img.bottom)
  return right > left && bottom > top ? new DOMRect(left, top, right - left, bottom - top) : box
}

export const entityRects = (entityId: string | null | undefined): DOMRect[] => entityElements(entityId).map(drawnRect)

/* The map before the HUD: the map is the same on every seat, the HUD shows only the
 * seat being viewed (another investigator's engaged enemy is on the map alone). */
export function mapFirst<T extends Element>(els: T[]): T[] {
  const onMap = (e: Element) => !!e.closest('.location-cards-container')
  return [...els].sort((a, b) => Number(onMap(b)) - Number(onMap(a)))
}

/* The 재생 모달 sits beside the map's copy of its row's place (components.css); one off the
 * map's view leaves it in the middle, over the hand. So the map scrolls it into view, the
 * least way, as the row starts. Never zooms, never scrolls back, and leaves alone a map
 * being dragged (Scenario.vue marks it) and a place drawn only in the HUD. Scrolled by
 * hand: scrollIntoView would scroll every scrolling ancestor, the page too. */
export function revealPlaybackAnchor() {
  const anchor = document.querySelector('.location-cards-container .playback-anchor')
  const scroller = anchor?.closest<HTMLElement>('.location-cards-scroller')
  if (!anchor || !scroller || scroller.dataset.panning !== undefined) return
  const a = anchor.getBoundingClientRect()
  const s = scroller.getBoundingClientRect()
  const left = s.left + scroller.clientLeft
  const top = s.top + scroller.clientTop
  // 'nearest': the least scroll that shows it whole, or its start when it is bigger than the view.
  const nearest = (start: number, end: number, from: number, size: number) =>
    start < from ? (end > from + size ? 0 : start - from) : end > from + size ? Math.min(start - from, end - from - size) : 0
  const dx = nearest(a.left, a.right, left, scroller.clientWidth)
  const dy = nearest(a.top, a.bottom, top, scroller.clientHeight)
  if (dx !== 0 || dy !== 0) scroller.scrollBy({ left: dx, top: dy, behavior: 'smooth' })
}
