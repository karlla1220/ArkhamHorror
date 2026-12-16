// The connection lines stay on their cards through a zoom. While a pinch or the buttons' ease runs
// the lines are not redrawn: their layers scale with the cards (Connections.vue, holdZoom /
// followZoom), and the end redraws them once. Sampled after each paint, where a line starts on its
// card does not move, held or redrawn. And the held map is not redrawn: mid-pinch it shows its old
// pixels enlarged (holdRaster), soft, until the release redraws it sharp. Needs lines, so the house
// is opened first (act-advance).
import * as aa from './act-advance.mjs'
import sharp from 'sharp'
export const fixture = aa.fixture
export const setup = aa.setup
const watchLine = (p) => p.evaluate(() => {
  window.__a = []
  const tick = () => setTimeout(() => {
    const core = document.querySelector('.connections-svg .strand-core')
    const cells = [...document.querySelectorAll('.location-cards > .location-cell')].map((c) => c.getBoundingClientRect())
    if (core && cells.length) {
      const pt = core.getPointAtLength(0).matrixTransform(core.getScreenCTM())
      // Nearest card to the line's start, and where on that card the start sits (in card widths).
      const near = cells.map((r) => ({ r, d: Math.hypot(pt.x - (r.left + r.width / 2), pt.y - (r.top + r.height / 2)) })).sort((a, b) => a.d - b.d)[0].r
      window.__a.push([document.querySelector('.location-cards').style.transform, ((pt.x - near.left) / near.width).toFixed(3), ((pt.y - near.top) / near.width).toFixed(3), document.querySelector('.connections-svg-hold').style.transform ? 'held' : '-'])
    }
    if (window.__a.length < 90) requestAnimationFrame(tick)
  })
  requestAnimationFrame(tick)
})
// Throws when the line's start moved on its card by more than 1% of a card's width.
const summary = (label, a) => {
  const xs = a.map((r) => +r[1]), ys = a.map((r) => +r[2])
  const held = a.filter((r) => r[3] === 'held').length
  const scales = new Set(a.map((r) => r[0])).size
  const line = `${label}: frames ${a.length} held ${held} scales ${scales} | x ${Math.min(...xs)}..${Math.max(...xs)} y ${Math.min(...ys)}..${Math.max(...ys)}`
  if (!held || scales < 4) throw new Error(`no held zoom to check: ${line}`)
  if (Math.max(...xs) - Math.min(...xs) > 0.01 || Math.max(...ys) - Math.min(...ys) > 0.01) throw new Error(`the line left its card: ${line}`)
  return line
}
// Mean squared Laplacian of a screenshot: how much fine detail it has.
async function sharpness(png) {
  const { data, info } = await sharp(png).greyscale().raw().toBuffer({ resolveWithObject: true })
  let sum = 0, n = 0
  for (let y = 1; y < info.height - 1; y++) for (let x = 1; x < info.width - 1; x++) {
    const i = y * info.width + x
    const l = 4 * data[i] - data[i - 1] - data[i + 1] - data[i - info.width] - data[i + info.width]
    sum += l * l; n++
  }
  return Math.round(sum / n)
}

export const steps = [...aa.steps.slice(0, 3), {
  name: 'a pinch and a double tap: the line stays where it leaves its card, held and redrawn',
  run: async (c) => {
    const p = c.page('roland')
    await c.sleep(2500)
    const box = await p.locator('.location-cards-scroller').boundingBox()
    const x = Math.round(box.x + box.width / 2), y = Math.round(box.y + box.height / 2)
    const out = []
    await watchLine(p)
    const cdp = await p.context().newCDPSession(p)
    const pts = (d) => [{ x: x - d / 2, y, id: 0 }, { x: x + d / 2, y, id: 1 }]
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts(80) })
    for (let i = 1; i <= 20; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts(80 + 6 * i) })
      await new Promise((r) => setTimeout(r, 16))
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await c.sleep(1200)
    out.push(summary('pinch', await p.evaluate(() => window.__a)))
    await watchLine(p)
    await p.mouse.dblclick(x, y)
    await c.sleep(1200)
    out.push(summary('double tap', await p.evaluate(() => window.__a)))
    return out
  },
}, {
  name: 'mid-pinch the map shows its old pixels enlarged (soft); the release redraws it sharp',
  run: async (c) => {
    const p = c.page('roland')
    await c.sleep(1500)
    const box = await p.locator('.location-cards-scroller').boundingBox()
    const x = Math.round(box.x + box.width / 2), y = Math.round(box.y + box.height / 2)
    const cdp = await p.context().newCDPSession(p)
    const pts = (d) => [{ x: x - d / 2, y, id: 0 }, { x: x + d / 2, y, id: 1 }]
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts(60) })
    for (let i = 1; i <= 12; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts(60 + 15 * i) })
      await new Promise((r) => setTimeout(r, 30))
    }
    await c.sleep(600)
    const clip = { x: x - 120, y: y - 80, width: 240, height: 160 }
    const held = await sharpness(await p.screenshot({ clip, path: `${c.outDir}/held.png` }))
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await c.sleep(800)
    const after = await sharpness(await p.screenshot({ clip, path: `${c.outDir}/released.png` }))
    if (!(held < after / 2)) throw new Error(`the held map was redrawn at its new scale: sharpness held ${held}, released ${after}`)
    return `sharpness held ${held}, released ${after}`
  },
}]
