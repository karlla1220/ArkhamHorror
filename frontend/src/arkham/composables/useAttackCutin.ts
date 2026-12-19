import { computed, ref } from 'vue'
import type { AttackFx } from '@/arkham/interpreter/logPlayback'
import type { GunShot } from '@/arkham/ux/components/fx/gunShots'

export type AttackCutinDirection = 'enemy' | 'investigator'
export type AttackCutinMode = 'ed' | 'faceoff'
/** The ink ribbon's box in px of the map container: beside the pair it names, everything in it
 * sized from its height. */
export interface RibbonBox {
  top: number
  height: number
}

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
  /** A card's picture is cut to its art (artCrop); a portrait's is whole. */
  crop?: string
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
  /** Measured as the cut-in begins (computeAttackCamera). */
  ribbon?: RibbonBox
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
  transitionMs: number
  zoomed: boolean
}

export interface ComputeAttackCameraOptions {
  direction: AttackCutinDirection
  isMobile: boolean
  isMassive: boolean
  /** No camera move (reduced motion): the ribbon goes beside the cards where they are. */
  still?: boolean
  transitionMs?: number
}

export interface ComputedAttackCamera {
  camera: AttackCameraTransform
  ribbon: RibbonBox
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

/** Pure geometry solver for the E + D-1 board camera zoom and the ink ribbon beside the pair.
 * All input rects are in container-local coordinates (0..container.width, 0..container.height).
 * - The attacker, every target and the ribbon are framed as one group in the middle of the map:
 *   the zoom comes from what is left beside the ribbon, under 1 when the cards would not fit.
 * - The ribbon goes right under the cards, or right over them when they stand in the lower half
 *   (the camera travels less). */
export function computeAttackCamera(
  container: { width: number; height: number },
  attackerRect: RectLike | null,
  targetRects: readonly RectLike[],
  options: ComputeAttackCameraOptions,
): ComputedAttackCamera {
  const W = Math.max(container.width, 1)
  const H = Math.max(container.height, 1)
  // One size rule for a phone and a PC: a fifth of the map's height, as far as its width carries it.
  const ribbonH = Math.round(clamp(Math.min(H * 0.2, W * 0.17), 60, 128))
  // Clear of the tokens on the cards' edges.
  const gap = ribbonH * 0.3
  const margin = options.isMobile ? 10 : 14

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
        transitionMs: options.transitionMs ?? 340,
        zoomed: false,
      },
      ribbon: { top: (H - ribbonH) / 2, height: ribbonH },
      lungeX: options.direction === 'investigator' ? 1 : -1,
      lungeY: 0,
    }
  }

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

  // The attacker's wind-up pulls it back (AttackCutinRibbon's attack-cutin-ready, 20%): in view and
  // off the ribbon there too.
  if (attackerRect) {
    const back = { x: -lungeX * attackerRect.width * 0.2, y: -lungeY * attackerRect.height * 0.2 }
    allRects.push({
      ...attackerRect,
      left: attackerRect.left + back.x,
      right: attackerRect.right + back.x,
      top: attackerRect.top + back.y,
      bottom: attackerRect.bottom + back.y,
    })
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

  // Fit the whole attacker + target union beside the ribbon, with room for the lunge.
  const roomH = H - ribbonH - gap - margin * 2
  const safeW = W * (options.isMobile ? 0.84 : 0.76)
  const safeH = Math.max(96, roomH - H * 0.1)
  const fitZoom = Math.min(safeW / Math.max(uW, 48), safeH / Math.max(uH, 48))
  const multi = options.isMassive || targetRects.length > 1
  const capZoom = multi ? (options.isMobile ? 1.55 : 1.7) : (options.isMobile ? 1.85 : 2.1)
  // Never smaller than the board is, unless a card would be out of view.
  const minZoom = Math.min(1, (W - margin * 2) / uW, Math.max(96, roomH) / uH)
  const zoom = options.still ? 1 : Number(clamp(fitZoom, minZoom, capZoom).toFixed(3))

  const cardsH = uH * zoom
  const above = cy > H * 0.54
  const groupTop = Math.max(margin, (H - cardsH - gap - ribbonH) / 2)
  const cardsTop = above ? groupTop + ribbonH + gap : groupTop
  const tx = options.still ? 0 : Number((W / 2 - cx * zoom).toFixed(2))
  const ty = options.still ? 0 : Number((cardsTop - uTop * zoom).toFixed(2))
  const drawnTop = uTop * zoom + ty
  const ribbonTop = above ? drawnTop - gap - ribbonH : drawnTop + cardsH + gap

  return {
    camera: {
      tx,
      ty,
      zoom,
      transitionMs: options.transitionMs ?? 380,
      zoomed: Math.abs(zoom - 1) > 0.01 || Math.hypot(tx, ty) > 2,
    },
    ribbon: { top: Math.round(clamp(ribbonTop, margin, H - ribbonH - margin)), height: ribbonH },
    lungeX: Number(lungeX.toFixed(3)),
    lungeY: Number(lungeY.toFixed(3)),
  }
}

/* Singleton reactive state shared between ActionAnnouncer (orchestrator), Scenario /
 * Scenario / AttackCutinRibbon (map camera, ink ribbon, the cards' lunge/recoil). */
const active = ref<AttackCutinState | null>(null)
const camera = ref<AttackCameraTransform | null>(null)

// The map container's lunge direction and tone, and the camera: the scroller's
// (Scenario.vue binds both) and the spotlight's (AttackCutinRibbon), which is a thing on the map.
const containerStyle = computed(() => {
  const cur = active.value
  if (!cur || cur.mode !== 'ed') return undefined
  return {
    '--attack-lx': String(cur.lungeX),
    '--attack-ly': String(cur.lungeY),
    '--attack-col': cur.direction === 'enemy' ? 'var(--threat)' : 'var(--usable)',
  }
})
const cameraStyle = computed(() => {
  const cam = camera.value
  // Not undefined: Vue then takes the whole style attribute off, and the scroller's own drag margins
  // (Scenario.vue's keepMapPlace) with it, and the map jumps as the cut-in ends.
  if (!cam) return {}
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
