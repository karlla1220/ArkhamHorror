<script lang="ts" setup>
import { holdRaster } from '@/arkham/holdRaster'
import { onMounted, onBeforeUnmount, computed, ref, nextTick, watch, useId } from 'vue'
import type {Game} from '@/arkham/types/Game'
import { createLaserBeam, COSMIC_EMISSARY_STOPS, type LaserBeamInstance } from '@/arkham/laserBeam'
import { StrandLayer, type StrandRoute } from '@/arkham/connectionStrands'
import { useAttackCutin } from '@/arkham/composables/useAttackCutin'
import { useActionHub } from '@/arkham/composables/useActionHub'
import type { InterpretedChoice } from '@/arkham/interpreter'
import { useSettings } from '@/stores/settings'
import Treachery from '@/arkham/ux/components/Treachery.vue'
import { sameKeys } from '@/arkham/ux/components/groupKeys'

export interface Props {
  game: Game
  playerId: string
  allowCurvedPaths?: boolean
  enableCosmicEmissaryAnimation?: boolean
  /** The map's zoom, read here and not in the parent's render: it changes every frame of a zoom. */
  zoom?: () => number
}

// The laser layer is a sibling of the SVG rather than part of it, so this
// component now has two roots and must not try to inherit attributes.
defineOptions({ inheritAttrs: false })

const props = defineProps<Props>()
const emits = defineEmits<{ choose: [value: number] }>()
const settings = useSettings()

// The location grid is scaled with a CSS transform but the SVG is its sibling,
// drawn in screen pixels from bounding rects. Endpoints follow the cards on
// their own; everything sized in px -- stroke, dashes, chevrons, the bow on a
// curved route -- has to be scaled by hand or the lines stay hairline-thin on a
// zoomed-in board.
const mapZoom = computed(() => {
  if (zoomHeldAt.value !== null) return zoomHeldAt.value
  const z = props.zoom?.()
  return z && z > 0 ? z : 1
})

/* Every box the lines are measured from, in the px they are drawn in. An attack cut-in's camera
 * enlarges the scroller the cards and the lines both stand in, so a box on the screen is larger than
 * it is in there: lines redrawn meanwhile from screen px were enlarged twice and left their cards.
 * It also wakes no redraw now: seen from inside, the camera moves nothing. */
const { camera: attackCamera } = useAttackCutin()
function rectOf(el: Element): DOMRect {
  const r = el.getBoundingClientRect()
  const scroller = attackCamera.value ? svgEl?.closest('.location-cards-scroller') : null
  if (!scroller) return r
  const k = new DOMMatrixReadOnly(getComputedStyle(scroller).transform).a || 1
  return new DOMRect(r.left / k, r.top / k, r.width / k, r.height / k)
}

/* While the map zooms (a pinch, or the buttons' ease), nothing here is measured or redrawn: the
 * lines, beams and cards between were drawn at the zoom it started from (zoomHeldAt), every px in
 * them is scaled by that zoom, and the cards only scale about the grid's origin -- so scaling the
 * three layers about that origin (followZoom) shows what a redraw would. The grid's origin moves
 * in the stage as its zoom margins change (it is centred there), so it is read once a frame. Its
 * end (releaseZoom) redraws once at the zoom it landed on. Scenario.vue drives all three. */
const zoomHeldAt = ref<number | null>(null)
let heldOrigin: { x: number, y: number } | null = null
let rasterHolds: (Animation | null)[] = []
const betweenRef = ref<HTMLElement | null>(null)
// The lines' layer for a zoom is the div around the svg (see holdZoom's sizes).
const svgHoldRef = ref<HTMLElement | null>(null)
const zoomLayers = () => [svgHoldRef.value, laserLayerRef.value, betweenRef.value].filter((el): el is HTMLElement => !!el)
function gridOrigin(): { x: number, y: number } | null {
  const grid = document.querySelector('.location-cards')
  const stage = svgHoldRef.value?.parentElement
  if (!grid || !stage) return null
  const g = rectOf(grid)
  const b = rectOf(stage)
  return { x: g.left - b.left, y: g.top - b.top }
}
function holdZoom() {
  if (zoomHeldAt.value !== null) return
  heldOrigin = gridOrigin()
  if (!heldOrigin) return
  zoomHeldAt.value = mapZoom.value
  // The threads stop swaying, the dust and the beams stop moving, Fate of the Vale's smoke stops
  // flowing (connections-svg--held): each would repaint the layers, blur and masks in them, every
  // frame of the zoom. The end's redraw (handleConnections) starts them again.
  stopStrandLoop()
  for (const { instance } of lasersByConn.values()) instance.setPaused(true)
  svgEl?.classList.add('connections-svg--held')
  // Scaled by the compositor from the pixels they have (holdRaster, as the grid): a layer the size
  // of the stage, blur and masks in it, re-rasterised at every frame's scale costs more than the
  // redraws it replaces.
  rasterHolds = zoomLayers().map(holdRaster)
  // The layers fill the stage, which grows and shrinks with the zoom margins every frame, and a
  // layer resized is rasterised again whole: they keep the size they had until the end. (On the svg
  // itself a held size did not stop it; on the div around it, it does.)
  for (const el of zoomLayers()) {
    const r = rectOf(el)
    el.style.width = `${r.width}px`
    el.style.height = `${r.height}px`
  }
}
function followZoom(zoom: number) {
  const from = zoomHeldAt.value
  const o0 = heldOrigin
  const o = gridOrigin()
  if (from === null || !o0 || !o) return
  const transform = `translate(${o.x}px, ${o.y}px) scale(${zoom / from}) translate(${-o0.x}px, ${-o0.y}px)`
  for (const el of zoomLayers()) {
    el.style.transformOrigin = '0 0'
    el.style.transform = transform
  }
}
function releaseZoom() {
  if (zoomHeldAt.value === null) return
  for (const el of zoomLayers()) {
    el.style.transform = ''
    el.style.width = ''
    el.style.height = ''
  }
  for (const a of rasterHolds) a?.cancel()
  rasterHolds = []
  for (const { instance } of lasersByConn.values()) instance.setPaused(false)
  svgEl?.classList.remove('connections-svg--held')
  zoomHeldAt.value = null
  heldOrigin = null
  handleConnections(true)
}
defineExpose({ holdZoom, followZoom, releaseZoom })
const scaled = (px: number) => px * mapZoom.value
const allLocations = computed(() => Object.values(props.game.locations))

// sameKeys: the lists the redraw watches read keep their array while their members keep
// their objects (shareUnchanged), so an update that moves no line measures none.
const locations = computed<Game['locations'][string][]>((prev) =>
  sameKeys(prev, allLocations.value.filter(a => a.placement === null && a.label !== 'cosmos'))
)


const enemies = computed<Game['enemies'][string][]>((prev) =>
  sameKeys(prev, Object.values(props.game.enemies).filter(a => a.asSelfLocation && a.placement.tag === "AtLocation"))
)

const fateOfTheValeEnemyLocations: Record<string, string> = {
  cosmicEmissaryPhantasm: 'mirrorNestLeft',
  cosmicEmissaryAbyss: 'mirrorNestTop',
  cosmicEmissaryBrilliance: 'mirrorNestBottom',
  cosmicEmissaryMiasma: 'mirrorNestRight',
}

const sortByDataId = (a: HTMLElement, b: HTMLElement) => {
  const aId = a.dataset.id, bId = b.dataset.id
  if (!aId || !bId) return 0
  return aId < bId ? -1 : aId > bId ? 1 : 0
}
/* A location inside a group is drawn in that group's box, and the box is what the map
 * connects: every member of a row connecting to every member of the next would otherwise
 * draw a dozen lines where one belongs. So an endpoint resolves to its box element when
 * it has one, connections between two members of the SAME box are dropped, and the many
 * member-to-member edges between two boxes collapse into a single box-to-box edge. */
const groupKeyOf = (locationId: string): string | null =>
  props.game.locations[locationId]?.group?.key ?? null

/** A group's box if the id is a group key, else the location's own element. */
const elementFor = (id: string): HTMLElement | null =>
  document.querySelector<HTMLElement>(`.location-group[data-id="${id}"]`)
    ?? document.querySelector<HTMLElement>(`[data-id="${id}"]`)

const connectionsOf = (locationId: string): string[] => {
  const cs = props.game.locations[locationId]?.connectedLocations
  if (!cs) return []
  return Array.isArray(cs) ? cs : Object.values(cs)
}

/* A box stands in for its members only for the connections the cards are printed with,
 * which is what the group was for: a whole row connects to the row below by symbol. A
 * granted connection belongs to the one location that was granted it -- Path Forward
 * opens the way up from a single location -- so that edge is drawn from the location
 * itself, to each location it actually reaches. */
const isGranted = (fromId: string, toId: string): boolean =>
  props.game.locations[fromId]?.grantedConnections?.includes(toId) ?? false

/** The pair the map actually joins: the two boxes, or the two locations. */
const resolvedEdge = (fromId: string, toId: string): [string, string] =>
  isGranted(fromId, toId)
    ? [fromId, toId]
    : [groupKeyOf(fromId) ?? fromId, groupKeyOf(toId) ?? toId]

/** True when both ends sit in the same box, so there is nothing to draw between them. */
const sameGroup = (a: string, b: string): boolean => {
  const ka = groupKeyOf(a)
  return ka !== null && ka === groupKeyOf(b)
}

/* Which lines the seat can take right now. A line is open when it runs from the seat's
 * location to a place the hub files as a move choice -- the same choices that put the
 * usable ring on those cards, so the mint threads and the rings come and go together.
 * Both sides are widened to their group boxes, since a line between boxes is drawn
 * box to box. */
const { hub } = useActionHub(() => props.game, () => props.playerId)
const withGroups = (ids: Iterable<string>): Set<string> => {
  const out = new Set<string>()
  for (const id of ids) {
    out.add(id)
    const key = groupKeyOf(id)
    if (key) out.add(key)
  }
  return out
}
const seatInvestigator = computed(() => Object.values(props.game.investigators).find(i => i.playerId === props.playerId))
const seatLocationEnds = computed(() =>
  withGroups(seatInvestigator.value?.location ? [seatInvestigator.value.location] : []),
)
// A move names its destination one of two ways: as the target of a location choice,
// or -- the basic move in a player window -- as the source of the destination's own
// Move ability (AbilityLabel from LocationSource). Either way it is a location ref.
const moveDestination = (c: InterpretedChoice): string | null =>
  c.targetRef?.kind === 'location' ? c.targetRef.id : c.sourceRef?.kind === 'location' ? c.sourceRef.id : null
const moveDestinationEnds = computed(() => withGroups(
  hub.value.allChoices
    .filter(c => c.actionCategory === 'move')
    .map(moveDestination)
    .filter((id): id is string => id !== null)
))
const leadsToMove = (fromId: string | undefined, toId: string | undefined): boolean =>
  !!fromId && !!toId && seatLocationEnds.value.has(fromId) && moveDestinationEnds.value.has(toId)

const toConnection = (div1: HTMLElement, div2: HTMLElement): string | undefined => {
  const [leftDiv, rightDiv] = [div1, div2].sort(sortByDataId)
  const { id: leftDivId } = leftDiv.dataset
  const { id: rightDivId } = rightDiv.dataset
  return leftDivId && rightDivId ? `${leftDivId}:${rightDivId}` : undefined
}

const svgRef = ref<SVGSVGElement | null>(null)
const protoRef = ref<SVGLineElement | null>(null)
const connectionProtoRef = ref<SVGPathElement | null>(null)
const chevronProtoRef = ref<SVGPathElement | null>(null)
const groupFrameProtoRef = ref<SVGRectElement | null>(null)
let svgEl: SVGSVGElement | null = null
let defsEl: SVGDefsElement | null = null
let lineProto: SVGLineElement | null = null
let connectionProto: SVGPathElement | null = null
let chevronProto: SVGPathElement | null = null
let groupFrameProto: SVGRectElement | null = null

const EPS = 0.5
const close = (a: number, b: number) => Math.abs(a - b) < EPS
const linesByConn = new Map<string, SVGLineElement>()
const connectionPathsByConn = new Map<string, SVGPathElement>()
const fateGlowLinesByConn = new Map<string, SVGLineElement>()
const chevronsByConn = new Map<string, SVGPathElement>()
/* The group boxes are drawn here rather than as the div's own border so the connections
 * sit on top of them: the div lives inside the scaled location grid, which transform
 * makes a stacking context, so nothing outside it can ever paint between the box and its
 * members. The div keeps the layout; this draws the frame. */
const groupFramesByKey = new Map<string, SVGRectElement>()

function drawGroupFrames(): Set<string> {
  const live = new Set<string>()
  if (!svgEl) return live
  const svgRect = rectOf(svgEl)
  for (const box of document.querySelectorAll<HTMLElement>('.location-group[data-id]')) {
    const key = box.dataset.id
    if (!key) continue
    const rect = rectOf(box)
    if (rect.width === 0 || rect.height === 0) continue
    live.add(key)
    let frame = groupFramesByKey.get(key)
    if (!frame) {
      // Cloned from the proto like every other element here, so it carries the scoped
      // style attribute -- a freshly created node would match no rule and paint black.
      if (!groupFrameProto) continue
      frame = groupFrameProto.cloneNode(true) as SVGRectElement
      frame.classList.remove('original')
      // First child, so every line and chevron paints over it.
      svgEl.insertBefore(frame, svgEl.firstChild)
      groupFramesByKey.set(key, frame)
    }
    setSvgAttr(frame, 'x', String(rect.left - svgRect.left))
    setSvgAttr(frame, 'y', String(rect.top - svgRect.top))
    setSvgAttr(frame, 'width', String(rect.width))
    setSvgAttr(frame, 'height', String(rect.height))
    setSvgAttr(frame, 'rx', String(scaled(12)))
    setSvgAttr(frame, 'stroke-width', String(scaled(2)))
  }
  for (const [key, frame] of groupFramesByKey) {
    if (live.has(key)) continue
    frame.remove()
    groupFramesByKey.delete(key)
  }
  return live
}

type GridDirection = 'North' | 'East' | 'South' | 'West'

const mineCart = computed(() =>
  Object.values(props.game.assets).find((asset) => asset.cardCode === 'c10507' && asset.placement.tag === 'AtLocation')
)

const isWrittenInRockAct2 = computed(() =>
  (props.game.scenario?.id === 'c10501' || props.game.scenario?.id === 'c10502') &&
  Object.values(props.game.acts).some((act) => act.sequence.number === 2)
)

function mineCartDirection(): GridDirection {
  let degrees = 0
  const modifiers = mineCart.value?.modifiers ?? []
  for (let i = modifiers.length - 1; i >= 0; i--) {
    const t: any = modifiers[i]?.type
    if (t?.tag === 'UIModifier' && t?.contents?.tag === 'Rotated') {
      degrees = t.contents.contents
      break
    }
  }
  switch ((degrees + 360) % 360) {
    case 90: return 'South'
    case 180: return 'West'
    case 270: return 'North'
    default: return 'East'
  }
}

function locationInDirection(locationId: string, direction: GridDirection): string | null {
  const location = props.game.locations[locationId]
  const match = location?.label.match(/^pos(\d{2})(\d{2})$/)
  if (!match) return null

  let x = Number(match[1])
  let y = Number(match[2])
  switch (direction) {
    case 'North': y += 1; break
    case 'East': x += 1; break
    case 'South': y -= 1; break
    case 'West': x -= 1; break
  }

  const label = `pos${String(x).padStart(2, '0')}${String(y).padStart(2, '0')}`
  return Object.values(props.game.locations).find((loc) => loc.label === label)?.id ?? null
}

function connectionKey(id1: string, id2: string): string {
  const [left, right] = [id1, id2].sort()
  return `${left}:${right}`
}

// Cards placed *between* two locations (Broken Couplings) hang off the
// connection, not off either location, so they are drawn here rather than in
// Location.vue. Midpoints come from the same geometry pass that draws the
// lines; they are only measured when something actually needs them.
const midpoints = ref<Record<string, { x: number; y: number }>>({})

const betweenTreacheries = computed(() =>
  Object.values(props.game.treacheries)
    .filter(t => t.placement.tag === 'BetweenLocations')
    .map(t => {
      const [a, b] = (t.placement as { contents: [string, string] }).contents
      return { treachery: t, connection: connectionKey(a, b) }
    })
)

const trackedConnectionKeys = computed<string[]>((prev) => sameKeys(prev, betweenTreacheries.value.map(t => t.connection)))
const trackedConnections = computed(() => new Set(trackedConnectionKeys.value))

function midpointStyle(connection: string) {
  const point = midpoints.value[connection]
  if (!point) return { display: 'none' }
  return {
    left: `${point.x}px`,
    top: `${point.y}px`,
    transform: `translate(-50%, -50%) scale(${mapZoom.value})`,
  }
}

function mineCartNextConnection(): string | null {
  const cart = mineCart.value
  if ((props.game.scenario?.id !== 'c10501' && props.game.scenario?.id !== 'c10502') || cart?.placement.tag !== 'AtLocation') {
    return null
  }

  const src = props.game.locations[cart.placement.contents]
  const dst = locationInDirection(cart.placement.contents, mineCartDirection())
  return dst && src?.connectedLocations.includes(dst) ? connectionKey(cart.placement.contents, dst) : null
}

function mineCartInvalidDirection(): { locationId: string; direction: GridDirection } | null {
  const cart = mineCart.value
  if (!isWrittenInRockAct2.value || cart?.placement.tag !== 'AtLocation') {
    return null
  }

  const direction = mineCartDirection()
  const src = props.game.locations[cart.placement.contents]
  const dst = locationInDirection(cart.placement.contents, direction)
  if (dst && src?.connectedLocations.includes(dst)) return null
  return { locationId: cart.placement.contents, direction }
}

function directionVector(direction: GridDirection): { x: number; y: number } {
  switch (direction) {
    case 'North': return { x: 0, y: -1 }
    case 'East': return { x: 1, y: 0 }
    case 'South': return { x: 0, y: 1 }
    case 'West': return { x: -1, y: 0 }
  }
}

type ConnectionCandidate = {
  connection: string
  start: HTMLElement
  end: HTMLElement
  x1: number
  y1: number
  x2: number
  y2: number
}

function connectionPoints(div1: HTMLElement, div2: HTMLElement) {
  if (!svgEl) return null
  const svgRect = rectOf(svgEl)
  const lRect = rectOf(div1)
  const rRect = rectOf(div2)
  const lCenterX = (lRect.left - svgRect.left) + (lRect.width / 2)
  const lCenterY = (lRect.top - svgRect.top) + (lRect.height / 2)
  const rCenterX = (rRect.left - svgRect.left) + (rRect.width / 2)
  const rCenterY = (rRect.top - svgRect.top) + (rRect.height / 2)
  const offsetTrackLine = isWrittenInRockAct2.value
  const vertical = Math.abs(rCenterY - lCenterY) > Math.abs(rCenterX - lCenterX)

  const x1 = offsetTrackLine && vertical ? (lRect.left - svgRect.left) + (lRect.width * 0.78) : lCenterX
  const y1 = offsetTrackLine && !vertical ? (lRect.top - svgRect.top) + (lRect.height * 0.8) : lCenterY
  const x2 = offsetTrackLine && vertical ? (rRect.left - svgRect.left) + (rRect.width * 0.78) : rCenterX
  const y2 = offsetTrackLine && !vertical ? (rRect.top - svgRect.top) + (rRect.height * 0.8) : rCenterY

  /* A line runs centre to centre, which a location's own card hides. A group's box is
   * mostly empty, so the stretch from its centre out to its edge would be drawn across
   * the inside of the box -- pull those endpoints back to the edge. */
  const a = clipToGroupEdge(div1, x1, y1, x2, y2, lRect)
  const b = clipToGroupEdge(div2, x2, y2, x1, y1, rRect)
  return { x1: a.x, y1: a.y, x2: b.x, y2: b.y }
}

/** Endpoint pulled back to the boundary of a group's box, along the line it lies on. */
function clipToGroupEdge(
  div: HTMLElement, cx: number, cy: number, towardX: number, towardY: number, rect: DOMRect,
) {
  if (!div.classList.contains('location-group')) return { x: cx, y: cy }
  const dx = towardX - cx
  const dy = towardY - cy
  if (dx === 0 && dy === 0) return { x: cx, y: cy }
  const scaleX = dx === 0 ? Infinity : (rect.width / 2) / Math.abs(dx)
  const scaleY = dy === 0 ? Infinity : (rect.height / 2) / Math.abs(dy)
  const scale = Math.min(scaleX, scaleY)
  return { x: cx + dx * scale, y: cy + dy * scale }
}

function segmentsConflict(a: ConnectionCandidate, b: ConnectionCandidate): boolean {
  // Lines meeting at the same location are expected to share an endpoint.
  if (a.start.dataset.id === b.start.dataset.id || a.start.dataset.id === b.end.dataset.id ||
      a.end.dataset.id === b.start.dataset.id || a.end.dataset.id === b.end.dataset.id) return false

  const cross = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number) =>
    (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
  const c1 = cross(a.x1, a.y1, a.x2, a.y2, b.x1, b.y1)
  const c2 = cross(a.x1, a.y1, a.x2, a.y2, b.x2, b.y2)
  const c3 = cross(b.x1, b.y1, b.x2, b.y2, a.x1, a.y1)
  const c4 = cross(b.x1, b.y1, b.x2, b.y2, a.x2, a.y2)
  const tolerance = 1

  if (((c1 > tolerance && c2 < -tolerance) || (c1 < -tolerance && c2 > tolerance)) &&
      ((c3 > tolerance && c4 < -tolerance) || (c3 < -tolerance && c4 > tolerance))) return true

  // Collinear segments need a visible shared run, not merely a touching point.
  if ([c1, c2, c3, c4].every(value => Math.abs(value) <= tolerance)) {
    const useX = Math.abs(a.x2 - a.x1) >= Math.abs(a.y2 - a.y1)
    const aMin = Math.min(useX ? a.x1 : a.y1, useX ? a.x2 : a.y2)
    const aMax = Math.max(useX ? a.x1 : a.y1, useX ? a.x2 : a.y2)
    const bMin = Math.min(useX ? b.x1 : b.y1, useX ? b.x2 : b.y2)
    const bMax = Math.max(useX ? b.x1 : b.y1, useX ? b.x2 : b.y2)
    return Math.min(aMax, bMax) - Math.max(aMin, bMin) > scaled(8)
  }

  return false
}

// Store offsets in unscaled board pixels so zooming preserves the chosen lane.
const previousCurveOffsets = new Map<string, number>()

function curveOffsets(candidates: ConnectionCandidate[]): Map<string, number> {
  const conflictCounts = new Map<string, number>()
  const lengthSquared = (candidate: ConnectionCandidate) =>
    (candidate.x2 - candidate.x1) ** 2 + (candidate.y2 - candidate.y1) ** 2

  for (let i = 0; i < candidates.length; i++) {
    for (let j = i + 1; j < candidates.length; j++) {
      const a = candidates[i]
      const b = candidates[j]
      if (!routesNeedSeparation(a, b)) continue
      // Keep the shorter/local connection straight and bend the connection
      // spanning more of the board. Ties are resolved by the stable id.
      const curved = lengthSquared(a) === lengthSquared(b)
        ? (a.connection < b.connection ? b : a)
        : (lengthSquared(a) > lengthSquared(b) ? a : b)
      conflictCounts.set(curved.connection, (conflictCounts.get(curved.connection) ?? 0) + 1)
    }
  }

  const result = new Map<string, number>()
  for (const [connection, count] of conflictCounts) {
    const sign = Array.from(connection).reduce((sum, char) => sum + char.charCodeAt(0), 0) % 2 === 0 ? 1 : -1
    result.set(connection, sign * scaled(Math.min(34 + (count - 1) * 10, 64)))
  }

  if (!svgEl) return result
  const svgRect = rectOf(svgEl)
  const locationRects = locations.value.flatMap(location => {
    const element = document.querySelector<HTMLElement>(`[data-id="${location.id}"]`)
    if (!element) return []
    const rect = rectOf(element)
    return [{
      id: location.id,
      x: rect.left - svgRect.left - scaled(6),
      y: rect.top - svgRect.top - scaled(6),
      width: rect.width + scaled(12),
      height: rect.height + scaled(12),
    }]
  })
  const boardCenter = locationRects.reduce(
    (sum, rect) => ({ x: sum.x + rect.x + rect.width / 2, y: sum.y + rect.y + rect.height / 2 }),
    { x: 0, y: 0 },
  )
  if (locationRects.length > 0) {
    boardCenter.x /= locationRects.length
    boardCenter.y /= locationRects.length
  }

  const intersectionsForOffset = (candidate: ConnectionCandidate, curveOffset: number) => {
    const endpointIds = new Set([candidate.start.dataset.id, candidate.end.dataset.id])
    const dx = candidate.x2 - candidate.x1
    const dy = candidate.y2 - candidate.y1
    const distance = Math.hypot(dx, dy) || 1
    const controlX = (candidate.x1 + candidate.x2) / 2 - (dy / distance) * curveOffset
    const controlY = (candidate.y1 + candidate.y2) / 2 + (dx / distance) * curveOffset
    const hitIds = new Set<string>()
    for (let step = 1; step < 50; step++) {
      const t = step / 50
      const oneMinusT = 1 - t
      const x = oneMinusT ** 2 * candidate.x1 + 2 * oneMinusT * t * controlX + t ** 2 * candidate.x2
      const y = oneMinusT ** 2 * candidate.y1 + 2 * oneMinusT * t * controlY + t ** 2 * candidate.y2
      for (const rect of locationRects) {
        if (endpointIds.has(rect.id)) continue
        if (x >= rect.x && x <= rect.x + rect.width && y >= rect.y && y <= rect.y + rect.height) hitIds.add(rect.id)
      }
    }
    return hitIds.size
  }

  for (const candidate of candidates) {
    const straightIntersections = intersectionsForOffset(candidate, 0)
    if (straightIntersections === 0) continue
    // Give longer routes crossing several cards a distinctly wider lane so
    // nested connections do not continue to sit on top of one another.
    const magnitude = scaled(Math.min(90 + (straightIntersections - 1) * 75, 165))
    const positiveIntersections = intersectionsForOffset(candidate, magnitude)
    const negativeIntersections = intersectionsForOffset(candidate, -magnitude)
    if (positiveIntersections !== negativeIntersections) {
      result.set(candidate.connection, positiveIntersections < negativeIntersections ? magnitude : -magnitude)
      continue
    }

    // If both sides are equally clear, bend toward the outside of the board.
    const normalX = -(candidate.y2 - candidate.y1) / Math.sqrt(lengthSquared(candidate))
    const normalY = (candidate.x2 - candidate.x1) / Math.sqrt(lengthSquared(candidate))
    const midpointX = (candidate.x1 + candidate.x2) / 2
    const midpointY = (candidate.y1 + candidate.y2) / 2
    const outwardDot = (midpointX - boardCenter.x) * normalX + (midpointY - boardCenter.y) * normalY
    result.set(candidate.connection, (outwardDot >= 0 ? 1 : -1) * magnitude)
  }
  for (const candidate of candidates) {
    const previous = previousCurveOffsets.get(candidate.connection)
    const proposed = result.get(candidate.connection) ?? 0
    // A new layout may suggest an equally good lane on the opposite side.
    // Keep the existing curve unless switching clears more cards, or the
    // layout no longer needs a curve at all (for example after a swap).
    if (proposed !== 0 && previous !== undefined && previous !== 0) {
      const offset = scaled(previous)
      if (intersectionsForOffset(candidate, offset) <= intersectionsForOffset(candidate, proposed)) {
        result.set(candidate.connection, offset)
      }
    }
    previousCurveOffsets.set(candidate.connection, (result.get(candidate.connection) ?? 0) / mapZoom.value)
  }
  const live = new Set(candidates.map(candidate => candidate.connection))
  for (const connection of previousCurveOffsets.keys()) {
    if (!live.has(connection)) previousCurveOffsets.delete(connection)
  }
  return result
}

const previousChevronOffsets = new Map<string, number>()

function stableChevronCurve(candidate: ConnectionCandidate, proposed: number): number {
  if (!svgEl) return proposed
  const previous = previousChevronOffsets.get(candidate.connection)
  const svgRect = rectOf(svgEl)
  const endpointIds = new Set([candidate.start.dataset.id, candidate.end.dataset.id])
  const rects = locations.value.flatMap(location => {
    if (endpointIds.has(location.id)) return []
    const element = elementFor(location.id)
    return element ? [rectOf(element)] : []
  })
  const intersections = (offset: number) => {
    const dx = candidate.x2 - candidate.x1
    const dy = candidate.y2 - candidate.y1
    const distance = Math.hypot(dx, dy) || 1
    const cx = (candidate.x1 + candidate.x2) / 2 - dy / distance * offset
    const cy = (candidate.y1 + candidate.y2) / 2 + dx / distance * offset
    return rects.filter(rect => {
      for (let step = 1; step < 50; step++) {
        const t = step / 50
        const x = (1 - t) ** 2 * candidate.x1 + 2 * (1 - t) * t * cx + t ** 2 * candidate.x2
        const y = (1 - t) ** 2 * candidate.y1 + 2 * (1 - t) * t * cy + t ** 2 * candidate.y2
        if (x >= rect.left - svgRect.left - scaled(6) && x <= rect.right - svgRect.left + scaled(6) &&
            y >= rect.top - svgRect.top - scaled(6) && y <= rect.bottom - svgRect.top + scaled(6)) return true
      }
      return false
    }).length
  }
  // Equal-quality curves must not flip on every layout pass. A route that
  // no longer needs a curve should return to straight after a layout change.
  const offset = proposed !== 0 && previous !== undefined && previous !== 0 &&
    intersections(scaled(previous)) <= intersections(proposed) ? scaled(previous) : proposed
  previousChevronOffsets.set(candidate.connection, offset / mapZoom.value)
  return offset
}

function obstructedChevronCurve(candidate: ConnectionCandidate): number | null {
  // Shifting an endpoint can add or remove an obstruction, so base this on the
  // current layout rather than particular cards or original grid positions.
  if (!svgEl) return null
  const svgRect = rectOf(svgEl)
  const endpointIds = new Set([candidate.start.dataset.id, candidate.end.dataset.id])
  const obstructed = locations.value.some(location => {
    if (endpointIds.has(location.id)) return false
    const element = document.querySelector<HTMLElement>(`[data-id="${location.id}"]`)
    if (!element) return false
    const rect = rectOf(element)
    const left = rect.left - svgRect.left - 6
    const right = rect.right - svgRect.left + 6
    const top = rect.top - svgRect.top - 6
    const bottom = rect.bottom - svgRect.top + 6
    return Array.from({ length: 49 }, (_, index) => (index + 1) / 50).some(t => {
      const x = candidate.x1 + (candidate.x2 - candidate.x1) * t
      const y = candidate.y1 + (candidate.y2 - candidate.y1) * t
      return x >= left && x <= right && y >= top && y <= bottom
    })
  })
  if (!obstructed) return null

  const centers = locations.value.flatMap(location => {
    const element = document.querySelector<HTMLElement>(`[data-id="${location.id}"]`)
    const points = element && connectionPoints(element, element)
    return points ? [{ x: points.x1, y: points.y1 }] : []
  })
  if (centers.length === 0) return null

  const boardCenter = centers.reduce((sum, point) => ({ x: sum.x + point.x, y: sum.y + point.y }), { x: 0, y: 0 })
  boardCenter.x /= centers.length
  boardCenter.y /= centers.length

  const dx = candidate.x2 - candidate.x1
  const dy = candidate.y2 - candidate.y1
  const distance = Math.hypot(dx, dy) || 1
  const normalX = -dy / distance
  const normalY = dx / distance
  const midpointX = (candidate.x1 + candidate.x2) / 2
  const midpointY = (candidate.y1 + candidate.y2) / 2
  const outwardDot = (midpointX - boardCenter.x) * normalX + (midpointY - boardCenter.y) * normalY
  // A shallow lane clears a card without swinging into the next row.
  const magnitude = Math.min(Math.max(distance * 0.28, 100), 140)
  return (outwardDot >= 0 ? 1 : -1) * magnitude
}

/** Distance from a point to a segment, clamped to the segment's ends. */
function distanceToSegment(px: number, py: number, segment: ConnectionCandidate): number {
  const dx = segment.x2 - segment.x1
  const dy = segment.y2 - segment.y1
  const lengthSquared = dx * dx + dy * dy
  const t = lengthSquared === 0
    ? 0
    : Math.max(0, Math.min(1, ((px - segment.x1) * dx + (py - segment.y1) * dy) / lengthSquared))
  return Math.hypot(px - (segment.x1 + t * dx), py - (segment.y1 + t * dy))
}

/* 'segmentsConflict' answers whether two segments cross or lie on one line, which is too
 * exact for two routes that merely run alongside each other: a row connects to the row
 * below from its box's centre while the location a Path Forward connects back up sits a
 * couple of pixels off that centre, so the two never quite coincide and neither crosses
 * the other. Walking the shorter route and asking how much of it runs within a few pixels
 * of the longer one catches that, and the exact overlap too. */
function routesShareALane(a: ConnectionCandidate, b: ConnectionCandidate): boolean {
  // Routes out of the same place are expected to start together and fan apart.
  if (a.start.dataset.id === b.start.dataset.id || a.start.dataset.id === b.end.dataset.id ||
      a.end.dataset.id === b.start.dataset.id || a.end.dataset.id === b.end.dataset.id) return false

  const lengthSquared = (c: ConnectionCandidate) => (c.x2 - c.x1) ** 2 + (c.y2 - c.y1) ** 2
  const [shorter, longer] = lengthSquared(a) <= lengthSquared(b) ? [a, b] : [b, a]
  const lane = scaled(12)
  const samples = 20
  let alongside = 0
  for (let step = 0; step <= samples; step++) {
    const t = step / samples
    const x = shorter.x1 + (shorter.x2 - shorter.x1) * t
    const y = shorter.y1 + (shorter.y2 - shorter.y1) * t
    if (distanceToSegment(x, y, longer) <= lane) alongside++
  }
  return alongside / (samples + 1) >= 0.5
}

/** A clear crossing is readable; only shallow crossings or shared lanes need a bend. */
function routesNeedSeparation(a: ConnectionCandidate, b: ConnectionCandidate): boolean {
  const ax = a.x2 - a.x1
  const ay = a.y2 - a.y1
  const bx = b.x2 - b.x1
  const by = b.y2 - b.y1
  const lengths = Math.hypot(ax, ay) * Math.hypot(bx, by)
  if (lengths === 0) return false
  // Treat the lines as undirected: 170 degrees is the same shallow crossing as 10.
  const cosine = Math.abs(ax * bx + ay * by) / lengths
  if (cosine <= Math.cos(20 * Math.PI / 180)) return false
  return routesShareALane(a, b) || segmentsConflict(a, b)
}

/* Two arrows can share a lane without either crossing a card, which 'obstructedChevronCurve'
 * is the only other reason to bend one: a row's printed connection down to the row below and
 * the single location a Path Forward connects back up both run between the same two boxes.
 * Bend one of them so they read as two routes rather than one. Which one bends follows
 * 'curveOffsets' -- the longer route gives way, ties by the stable connection key. */
function overlappingRouteCurve(candidate: ConnectionCandidate, others: ConnectionCandidate[]): number {
  const lengthSquared = (c: ConnectionCandidate) => (c.x2 - c.x1) ** 2 + (c.y2 - c.y1) ** 2
  let conflicts = 0
  for (const other of others) {
    if (other.connection === candidate.connection) continue
    if (!routesNeedSeparation(candidate, other)) continue
    const bend = lengthSquared(candidate) === lengthSquared(other)
      ? candidate.connection > other.connection
      : lengthSquared(candidate) > lengthSquared(other)
    if (bend) conflicts++
  }
  if (conflicts === 0) return 0
  const sign = Array.from(candidate.connection).reduce((sum, char) => sum + char.charCodeAt(0), 0) % 2 === 0 ? 1 : -1
  return sign * scaled(Math.min(34 + (conflicts - 1) * 10, 64))
}

/** Px from (x, y) along (ux, uy) to the edge of the element's box: where a line drawn
 *  from inside the card comes out from under it. 0 when the point is already on or
 *  outside the edge, as a group box's clipped endpoint is. */
function exitAlong(el: HTMLElement, x: number, y: number, ux: number, uy: number): number {
  if (!svgEl) return 0
  const svgRect = rectOf(svgEl)
  const r = rectOf(el)
  const left = r.left - svgRect.left
  const top = r.top - svgRect.top
  const tx = ux > 1e-6 ? (left + r.width - x) / ux : ux < -1e-6 ? (left - x) / ux : Infinity
  const ty = uy > 1e-6 ? (top + r.height - y) / uy : uy < -1e-6 ? (top - y) / uy : Infinity
  return Math.max(0, Math.min(tx, ty))
}

/** The strands' route for a line from (x1, y1) under `from` to (x2, y2) under `to`. */
function strandRoute(
  key: string, from: HTMLElement, to: HTMLElement,
  x1: number, y1: number, x2: number, y2: number, bend: number,
  flags: Pick<StrandRoute, 'oneWay' | 'near' | 'open' | 'flow'>,
): StrandRoute {
  const len = Math.hypot(x2 - x1, y2 - y1) || 1
  const ux = (x2 - x1) / len
  const uy = (y2 - y1) / len
  return {
    key, x1, y1, x2, y2, bend,
    exitStart: exitAlong(from, x1, y1, ux, uy),
    exitEnd: exitAlong(to, x2, y2, -ux, -uy),
    ...flags,
  }
}

function makeOrUpdateConnectionPath(candidate: ConnectionCandidate, curveOffset = 0): StrandRoute | null {
  if (!svgEl || !connectionProto) return null
  const { connection, start, end, x1, y1, x2, y2 } = candidate
  const leftDivId = start.dataset.id
  const rightDivId = end.dataset.id
  if (!leftDivId || !rightDivId) return null

  let path = connectionPathsByConn.get(connection)
  if (!path) {
    // Clone a template node so Vue's scoped-style attribute is retained.
    path = connectionProto.cloneNode(true) as SVGPathElement
    path.classList.remove('original')
    path.classList.add('connection')
    path.dataset.connection = connection
    svgEl.appendChild(path)
    connectionPathsByConn.set(connection, path)
  }

  if (curveOffset === 0) {
    path.setAttribute('d', `M ${x1} ${y1} L ${x2} ${y2}`)
    path.classList.remove('curved')
  } else {
    const dx = x2 - x1
    const dy = y2 - y1
    const distance = Math.hypot(dx, dy) || 1
    const controlX = (x1 + x2) / 2 - (dy / distance) * curveOffset
    const controlY = (y1 + y2) / 2 + (dx / distance) * curveOffset
    path.setAttribute('d', `M ${x1} ${y1} Q ${controlX} ${controlY} ${x2} ${y2}`)
    path.classList.add('curved')
  }

  if (trackedConnections.value.has(connection)) {
    const point = path.getPointAtLength(path.getTotalLength() / 2)
    nextMidpoints[connection] = { x: point.x, y: point.y }
  }

  if (connection === mineCartNextConnection()) path.classList.add('mine-cart-next-line')
  else path.classList.remove('mine-cart-next-line')

  const investigator = seatInvestigator.value
  const fromLeft = !!investigator && leftDivId === investigator.location && investigator.connectedLocations.includes(rightDivId)
  const fromRight = !!investigator && rightDivId === investigator.location && investigator.connectedLocations.includes(leftDivId)
  const activeLine = fromLeft || fromRight
  path.classList.toggle('active', activeLine)

  // The path above stays (hidden) as the route's geometry -- midpoints for cards
  // between locations, the mine cart's next leg; the strands are what shows.
  return strandRoute(connection, start, end, x1, y1, x2, y2, curveOffset, {
    oneWay: false,
    near: activeLine,
    open: leadsToMove(leftDivId, rightDivId) || leadsToMove(rightDivId, leftDivId),
    // Dust drifts out of the seat's location; elsewhere both ways.
    flow: fromLeft ? 1 : fromRight ? -1 : 0,
  })
}

function makeOrUpdateLine(div1: HTMLElement, div2: HTMLElement, className?: string, preserveDirection = false) {
  const [leftDiv, rightDiv] = preserveDirection ? [div1, div2] : [div1, div2].sort(sortByDataId)
  const leftDivId = leftDiv.dataset.id
  const rightDivId = rightDiv.dataset.id
  if (!leftDivId || !rightDivId || !svgEl || !lineProto) return

  const connection = `${leftDivId}:${rightDivId}`
  const svgRect = rectOf(svgEl)
  const lRect = rectOf(leftDiv)
  const rRect = rectOf(rightDiv)

  const lCenterX = (lRect.left - svgRect.left) + (lRect.width / 2)
  const lCenterY = (lRect.top - svgRect.top) + (lRect.height / 2)
  const rCenterX = (rRect.left - svgRect.left) + (rRect.width / 2)
  const rCenterY = (rRect.top - svgRect.top) + (rRect.height / 2)
  const offsetTrackLine = !className && isWrittenInRockAct2.value
  const vertical = Math.abs(rCenterY - lCenterY) > Math.abs(rCenterX - lCenterX)
  const x1 = offsetTrackLine && vertical ? (lRect.left - svgRect.left) + (lRect.width * 0.78) : lCenterX
  const y1 = offsetTrackLine && !vertical ? (lRect.top - svgRect.top) + (lRect.height * 0.8) : lCenterY
  const x2 = offsetTrackLine && vertical ? (rRect.left - svgRect.left) + (rRect.width * 0.78) : rCenterX
  const y2 = offsetTrackLine && !vertical ? (rRect.top - svgRect.top) + (rRect.height * 0.8) : rCenterY

  const investigator = seatInvestigator.value
  const activeLine =
    !!investigator &&
    (
      (leftDivId === investigator.location && investigator.connectedLocations.includes(rightDivId)) ||
      (rightDivId === investigator.location && investigator.connectedLocations.includes(leftDivId))
    )

  let line = linesByConn.get(connection)
  if (!line) {
    line = lineProto.cloneNode(true) as SVGLineElement
    line.classList.remove('original')
    line.classList.add('connection')
    if (className) line.classList.add(className)
    // ensure no duplicate ids leak to the DOM
    line.removeAttribute('id')
    line.dataset.connection = connection
    svgEl.appendChild(line)
    linesByConn.set(connection, line)
  }

  const ex1 = Number(line.getAttribute('x1') ?? NaN)
  const ey1 = Number(line.getAttribute('y1') ?? NaN)
  const ex2 = Number(line.getAttribute('x2') ?? NaN)
  const ey2 = Number(line.getAttribute('y2') ?? NaN)
  if (!close(ex1, x1)) line.setAttribute('x1', String(x1))
  if (!close(ey1, y1)) line.setAttribute('y1', String(y1))
  if (!close(ex2, x2)) line.setAttribute('x2', String(x2))
  if (!close(ey2, y2)) line.setAttribute('y2', String(y2))

  if (!className && connection === mineCartNextConnection()) line.classList.add('mine-cart-next-line')
  else line.classList.remove('mine-cart-next-line')

  if (className === 'fate-of-the-vale-enemy-line') {
    // The laser replaces both SVG lines outright, so it is tried first and the
    // SVG treatment only rebuilt if it declines.
    if (useLaserBeams.value && updateLaserBeam(connection, x1, y1, x2, y2)) {
      removeFateSvgDecoration(connection)
      line.style.display = 'none'
    } else {
      removeLaserBeam(connection)
      line.style.display = ''
      updateFateGlowLine(connection, line, x1, y1, x2, y2)
      line.style.filter = ''
      if (props.enableCosmicEmissaryAnimation === false) {
        line.removeAttribute('style')
      } else {
        updateFateOfTheValeEnemyLineGradient(line, connection, x1, y1, x2, y2)
      }
    }
  }

  if (activeLine) line.classList.add('active')
  else line.classList.remove('active')
}

function makeOrUpdateMineCartInvalidLine(locationDiv: HTMLElement, direction: GridDirection): string[] {
  if (!svgEl || !lineProto || !chevronProto) return []
  const locationId = locationDiv.dataset.id
  if (!locationId) return []

  const svgRect = rectOf(svgEl)
  const rect = rectOf(locationDiv)
  const { x: dx, y: dy } = directionVector(direction)
  const vertical = direction === 'North' || direction === 'South'
  const x1 = (rect.left - svgRect.left) + (vertical ? rect.width * 0.78 : rect.width / 2)
  const y1 = (rect.top - svgRect.top) + (vertical ? rect.height / 2 : rect.height * 0.8)
  const lineDistance = 65
  const xDistance = 76
  const x2 = x1 + dx * lineDistance
  const y2 = y1 + dy * lineDistance
  const xMarkCenter = x1 + dx * xDistance
  const yMarkCenter = y1 + dy * xDistance
  const lineConnection = `mine-cart-invalid-line:${locationId}:${direction}`
  const xConnection = `mine-cart-invalid-x:${locationId}:${direction}`

  let line = linesByConn.get(lineConnection)
  if (!line) {
    line = lineProto.cloneNode(true) as SVGLineElement
    line.classList.remove('original')
    line.classList.add('connection', 'mine-cart-invalid-line')
    line.removeAttribute('id')
    line.dataset.connection = lineConnection
    svgEl.appendChild(line)
    linesByConn.set(lineConnection, line)
  }

  line.setAttribute('x1', String(x1))
  line.setAttribute('y1', String(y1))
  line.setAttribute('x2', String(x2))
  line.setAttribute('y2', String(y2))

  let xMark = chevronsByConn.get(xConnection)
  if (!xMark) {
    xMark = chevronProto.cloneNode(true) as SVGPathElement
    xMark.classList.remove('original')
    xMark.classList.add('mine-cart-invalid-x')
    xMark.removeAttribute('id')
    xMark.dataset.connection = xConnection
    svgEl.appendChild(xMark)
    chevronsByConn.set(xConnection, xMark)
  }

  const size = scaled(7)
  const thickness = scaled(3)
  xMark.setAttribute('d', [
    `M${xMarkCenter - size},${yMarkCenter - size + thickness}`,
    `L${xMarkCenter - size + thickness},${yMarkCenter - size}`,
    `L${xMarkCenter + size},${yMarkCenter + size - thickness}`,
    `L${xMarkCenter + size - thickness},${yMarkCenter + size}`,
    'Z',
    `M${xMarkCenter + size - thickness},${yMarkCenter - size}`,
    `L${xMarkCenter + size},${yMarkCenter - size + thickness}`,
    `L${xMarkCenter - size + thickness},${yMarkCenter + size}`,
    `L${xMarkCenter - size},${yMarkCenter + size - thickness}`,
    'Z',
  ].join(' '))
  return [lineConnection, xConnection]
}

function setSvgAttr(el: SVGElement, name: string, value: string) {
  if (el.getAttribute(name) !== value) el.setAttribute(name, value)
}

// --- Cosmic Emissary laser beams -------------------------------------------
//
// The four emissary connections are drawn as WebGL laser beams instead of the
// SVG glow + dashed gradient pair. Each beam gets a canvas sized to the
// connection's length and rotated into place, because the shader always draws
// along the canvas's horizontal centre line.
//
// The SVG treatment is NOT deleted — it stays as the fallback for browsers
// without WebGL2, for prefers-reduced-motion, and for the extra-animations
// setting. laserBeamsSupported flips to false the first time a context fails to
// come up, and every connection falls back together rather than one by one.

// Tall enough that the glow has decayed to nothing well before the canvas
// border; the shader's edge fade cleans up whatever is left.
const LASER_BEAM_HEIGHT = 72
const laserLayerRef = ref<HTMLElement | null>(null)
const laserBeamsSupported = ref(true)
const lasersByConn = new Map<string, { canvas: HTMLCanvasElement; instance: LaserBeamInstance }>()

const useLaserBeams = computed(
  () =>
    laserBeamsSupported.value &&
    settings.extraAnimations &&
    props.enableCosmicEmissaryAnimation !== false,
)

function updateLaserBeam(connection: string, x1: number, y1: number, x2: number, y2: number): boolean {
  const layer = laserLayerRef.value
  if (!layer) return false

  const dx = x2 - x1
  const dy = y2 - y1
  const length = Math.hypot(dx, dy)
  if (length < 1) return false

  let entry = lasersByConn.get(connection)
  if (!entry) {
    const canvas = document.createElement('canvas')
    canvas.className = 'laser-beam'
    canvas.dataset.connection = connection
    layer.appendChild(canvas)
    const instance = createLaserBeam(canvas, { stops: COSMIC_EMISSARY_STOPS })
    if (!instance) {
      canvas.remove()
      laserBeamsSupported.value = false
      return false
    }
    entry = { canvas, instance }
    lasersByConn.set(connection, entry)
  }

  const { canvas, instance } = entry
  canvas.style.width = `${length}px`
  canvas.style.height = `${LASER_BEAM_HEIGHT}px`
  canvas.style.left = `${(x1 + x2) / 2 - length / 2}px`
  canvas.style.top = `${(y1 + y2) / 2 - LASER_BEAM_HEIGHT / 2}px`
  canvas.style.transform = `rotate(${Math.atan2(dy, dx)}rad)`
  instance.resize()
  return true
}

function removeLaserBeam(connection: string) {
  const entry = lasersByConn.get(connection)
  if (!entry) return
  entry.instance.destroy()
  entry.canvas.remove()
  lasersByConn.delete(connection)
}

function removeAllLaserBeams() {
  for (const connection of [...lasersByConn.keys()]) removeLaserBeam(connection)
}

// Drops the SVG glow line and its smoke filter for a connection the laser has
// taken over.
function removeFateSvgDecoration(connection: string) {
  fateGlowLinesByConn.get(connection)?.remove()
  fateGlowLinesByConn.delete(connection)
  defsEl?.querySelector(`#fate-of-the-vale-smoke-filter-${connection.replace(/[^a-zA-Z0-9_-]/g, '-')}`)?.remove()
}

function updateFateSmokeFilter(connection: string, x1: number, y1: number, x2: number, y2: number): string | null {
  if (!defsEl) return null
  const filterId = `fate-of-the-vale-smoke-filter-${connection.replace(/[^a-zA-Z0-9_-]/g, '-')}`
  let filter = defsEl.querySelector<SVGFilterElement>(`#${filterId}`)
  if (!filter) {
    filter = document.createElementNS('http://www.w3.org/2000/svg', 'filter')
    filter.id = filterId
    filter.setAttribute('filterUnits', 'userSpaceOnUse')
    filter.setAttribute('color-interpolation-filters', 'sRGB')
    filter.innerHTML = `
      <feTurbulence type="fractalNoise" baseFrequency="0.03" numOctaves="2" seed="17" result="smokeNoise" />
      <feDisplacementMap in="SourceGraphic" in2="smokeNoise" scale="5" xChannelSelector="R" yChannelSelector="G" result="distorted" />
      <feGaussianBlur in="distorted" stdDeviation="1.9" />
    `
    defsEl.appendChild(filter)
  }

  const pad = scaled(96)
  setSvgAttr(filter, 'x', String(Math.min(x1, x2) - pad))
  setSvgAttr(filter, 'y', String(Math.min(y1, y2) - pad))
  setSvgAttr(filter, 'width', String(Math.abs(x2 - x1) + pad * 2))
  setSvgAttr(filter, 'height', String(Math.abs(y2 - y1) + pad * 2))
  return filterId
}

function updateFateGlowLine(connection: string, line: SVGLineElement, x1: number, y1: number, x2: number, y2: number) {
  if (!svgEl || !lineProto) return
  let glowLine = fateGlowLinesByConn.get(connection)
  if (!glowLine) {
    glowLine = lineProto.cloneNode(true) as SVGLineElement
    glowLine.classList.remove('original')
    glowLine.classList.add('connection', 'fate-of-the-vale-enemy-line-glow')
    glowLine.removeAttribute('id')
    glowLine.dataset.connection = `${connection}:glow`
    svgEl.insertBefore(glowLine, line)
    fateGlowLinesByConn.set(connection, glowLine)
  }
  setSvgAttr(glowLine, 'x1', String(x1))
  setSvgAttr(glowLine, 'y1', String(y1))
  setSvgAttr(glowLine, 'x2', String(x2))
  setSvgAttr(glowLine, 'y2', String(y2))
  if (props.enableCosmicEmissaryAnimation === false) {
    glowLine.removeAttribute('filter')
  } else {
    const filterId = updateFateSmokeFilter(connection, x1, y1, x2, y2)
    if (filterId) setSvgAttr(glowLine, 'filter', `url(#${filterId})`)
  }
}

function updateFateOfTheValeEnemyLineGradient(line: SVGLineElement, connection: string, x1: number, y1: number, x2: number, y2: number) {
  if (!defsEl) return

  const gradientId = `fate-of-the-vale-enemy-line-gradient-${connection.replace(/[^a-zA-Z0-9_-]/g, '-')}`
  let gradient = defsEl.querySelector<SVGLinearGradientElement>(`#${gradientId}`)
  if (!gradient) {
    gradient = document.createElementNS('http://www.w3.org/2000/svg', 'linearGradient')
    gradient.id = gradientId
    gradient.setAttribute('gradientUnits', 'userSpaceOnUse')
    gradient.setAttribute('spreadMethod', 'repeat')
    gradient.innerHTML = `
      <stop offset="0%" stop-color="#88ADA4" stop-opacity="1" />
      <stop offset="25%" stop-color="#366672" stop-opacity="1" />
      <stop offset="50%" stop-color="#DDF2EB" stop-opacity="1" />
      <stop offset="75%" stop-color="#84CAC7" stop-opacity="1" />
      <stop offset="100%" stop-color="#88ADA4" stop-opacity="1" />
      <animateTransform attributeName="gradientTransform" type="translate" dur="7s" repeatCount="indefinite" />
    `
    defsEl.appendChild(gradient)
  }

  const dx = x2 - x1
  const dy = y2 - y1
  const dist = Math.hypot(dx, dy)
  if (dist < 1) return
  const ux = dx / dist
  const uy = dy / dist
  const patternLength = scaled(96)

  setSvgAttr(gradient, 'x1', String(x1))
  setSvgAttr(gradient, 'y1', String(y1))
  setSvgAttr(gradient, 'x2', String(x1 + ux * patternLength))
  setSvgAttr(gradient, 'y2', String(y1 + uy * patternLength))
  gradient.querySelector('animateTransform')?.setAttribute('from', '0 0')
  gradient.querySelector('animateTransform')?.setAttribute('to', `${ux * patternLength} ${uy * patternLength}`)
  setSvgAttr(line, 'stroke', `url(#${gradientId})`)

}

/* A one-way connection: the same threads, bright where they leave the source and
 * fading out before they reach the destination -- the way reaches out and does not
 * come back. Its dust drifts the one way it can be taken. Runs centre to centre like
 * the arrows it replaces; the strands start where it leaves each card. */
function oneWayRoute(srcDiv: HTMLElement, dstDiv: HTMLElement, connection: string, curveOffset = 0): StrandRoute | null {
  if (!svgEl) return null
  const svgRect = rectOf(svgEl)
  const sRect = rectOf(srcDiv)
  const dRect = rectOf(dstDiv)
  const x1 = (sRect.left - svgRect.left) + (sRect.width / 2)
  const y1 = (sRect.top - svgRect.top) + (sRect.height / 2)
  const x2 = (dRect.left - svgRect.left) + (dRect.width / 2)
  const y2 = (dRect.top - svgRect.top) + (dRect.height / 2)
  if (Math.hypot(x2 - x1, y2 - y1) < 1) return null

  const srcId = srcDiv.dataset.id
  const dstId = dstDiv.dataset.id
  const investigator = seatInvestigator.value
  const activeLine =
    !!investigator &&
    srcId === investigator.location &&
    !!dstId &&
    investigator.connectedLocations.includes(dstId)

  return strandRoute(connection, srcDiv, dstDiv, x1, y1, x2, y2, curveOffset, {
    oneWay: true,
    near: activeLine,
    open: leadsToMove(srcId, dstId),
    flow: 1,
  })
}

let nextMidpoints: Record<string, { x: number; y: number }> = {}

function handleConnections(includeFateOfTheVale = true) {
  if(!svgEl || zoomHeldAt.value !== null) return
  const live = new Set<string>()
  nextMidpoints = {}

  drawGroupFrames()

  // Build directed edge set so we can detect one-way connections by absence of
  // the reverse edge. connectedLocations is symmetric for normal connections
  // but asymmetric when a location's connectedMatchers don't match back.
  // Keyed by RESOLVED endpoints: a row's symbols collapse onto the two boxes while the
  // grant that opens the climb stays on its own location, so the box-to-box edge and the
  // location's edge back are two different pairs -- each one-way, which is the truth.
  const directed = new Set<string>()
  for (const loc of allLocations.value) {
    for (const dst of connectionsOf(loc.id)) {
      if (sameGroup(loc.id, dst)) continue
      const [from, to] = resolvedEdge(loc.id, dst)
      directed.add(`${from}->${to}`)
    }
  }

  const normalConnections = new Map<string, ConnectionCandidate>()
  const chevronCandidates: ConnectionCandidate[] = []
  const strands: StrandRoute[] = []
  const addStrand = (route: StrandRoute | null) => { if (route) strands.push(route) }
  for (const location of locations.value) {
    const { id, connectedLocations } = location
    const connections = Array.isArray(connectedLocations)
      ? connectedLocations
      : Object.values(connectedLocations)

    for (const dst of connections) {
      const dstId = dst as string
      // Members of one box need no line between them.
      if (sameGroup(id, dstId)) continue
      const [fromId, toId] = resolvedEdge(id, dstId)
      const start = elementFor(fromId)
      const end = elementFor(toId)
      if (!start || !end) continue
      // Both ends resolved to the same element (two members of one box, or a box
      // connecting to itself) -- nothing to draw.
      if (start === end) continue

      const reverseExists = directed.has(`${toId}->${fromId}`)

      if (reverseExists) {
        const conn = toConnection(start, end)
        if (!conn) continue
        if (location.modifiers?.some(m =>
          m.type?.tag === 'DoNotDrawConnection' &&
          conn === `${m.type.contents?.[0]}:${m.type.contents?.[1]}`
        )) continue
        live.add(conn)
        if (!normalConnections.has(conn)) {
          const [left, right] = [start, end].sort(sortByDataId)
          const points = connectionPoints(left, right)
          if (points) normalConnections.set(conn, { connection: conn, start: left, end: right, ...points })
        }
      } else {
        // Keyed by resolved endpoints, so the many member-to-member edges between two
        // boxes collapse into one arrow instead of one per pair.
        const conn = `${fromId}->${toId}`
        if (location.modifiers?.some(m =>
          m.type?.tag === 'DoNotDrawConnection' &&
          (
            (m.type.contents?.[0] === id && m.type.contents?.[1] === dst) ||
            (m.type.contents?.[0] === dst && m.type.contents?.[1] === id)
          )
        )) continue
        if (live.has(conn)) continue
        live.add(conn)
        const points = connectionPoints(start, end)
        // Deferred: an arrow's lane depends on the others, and the rest are not known yet.
        if (points) chevronCandidates.push({ connection: conn, start, end, ...points })
        else addStrand(oneWayRoute(start, end, conn, 0))
      }
    }
  }

  const candidates = Array.from(normalConnections.values())
  if (!props.allowCurvedPaths) {
    previousCurveOffsets.clear()
    previousChevronOffsets.clear()
  }
  const liveChevrons = new Set(chevronCandidates.map(candidate => candidate.connection))
  for (const connection of previousChevronOffsets.keys()) {
    if (!liveChevrons.has(connection)) previousChevronOffsets.delete(connection)
  }
  const offsets = props.allowCurvedPaths ? curveOffsets(candidates) : new Map<string, number>()
  for (const candidate of candidates) {
    addStrand(makeOrUpdateConnectionPath(candidate, offsets.get(candidate.connection) ?? 0))
  }

  const everyRoute = [...candidates, ...chevronCandidates]
  for (const candidate of chevronCandidates) {
    const curveOffset = props.allowCurvedPaths
      ? stableChevronCurve(candidate, obstructedChevronCurve(candidate) ?? overlappingRouteCurve(candidate, everyRoute))
      : 0
    addStrand(oneWayRoute(candidate.start, candidate.end, candidate.connection, curveOffset))
  }

  syncStrands(strands)

  const invalidMineCart = mineCartInvalidDirection()
  if (invalidMineCart) {
    const start = document.querySelector<HTMLElement>(`[data-id="${invalidMineCart.locationId}"]`)
    if (start) {
      for (const conn of makeOrUpdateMineCartInvalidLine(start, invalidMineCart.direction)) live.add(conn)
    }
  }

  const isFateOfTheVale = props.game.scenario?.id === 'c10651'
  if (includeFateOfTheVale && isFateOfTheVale) {
    for (const [enemyLabel, locationLabel] of Object.entries(fateOfTheValeEnemyLocations)) {
      const start = document.querySelector<HTMLElement>(`[data-label="${enemyLabel}"] [data-id]`)
      const end = document.querySelector<HTMLElement>(`.location-cell[data-label="${locationLabel}"] [data-id]`)
      if (!start || !end) continue

      const conn = `${start.dataset.id}:${end.dataset.id}`
      live.add(conn)
      makeOrUpdateLine(start, end, "fate-of-the-vale-enemy-line", true)
    }
  }

  for (const enemy of enemies.value) {
    const { id, placement, asSelfLocation } = enemy
    if (isFateOfTheVale && asSelfLocation && asSelfLocation in fateOfTheValeEnemyLocations) continue
    if (placement.tag !== "AtLocation") continue

    const start = document.querySelector<HTMLElement>(`[data-id="${id}"]`)
    if (!start) continue

    const end = document.querySelector<HTMLElement>(`[data-id="${placement.contents}"]`)
    if (!end) continue

    const conn = toConnection(start, end)
    if (!conn) continue

    live.add(conn)
    makeOrUpdateLine(start, end, "enemy-line")
  }

  for (const [conn, el] of connectionPathsByConn) {
    if (!live.has(conn)) {
      el.remove()
      connectionPathsByConn.delete(conn)
    }
  }
  for (const [conn, el] of linesByConn) {
    if (!live.has(conn)) {
      if (!includeFateOfTheVale && el.classList.contains('fate-of-the-vale-enemy-line')) continue
      removeFateSvgDecoration(conn)
      removeLaserBeam(conn)
      el.remove()
      linesByConn.delete(conn)
    }
  }
  for (const [conn, el] of chevronsByConn) {
    if (!live.has(conn)) {
      el.remove()
      chevronsByConn.delete(conn)
    }
  }

  // This runs every animation frame while the board is settling, so only commit
  // when a midpoint actually moved -- otherwise the overlay re-renders forever.
  if (JSON.stringify(nextMidpoints) !== JSON.stringify(midpoints.value)) {
    midpoints.value = nextMidpoints
  }
}

const requestId = ref<number | null>(null)
const connectionUpdateRequestId = ref<number | null>(null)
let connectionObserver: MutationObserver | null = null
let resizeObserver: ResizeObserver | null = null
let connectionUpdateTimeouts: number[] = []
let transientTrackingUntil = 0

function stopTransientTracking() {
  transientTrackingUntil = 0
  if (requestId.value !== null) cancelAnimationFrame(requestId.value)
  requestId.value = null
}

// The burst exists to follow location cards while they move, but most of what
// wakes it is a --can-interact class landing on a card, which moves nothing.
// So redraw only on frames where the geometry actually changed, and end the
// burst once the cards have come to rest. Sub-pixel and five frames: anything
// still animating moves the rect every frame, easing tail included.
const TRANSIENT_STABLE_FRAMES = 5

function locationGeometrySignature(): string {
  const cards = document.querySelector('.location-cards')
  if (!cards) return ''
  // Relative to the svg: a frame that only scrolled the map moved nothing the lines care about.
  const o = svgEl ? rectOf(svgEl) : { left: 0, top: 0 }
  let sig = ''
  for (const el of cards.querySelectorAll<HTMLElement>('[data-id]')) {
    const r = rectOf(el)
    sig += `${el.dataset.id}:${(r.left - o.left).toFixed(2)},${(r.top - o.top).toFixed(2)},${r.width.toFixed(2)},${r.height.toFixed(2)};`
  }
  return sig
}

// The svg sits in the map stage with every card it joins, so a scroll of the map (or any
// ancestor) moves lines and cards together: nothing to redraw. Only scrolls inside the stage
// need it -- not the log's, which scrolls to its new row on every update.
function onScroll(e: Event) {
  const target = e.target
  if (!(target instanceof Node) || target.contains(svgEl) || !svgEl?.parentElement?.contains(target)) return
  requestConnectionUpdate()
}

function requestTransientConnectionTracking(durationMs = 260) {
  transientTrackingUntil = Math.max(transientTrackingUntil, performance.now() + durationMs)
  if (requestId.value !== null) return
  let lastSignature = locationGeometrySignature()
  let stableFrames = 0
  const tick = (ts: number) => {
    requestId.value = null
    if (ts >= transientTrackingUntil) return
    const signature = locationGeometrySignature()
    if (signature === lastSignature) {
      if (++stableFrames >= TRANSIENT_STABLE_FRAMES) return
    } else {
      lastSignature = signature
      stableFrames = 0
      handleConnections(false)
    }
    requestId.value = window.requestAnimationFrame(tick)
  }
  requestId.value = window.requestAnimationFrame(tick)
}

function requestConnectionUpdate() {
  if (zoomHeldAt.value !== null) return
  if (connectionUpdateRequestId.value !== null) return
  connectionUpdateRequestId.value = window.requestAnimationFrame(() => {
    connectionUpdateRequestId.value = null
    handleConnections(true)
    requestTransientConnectionTracking()
  })
}

// --- Strands ---------------------------------------------------------------
//
// handleConnections measures the routes and hands them to the layer, which redraws
// at once (so lines follow cards that are moving); between redraws a slow loop
// sways the threads and drifts the dust. With reduced motion the threads are drawn
// once, still, and the dust is left out.
const strandRootRef = ref<SVGGElement | null>(null)
const strandIdPrefix = `strands-${useId()}`
let strandLayer: StrandLayer | null = null
let strandLoop: number | null = null
let lastStrandDraw = 0
// The threads sway slowly: 30 frames a second look the same and cost half.
const STRAND_FRAME_MS = 33
const reducedMotion = typeof window !== 'undefined' && window.matchMedia
  ? window.matchMedia('(prefers-reduced-motion: reduce)')
  : null

function syncStrands(routes: StrandRoute[]) {
  if (!strandLayer) return
  strandLayer.sync(routes, mapZoom.value)
  const still = reducedMotion?.matches ?? false
  strandLayer.draw(still ? 0 : performance.now() / 1000, still)
  if (!still && strandLayer.size > 0) startStrandLoop()
}

function startStrandLoop() {
  if (strandLoop !== null) return
  const tick = (now: number) => {
    strandLoop = null
    if (!strandLayer || strandLayer.size === 0 || reducedMotion?.matches || zoomHeldAt.value !== null) return
    if (now - lastStrandDraw >= STRAND_FRAME_MS) {
      lastStrandDraw = now
      strandLayer.draw(now / 1000, false)
    }
    strandLoop = window.requestAnimationFrame(tick)
  }
  strandLoop = window.requestAnimationFrame(tick)
}

function stopStrandLoop() {
  if (strandLoop !== null) cancelAnimationFrame(strandLoop)
  strandLoop = null
}

function stopStrands() {
  stopStrandLoop()
  strandLayer?.destroy()
  strandLayer = null
}

onMounted(async () => {
  await nextTick() // ensure template is in DOM
  svgEl = svgRef.value
  defsEl = svgEl?.querySelector('defs') ?? null
  lineProto = protoRef.value
  connectionProto = connectionProtoRef.value
  chevronProto = chevronProtoRef.value
  groupFrameProto = groupFrameProtoRef.value
  if (strandRootRef.value && defsEl) strandLayer = new StrandLayer(strandRootRef.value, defsEl, strandIdPrefix)
  reducedMotion?.addEventListener('change', requestConnectionUpdate)
  // First draw immediately so a cold refresh shows lines at once, then redraw
  // after layout/images/cached Cosmic Emissary transforms settle. The normal
  // animation tick intentionally skips Fate of the Vale enemy lines, so without
  // these delayed full updates they can remain at the initial pre-layout
  // positions after leaving and re-entering a game.
  handleConnections(true)
  requestTransientConnectionTracking()
  connectionUpdateTimeouts = [50, 150, 500, 1500].map((delay) => window.setTimeout(requestConnectionUpdate, delay))

  window.addEventListener('resize', requestConnectionUpdate)
  window.addEventListener('scroll', onScroll, { capture: true, passive: true })
  window.addEventListener('arkham-location-layout-change', requestConnectionUpdate)

  const locationCards = document.querySelector('.location-cards') as HTMLElement | null
  if (locationCards) {
    connectionObserver = new MutationObserver(requestConnectionUpdate)
    connectionObserver.observe(locationCards, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['style', 'class', 'data-id', 'data-label'],
    })

    resizeObserver = new ResizeObserver(requestConnectionUpdate)
    resizeObserver.observe(locationCards)
    if (svgEl?.parentElement) resizeObserver.observe(svgEl.parentElement)
  }
})

// keep lines fresh if the set of locations changes
watch(locations, ()=> { requestConnectionUpdate() }, { flush: 'post' })
watch(mineCart, ()=> { requestConnectionUpdate() }, { flush: 'post' })
watch(isWrittenInRockAct2, ()=> { requestConnectionUpdate() }, { flush: 'post' })
watch(enemies, ()=> { requestConnectionUpdate() }, { flush: 'post' })
watch(() => props.enableCosmicEmissaryAnimation, () => { requestConnectionUpdate() }, { flush: 'post' })
watch(() => props.allowCurvedPaths, () => { requestConnectionUpdate() }, { flush: 'post' })
watch(mapZoom, () => { requestConnectionUpdate() }, { flush: 'post' })
watch(trackedConnections, () => { requestConnectionUpdate() }, { flush: 'post' })
// A new question, or what the seat's investigator is connected to, can open or close lines
// without anything on the board moving.
watch(
  () => [...seatLocationEnds.value, '|', ...moveDestinationEnds.value, '|', ...(seatInvestigator.value?.connectedLocations ?? [])].join(','),
  () => { requestConnectionUpdate() },
  { flush: 'post' },
)
// Turning the beams off has to tear the canvases down, not just stop drawing
// them; the redraw then rebuilds the SVG lines in their place.
watch(useLaserBeams, (enabled) => {
  if (!enabled) removeAllLaserBeams()
  requestConnectionUpdate()
}, { flush: 'post' })

onBeforeUnmount(()=> {
  window.removeEventListener('resize', requestConnectionUpdate)
  window.removeEventListener('scroll', onScroll, { capture: true })
  window.removeEventListener('arkham-location-layout-change', requestConnectionUpdate)
  reducedMotion?.removeEventListener('change', requestConnectionUpdate)
  stopStrands()
  connectionObserver?.disconnect()
  connectionObserver = null
  resizeObserver?.disconnect()
  resizeObserver = null
  connectionUpdateTimeouts.forEach((timeoutId) => clearTimeout(timeoutId))
  connectionUpdateTimeouts = []
  stopTransientTracking()
  if(connectionUpdateRequestId.value !== null) cancelAnimationFrame(connectionUpdateRequestId.value)
  connectionUpdateRequestId.value = null
  for (const [conn, el] of linesByConn) {
    defsEl?.querySelector(`#fate-of-the-vale-smoke-filter-${conn.replace(/[^a-zA-Z0-9_-]/g, '-')}`)?.remove()
    el.remove()
  }
  for (const [, el] of connectionPathsByConn) el.remove()
  for (const [,el] of fateGlowLinesByConn) el.remove()
  removeAllLaserBeams()
  linesByConn.clear()
  connectionPathsByConn.clear()
  fateGlowLinesByConn.clear()
  for (const [,el] of chevronsByConn) el.remove()
  chevronsByConn.clear()
  svgEl = null
  defsEl = null
  lineProto = null
  connectionProto = null
  chevronProto = null
  groupFrameProto = null
})
</script>

<template>
  <div ref="svgHoldRef" class="connections-svg-hold">
  <svg
    ref="svgRef"
    class="connections-svg"
    :class="{ 'cosmic-emissary-animation-disabled': props.enableCosmicEmissaryAnimation === false }"
    :style="{ '--map-zoom': mapZoom }"
  >
    <defs>
    </defs>
    <!-- Drawn by StrandLayer; under every enemy line and mark appended after it. -->
    <g ref="strandRootRef" class="connection-strands"/>
    <line ref="protoRef" class="line original" stroke-dasharray="5, 5"/>
    <path ref="connectionProtoRef" class="line original" stroke-dasharray="5, 5"/>
    <path ref="chevronProtoRef" class="chevrons original"/>
    <rect ref="groupFrameProtoRef" class="location-group-frame original"/>
  </svg>
  </div>
  <div ref="laserLayerRef" class="connections-lasers" aria-hidden="true"></div>
  <div ref="betweenRef" class="connections-between">
    <div
      v-for="{ treachery, connection } in betweenTreacheries"
      :key="treachery.id"
      class="between-card"
      :style="midpointStyle(connection)"
    >
      <Treachery :game="game" :treachery="treachery" :playerId="playerId" @choose="emits('choose', $event)" />
    </div>
  </div>
</template>

<style scoped>
/* The frame of a location group. Drawn here, under the lines, rather than as the box
 * div's own border -- see drawGroupFrames. */
.location-group-frame {
  fill: var(--location-group-fill, rgba(255, 255, 255, 0.04));
  stroke: var(--location-group-border, rgba(255, 255, 255, 0.28));
}

/* The svg's box and stacking level, for the zoom's hold (svgHoldRef). */
.connections-svg-hold{
  pointer-events: none;
  position: absolute;
  inset: 0;
  z-index: var(--z-board-connections);
}

.connections-svg{
  pointer-events: none;
  position: absolute;
  isolation: isolate;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  z-index: var(--z-board-connections);
  overflow: hidden;
}

/* Shares the SVG's coordinate space and stacking level, so the beams sit under
   the location cards exactly like the lines they replace. */
.connections-lasers{
  pointer-events: none;
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  z-index: var(--z-board-connections);
  overflow: hidden;
}

.connections-lasers :deep(.laser-beam){
  position: absolute;
  max-width: none;
  transform-origin: 50% 50%;
  pointer-events: none;
}

/* Above the cards, because a coupling hangs in the gutter and its ability button
   overlaps the neighbouring car -- at the cards' own level the car paints over
   the button and swallows the click. */
.connections-between{
  pointer-events: none;
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  z-index: var(--z-board-connection-attachments);
}

.connections-between > *{
  position: absolute;
  pointer-events: auto;
  transform-origin: 50% 50%;
}

.between-card{
  width: 70px;
}

.between-card :deep(img.card){
  width: 100%;
  border-radius: 4px;
  box-shadow: 0 0 10px rgba(0, 0, 0, 0.6);
}

.line{
  fill: none;
  stroke-width: max(1px, calc(6px * var(--map-zoom, 1)));
  stroke-dasharray: calc(5px * var(--map-zoom, 1)) calc(5px * var(--map-zoom, 1));
  stroke: rgba(255, 255, 255, 0.2);
}
.line.active:not(.mine-cart-next-line){
  stroke: rgba(255, 255, 255, 0.7) !important;
}

/* A connection between two locations shows as strands (connectionStrands.ts); its
 * path stays in the DOM as the route's geometry, hidden -- except as the mine cart's
 * next leg, which Written in Rock still marks on the line itself. Hidden rather than
 * display:none, so getPointAtLength keeps measuring midpoints. */
path.line.connection:not(.mine-cart-next-line){
  visibility: hidden;
}

.connections-svg :deep(.strand-glow){
  fill: none;
  stroke: var(--connection-glow);
  stroke-width: calc(5px * var(--map-zoom, 1));
  stroke-opacity: 0.22;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.connections-svg :deep(.strand-core){
  fill: none;
  stroke: var(--connection);
  stroke-width: max(0.75px, calc(1.1px * var(--map-zoom, 1)));
  stroke-linecap: round;
  stroke-linejoin: round;
}
/* The mint threads of an open line keep the cool threads' weight: colour, not
   thickness, says the way is open. */
.connections-svg :deep(.strand-glow.strand--open){
  stroke: var(--connection-open-glow);
  stroke-opacity: 0.35;
}
.connections-svg :deep(.strand-core.strand--open){
  stroke: var(--connection-open);
}
.connections-svg :deep(.strand-mote),
.connections-svg :deep(.strand-mote-glow){
  fill: var(--connection);
}
.connections-svg :deep(.strand-mote.strand--open),
.connections-svg :deep(.strand-mote-glow.strand--open){
  fill: var(--connection-open);
}

/* Only the mine cart's X mark is drawn from the chevron proto now. */
.chevrons{
  fill: rgba(255, 255, 255, 0.2);
  stroke: none;
}

.enemy-line{
  stroke: rgba(255 0 0 / 0.4);
  stroke-dasharray: unset;
}

.mine-cart-next-line{
  stroke: rgba(74 190 111 / 0.85);
  filter: drop-shadow(0 0 calc(2px * var(--map-zoom, 1)) rgba(74 190 111 / 0.35));
}

.mine-cart-invalid-line{
  stroke: rgba(220 48 48 / 0.85);
  filter: drop-shadow(0 0 calc(2px * var(--map-zoom, 1)) rgba(220 48 48 / 0.45));
}

.mine-cart-invalid-x{
  fill: rgba(220 48 48 / 0.95);
  stroke: none;
  filter: drop-shadow(0 0 calc(2px * var(--map-zoom, 1)) rgba(220 48 48 / 0.45));
}

.fate-of-the-vale-enemy-line-glow {
  stroke: rgba(132 202 199 / 0.52);
  stroke-width: calc(22px * var(--map-zoom, 1));
  stroke-linecap: round;
  stroke-opacity: 0.9;
  vector-effect: non-scaling-stroke;
}

.fate-of-the-vale-enemy-line{
  stroke-width: calc(10px * var(--map-zoom, 1));
  stroke-dasharray: calc(86px * var(--map-zoom, 1)) calc(10px * var(--map-zoom, 1));
  stroke-linecap: round;
  stroke-opacity: 1;
  vector-effect: non-scaling-stroke;
  animation: fate-of-the-vale-smoke-flow 7.5s linear infinite;
}

.cosmic-emissary-animation-disabled .fate-of-the-vale-enemy-line,
.cosmic-emissary-animation-disabled .fate-of-the-vale-enemy-line-glow {
  animation: none;
  filter: none;
  stroke: rgba(132 202 199 / 0.7);
  stroke-dasharray: unset;
}

/* A zoom in progress (holdZoom): the smoke holds still. */
.connections-svg--held .fate-of-the-vale-enemy-line,
.connections-svg--held .fate-of-the-vale-enemy-line-glow {
  animation-play-state: paused;
}

@media (prefers-reduced-motion: reduce) {
  .fate-of-the-vale-enemy-line {
    animation: none;
  }

  .fate-of-the-vale-enemy-line-glow {
    filter: drop-shadow(0 0 8px rgba(132 202 199 / 0.55));
  }
}

@keyframes fate-of-the-vale-smoke-flow {
  from { stroke-dashoffset: 0; }
  to { stroke-dashoffset: -96; }
}
</style>
