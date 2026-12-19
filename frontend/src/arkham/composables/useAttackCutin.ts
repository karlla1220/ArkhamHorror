import { computed, ref } from 'vue'
import type { AttackFx } from '@/arkham/interpreter/logPlayback'
import type { GunShot } from '@/arkham/ux/components/fx/gunShots'

export type AttackCutinDirection = 'enemy' | 'investigator'
export type AttackCutinMode = 'ed' | 'faceoff'
export type RibbonPlacement = 'top' | 'bottom'

export interface RectLike {
  left: number
  top: number
  right: number
  bottom: number
  width: number
  height: number
}

export interface AttackCutinTarget {
  id: string
  cardId: string | null
  name: string
  image: string | null
  isInvestigator: boolean
  /** In a volley's face-off (several kills at once): this one's damage and row seq. */
  damage?: number
  seq?: number
}

/** One hit of a volley on the board (several enemies hit by one effect), `atMs` after the first. */
export interface AttackCutinStrike {
  id: string
  fx: AttackFx
  amount: number
  seq: number
  atMs: number
}

export interface AttackCutinDefeat {
  cause: AttackFx
  preShots: number
  strikeAtMs: number
  finisherAtMs: number
  sceneMs: number
  sentence: string
}

export interface AttackCutinState {
  seq: number
  mode: AttackCutinMode
  direction: AttackCutinDirection
  fx: AttackFx | 'claw'
  attackerId: string | null
  attackerCardId: string | null
  attackerName: string
  attackerImage: string | null
  /** Full card / large art used for the A face-off panel. */
  attackerFaceoffImage: string | null
  /** Where the attacker's picture is cropped: an investigator's portrait as is, a source card (no
   * investigator behind it) at its art (artCrop). */
  attackerArtPosition?: string
  /** Weapon / card source name, only when the backend log names a card. */
  weaponName: string | null
  /** Its card, drawn as the seal chip (.seal-ref) the skill test names its cause with. */
  weaponSeal?: { code: string; image: string; crop: string } | null
  /** Short verb shown in the D-1 ink ribbon or A face-off kicker. */
  verb: string
  targets: AttackCutinTarget[]
  damage: number
  horror: number
  defeat?: AttackCutinDefeat
  /** True when panning directly from a prior E+D-1 cut-in without zooming out. */
  chained: boolean
  // ready: an enemy attack's row, its wind-up alone; its lunge and hit wait for the assignment.
  phase: 'enter' | 'ready' | 'strike' | 'exit'
  // The strike goes on from the wind-up the attack's row left held (no wind-up of its own).
  fromReady?: boolean
  lungeX: number
  lungeY: number
  ribbonPlacement: RibbonPlacement
  /** An investigator's gun on the board: from the shooter, in px of `.location-cards-container`,
   * a line to each shot's hole and when it fires (AttackShotFx); seeded by the row (gunShots). */
  shot?: { x: number; y: number; seed: number; shots: GunShot[] }
  /** A volley on the board: its hits, one per enemy, overlapping (targets in the same order). */
  strikes?: AttackCutinStrike[]
}

export interface AttackCameraTransform {
  tx: number
  ty: number
  zoom: number
  spotX: number
  spotY: number
  spotRx: number
  spotRy: number
  transitionMs: number
  zoomed: boolean
}

export interface ComputeAttackCameraOptions {
  direction: AttackCutinDirection
  isMobile: boolean
  isMassive: boolean
  ribbonHeight?: number
  transitionMs?: number
}

export interface ComputedAttackCamera {
  camera: AttackCameraTransform
  ribbonPlacement: RibbonPlacement
  lungeX: number
  lungeY: number
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))

/** Recover a card's untransformed container-local rect when `.location-cards-scroller`
 * already holds an active camera transform (chained consecutive attacks). */
export function untransformRect(
  viewportRect: RectLike,
  containerRect: RectLike,
  prevCamera: Pick<AttackCameraTransform, 'tx' | 'ty' | 'zoom'> | null,
): RectLike {
  const vx = viewportRect.left - containerRect.left
  const vy = viewportRect.top - containerRect.top
  if (!prevCamera || prevCamera.zoom <= 0) {
    return {
      left: vx,
      top: vy,
      right: vx + viewportRect.width,
      bottom: vy + viewportRect.height,
      width: viewportRect.width,
      height: viewportRect.height,
    }
  }
  const { tx, ty, zoom } = prevCamera
  const left = (vx - tx) / zoom
  const top = (vy - ty) / zoom
  const width = viewportRect.width / zoom
  const height = viewportRect.height / zoom
  return { left, top, right: left + width, bottom: top + height, width, height }
}

/** How much of a pool's radius is fully clear; the rest fades into the dark. */
export const POOL_CLEAR = 0.75

export interface SpotlightPool {
  x: number
  y: number
  r: number
  /** Which of the given cards stand in it. */
  cards: number[]
}

/** The cut-in's round pools of light: one per card, and one round all the cards whose pools would
 * touch. Only the cards' places relative to each other decide it, so the camera's zoom does not. */
export function spotlightPools(cards: readonly Pick<RectLike, 'left' | 'top' | 'right' | 'bottom'>[]): SpotlightPool[] {
  const poolOf = (ids: number[]): SpotlightPool => {
    const of = ids.map((i) => cards[i])
    const x = (Math.min(...of.map((c) => c.left)) + Math.max(...of.map((c) => c.right))) / 2
    const y = (Math.min(...of.map((c) => c.top)) + Math.max(...of.map((c) => c.bottom))) / 2
    const reach = Math.max(...of.map((c) => Math.hypot(Math.max(x - c.left, c.right - x), Math.max(y - c.top, c.bottom - y))))
    // 1.15: room for the wind-up's pull back and swell.
    return { x, y, r: (reach * 1.15) / POOL_CLEAR, cards: ids }
  }
  let pools = cards.map((_, i) => poolOf([i]))
  for (;;) {
    const pair = pools.flatMap((p, i) => pools.slice(i + 1).map((q) => [p, q] as const)).find(([p, q]) => Math.hypot(p.x - q.x, p.y - q.y) < p.r + q.r)
    if (!pair) return pools
    pools = [...pools.filter((p) => !pair.includes(p)), poolOf([...pair[0].cards, ...pair[1].cards])]
  }
}

/** Pure geometry solver for the E + D-1 board camera zoom and non-occluding ink ribbon.
 * All input rects are in container-local coordinates (0..container.width, 0..container.height).
 * - Clamps zoom dynamically from the union of attacker + all target rects so mobile massive
 *   attacks never clip investigators off the edge.
 * - Evaluates both top and bottom ribbon placements inside `.location-cards-container` and
 *   picks whichever side leaves the attacker and targets least occluded (and with minimal camera jump). */
export function computeAttackCamera(
  container: { width: number; height: number },
  attackerRect: RectLike | null,
  targetRects: readonly RectLike[],
  options: ComputeAttackCameraOptions,
): ComputedAttackCamera {
  const W = Math.max(container.width, 1)
  const H = Math.max(container.height, 1)
  const ribbonH = options.ribbonHeight ?? (options.isMobile ? 58 : 70)
  const margin = options.isMobile ? 10 : 14
  const ribbonReserve = ribbonH + margin * 2

  const allRects: RectLike[] = [
    ...(attackerRect ? [attackerRect] : []),
    ...targetRects,
  ]

  // Fallback when neither attacker nor target has a map box (off-map special entity).
  if (allRects.length === 0) {
    return {
      camera: {
        tx: 0,
        ty: 0,
        zoom: 1,
        spotX: W / 2,
        spotY: H / 2,
        spotRx: W * 0.45,
        spotRy: H * 0.45,
        transitionMs: options.transitionMs ?? 340,
        zoomed: false,
      },
      ribbonPlacement: 'bottom',
      lungeX: options.direction === 'investigator' ? 1 : -1,
      lungeY: 0,
    }
  }

  let uLeft = Infinity
  let uTop = Infinity
  let uRight = -Infinity
  let uBottom = -Infinity
  for (const r of allRects) {
    uLeft = Math.min(uLeft, r.left)
    uTop = Math.min(uTop, r.top)
    uRight = Math.max(uRight, r.right)
    uBottom = Math.max(uBottom, r.bottom)
  }
  const uW = Math.max(1, uRight - uLeft)
  const uH = Math.max(1, uBottom - uTop)
  const cx = (uLeft + uRight) / 2
  const cy = (uTop + uBottom) / 2

  // Unit vector from attacker center toward average target center.
  let lungeX = options.direction === 'investigator' ? 1 : -1
  let lungeY = 0
  if (attackerRect && targetRects.length > 0) {
    const ax = (attackerRect.left + attackerRect.right) / 2
    const ay = (attackerRect.top + attackerRect.bottom) / 2
    let txAvg = 0
    let tyAvg = 0
    for (const r of targetRects) {
      txAvg += (r.left + r.right) / 2
      tyAvg += (r.top + r.bottom) / 2
    }
    txAvg /= targetRects.length
    tyAvg /= targetRects.length
    const dx = txAvg - ax
    const dy = tyAvg - ay
    const len = Math.hypot(dx, dy)
    if (len >= 4) {
      lungeX = dx / len
      lungeY = dy / len
    }
  }

  // Fit the entire attacker + target union inside the safe area with room for lunge & ribbon.
  const safeW = W * (options.isMobile ? 0.84 : 0.76)
  const safeH = Math.max(96, H - ribbonReserve - H * 0.14)
  const fitZoom = Math.min(safeW / Math.max(uW, 48), safeH / Math.max(uH, 48))
  const multi = options.isMassive || targetRects.length > 1
  const capZoom = multi ? (options.isMobile ? 1.55 : 1.7) : (options.isMobile ? 1.85 : 2.1)
  const zoom = Number(clamp(fitZoom, 1.0, capZoom).toFixed(3))

  const halfZoomedH = (uH * zoom) / 2

  // Evaluate both ribbon slots inside the map container: pick whichever occludes less.
  const bottomBandTop = H - ribbonH - margin
  const bottomAimY = clamp((H - ribbonReserve) * 0.5, halfZoomedH + 12, Math.max(halfZoomedH + 12, bottomBandTop - halfZoomedH - 8))
  const bottomOverlap = Math.max(0, bottomAimY + halfZoomedH - bottomBandTop)

  const topBandBottom = margin + ribbonH
  const topAimY = clamp(ribbonReserve + (H - ribbonReserve) * 0.5, topBandBottom + halfZoomedH + 8, Math.max(topBandBottom + halfZoomedH + 8, H - halfZoomedH - 12))
  const topOverlap = Math.max(0, topBandBottom - (topAimY - halfZoomedH))

  let ribbonPlacement: RibbonPlacement
  if (Math.abs(topOverlap - bottomOverlap) > 1) {
    ribbonPlacement = topOverlap < bottomOverlap ? 'top' : 'bottom'
  } else {
    // Both clear the ribbon equally: keep the ribbon on the opposite half from where the
    // cards naturally sit so the camera travels less and never sweeps across the ribbon.
    ribbonPlacement = cy > H * 0.54 ? 'top' : 'bottom'
  }

  const aimX = W / 2
  const aimY = ribbonPlacement === 'top' ? topAimY : bottomAimY
  const tx = Number((aimX - cx * zoom).toFixed(2))
  const ty = Number((aimY - cy * zoom).toFixed(2))

  const spotRx = Math.round(Math.max(uW * zoom * 0.68 + 44, options.isMobile ? 96 : 124))
  const spotRy = Math.round(Math.max(uH * zoom * 0.68 + 44, options.isMobile ? 96 : 124))

  return {
    camera: {
      tx,
      ty,
      zoom,
      spotX: Math.round(aimX),
      spotY: Math.round(aimY),
      spotRx,
      spotRy,
      transitionMs: options.transitionMs ?? 380,
      zoomed: zoom > 1.01 || Math.hypot(tx, ty) > 2,
    },
    ribbonPlacement,
    lungeX: Number(lungeX.toFixed(3)),
    lungeY: Number(lungeY.toFixed(3)),
  }
}

/* Singleton reactive state shared between ActionAnnouncer (orchestrator), Scenario /
 * Scenario / AttackCutinRibbon (map camera, ink ribbon, the cards' lunge/recoil). */
const active = ref<AttackCutinState | null>(null)
const camera = ref<AttackCameraTransform | null>(null)

// The map container's lunge direction and tone, and the scroller's camera (Scenario.vue binds them).
const containerStyle = computed(() => {
  const cur = active.value
  if (!cur || cur.mode !== 'ed') return undefined
  return {
    '--attack-lx': String(cur.lungeX),
    '--attack-ly': String(cur.lungeY),
    // An investigator throws no light of their own: gold over the spotlight's only muddied it.
    '--attack-col': cur.direction === 'enemy' ? 'var(--threat)' : 'transparent',
  }
})
const cameraStyle = computed(() => {
  const cam = camera.value
  if (!cam) return undefined
  return {
    transformOrigin: '0 0',
    transform: `translate(${cam.tx}px, ${cam.ty}px) scale(${cam.zoom})`,
    transition: cam.transitionMs > 0 ? `transform ${cam.transitionMs}ms cubic-bezier(0.3, 0, 0.2, 1)` : 'none',
    willChange: 'transform',
  }
})

export function useAttackCutin() {
  function setActive(state: AttackCutinState | null) {
    active.value = state
  }

  function setPhase(phase: AttackCutinState['phase']) {
    if (active.value) active.value = { ...active.value, phase }
  }

  function setCamera(next: AttackCameraTransform | null) {
    camera.value = next
  }

  function clear() {
    active.value = null
    camera.value = null
  }

  return {
    active,
    camera,
    containerStyle,
    cameraStyle,
    setActive,
    setPhase,
    setCamera,
    clear,
  }
}
