/* Map connections drawn as spectral strands, after the Steam edition's board: a few
 * thin threads that swell apart between two cards and meet again where the line
 * leaves each card, with dust drifting along them.
 *
 * Connections.vue measures each route (where it runs, which cards it leaves, what the
 * seat can do with it); this module only turns routes into SVG. Every shape here is a
 * function of the route and the clock -- seeds come from the connection key, never
 * from Math.random -- so a reload draws the same threads in the same places. The
 * clock only sways them; what a line means (near, open, one-way) is read from the
 * route, which Connections.vue reads from the game and the seat's question. */

export interface StrandRoute {
  /** The connection key Connections.vue uses for the pair. */
  key: string
  x1: number
  y1: number
  x2: number
  y2: number
  /** Bow of a curved route in px, across the chord: the control point sits at the
   *  midpoint plus (-dy, dx)/len * bend, as Connections.vue's curveOffset does. */
  bend: number
  /** Px along the chord from each end to where the line comes out from under that end's card. */
  exitStart: number
  exitEnd: number
  /** Leads from (x1, y1) to (x2, y2) only. Drawn bright at its start and fading out
   *  before it reaches the far card: it reaches out, it does not come back. */
  oneWay: boolean
  /** Touches the seat's own location (game state): the strands brighten. */
  near: boolean
  /** Leads from the seat's location to a place the engine offers as a move right
   *  now (the seat's question): mint strands join the cool ones. */
  open: boolean
  /** Which way the dust drifts: 1 away from (x1, y1), -1 toward it, 0 both ways. */
  flow: 1 | -1 | 0
}

interface Wave {
  amp: number
  k: number
  w: number
  phi: number
}

/* Three cool threads on every line, two mint ones on an open line. Different
 * wavelengths (k) and speeds (w) so they cross and part rather than move as one. */
const COOL: Wave[] = [
  { amp: 6, k: 0.8, w: 1.5, phi: 0 },
  { amp: 8.5, k: 1.25, w: -1.1, phi: 2.1 },
  { amp: 4.5, k: 1.7, w: 2.0, phi: 4.2 },
]
const OPEN: Wave[] = [
  { amp: 7.5, k: 1.05, w: -1.3, phi: 1.0 },
  { amp: 5.5, k: 1.5, w: 1.8, phi: 3.3 },
]

const SAMPLES = 40
/** Px a thread runs on under each card, so it never stops short of the edge. */
const TUCK = 6
/** Visible length (px at zoom 1) a line needs for its threads to part fully; shorter lines sway less. */
const FULL_SWELL = 140
/** Opacity of everything on a line that is neither near nor open. */
const FAR = 0.45
/** Px an end orb sits out from the card edge. */
const ORB_OUTSET = 4

/* Dust, after LampLight.vue (the draw spotlight): a fixed scatter of small motes that
 * fade in over the first fifth of their life and out by its end. Here they drift
 * along the line, beside the threads, instead of rising. */
const MOTES = 9
/** Motes still shown on a line that is neither near nor open. */
const FAR_MOTES = 4
const MOTE_LIFE = 4.5
/** Share of the visible line one mote travels in its life. */
const MOTE_TRAVEL = 0.5
/** Radius (px at zoom 1) of a mote and of the glow around it. */
const MOTE_DOT = 1.2
const MOTE_GLOW = 2.8

/* One-way fade: opaque at the start, gone before the far card. */
const ONE_WAY_STOPS: Array<[number, number]> = [[0, 1], [0.5, 0.5], [0.82, 0]]

const frac = (x: number) => x - Math.floor(x)
const clamp01 = (x: number) => Math.min(1, Math.max(0, x))

/** FNV-1a of the key, as a fraction in [0, 1): a stable seed per connection. */
export function seedOf(key: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0) / 0x100000000
}

interface Chord {
  len: number
  cx: number
  cy: number
}

function chord(r: StrandRoute): Chord {
  const dx = r.x2 - r.x1
  const dy = r.y2 - r.y1
  const len = Math.hypot(dx, dy) || 1
  return {
    len,
    cx: (r.x1 + r.x2) / 2 - (dy / len) * r.bend,
    cy: (r.y1 + r.y2) / 2 + (dx / len) * r.bend,
  }
}

function pointAt(r: StrandRoute, c: Chord, u: number): [number, number] {
  const v = 1 - u
  return [
    v * v * r.x1 + 2 * v * u * c.cx + u * u * r.x2,
    v * v * r.y1 + 2 * v * u * c.cy + u * u * r.y2,
  ]
}

/** Unit normal of the route at u: the direction a thread sways in. */
function normalAt(r: StrandRoute, c: Chord, u: number): [number, number] {
  const tx = 2 * (1 - u) * (c.cx - r.x1) + 2 * u * (r.x2 - c.cx)
  const ty = 2 * (1 - u) * (c.cy - r.y1) + 2 * u * (r.y2 - c.cy)
  const tl = Math.hypot(tx, ty) || 1
  return [-ty / tl, tx / tl]
}

/** The stretch of the route between the two cards, as curve parameters; null when the cards touch. */
export function visibleSpan(r: StrandRoute): { u0: number; u1: number } | null {
  const { len } = chord(r)
  const u0 = r.exitStart / len
  const u1 = 1 - r.exitEnd / len
  return u1 - u0 > 0.02 ? { u0, u1 } : null
}

/** Threads part in the middle and meet at both ends. */
const envelope = (s: number) => Math.pow(Math.max(0, Math.sin(Math.PI * s)), 0.8)

/** SVG path of one thread at time t (seconds); '' when there is no room to draw it. */
export function strandPath(r: StrandRoute, wave: Wave, t: number, zoom: number): string {
  const span = visibleSpan(r)
  if (!span) return ''
  const c = chord(r)
  const { u0, u1 } = span
  const pad = (TUCK * zoom) / c.len
  const ua = Math.max(0, u0 - pad)
  const ub = Math.min(1, u1 + pad)
  const shift = seedOf(r.key) * Math.PI * 2
  const amp = wave.amp * zoom * Math.min(1, ((u1 - u0) * c.len) / (FULL_SWELL * zoom))
  const phi = wave.phi + shift
  let d = ''
  for (let i = 0; i <= SAMPLES; i++) {
    const u = ua + ((ub - ua) * i) / SAMPLES
    const s = clamp01((u - u0) / (u1 - u0))
    const o = amp * envelope(s) * (
      0.9 * Math.sin(2 * Math.PI * wave.k * s - wave.w * t + phi) +
      0.12 * Math.sin(2 * Math.PI * wave.k * 1.9 * s + wave.w * 0.7 * t + phi * 1.7)
    )
    const [px, py] = pointAt(r, c, u)
    const [nx, ny] = normalAt(r, c, u)
    d += `${i === 0 ? 'M' : ' L'}${(px + nx * o).toFixed(1)} ${(py + ny * o).toFixed(1)}`
  }
  return d
}

interface Mote {
  start: number
  delay: number
  amp: number
  side: 1 | -1
  ph: number
}

export function motesOf(key: string): Mote[] {
  const h = seedOf(key)
  return Array.from({ length: MOTES }, (_, i) => ({
    start: 0.04 + 0.42 * frac(i * 0.618 + h * 7.3),
    delay: frac(i * 0.37 + h * 5.1),
    amp: 5 + 6 * frac(i * 0.41 + h * 3.7),
    side: i % 3 === 0 ? -1 : 1,
    ph: frac(i * 0.73 + h) * Math.PI * 2,
  }))
}

/** Where mote i of a route is at time t, and how much of it shows (0..1); null when the line has no room. */
export function motePlacement(
  r: StrandRoute, m: Mote, i: number, t: number, zoom: number,
): { x: number; y: number; fade: number } | null {
  const span = visibleSpan(r)
  if (!span) return null
  const c = chord(r)
  const life = frac(t / MOTE_LIFE + m.delay)
  const fade = life < 0.2 ? life / 0.2 : 1 - (life - 0.2) / 0.8
  // A line without a direction carries dust both ways, so it never reads as one-way.
  const dir = r.flow !== 0 ? r.flow : i % 2 === 0 ? 1 : -1
  const along = m.start + MOTE_TRAVEL * life
  const s = dir > 0 ? along : 1 - along
  const u = span.u0 + s * (span.u1 - span.u0)
  const room = Math.min(1, ((span.u1 - span.u0) * c.len) / (FULL_SWELL * zoom))
  const w = m.side * zoom * room * (m.amp * 0.6 + m.amp * 0.4 * Math.sin(2 * Math.PI * 1.1 * life + m.ph))
  const [px, py] = pointAt(r, c, u)
  const [nx, ny] = normalAt(r, c, u)
  return { x: px + nx * w, y: py + ny * w, fade }
}

// --- DOM -------------------------------------------------------------------

const NS = 'http://www.w3.org/2000/svg'

function svg<K extends keyof SVGElementTagNameMap>(
  tag: K, attrs: Record<string, string | number>, parent: Element,
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(NS, tag)
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v))
  parent.appendChild(el)
  return el
}

function setAttr(el: Element, name: string, value: string) {
  if (el.getAttribute(name) !== value) el.setAttribute(name, value)
}

interface RouteEls {
  route: StrandRoute
  glows: SVGPathElement[]
  cores: SVGPathElement[]
  openGlows: SVGPathElement[]
  openCores: SVGPathElement[]
  orbs: SVGCircleElement[]
  motes: Array<{ seed: Mote; glow: SVGCircleElement; dot: SVGCircleElement }>
  fade: { mask: SVGMaskElement; rect: SVGRectElement; grad: SVGLinearGradientElement } | null
}

/* Owns the strand elements under one <g>. The elements are created here, outside the
 * component's template, so Connections.vue styles them with :deep() by class:
 * strand-glow / strand-core (with strand--open on the mint ones), strand-orb,
 * strand-mote / strand-mote-glow (with strand--open on mint dust). */
export class StrandLayer {
  private glow: SVGGElement
  private core: SVGGElement
  private dust: SVGGElement
  private blur: SVGFEGaussianBlurElement
  private routes = new Map<string, RouteEls>()
  private zoom = 1
  private nextId = 0

  constructor(root: SVGGElement, private defs: SVGDefsElement, private idPrefix: string) {
    const filter = svg('filter', { id: `${idPrefix}-blur`, x: '-30%', y: '-30%', width: '160%', height: '160%' }, defs)
    this.blur = svg('feGaussianBlur', { stdDeviation: 3 }, filter)
    this.orbGradient(`${idPrefix}-orb`, '--connection-orb', '--connection-glow')
    this.orbGradient(`${idPrefix}-orb-open`, '--connection-open-orb', '--connection-open-glow')
    this.glow = svg('g', { filter: `url(#${idPrefix}-blur)` }, root)
    this.core = svg('g', {}, root)
    this.dust = svg('g', {}, root)
  }

  private orbGradient(id: string, centre: string, edge: string) {
    const g = svg('radialGradient', { id }, this.defs)
    svg('stop', { offset: 0, style: `stop-color: var(${centre})` }, g)
    svg('stop', { offset: 0.35, style: `stop-color: var(${edge}); stop-opacity: 0.75` }, g)
    svg('stop', { offset: 1, style: `stop-color: var(${edge}); stop-opacity: 0` }, g)
  }

  get size(): number {
    return this.routes.size
  }

  /** Brings the elements in line with the routes; draw() then moves them. */
  sync(routes: StrandRoute[], zoom: number) {
    this.zoom = zoom
    setAttr(this.blur, 'stdDeviation', (3 * zoom).toFixed(2))
    const live = new Set<string>()
    for (const route of routes) {
      live.add(route.key)
      let els = this.routes.get(route.key)
      if (els && els.route.oneWay !== route.oneWay) {
        this.remove(els)
        els = undefined
      }
      if (!els) els = this.create(route)
      els.route = route
      if (els.fade) {
        // The fade runs along the visible stretch, start card to far card.
        const span = visibleSpan(route)
        const c = chord(route)
        const [ax, ay] = pointAt(route, c, span?.u0 ?? 0)
        const [bx, by] = pointAt(route, c, span?.u1 ?? 1)
        setAttr(els.fade.grad, 'x1', ax.toFixed(1))
        setAttr(els.fade.grad, 'y1', ay.toFixed(1))
        setAttr(els.fade.grad, 'x2', bx.toFixed(1))
        setAttr(els.fade.grad, 'y2', by.toFixed(1))
        // The mask covers this route only: the curve stays inside the hull of its ends and control
        // point, plus room for the sway, the glow and its blur. An unbounded mask is rasterized at
        // the map's zoom every frame the dust moves (Carcosa's one-way paths took seconds a drag).
        const room = 40 * zoom
        const xs = [route.x1, c.cx, route.x2]
        const ys = [route.y1, c.cy, route.y2]
        const box = {
          x: (Math.min(...xs) - room).toFixed(1),
          y: (Math.min(...ys) - room).toFixed(1),
          width: (Math.max(...xs) - Math.min(...xs) + 2 * room).toFixed(1),
          height: (Math.max(...ys) - Math.min(...ys) + 2 * room).toFixed(1),
        }
        for (const el of [els.fade.mask, els.fade.rect]) {
          for (const [k, v] of Object.entries(box)) setAttr(el, k, v)
        }
      }
      this.routes.set(route.key, els)
    }
    for (const [key, els] of this.routes) {
      if (live.has(key)) continue
      this.remove(els)
      this.routes.delete(key)
    }
  }

  private create(route: StrandRoute): RouteEls {
    let fade: RouteEls['fade'] = null
    const masked: Record<string, string> = {}
    if (route.oneWay) {
      const id = `${this.idPrefix}-fade-${this.nextId++}`
      const grad = svg('linearGradient', { id: `${id}-g`, gradientUnits: 'userSpaceOnUse' }, this.defs)
      for (const [offset, opacity] of ONE_WAY_STOPS) {
        svg('stop', { offset, 'stop-color': '#fff', 'stop-opacity': opacity }, grad)
      }
      // Sized to the route in sync().
      const mask = svg('mask', { id, maskUnits: 'userSpaceOnUse' }, this.defs)
      const rect = svg('rect', { fill: `url(#${id}-g)` }, mask)
      fade = { mask, rect, grad }
      masked.mask = `url(#${id})`
    }
    const path = (cls: string, layer: SVGGElement) => svg('path', { class: cls, ...masked }, layer)
    return {
      route,
      glows: COOL.map(() => path('strand-glow', this.glow)),
      cores: COOL.map(() => path('strand-core', this.core)),
      openGlows: OPEN.map(() => path('strand-glow strand--open', this.glow)),
      openCores: OPEN.map(() => path('strand-core strand--open', this.core)),
      orbs: [0, 1].map(() => svg('circle', { class: 'strand-orb' }, this.dust)),
      motes: motesOf(route.key).map((seed) => ({
        seed,
        glow: svg('circle', { class: 'strand-mote-glow', ...masked }, this.glow),
        dot: svg('circle', { class: 'strand-mote', ...masked }, this.dust),
      })),
      fade,
    }
  }

  private remove(els: RouteEls) {
    for (const el of [...els.glows, ...els.cores, ...els.openGlows, ...els.openCores, ...els.orbs]) el.remove()
    for (const m of els.motes) { m.glow.remove(); m.dot.remove() }
    els.fade?.mask.remove()
    els.fade?.grad.remove()
  }

  /** Draws every route at time t (seconds). still: no sway, no dust (reduced motion). */
  draw(t: number, still: boolean) {
    const zoom = this.zoom
    for (const els of this.routes.values()) {
      const r = els.route
      const lit = r.near || r.open
      const presence = lit ? '1' : String(FAR)
      COOL.forEach((wave, i) => {
        const d = strandPath(r, wave, t, zoom)
        setAttr(els.glows[i], 'd', d)
        setAttr(els.cores[i], 'd', d)
        setAttr(els.glows[i], 'opacity', presence)
        setAttr(els.cores[i], 'opacity', presence)
      })
      OPEN.forEach((wave, i) => {
        const d = r.open ? strandPath(r, wave, t, zoom) : ''
        setAttr(els.openGlows[i], 'd', d)
        setAttr(els.openCores[i], 'd', d)
      })

      const span = visibleSpan(r)
      const c = chord(r)
      const pulse = 0.75 + 0.25 * Math.sin(t * 2.2 + seedOf(r.key) * 6)
      els.orbs.forEach((orb, i) => {
        // A one-way line keeps only the orb it reaches out from.
        if (!span || (r.oneWay && i === 1)) {
          setAttr(orb, 'opacity', '0')
          return
        }
        // Just outside the card's edge: the card paints over the line, and an orb
        // centred on the edge would show only its faint rim.
        const out = (ORB_OUTSET * zoom) / c.len
        const [x, y] = pointAt(r, c, i === 0 ? span.u0 + out : span.u1 - out)
        setAttr(orb, 'cx', x.toFixed(1))
        setAttr(orb, 'cy', y.toFixed(1))
        setAttr(orb, 'r', (9 * zoom).toFixed(1))
        setAttr(orb, 'fill', `url(#${this.idPrefix}-${r.open ? 'orb-open' : 'orb'})`)
        setAttr(orb, 'opacity', ((lit ? 1 : 0.6) * pulse).toFixed(2))
      })

      els.motes.forEach((m, i) => {
        const shown = still ? 0 : lit ? 1 : i < FAR_MOTES ? FAR : 0
        const at = shown > 0 ? motePlacement(r, m.seed, i, t, zoom) : null
        if (!at) {
          setAttr(m.glow, 'opacity', '0')
          setAttr(m.dot, 'opacity', '0')
          return
        }
        const mint = r.open && i % 2 === 1
        for (const el of [m.glow, m.dot]) {
          setAttr(el, 'cx', at.x.toFixed(1))
          setAttr(el, 'cy', at.y.toFixed(1))
          el.classList.toggle('strand--open', mint)
        }
        setAttr(m.glow, 'r', (MOTE_GLOW * zoom).toFixed(2))
        setAttr(m.dot, 'r', (MOTE_DOT * zoom).toFixed(2))
        setAttr(m.dot, 'opacity', (0.85 * at.fade * shown).toFixed(2))
        setAttr(m.glow, 'opacity', (0.7 * at.fade * shown).toFixed(2))
      })
    }
  }

  destroy() {
    for (const els of this.routes.values()) this.remove(els)
    this.routes.clear()
  }
}
