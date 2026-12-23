// A phone's reaction dock spans the screen above the investigator row. It must not take the
// row's presses: the portrait's sheet opens over it, the other seats' tabs and the dock's own
// row stay pressable, and the sheet closed gives the dock back.
import { id } from '../steps.mjs'

export const fixture = 'gathering-3p.json'
const KNOWLEDGE = id(66)
export async function setup({ engine, debug }) {
  for (const m of [debug.createCard(KNOWLEDGE, '01058'), debug.placeCard('c01001', KNOWLEDGE)]) await engine.raw(m)
}
// What a finger would hit at the middle of each is the thing itself.
const hits = (p, sel) =>
  p.locator(sel).evaluateAll((els) => els.map((el) => {
    const r = el.getBoundingClientRect()
    if (!r.width) return null
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
    return hit && (el.contains(hit) || hit.contains(el)) ? 'ok' : `under ${hit?.className}`
  }).filter(Boolean)) // null: not drawn (the seat being shown has no tab of its own)
const DOCK = '.reaction-stack-panel'
export const steps = [
  {
    name: 'the dock spans the width, clear of the investigator row; its trigger, the portrait and the seats can all be pressed',
    shot: 'dock',
    run: async (c) => {
      const p = c.page('roland')
      await p.locator(`${DOCK} .wide-tile`).first().waitFor({ timeout: 20000 })
      const box = await p.locator(DOCK).boundingBox()
      const row = await p.locator('.hud-phone-toggle').boundingBox()
      const w = p.viewportSize().width
      if (!c.phone) return 'a desktop: the dock stands beside the phase column'
      if (box.width < Math.min(w - 16, 455)) throw new Error(`the dock is ${box.width}px of ${w}`)
      if (box.y + box.height > row.y) throw new Error('the dock lies over the investigator row')
      const seen = { trigger: await hits(p, `${DOCK} .wide-tile`), mute: await hits(p, `${DOCK} .mute-skip-btn`), portrait: await hits(p, '.hud-phone-toggle'), seats: await hits(p, '#hud-row-seats button, #hud-row-seats [role=tab], #hud-row-seats li') }
      if (Object.values(seen).flat().some((x) => x !== 'ok')) throw new Error(JSON.stringify(seen))
      return JSON.stringify(seen)
    },
  },
  {
    name: "the portrait's sheet opens over the dock and closes back to it",
    shot: 'sheet',
    run: async (c) => {
      if (!c.phone) return 'phone only'
      const p = c.page('roland')
      await c.press(p.locator('.hud-phone-toggle').first())
      await p.locator('.hud--phone-open .hud-sheet').waitFor()
      await c.sleep(400)
      const seen = { card: await hits(p, '.hud-sheet-card__art'), tiles: await hits(p, '.hud-sheet .hud-tile') }
      if (Object.values(seen).flat().some((x) => x !== 'ok')) throw new Error(JSON.stringify(seen))
      await p.screenshot({ path: `${c.outDir}/sheet-open.png` })
      await c.press(p.locator('.hud-phone-toggle').first())
      await c.until('the dock again', async () => (await hits(p, `${DOCK} .wide-tile`)).every((x) => x === 'ok'))
      return JSON.stringify(seen)
    },
  },
  {
    name: "another seat's portrait shows its row with the dock still there; back to one's own; the trigger is used",
    run: async (c) => {
      const p = c.page('roland')
      if (c.phone) {
        const seats = p.locator('#hud-row-seats button, #hud-row-seats [role=tab], #hud-row-seats li')
        await c.press(seats.filter({ visible: true }).first())
        await c.sleep(500)
        await p.screenshot({ path: `${c.outDir}/other-seat.png` })
        const now = { trigger: await hits(p, `${DOCK} .wide-tile`), portrait: await hits(p, '.hud-phone-toggle') }
        if (Object.values(now).flat().some((x) => x !== 'ok')) throw new Error(JSON.stringify(now))
        await c.press(seats.filter({ visible: true }).first())
      }
      await c.answer('roland', `${DOCK} .wide-tile`)
      await c.until('used', async () => (await c.engine.get()).investigators.c01001.assignedSanityDamage > 0 || (await p.locator('.damage-soak-backdrop').count()) > 0 || (await p.locator(`${DOCK} .wide-tile`).count()) === 0)
    },
  },
]
