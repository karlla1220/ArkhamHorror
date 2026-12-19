import { onBeforeUnmount, onMounted, watch, type Ref } from 'vue'

/** Keeps a line on one line: a text too long for its box shrinks to fit, down to `min(full size)` px,
 *  and wraps only past that. `text` is what it reads, so a new text is fitted again. */
export function useFitLine(line: Ref<HTMLElement | null>, text: () => unknown, min: (full: number) => number) {
  function fit() {
    const el = line.value
    if (!el) return
    el.style.fontSize = ''
    el.style.whiteSpace = 'nowrap'
    if (el.scrollWidth <= el.clientWidth) return
    const full = parseFloat(getComputedStyle(el).fontSize)
    el.style.fontSize = `${Math.min(full, Math.max(min(full), Math.floor((full * el.clientWidth) / el.scrollWidth)))}px`
    if (el.scrollWidth > el.clientWidth) el.style.whiteSpace = ''
  }
  // Made on mount: SSR (the unit tests) has no ResizeObserver or document.
  let observer: ResizeObserver | null = null
  watch(line, (el, old) => {
    if (old) observer?.unobserve(old)
    if (el) observer?.observe(el)
  })
  watch(text, fit, { flush: 'post' })
  onMounted(() => {
    // In a frame of its own: the fit changes the line's height, which would otherwise re-enter the observer.
    observer = new ResizeObserver(() => requestAnimationFrame(fit))
    if (line.value) observer.observe(line.value)
    // The serif loads late and is wider than its fallback.
    void document.fonts?.ready.then(fit)
  })
  onBeforeUnmount(() => observer?.disconnect())
}
