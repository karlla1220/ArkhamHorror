// Two fingers on the map zoom it about their midpoint (onStageTouchStart): spread, the map
// grows and the map point under the midpoint stays under it; pinched, it shrinks. The page
// itself never zooms. Touch devices only (--device phone); desktop skips.
import * as pb from './playback.mjs'
export const fixture = pb.fixture
export const setup = pb.setup

const read = (p, x, y) => p.evaluate(([x, y]) => {
  const s = document.querySelector('.location-cards-scroller')
  const g = document.querySelector('.location-cards')
  const z = parseFloat(getComputedStyle(s.querySelector('.location-cards-stage')).getPropertyValue('--map-room-zoom'))
  const r = g.getBoundingClientRect()
  return { zoom: z, nat: [(x - r.left) / z, (y - r.top) / z], pageScale: visualViewport.scale, panning: s.dataset.panning !== undefined }
}, [x, y])

// Two touches from `from` px apart to `to` px apart, centred on (x, y), in steps.
async function pinch(p, x, y, from, to) {
  const cdp = await p.context().newCDPSession(p)
  const pts = (d) => [{ x: x - d / 2, y, id: 0 }, { x: x + d / 2, y, id: 1 }]
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts(from) })
  for (let i = 1; i <= 10; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts(from + ((to - from) * i) / 10) })
    await new Promise((r) => setTimeout(r, 30))
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await cdp.detach()
}

export const steps = [
  {
    name: 'spreading two fingers zooms the map in about them; pinching zooms it out',
    run: async (c) => {
      if (!c.touch) return ['desktop: no fingers, skipped']
      const p = c.page('daisy')
      // Counts component updates (a stand-in for Vue's devtools hook, which dev builds call): a zoom
      // re-renders only what reads it (ZoomSlider, Scenario.vue's zoomModel), not the board or the hand.
      await p.addInitScript(() => {
        window.__updates = {}
        window.__VUE_DEVTOOLS_GLOBAL_HOOK__ = { enabled: true, on() {}, once() {}, off() {}, emit(ev, _app, _uid, _parent, comp) {
          if (ev !== 'component:updated' || !window.__countUpdates) return
          const n = comp?.type?.__name ?? comp?.type?.name ?? '?'
          window.__updates[n] = (window.__updates[n] ?? 0) + 1
        } }
      })
      await p.reload()
      await p.waitForSelector('.location-cards .location-cell')
      await c.sleep(1500)
      // Centred on a location, so the shot shows what it zoomed into.
      const box = await p.locator('.location-cards .location-cell').first().boundingBox()
      const x = Math.round(box.x + box.width / 2), y = Math.round(box.y + box.height / 2)
      await p.screenshot({ path: `${c.outDir}/before.png` })
      const before = await read(p, x, y)
      // A held pinch leaves the map's transition-group alone (Scenario.vue, pinchStyleZoom): its move
      // check would clone a card into the map on every step. Only the release may run it, once.
      await p.evaluate(() => {
        window.__mapMutations = 0
        new MutationObserver((ms) => { window.__mapMutations += ms.length })
          .observe(document.querySelector('.location-cards'), { childList: true })
      })
      await p.evaluate(() => { window.__updates = {}; window.__countUpdates = true })
      await pinch(p, x, y, 80, 200)
      const updates = await p.evaluate(() => { window.__countUpdates = false; return window.__updates })
      // The release redraws each location once (its padding and the lines settle); the moves, nothing.
      const cells = await p.locator('.location-cards .location-cell').count()
      const rerendered = ['PlayerTabs', 'Player', 'Tab'].filter((n) => updates[n])
      if (rerendered.length || (updates.LocationCell ?? 0) > cells || (updates.Scenario ?? 0) > 3) throw new Error(`a pinch re-rendered the board: ${JSON.stringify(updates)}`)
      const mapMutations = await p.evaluate(() => window.__mapMutations)
      if (mapMutations > 2) throw new Error(`the map's transition-group ran on every pinch step: ${mapMutations} child mutations`)
      await c.sleep(300)
      const grown = await read(p, x, y)
      await p.screenshot({ path: `${c.outDir}/spread.png` })
      if (!(grown.zoom > before.zoom * 2)) throw new Error(`not zoomed in: ${JSON.stringify({ before, grown })}`)
      if (grown.nat.some((v, i) => Math.abs(v - before.nat[i]) > 8)) throw new Error(`the point under the fingers moved: ${JSON.stringify({ before, grown })}`)
      if (grown.pageScale !== 1) throw new Error(`the page zoomed: ${grown.pageScale}`)
      if (grown.panning) throw new Error('the map still reads as held after the fingers left')
      await pinch(p, x, y, 200, 80)
      await c.sleep(300)
      const shrunk = await read(p, x, y)
      if (!(shrunk.zoom < grown.zoom / 2)) throw new Error(`not zoomed out: ${JSON.stringify({ grown, shrunk })}`)
      return [JSON.stringify({ before, grown, shrunk }), `updates during the spread: ${JSON.stringify(updates)}`]
    },
  },
]
