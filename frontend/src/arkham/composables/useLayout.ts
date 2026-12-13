import { readonly, ref, type Ref } from 'vue'

/* Two independent questions, each answered in one place:
 *
 * - Layout (how wide the screen is) decides where things go. The boundary is
 *   `--layout-compact-max` in tokens.css. CSS media queries cannot read a custom
 *   property, so board CSS writes the same number (`@media (max-width: 1100px)`);
 *   this file reads the token so JS and CSS cannot drift.
 * - Input (how the player points) decides how things are reached: a precise
 *   pointer with hover gets hover overlays, anything else (a finger) taps to open
 *   the card view. A tablet is a wide layout with touch input; no third case.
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

/** True for a mouse or trackpad (hover + fine pointer); false for touch. */
export function useFinePointer(): Readonly<Ref<boolean>> {
  return mediaRef(FINE_POINTER_QUERY)
}
