import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const projectRoot = fileURLToPath(new URL('..', import.meta.url))

async function load(t) {
  const server = await createServer({
    root: projectRoot,
    appType: 'custom',
    logLevel: 'silent',
    server: { middlewareMode: true, hmr: false },
  })
  t.after(() => server.close())
  return server.ssrLoadModule('/src/arkham/composables/useAttackCutin.ts')
}

const rect = (left, top, width, height) => ({
  left,
  top,
  right: left + width,
  bottom: top + height,
  width,
  height,
})

// The ribbon stands right by the cards as the camera draws them, off them and inside the map.
function besideCards({ camera, ribbon }, container, cards, side) {
  const top = Math.min(...cards.map((c) => c.top)) * camera.zoom + camera.ty
  const bottom = Math.max(...cards.map((c) => c.bottom)) * camera.zoom + camera.ty
  const gap = side === 'under' ? ribbon.top - bottom : top - (ribbon.top + ribbon.height)
  assert.ok(gap > 0 && gap < 40, `ribbon ${side} the cards by ${gap}px`)
  assert.ok(top >= 0 && bottom <= container.height, `cards clipped: ${top}..${bottom}`)
  assert.ok(ribbon.top >= 0 && ribbon.top + ribbon.height <= container.height, `ribbon clipped: ${ribbon.top}`)
}

test('attack cut-in camera: PC 1v1 zooms up to ~2.1x, aims lunge vector, and keeps ribbon off the pair', async (t) => {
  const { computeAttackCamera } = await load(t)
  const container = { width: 1200, height: 700 }
  const roland = rect(340, 220, 90, 100)
  const ghoul = rect(460, 230, 80, 100)

  const res = computeAttackCamera(container, roland, [ghoul], {
    direction: 'investigator',
    isMobile: false,
    isMassive: false,
  })

  assert.ok(res.camera.zoom >= 1.8 && res.camera.zoom <= 2.1, `unexpected zoom ${res.camera.zoom}`)
  besideCards(res, container, [roland, ghoul], 'under')
  assert.ok(res.lungeX > 0.9, `expected rightward lunge, got ${res.lungeX}`)
  assert.equal(res.camera.zoomed, true)
})

test('attack cut-in camera: lower-half pair moves ribbon to top so cards are not covered', async (t) => {
  const { computeAttackCamera } = await load(t)
  const container = { width: 1000, height: 600 }
  const enemy = rect(460, 420, 80, 100)
  const inv = rect(340, 420, 90, 100)

  const res = computeAttackCamera(container, enemy, [inv], {
    direction: 'enemy',
    isMobile: false,
    isMassive: false,
  })

  besideCards(res, container, [enemy, inv], 'over')
  assert.ok(res.lungeX < -0.9, `expected leftward enemy lunge, got ${res.lungeX}`)
})

test('attack cut-in camera: mobile massive attack clamps zoom dynamically so wide targets never clip', async (t) => {
  const { computeAttackCamera } = await load(t)
  const container = { width: 375, height: 520 }
  const priest = rect(240, 160, 75, 95)
  const roland = rect(24, 310, 80, 90)
  const daisy = rect(260, 310, 80, 90)

  const res = computeAttackCamera(container, priest, [roland, daisy], {
    direction: 'enemy',
    isMobile: true,
    isMassive: true,
  })

  // Union spans 316px on a 375px phone: zoom must stay near 1.0x so Roland isn't clipped off the left.
  assert.ok(res.camera.zoom >= 1.0 && res.camera.zoom <= 1.15, `mobile massive zoom too high: ${res.camera.zoom}`)
  const zoomedLeft = res.camera.tx + 24 * res.camera.zoom
  const zoomedRight = res.camera.tx + 340 * res.camera.zoom
  assert.ok(zoomedLeft >= 0, `Roland clipped off left edge: ${zoomedLeft}`)
  assert.ok(zoomedRight <= container.width, `Daisy clipped off right edge: ${zoomedRight}`)
})

test('attack cut-in camera: a pair too far apart zooms out until both and the ribbon fit; reduced motion moves nothing', async (t) => {
  const { computeAttackCamera } = await load(t)
  const container = { width: 1000, height: 600 }
  const pair = [rect(100, 0, 80, 100), rect(700, 560, 90, 100)]
  const options = { direction: 'enemy', isMobile: false, isMassive: false }
  const res = computeAttackCamera(container, pair[0], [pair[1]], options)
  assert.ok(res.camera.zoom < 1, `zoom ${res.camera.zoom}`)
  besideCards(res, container, pair, 'under')

  // An enemy under its target pulls back down, toward the ribbon: still off it.
  const stacked = [rect(300, 160, 80, 100), rect(300, 40, 90, 100)]
  const back = computeAttackCamera(container, stacked[0], [stacked[1]], options)
  besideCards(back, container, [stacked[1], rect(300, 180, 80, 100)], 'under')

  const near = [rect(100, 100, 80, 100), rect(200, 100, 90, 100)]
  const still = computeAttackCamera(container, near[0], [near[1]], { ...options, still: true })
  assert.deepEqual([still.camera.zoom, still.camera.tx, still.camera.ty], [1, 0, 0])
  besideCards(still, container, near, 'under')
})

test('attack cut-in camera: untransformRect recovers exact container-local box during chained attacks', async (t) => {
  const { untransformRect } = await load(t)
  const containerRect = rect(100, 50, 1000, 600)
  const prevCam = { tx: -120, ty: -60, zoom: 2 }

  // Original local box (200, 150, 60x80) renders at viewport (100 + (-120 + 400), 50 + (-60 + 300)) = (380, 290), size 120x160
  const rendered = rect(380, 290, 120, 160)
  const recovered = untransformRect(rendered, containerRect, prevCam)

  assert.equal(recovered.left, 200)
  assert.equal(recovered.top, 150)
  assert.equal(recovered.width, 60)
  assert.equal(recovered.height, 80)
})

test('attack cut-in spotlight: close cards share one round pool, far ones keep their own, at any zoom', async (t) => {
  const { spotlightPools, POOL_CLEAR } = await load(t)
  const enemy = rect(0, 0, 80, 70)
  const near = rect(85, 10, 45, 70)
  const far = rect(600, 0, 45, 70)
  const at = (r, zoom) => rect(r.left * zoom, r.top * zoom, r.width * zoom, r.height * zoom)
  for (const zoom of [0.5, 1, 2.1]) {
    const pools = spotlightPools([enemy, near, far].map((r) => at(r, zoom)))
    assert.deepEqual(pools.map((p) => p.cards).sort(), [[0, 1], [2]])
    const shared = pools.find((p) => p.cards.length === 2)
    for (const c of [enemy, near].map((r) => at(r, zoom)))
      for (const [x, y] of [[c.left, c.top], [c.right, c.top], [c.left, c.bottom], [c.right, c.bottom]])
        assert.ok(Math.hypot(x - shared.x, y - shared.y) < shared.r * POOL_CLEAR, 'a card corner is in the clear')
  }
  assert.deepEqual(spotlightPools([]), [])
})
