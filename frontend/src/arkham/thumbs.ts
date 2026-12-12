import { shallowRef } from 'vue'
import { baseUrl } from '@/stores/site_settings'

/* A card drawn small (a HUD tile, a hand card, a log chip): its thumbnail from
 * scripts/card-thumbs.mjs, which decodes several times faster than the avif. Thumbnails are not
 * in git; thumbs/index.json lists the cards that have one, and where none is served the full
 * image is used. Its own module so main.ts can wait for the index without the card helpers. */
const thumbIndex = shallowRef<Record<string, Set<string>>>({})
const thumbHost = `${baseUrl}/img/arkham/`

/* main.ts awaits this before mounting, beside the locale: a card drawn before the index
 * arrives is decoded as the avif and then again as the thumbnail. */
export const thumbIndexLoaded: Promise<void> = fetch(`${thumbHost}thumbs/index.json`)
  .then((r) => r.json())
  .then((j: Record<string, string[]>) => {
    thumbIndex.value = Object.fromEntries(Object.entries(j).map(([k, v]) => [k, new Set(v)]))
  })
  .catch(() => {}) // no thumbnails served here

export function thumbOf(url: string): string {
  const m = url.match(/^(.*\/img\/arkham\/)((?:ko\/)?cards)\/([^/?]+)\.avif$/)
  // Only images from the host the index came from: a server-set asset host (a CDN) has no thumbs.
  if (!m || m[1] !== thumbHost || !thumbIndex.value[m[2]]?.has(m[3])) return url
  return `${thumbHost}thumbs/${m[2]}/${m[3]}.jpg`
}
