import { shallowRef } from 'vue'
import { baseUrl } from '@/stores/site_settings'

/* A card drawn small (a HUD tile, a hand card, a log chip): a thumbnail from
 * scripts/card-thumbs.mjs, made at a few sizes. Thumbnails are not in git; thumbs/index.json
 * lists the sizes and the cards that have them, and where none is served the full image is used.
 * Its own module so main.ts can wait for the index without the card helpers. */
const thumbIndex = shallowRef<{ sides: number[]; cards: Record<string, Set<string>> }>({ sides: [], cards: {} })
const thumbHost = `${baseUrl}/img/arkham/`

/* main.ts awaits this before mounting, beside the locale: a card drawn before the index
 * arrives is decoded as the avif and then again as the thumbnail. */
export const thumbIndexLoaded: Promise<void> = fetch(`${thumbHost}thumbs/index.json`)
  .then((r) => r.json())
  .then(({ sides = [], ...folders }: { sides?: number[] } & Record<string, string[]>) => {
    thumbIndex.value = {
      sides: [...sides].sort((a, b) => a - b),
      cards: Object.fromEntries(Object.entries(folders).map(([k, v]) => [k, new Set(v)])),
    }
  })
  .catch(() => {}) // no thumbnails served here

/* The smallest of `sides` (longest side, px) that covers `px` CSS px on this screen. Chrome's
 * GPU raster scales an image down without mipmaps, so one drawn under half its size aliases
 * (a portrait's print screen turns into a mosaic); a size picked this way is shrunk less than 2x. */
export function sideFor(sides: readonly number[], px: number): number {
  const need = px * (globalThis.devicePixelRatio || 1)
  return sides.find((s) => s >= need) ?? sides[sides.length - 1]
}

/* `px`: the card's longest side as drawn, in CSS px, counting any zoom (a card token's 2.2x). */
export function thumbOf(url: string, px: number): string {
  const m = url.match(/^(.*\/img\/arkham\/)((?:ko\/)?cards)\/([^/?]+)\.avif$/)
  const { sides, cards } = thumbIndex.value
  // Only images from the host the index came from: a server-set asset host (a CDN) has no thumbs.
  if (!m || m[1] !== thumbHost || !sides.length || !cards[m[2]]?.has(m[3])) return url
  return `${thumbHost}thumbs/${sideFor(sides, px)}/${m[2]}/${m[3]}.jpg`
}

/* The other way: a thumbnail back to its card image, for whatever shows a card at full size from
 * what is drawn small (the magnifier reads a hand card's own src). Any other url as it is. */
export function fullOf(url: string): string {
  return url.replace(/\/img\/arkham\/thumbs\/\d+\/((?:ko\/)?cards)\/([^/?]+)\.jpg$/, '/img/arkham/$1/$2.avif')
}
