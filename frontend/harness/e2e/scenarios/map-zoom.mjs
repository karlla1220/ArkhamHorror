// The map's zoom is written onto the grid (Scenario.vue), so changing it -- slider, buttons, a
// double tap -- scales the cards where they stand: no card glides into place (map-move) and
// nothing is cloned into the map. A reload and an undo keep the zoom on the grid.
import * as pb from './playback.mjs'
export const fixture = pb.fixture
export const setup = pb.setup

// Records every class or style change on a map card, and every card added or removed.
const watchMap = (p) => p.evaluate(() => {
  window.__mapChanges = []
  const grid = document.querySelector('.location-cards')
  new MutationObserver((ms) => { for (const m of ms) {
    if (m.type === 'childList' && m.target === grid) window.__mapChanges.push('child')
    if (m.type === 'attributes' && m.target.parentElement === grid) window.__mapChanges.push(`${m.attributeName}: ${m.target.getAttribute(m.attributeName)}`)
  } }).observe(grid, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] })
})
const grid = (p) => p.evaluate(() => {
  const g = document.querySelector('.location-cards')
  return {
    transform: g.style.transform,
    counter: g.style.getPropertyValue('--counter-zoom'),
    stage: getComputedStyle(document.querySelector('.location-cards-stage')).getPropertyValue('--map-zoom').trim(),
    cells: g.querySelectorAll(':scope > .location-cell').length,
    moving: g.querySelectorAll(':scope > .map-move').length,
  }
})
// The slider where the map shows one; a phone has none, and a double tap zooms to 3 there.
async function zoomTo(p, value) {
  const slider = p.locator('.zoom-slider')
  if (await slider.isVisible()) return slider.fill(String(value)), value
  const box = await p.locator('.location-cards-scroller').boundingBox()
  await p.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2)
  return 3
}
const onGrid = (g, z) => g.transform === `scale(${z})` && Math.abs(parseFloat(g.counter) - 1 / z) < 1e-6 && parseFloat(g.stage) === z

// Every grid scale shown over the next 40 frames, in order, repeats folded.
const recordScales = (p) => p.evaluate(() => {
  window.__scales = []
  const g = document.querySelector('.location-cards')
  const tick = () => { if (window.__scales.at(-1) !== g.style.transform) window.__scales.push(g.style.transform); if (window.__scales.length < 40) requestAnimationFrame(tick) }
  requestAnimationFrame(tick)
})
const scroll = (p) => p.evaluate(() => { const s = document.querySelector('.location-cards-scroller'); return [Math.round(s.scrollLeft), Math.round(s.scrollTop)] })

export const steps = [
  {
    name: 'a double tap and the + button ease the zoom over several frames; a second double tap goes back to the same zoom and place',
    run: async (c) => {
      const p = c.page('roland')
      await c.sleep(1500)
      const out = []
      const box = await p.locator('.location-cards-scroller').boundingBox()
      const before = { scale: (await grid(p)).transform, scroll: await scroll(p) }
      await recordScales(p)
      await p.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2)
      await c.sleep(700)
      const zoomIn = await p.evaluate(() => window.__scales)
      if (zoomIn.length < 4 || zoomIn.at(-1) !== 'scale(3)') throw new Error(`a double tap did not ease to 3: ${zoomIn.join(' ')}`)
      out.push(`double tap: ${zoomIn.join(' ')}`)
      await recordScales(p)
      await p.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2)
      await c.sleep(700)
      const back = { scale: (await grid(p)).transform, scroll: await scroll(p) }
      const zoomOut = await p.evaluate(() => window.__scales)
      if (zoomOut.length < 4) throw new Error(`the second double tap did not ease: ${zoomOut.join(' ')}`)
      if (back.scale !== before.scale || back.scroll.some((v, i) => Math.abs(v - before.scroll[i]) > 2)) throw new Error(`the second double tap did not go back: ${JSON.stringify({ before, back })}`)
      out.push(`back: ${zoomOut.join(' ')}`)
      const plus = p.locator('.zoom-btn:visible', { hasText: '+' }).first()
      if (await plus.count()) {
        await recordScales(p)
        await plus.click()
        await c.sleep(700)
        const step = await p.evaluate(() => window.__scales)
        if (step.length < 4) throw new Error(`the + button did not ease: ${step.join(' ')}`)
        out.push(`+: ${step.join(' ')}`)
      }
      return out
    },
  },
  {
    name: 'zooming scales the cards where they stand: no glide, no card cloned into the map',
    run: async (c) => {
      const p = c.page('roland')
      await c.sleep(1500)
      await watchMap(p)
      const z = await zoomTo(p, 2.5)
      await c.sleep(900) // longer than map-move's 0.6s
      const g = await grid(p)
      const changes = await p.evaluate(() => window.__mapChanges)
      await p.screenshot({ path: `${c.outDir}/zoomed.png` })
      if (!onGrid(g, z)) throw new Error(`the zoom is not on the grid: ${JSON.stringify(g)}`)
      if (changes.length) throw new Error(`the map's cards changed while zooming: ${JSON.stringify(changes.slice(0, 6))}`)
      return [`${g.cells} cards`, JSON.stringify(g)]
    },
  },
  {
    name: 'a reload keeps the zoom on the grid',
    run: async (c) => {
      const p = c.page('roland')
      const z = parseFloat((await grid(p)).stage)
      await p.reload()
      await p.waitForSelector('.location-cards .location-cell')
      await c.sleep(1500)
      const g = await grid(p)
      await p.screenshot({ path: `${c.outDir}/reloaded.png` })
      if (!onGrid(g, z)) throw new Error(`after a reload: ${JSON.stringify({ z, g })}`)
      if (g.moving) throw new Error(`cards still gliding after a reload: ${g.moving}`)
      return JSON.stringify(g)
    },
  },
  {
    name: 'an undo keeps the zoom on the grid',
    run: async (c) => {
      const p = c.page('roland')
      const z = parseFloat((await grid(p)).stage)
      await c.decides('roland')
      await c.answer('roland', '[data-dock-category="resource"]')
      await c.sleep(2500)
      const before = (await c.engine.get()).scenarioSteps
      const box = await p.getByRole('button', { name: '되돌리기' }).first().boundingBox()
      await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
      await p.locator('.menu-items button', { hasText: '되돌리기' }).first().click()
      await c.until('the undo to reach the engine', async () => (await c.engine.get()).scenarioSteps < before || 'not yet')
      await c.sleep(1500)
      const g = await grid(p)
      await p.screenshot({ path: `${c.outDir}/undone.png` })
      if (!onGrid(g, z)) throw new Error(`after an undo: ${JSON.stringify({ z, g })}`)
      if (g.moving) throw new Error(`cards still gliding after an undo: ${g.moving}`)
      return JSON.stringify(g)
    },
  },
]
