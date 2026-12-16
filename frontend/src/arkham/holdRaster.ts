/* Keeps an element's raster while its scale changes: Chrome re-rasters content at its new scale
 * whenever script changes it, will-change: transform or not, but not while a compositor animation
 * runs on it. So this runs a still one -- `scale` 1 to 1.0001 over 1000 s, the individual property,
 * clear of the `transform` the caller writes -- until the caller cancels it, when the element is
 * redrawn sharp at the scale it reached. Zoomed in meanwhile, it shows its old pixels enlarged. */
export function holdRaster(el: Element | null): Animation | null {
  return el?.animate([{ scale: '1' }, { scale: '1.0001' }], { duration: 1e6, iterations: Infinity }) ?? null
}
