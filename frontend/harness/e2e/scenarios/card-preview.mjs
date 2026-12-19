// A card's hover preview (CardOverlay) with an enemy's keyword guide. The Man in the Pallid Mask
// (a translated image: the guide stands under the card, as wide as it) at Roland's location; an
// untranslated enemy (11747: the text panel beside the card, the guide at its end) engaged.
// - It is painted at one place: placed and kept on screen before the first frame, never moved after.
// - It is whole in the window, the guide too, at every preview size.
import { id, surface } from '../steps.mjs'

export const fixture = 'gathering-3p.json'
const MASK = id(93)
const ENGAGED = id(94)

export async function setup({ engine, debug }) {
  for (const m of [
    debug.createCard(MASK, '03059'), debug.placeCard('c01001', MASK),
    debug.createCard(ENGAGED, '11747'), debug.placeCard('c01001', ENGAGED),
  ]) await engine.raw(m)
}

// Where the preview was painted: a ResizeObserver runs after a frame's animation callbacks and
// before its paint, so a place corrected within the frame is not seen here, nor by the player.
const watch = () => {
  const seen = (window.__preview = [])
  const probe = document.createElement('div')
  probe.style.cssText = 'position:fixed;height:1px;visibility:hidden'
  document.body.append(probe)
  new ResizeObserver(() => {
    const r = document.querySelector('.card-overlay')?.getBoundingClientRect()
    const at = r?.width ? `${Math.round(r.x)},${Math.round(r.y)}` : null
    if (at && seen.at(-1) !== at) seen.push(at)
  }).observe(probe)
  let n = 0
  const tick = () => {
    probe.style.width = `${1 + (n++ % 2)}px`
    if (window.__preview === seen) requestAnimationFrame(tick)
    else probe.remove()
  }
  tick()
}

async function preview(c, target, along = 0.5) {
  const p = c.page('roland')
  await p.mouse.move(5, 5)
  await p.waitForSelector('.card-overlay', { state: 'hidden' })
  const b = await target.boundingBox()
  await p.evaluate(watch)
  await p.mouse.move(b.x + b.width * along, b.y + b.height / 2)
  await p.waitForSelector('.card-overlay .card-svg')
  await c.sleep(600) // any later move would show
  const r = await p.evaluate(() => {
    const at = window.__preview
    window.__preview = null
    const box = (s) => document.querySelector(s)?.getBoundingClientRect()
    const all = box('.card-overlay'), card = box('.card-overlay .card-svg'), guide = box('.card-overlay .card-data--under-card')
    return {
      at,
      card: Math.round(card.width),
      whole: all.left >= 0 && all.top >= 0 && all.right <= innerWidth && all.bottom <= innerHeight,
      panel: !!document.querySelector('.card-overlay .card-data-header'),
      under: guide ? { gap: Math.round(guide.top - card.bottom), width: Math.round(guide.width) } : null,
    }
  })
  if (r.at.length !== 1) throw new Error(`painted at ${JSON.stringify(r.at)}`)
  if (!r.whole) throw new Error(`not whole in the window: ${JSON.stringify(r)}`)
  return r
}

export const steps = [
  { name: "Roland's turn", run: (c) => c.decides('roland') },
  {
    name: 'A translated enemy: its keywords right under the card, as wide as it, at every size',
    run: async (c) => {
      if (c.touch) return 'skipped: a hover preview needs a mouse'
      const p = c.page('roland')
      const out = []
      for (const size of ['huge', 'large', 'normal']) {
        await p.evaluate((v) => localStorage.setItem('arkhamCardOverlaySize', v), size)
        await p.reload()
        const enemy = p.locator('.location-cards-container [data-enemy-id] .card-wrapper').first()
        await enemy.waitFor({ timeout: 30000 })
        await c.sleep(1000)
        const r = await preview(c, enemy)
        if (r.under?.gap !== 4 || r.under.width !== r.card) throw new Error(`${size}: ${JSON.stringify(r)}`)
        out.push(`${size} ${r.card}px`)
      }
      return out.join(', ')
    },
  },
  {
    name: 'An untranslated enemy, from the far end of its choice row: card and text panel placed once',
    run: async (c) => {
      if (c.touch) return 'skipped: a hover preview needs a mouse'
      const p = c.page('roland')
      await c.answer('roland', '[data-dock-category="resource"]')
      await c.until('the attack-order prompt', async () => !!surface(await c.read('roland'), 'targetPrompt'), 20000)
      await c.sleep(600)
      const r = await preview(c, p.locator('.target-prompt-bar .wide-tile, .target-prompt-stage .wide-tile').first(), 0.9)
      if (!r.panel || r.under) throw new Error(JSON.stringify(r))
      await c.shot('row', ['roland'])
      return r.at[0]
    },
  },
]
