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

/* Find an entity's drawn box inside the map container (.location-cards-container), even if it
 * is currently scrolled outside the visible viewport so the attack camera can scroll to it first. */
export function mapEntityElement(entityId: string | null | undefined): HTMLElement | null {
  if (!entityId) return null
  const container = document.querySelector<HTMLElement>('.location-cards-container')
  if (!container) return null
  const id = CSS.escape(entityId)
  const selectors = [
    `[data-enemy-id="${id}"]`,
    `[data-engaged-enemy-id="${id}"]`,
    `.portrait-container[data-id="${id}"]`,
    `.card-wrapper[data-id="${id}"]`,
    `[data-entity-id="${id}"]`,
    `[data-id="${id}"]`,
  ]
  for (const sel of selectors) {
    const el = container.querySelector<HTMLElement>(sel)
    if (!el) continue
    const r = el.getBoundingClientRect()
    if (r.width > 0 && r.height > 0) return el
  }
  return null
}

/* Smooth-scrolls the map and resolves once it has stopped, not after a guessed time. With no room
 * left to scroll there is no scrollend to wait for. Capped, so a scroll the browser never ends
 * cannot hold a row. */
const MAP_SCROLL_MAX_MS = 1000
function scrollMapBy(scroller: HTMLElement, dx: number, dy: number): Promise<void> {
  const room = (at: number, by: number, max: number) => Math.abs(Math.min(Math.max(at + by, 0), max) - at)
  if (
    room(scroller.scrollLeft, dx, scroller.scrollWidth - scroller.clientWidth) < 1 &&
    room(scroller.scrollTop, dy, scroller.scrollHeight - scroller.clientHeight) < 1
  ) return Promise.resolve()
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(cap)
      scroller.removeEventListener('scrollend', done)
      resolve()
    }
    const cap = setTimeout(done, MAP_SCROLL_MAX_MS)
    scroller.addEventListener('scrollend', done)
    scroller.scrollBy({ left: dx, top: dy, behavior: 'smooth' })
  })
}

/* Resolves once the attack camera's move (the scroller's transform transition) is over. Read off
 * the transition itself: on a busy page it starts late, and a timer started beside it runs out
 * first. Capped as the scroll is. */
export function mapCameraSettled(): Promise<void> {
  const moves = (document.querySelector('.location-cards-scroller')?.getAnimations() ?? [])
    .filter((a) => a instanceof CSSTransition && a.transitionProperty === 'transform')
  if (moves.length === 0) return Promise.resolve()
  const cap = new Promise<void>((resolve) => setTimeout(resolve, MAP_SCROLL_MAX_MS))
  return Promise.race([Promise.allSettled(moves.map((a) => a.finished)).then(() => {}), cap])
}

/* Scroll .location-cards-scroller so the union of `els` lies comfortably inside the visible
 * map viewport before applying the attack camera zoom. Leaves panning maps alone; capped.
 * `topInset`: what covers the view's top (the target bar). */
export function revealMapElements(els: readonly Element[], topInset = 0): Promise<void> {
  if (els.length === 0) return Promise.resolve()
  const scroller = els[0].closest<HTMLElement>('.location-cards-scroller')
  if (!scroller || scroller.dataset.panning !== undefined) return Promise.resolve()
  const s = scroller.getBoundingClientRect()
  const viewLeft = s.left + scroller.clientLeft
  const viewTop = s.top + scroller.clientTop + topInset
  const viewW = scroller.clientWidth
  const viewH = scroller.clientHeight - topInset
  let left = Infinity
  let top = Infinity
  let right = -Infinity
  let bottom = -Infinity
  for (const el of els) {
    const r = el.getBoundingClientRect()
    if (r.width <= 0 || r.height <= 0) continue
    left = Math.min(left, r.left)
    top = Math.min(top, r.top)
    right = Math.max(right, r.right)
    bottom = Math.max(bottom, r.bottom)
  }
  if (!Number.isFinite(left)) return Promise.resolve()
  const pad = 24
  if (
    left >= viewLeft + pad &&
    right <= viewLeft + viewW - pad &&
    top >= viewTop + pad &&
    bottom <= viewTop + viewH - pad
  ) {
    return Promise.resolve()
  }
  const midX = (left + right) / 2
  const midY = (top + bottom) / 2
  return scrollMapBy(scroller, midX - (viewLeft + viewW / 2), midY - (viewTop + viewH / 2))
}

/* The map before the HUD: the map is the same on every seat, the HUD shows only the
 * seat being viewed (another investigator's engaged enemy is on the map alone). */
export function mapFirst<T extends Element>(els: T[]): T[] {
  const onMap = (e: Element) => !!e.closest('.location-cards-container')
  return [...els].sort((a, b) => Number(onMap(b)) - Number(onMap(a)))
}

/* The 재생 모달 sits beside the map's copy of its row's place (components.css); one off the
 * map's view leaves it in the middle, over the hand. So the map scrolls it to the middle of
 * its view as the row starts: at an edge, the modal beside it would hang over the sidebar.
 * Never zooms, never scrolls back, and leaves alone a map being dragged (Scenario.vue
 * marks it) and a place drawn only in the HUD. Scrolled by
 * hand: scrollIntoView would scroll every scrolling ancestor, the page too.
 *
 * Resolves once the map is there, so the caller shows the modal only then: a modal laid out
 * while its place is still off the view takes the middle, and Chrome keeps a position that
 * still fits (the middle always does) after the place scrolls in. */
export function revealPlaybackAnchor(): Promise<void> {
  const anchor = document.querySelector('.location-cards-container .playback-anchor')
  const scroller = anchor?.closest<HTMLElement>('.location-cards-scroller')
  if (!anchor || !scroller || scroller.dataset.panning !== undefined) return Promise.resolve()
  const a = anchor.getBoundingClientRect()
  const s = scroller.getBoundingClientRect()
  const left = s.left + scroller.clientLeft
  const top = s.top + scroller.clientTop
  const w = scroller.clientWidth
  const h = scroller.clientHeight
  // Shown whole already: the map stays where the player left it.
  if (a.left >= left && a.right <= left + w && a.top >= top && a.bottom <= top + h) return Promise.resolve()
  return scrollMapBy(scroller, (a.left + a.right) / 2 - (left + w / 2), (a.top + a.bottom) / 2 - (top + h / 2))
}
