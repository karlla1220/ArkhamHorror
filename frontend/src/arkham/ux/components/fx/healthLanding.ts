import { ref, watch } from 'vue'

/* A blow landing on an enemy's health (재생): the damage held off it drops by a point
 * (useBoardHighlight's heldOf, fxTiming's damageLandsMs). Each one pops the number, at 0 too (a blow
 * past the last health); the cells it took show pale and drain, as one stretch while the blows come
 * fast (a spell counting down). Only a landing does this: health that changes with the state alone
 * (a reload, damage no row tells) just shows. */
export function useHealthLanding(held: () => number, left: () => number | null) {
  const drain = ref<{ from: number; to: number; key: number } | null>(null)
  const number = ref<Element | null>(null)
  let key = 0
  watch([held, left], ([h, l], [wasH, wasL]) => {
    if (h >= wasH) return
    popHealth(number.value)
    if (l === null || wasL === null || l >= wasL) return
    drain.value = { from: l, to: Math.max(wasL, drain.value?.to ?? 0), key: ++key }
  })
  return { drain, number, drained: () => (drain.value = null) }
}

const reduced = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** The number's pop as a blow lands: larger and lit red (the blunt mockup's figure), composited on
 *  its own transform; restarted by the next blow, so a countdown glows until its last. */
export function popHealth(el: Element | null) {
  if (!el || reduced()) return
  el.getAnimations().forEach((a) => a.id === 'health-pop' && a.cancel())
  const glow = 'drop-shadow(0 0 0.12em var(--health)) drop-shadow(0 0 0.3em color-mix(in oklch, var(--health) 80%, transparent))'
  el.animate(
    [
      { scale: 1, filter: 'none' },
      { scale: 1.35, filter: glow, color: 'color-mix(in oklch, #fbf3e2 55%, var(--health))', offset: 0.3 },
      { scale: 1, filter: 'none' },
    ],
    { duration: 420, easing: 'ease-out', id: 'health-pop' },
  )
}
