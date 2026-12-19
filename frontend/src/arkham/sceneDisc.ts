/* The hand-inked disc of a location tile (shroud, clue): one inline SVG per disc, so its paper, ink
 * and outline share one coordinate system and one rasterisation -- two CSS layers slid against each
 * other at some zoom levels. The wobble is geometry (a radius wandering by a few seeded sines), not a
 * displacement filter, which runs on the pixel grid and broke thin strokes at board size.
 * Values are the ones the user settled on the tuning bench (2026-12-11). */

const R = 47 // outer radius in the 100x100 viewBox
const STROKE = 2.6 // crescent weight
const CRESCENT = Math.min(1.5 * 0.35, STROKE * 0.6) // hole offset; the thin side keeps >= 40% of the stroke
const INNER = 1.2 // thin inner ring
const WOBBLE = 1.2
const HARMONIC = 4.5 // base waves per turn
const TWICE = 0.55 // the second, fainter pen pass
const TONE = 0.56 // paper tone, dark (0) to light (1)

function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function wobble(seed: number, amp: number): (t: number) => number {
  const r = rng(seed)
  const hs = [1, 1.7, 2.9].map((m) => ({ k: Math.round(HARMONIC * m), ph: r() * 6.283, a: r() * 0.6 + 0.4 }))
  const sum = hs.reduce((n, h) => n + h.a, 0)
  return (t) => (amp * hs.reduce((n, h) => n + h.a * Math.sin(h.k * t + h.ph), 0)) / sum
}

function loop(cx: number, cy: number, rad: number, n: (t: number) => number): string {
  let d = ''
  for (let i = 0; i <= 120; i++) {
    const t = (i / 120) * 6.2832
    const q = rad + n(t)
    d += `${i ? 'L' : 'M'}${(cx + q * Math.cos(t)).toFixed(2)} ${(cy + q * Math.sin(t)).toFixed(2)}`
  }
  return `${d}Z`
}

const mix = (x: number, y: number) => Math.round(x + (y - x) * TONE)
const hex = (...v: number[]) => `#${v.map((n) => n.toString(16).padStart(2, '0')).join('')}`

let uid = 0

/** The disc as SVG markup; `dark` is the shroud disc (dark paper, light ink). */
export function sceneDiscSvg(seed: number, dark: boolean): string {
  const id = `scene-disc-${uid++}`
  const ink = dark ? '#e9dcc0' : '#1e1811'
  const a = (seed * 47) % 360
  const dx = Math.cos((a * Math.PI) / 180) * CRESCENT
  const dy = Math.sin((a * Math.PI) / 180) * CRESCENT
  const outer = wobble(seed, WOBBLE * 0.45)
  const c1 = dark ? '#3a2f24' : hex(mix(0xb8, 0xf2), mix(0x8a, 0xe0), mix(0x50, 0xb4))
  const c2 = dark ? '#15100b' : hex(mix(0x9a, 0xd8), mix(0x6c, 0xbc), mix(0x34, 0x86))
  // the paper stops halfway into the thinnest part of the ink band, so its edge hides under the ink
  const paperEdge = loop(50, 50, R - (STROKE - CRESCENT) / 2, outer)
  // both edges of the band follow the same wobble: its width only swells with the crescent
  const crescent = loop(50, 50, R, outer) + loop(50 + dx, 50 + dy, R - STROKE, outer)
  const inner = loop(50, 50, R - STROKE - CRESCENT - 3.2, wobble(seed + 2, WOBBLE * 0.3))
  const twice = loop(50 - dx * 0.8, 50 - dy * 0.8, R - STROKE * 0.55, wobble(seed + 3, WOBBLE * 0.4))
  return `<svg viewBox="0 0 100 100" aria-hidden="true"><defs>
<radialGradient id="${id}g" cx=".4" cy=".35" r=".7"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></radialGradient>
<radialGradient id="${id}l" cx=".32" cy=".26" r=".6"><stop offset="0" stop-color="rgb(255,236,190)" stop-opacity="${dark ? 0 : 0.35}"/><stop offset="1" stop-color="rgb(255,226,170)" stop-opacity="0"/></radialGradient>
<filter id="${id}n" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="3" seed="${seed + 11}"/><feColorMatrix values="0 0 0 0 .3  0 0 0 0 .2  0 0 0 0 .1  0 0 0 .6 -.24"/></filter>
<filter id="${id}b" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".05" numOctaves="3" seed="${seed}"/><feColorMatrix values="0 0 0 0 .42  0 0 0 0 .25  0 0 0 0 .08  0 0 0 ${dark ? 0.4 : 1} -.6"/></filter>
<clipPath id="${id}c"><path d="${paperEdge}"/></clipPath></defs>
<g clip-path="url(#${id}c)"><rect width="100" height="100" fill="url(#${id}g)"/><rect width="100" height="100" filter="url(#${id}b)"/><rect width="100" height="100" filter="url(#${id}n)"/><rect width="100" height="100" fill="url(#${id}l)"/></g>
<g fill="${ink}" opacity=".92"><path fill-rule="evenodd" d="${crescent}"/><path d="${inner}" fill="none" stroke="${ink}" stroke-width="${INNER}"/><path d="${twice}" fill="none" stroke="${ink}" stroke-width="${STROKE * 0.45}" opacity="${TWICE}"/></g></svg>`
}

/** Stable per location, so each of its discs keeps its own wobble wherever it is drawn. */
export const sceneSeed = (locationId: string) => [...locationId].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) | 0, 7) & 0xffff
