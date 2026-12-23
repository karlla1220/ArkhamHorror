import { readonly, ref, type Ref } from 'vue'

/* Two independent questions, each answered in one place:
 *
 * - Layout (how wide the screen is) decides where things go. The boundary is
 *   `--layout-compact-max` in tokens.css. CSS media queries cannot read a custom
 *   property, so board CSS writes the same number (`@media (max-width: 1100px)`);
 *   this file reads the token so JS and CSS cannot drift.
 * - Input (how the player points) decides how things are reached: a mouse gets
 *   hover overlays, a finger (or a pen) taps to open the card view. It is what was
 *   used last, not what the device has: a touch laptop has both, and says "mouse". A
 *   tablet is a wide layout with touch input; no third case.
 *
 * Neither may change what is asked or shown, only where and how (AGENTS.md:
 * every behaviour is reproducible from backend state). */

const FALLBACK_COMPACT_MAX = '1100px'
export const FINE_POINTER_QUERY = '(hover: hover) and (pointer: fine)'

function compactQuery(): string {
  const root = typeof document !== 'undefined' ? document.documentElement : null
  const max = (root && getComputedStyle(root).getPropertyValue('--layout-compact-max').trim()) || FALLBACK_COMPACT_MAX
  return `(max-width: ${max})`
}

// One listener per query for the whole app; every caller shares the same ref.
const shared = new Map<string, Ref<boolean>>()
function mediaRef(query: string): Readonly<Ref<boolean>> {
  let r = shared.get(query)
  if (!r) {
    const mq = typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(query) : null
    r = ref(mq?.matches ?? false)
    const target = r
    mq?.addEventListener?.('change', (e) => (target.value = e.matches))
    shared.set(query, r)
  }
  return readonly(r)
}

let compact: Readonly<Ref<boolean>> | null = null

/** True at or below `--layout-compact-max`: the phone layout. */
export function useCompactLayout(): Readonly<Ref<boolean>> {
  compact ??= mediaRef(compactQuery())
  return compact
}

let fine: Ref<boolean> | null = null

/** True while a mouse or trackpad is used, false while a finger is: by the last press or mouse
 *  move, and until the first by what the device says it has. A press sets it before its click.
 *  `html.finger-input` says the same to CSS: a browser leaves :hover on what a finger tapped, so
 *  a hover that lifts a card or covers it asks for `:where(html:not(.finger-input))` first. Not
 *  every hover: a few controls show only under one, and a finger reaches them by it. */
export function useFinePointer(): Readonly<Ref<boolean>> {
  if (!fine) {
    const f = (fine = ref(typeof window !== 'undefined' && (window.matchMedia?.(FINE_POINTER_QUERY).matches ?? false)))
    if (typeof document !== 'undefined') {
      const set = (mouse: boolean) => {
        f.value = mouse
        document.documentElement.classList.toggle('finger-input', !mouse)
      }
      set(f.value)
      window.addEventListener('pointerdown', (e) => set(e.pointerType === 'mouse'), { capture: true, passive: true })
      // A mouse at rest is told of the page moving under it too: only its own move counts.
      window.addEventListener('pointermove', (e) => {
        if (!f.value && e.pointerType === 'mouse' && (e.movementX || e.movementY)) set(true)
      }, { capture: true, passive: true })
    }
  }
  return readonly(fine)
}
