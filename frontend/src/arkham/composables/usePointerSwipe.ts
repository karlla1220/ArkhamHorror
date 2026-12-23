import { ref } from 'vue'

/* A sideways drag, for the hand fan (the middle card follows the finger) and the card
 * view (the card leaves like a swiped photo and the next one is underneath). Bind
 * `handlers` with v-on on the element that takes the drag, and give it
 * `touch-action: pinch-zoom` (or pan-y) so the browser does not scroll instead, but still zooms.
 *
 * No pointer capture: a finger's events already stay with the element it went down
 * on, and capturing on the container would retarget the tap's click away from the
 * card under it. The click that ends a drag is swallowed, so a swipe is never a tap.
 *
 * Swiping is screen state only; it chooses nothing. */
export function usePointerSwipe(opts: {
  /** Called on every move while the pointer is down, with the distance from the start. */
  onMove?: (dx: number) => void
  /** Called once on release (or cancel) with the final distance. */
  onEnd?: (dx: number) => void
  /** Movement past this many px makes it a drag rather than a tap. */
  slop?: number
  /** Read on pointerdown: false ignores the gesture (e.g. a mouse on the wide layout). */
  enabled?: () => boolean
}) {
  const slop = opts.slop ?? 10
  const dx = ref(0)
  const dragging = ref(false)
  let startX: number | null = null
  let moved = false

  function pointerdown(e: PointerEvent) {
    // A second finger makes it a pinch, the browser's page zoom: the drag is off, nothing moves.
    if (!e.isPrimary) return cancel()
    if (opts.enabled && !opts.enabled()) return
    if (e.pointerType === 'mouse' && e.button !== 0) return
    startX = e.clientX
    moved = false
    dx.value = 0
    dragging.value = true
  }
  function pointermove(e: PointerEvent) {
    if (startX === null) return
    dx.value = e.clientX - startX
    if (Math.abs(dx.value) > slop) moved = true
    opts.onMove?.(dx.value)
  }
  function pointerup() {
    if (startX === null) return
    const d = dx.value
    startX = null
    dragging.value = false
    opts.onEnd?.(d)
    dx.value = 0
  }
  function cancel() {
    dx.value = 0
    pointerup()
  }
  function clickCapture(e: MouseEvent) {
    if (!moved) return
    moved = false
    e.stopPropagation()
    e.preventDefault()
  }

  return {
    dx,
    dragging,
    // `clickCapture` binds as a capture-phase click listener (Vue's Capture suffix).
    handlers: { pointerdown, pointermove, pointerup, pointercancel: pointerup, clickCapture },
  }
}
