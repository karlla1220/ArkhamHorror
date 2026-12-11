/* Where an entity is drawn right now: its HUD tile, its card in hand (a card's entity
 * takes its card's id), then the board -- an engaged enemy is drawn twice, on the map
 * and in its investigator's threat area. Only what is on screen counts. */
export function entityRects(entityId: string | null | undefined): DOMRect[] {
  if (!entityId) return []
  const id = CSS.escape(entityId)
  const els = [
    ...document.querySelectorAll(`.hud-tile[data-entity-id="${id}"]`),
    ...document.querySelectorAll(`.card-container[data-index="${id}"]`),
    ...document.querySelectorAll(`[data-enemy-id="${id}"], [data-engaged-enemy-id="${id}"]`),
    ...document.querySelectorAll(`img.card--locations[data-id="${id}"]`),
    ...document.querySelectorAll(`[data-entity-id="${id}"], [data-id="${id}"]`),
  ]
  const seen: Element[] = []
  const rects: DOMRect[] = []
  for (const e of els) {
    // One drawing found by two selectors, or a card inside its own wrapper, is one place.
    if (seen.some((s) => s === e || s.contains(e) || e.contains(s))) continue
    const r = (e.querySelector('img') ?? e).getBoundingClientRect()
    if (r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < window.innerHeight) {
      seen.push(e)
      rects.push(r)
    }
  }
  return rects
}
