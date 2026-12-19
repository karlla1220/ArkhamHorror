/* A failed test's tentacles: they swell out from behind the token, uncurl into the dark, and
 * two of them hook back over its rim and close on it. One canvas over the row; what lies on
 * the token keeps to its rim, so its symbol and both numbers stay readable. One rAF loop for
 * the entrance, then a still picture (a reload draws that picture straight away).
 * Lengths are in token radii, angles in radians: 0 points away from the row's middle, + down. */
const N = 80
const TAU = Math.PI * 2
/** The grip closes here, ms after the arms start. */
export const GRIP_MS = 430
const END_MS = 1500
/** Long after every spring has settled. */
const STILL_MS = END_MS * 4

interface Arm {
  side: 1 | -1 // which end of the row it grows from
  root: number // where on the token it comes out
  head: number // the way it sets off
  len: number
  thick: number
  bend: number // the long S through its body
  curl: number // how far its end winds up
  p: number // how late the winding starts (higher: only the tip)
  delay: number
  grip?: number // from this share of its length on, it lies over the token
  flick?: number // its tip peeling back off the rim
}

// Back to front. Uneven on purpose: never a mirror image.
const ARMS: Arm[] = [
  { side: -1, root: -1.2, head: -1.45, len: 0.95, thick: 0.15, bend: 0.5, curl: -5.2, p: 3.2, delay: 130 },
  { side: 1, root: 1.1, head: 0.75, len: 1.15, thick: 0.15, bend: 0.5, curl: -5.4, p: 3, delay: 120 },
  { side: -1, root: -0.42, head: -0.7, len: 1.42, thick: 0.19, bend: 0.75, curl: -5.8, p: 3.2, delay: 40 },
  { side: 1, root: 0.42, head: 0.1, len: 1.45, thick: 0.17, bend: 0.75, curl: -5.8, p: 3.2, delay: 60 },
  { side: 1, root: -0.4, head: -0.74, len: 2.84, thick: 0.2, bend: -0.77, curl: -4.46, p: 1.18, delay: 20, grip: 0.45, flick: 5.2 },
  { side: -1, root: 0.23, head: 0.84, len: 2.82, thick: 0.215, bend: 0.9, curl: 4.62, p: 1.52, delay: 0, grip: 0.45, flick: -5.2 },
]

const clamp = (t: number) => Math.min(1, Math.max(0, t))
const out3 = (t: number) => 1 - (1 - clamp(t)) ** 3
const grown = (A: Arm, ms: number) => out3((ms - A.delay) / 640)

interface Pt { x: number; y: number; nx: number; ny: number; w: number }

function spine(A: Arm, cx: number, cy: number, r: number, ms: number): Pt[] {
  const grow = grown(A, ms)
  if (grow <= 0.02) return []
  const t = (ms - A.delay * 0.4 - GRIP_MS) / 1000
  // the grip: the hold is loose, snaps shut, gives once
  const loose = A.grip ? (t < 0 ? 0.16 : 0.16 * Math.exp(-t * 12) * Math.cos(t * 24)) : 0
  const sway = Math.max(0, 1 - ms / END_MS) ** 2 * 0.22
  // A gripping arm creeps along its final path; the others swell outward, still wound tight.
  const reach = A.grip ? grow : 1
  const len = A.len * r * grow
  const curl = A.curl * (1 + (A.grip ? 0 : (1 - grow) * 0.7) - loose)
  const belly = Math.sign(A.curl) * A.side // suckers on the inside of the winding
  let x = cx + A.side * Math.cos(A.root) * r * 0.86
  let y = cy + Math.sin(A.root) * r * 0.86
  const P: Pt[] = []
  for (let i = 0; i <= N; i++) {
    const u = i / N
    const v = u * reach
    const a = A.head + A.bend * Math.sin(v * Math.PI * 1.35) + curl * v ** A.p + (A.flick ?? 0) * Math.max(0, (v - 0.7) / 0.3) ** 2 + sway * Math.sin(ms / 120 - u * 5) * u
    const dx = A.side * Math.cos(a)
    const dy = Math.sin(a)
    P.push({ x, y, nx: -dy * belly, ny: dx * belly, w: r * A.thick * (0.35 + 0.65 * grow) * ((1 - u) ** 0.8 * 0.88 + 0.12 * (1 - u ** 10)) })
    x += (dx * len) / N
    y += (dy * len) / N
  }
  return P
}

/** The strip of an arm between two offsets across it (-1 its back, 1 its belly). */
function strip(P: Pt[], a: number, b: number) {
  const path = new Path2D()
  P.forEach((p, i) => path[i ? 'lineTo' : 'moveTo'](p.x + p.nx * p.w * a, p.y + p.ny * p.w * a))
  for (let i = P.length - 1; i >= 0; i--) path.lineTo(P[i].x + P[i].nx * P[i].w * b, P[i].y + P[i].ny * P[i].w * b)
  path.closePath()
  return path
}

/* Cut like the tentacles on the automatic-failure token: two flat inks, no shading and no
 * suckers. A red band runs down the smooth back, its inner edge torn; the rest is near black. */
// The token's crimson, a step lighter than its ground so that an arm still stands off it.
const BAND = '#97202a'
const BODY = '#22070c'
// Fixed teeth along the torn edge, the same on every draw.
const TORN = Array.from({ length: N + 1 }, (_, i) => {
  const n = Math.sin(i * 12.9898) * 43758.5453
  return 0.02 + (n - Math.floor(n)) * 0.34 - (i % 5 === 0 ? 0.26 : 0)
})

function drawArm(c: CanvasRenderingContext2D, P: Pt[], far = false) {
  if (P.length < 2) return
  const body = strip(P, -1, 1)
  c.lineJoin = 'round'
  // a dark gap round it, as between two cuts of a print
  c.strokeStyle = '#0b0d14'
  c.lineWidth = 5
  for (const e of [-1, 1]) c.stroke(strip(P, e, e))
  c.fillStyle = BODY
  c.fill(body)
  c.strokeStyle = c.fillStyle = far ? '#561018' : BAND
  if (!far) {
    const band = new Path2D()
    P.forEach((p, i) => band[i ? 'lineTo' : 'moveTo'](p.x - p.nx * p.w, p.y - p.ny * p.w))
    for (let i = P.length - 1; i >= 0; i--) {
      const { x, y, nx, ny, w } = P[i]
      band.lineTo(x + nx * w * TORN[i], y + ny * w * TORN[i])
    }
    band.closePath()
    c.fill(band)
  }
  c.lineWidth = 1.3
  for (const e of [-1, 1]) c.stroke(strip(P, e, e))
}

/** The deco frame round a token, the automatic-failure token's own: an eight-pointed star in a
 *  double line, hatched between it and the face. Tarnished, and knocked askew by the grip. */
const BRASS = '#9a8055'
function drawFrame(c: CanvasRenderingContext2D, x: number, y: number, r: number, left: number, right: number, ms: number) {
  const open = out3(ms / 380)
  const hit = Math.max(0, (ms - GRIP_MS) / 1000)
  const star = (k: number) => {
    const path = new Path2D()
    for (let i = 0; i < 16; i++) {
      const rho = r * k * (i % 2 ? 0.8 : 1)
      path[i ? 'lineTo' : 'moveTo'](Math.cos((i * Math.PI) / 8) * rho, Math.sin((i * Math.PI) / 8) * rho)
    }
    path.closePath()
    return path
  }
  c.save()
  // in a row of tokens each frame stops halfway to the next: they join into one band
  c.beginPath()
  c.rect(left, y - r * 2, right - left, r * 4)
  c.clip()
  c.translate(x, y)
  c.rotate(-0.07 * (1 - Math.exp(-hit * 11) * Math.cos(hit * 26)) - (1 - open) * 0.5)
  c.scale(0.7 + open * 0.3, 0.7 + open * 0.3)
  c.globalAlpha = open
  c.fillStyle = '#0c0e15'
  c.fill(star(1.39))
  c.strokeStyle = BRASS
  c.lineJoin = 'miter'
  c.lineWidth = 1.6
  c.stroke(star(1.39))
  c.lineWidth = 0.9
  c.stroke(star(1.3))
  c.clip(star(1.25))
  c.lineWidth = 2
  c.beginPath()
  // slanted strokes, as the print has them
  for (let bay = 0; bay < 8; bay++) {
    for (let k = -2; k <= 2; k++) {
      const a = (bay * Math.PI) / 4 + k * 0.095
      c.moveTo(Math.cos(a) * r * 1.05, Math.sin(a) * r * 1.05)
      c.lineTo(Math.cos(a + 0.1) * r * 1.4, Math.sin(a + 0.1) * r * 1.4)
    }
  }
  c.globalAlpha = open * 0.6
  c.stroke()
  c.restore()
}

interface Disc { x: number; y: number; r: number }

function drawGrip(c: CanvasRenderingContext2D, width: number, height: number, discs: Disc[], ms: number) {
  const ends = { [-1]: discs[0], [1]: discs[discs.length - 1] } as Record<1 | -1, Disc>
  const arms = ARMS.map((A) => ({ A, P: spine(A, ends[A.side].x, ends[A.side].y, ends[A.side].r, ms) }))
  // Everything but the faces. The holes wind against the box, so a strip added later fills them.
  const outside = () => {
    const path = new Path2D()
    path.rect(0, 0, width, height)
    for (const { x, y, r } of discs) {
      path.moveTo(x + r * 0.985, y)
      path.arc(x, y, r * 0.985, 0, TAU, true)
    }
    return path
  }
  c.save()
  c.clip(outside())
  discs.forEach((o, i) => {
    const left = i ? (discs[i - 1].x + o.x) / 2 : 0
    const right = i < discs.length - 1 ? (o.x + discs[i + 1].x) / 2 : width
    drawFrame(c, o.x, o.y, o.r, left, right, ms)
  })
  arms.forEach(({ A, P }, i) => { if (!A.grip) drawArm(c, P, i < 2) })
  c.restore()
  // the light goes out of the faces, from the rim in
  for (const { x, y, r } of discs) {
    const g = c.createRadialGradient(x, y, r * 0.6, x, y, r)
    g.addColorStop(0, 'rgba(10, 5, 7, 0)')
    g.addColorStop(1, `rgba(10, 5, 7, ${0.6 * out3(ms / 700)})`)
    c.fillStyle = g
    c.beginPath()
    c.arc(x, y, r, 0, TAU)
    c.fill()
  }
  // the gripping arms: behind the token as they leave it, over its rim as they come back.
  // One clip for both, so that no seam shows where the one turns into the other.
  for (const { A, P } of arms) {
    if (!A.grip || !P.length) continue
    const open = outside()
    const past = P.slice(Math.ceil((N * A.grip) / grown(A, ms)))
    const way = Math.sign(A.curl) * A.side * 2.5 // wound the same way as the box
    if (past.length > 1) open.addPath(strip(past, -way, way))
    c.save()
    c.clip(open)
    drawArm(c, P)
    c.restore()
  }
}

/** Draws the grip over the `.st-disc` tokens of `row`, the canvas's positioned parent; `still`
 *  skips to its last picture. Returns a stop function. */
export function playGrip(canvas: HTMLCanvasElement, row: HTMLElement, still: boolean): () => void {
  const c = canvas.getContext('2d')
  if (!c) return () => {}
  // Layout places, not bounding boxes: the stage may be scaling in, and a gripped token turns.
  const place = (d: HTMLElement): Disc => {
    const r = d.offsetWidth / 2
    let x = r - canvas.offsetLeft
    let y = r - canvas.offsetTop
    for (let e: HTMLElement | null = d; e && e !== row; e = e.offsetParent as HTMLElement | null) {
      x += e.offsetLeft
      y += e.offsetTop
    }
    return { x, y, r }
  }
  const draw = (ms: number) => {
    const width = canvas.offsetWidth
    const height = canvas.offsetHeight
    const discs = [...row.querySelectorAll<HTMLElement>('.st-disc')].map(place)
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    // setting a canvas's size also clears it
    canvas.width = Math.round(width * dpr)
    canvas.height = Math.round(height * dpr)
    if (!width || !discs.length) return
    c.setTransform(dpr, 0, 0, dpr, 0, 0)
    drawGrip(c, width, height, discs, ms)
  }
  let done = still
  let frame = 0
  const t0 = performance.now()
  const tick = (now: number) => {
    done = now - t0 >= END_MS
    draw(done ? STILL_MS : now - t0)
    frame = done ? 0 : requestAnimationFrame(tick)
  }
  if (!still) frame = requestAnimationFrame(tick)
  // Draws the still picture at once (it reports on observing), and again as the row or a token resizes.
  const size = new ResizeObserver(() => { if (done) draw(STILL_MS) })
  size.observe(canvas)
  for (const d of row.querySelectorAll('.st-disc')) size.observe(d)
  return () => {
    cancelAnimationFrame(frame)
    size.disconnect()
  }
}
