// Three seats with a reaction to the same token: each has a Jim's Trumpet, and Roland's
// investigation reveals a skull. The engine asks all three at once.
import { id, surface, everyWindow, investigate, drawnOnce } from '../steps.mjs'

export const fixture = 'gathering-3p.json'
const SEATS = { c01001: id(63), c01002: id(64), c01005: id(65) }
export async function setup({ engine, debug }) {
  await engine.raw(debug.investigatorTokens('c01001', 'Horror', 2))
  for (const [inv, card] of Object.entries(SEATS)) {
    await engine.raw(debug.createCard(card, '02012'))
    await engine.raw(debug.placeCard(inv, card))
  }
  await engine.raw(debug.forceTokens(['Skull']))
}
const W = '.skill-test-focus-wrapper'
const view = (p) => p.evaluate((W) => {
  const t = (e) => e.textContent.replace(/\s+/g, ' ').trim()
  return {
    boxes: [...document.querySelectorAll(`${W} .st-waitbox, ${W} .st-reaction-box`)].map((e) => ({ mine: e.classList.contains('st-reaction-box'), top: Math.round(e.getBoundingClientRect().top), head: t(e.firstElementChild), rows: [...e.querySelectorAll('.wide-tile__title')].map(t) })),
    buttons: [...document.querySelectorAll(`${W} button`)].filter((e) => e.offsetParent).map(t).filter(Boolean),
  }
}, W)
export const steps = [
  {
    name: 'The skull asks all three → each seat reads its own trumpet first, whole on the screen, the two others under it in short',
    shot: 'two-seats',
    run: async (c) => {
      await investigate(c, 'roland')
      await everyWindow(c, 'the test', (s) => surface(s, 'skillTest'))
      await c.answer('roland', `${W} .st-primary-btn`)
      await c.until('three asked', async () => (await Promise.all(c.names.map((n) => view(c.page(n))))).every((v) => v.boxes.length === 3), 20000)
      await c.sleep(600)
      for (const n of c.names) {
        const v = await view(c.page(n))
        if (!v.boxes[0].mine) throw new Error(`${n}: another seat's comes first: ${JSON.stringify(v)}`)
        const reachable = await c.page(n).locator(`${W} .st-reaction-box .wide-tile`).evaluate((el) => {
          const r = el.getBoundingClientRect()
          return [r.top + 4, r.bottom - 4].every((y) => el.contains(document.elementFromPoint(r.left + r.width / 2, y)))
        })
        if (!reachable) throw new Error(`${n}: its own reaction is not whole on the screen`)
      }
      await drawnOnce(c)
      return JSON.stringify(await view(c.page('daisy')))
    },
  },
  {
    name: "Daisy skips hers → she reads the two left as they do, Roland still his own first",
    shot: 'daisy-done',
    run: async (c) => {
      await c.answer('daisy', (p) => p.locator(`${W} button`, { hasText: '격발 건너뛰기' }).first())
      await c.until('hers gone', async () => {
        const [d, r] = await Promise.all(['daisy', 'roland'].map((n) => view(c.page(n))))
        return (d.boxes.length === 2 && d.boxes.every((b) => !b.mine && b.rows.length === 1) && r.boxes[0]?.mine) || JSON.stringify({ d, r })
      }, 20000)
      return JSON.stringify(await view(c.page('daisy')))
    },
  },
]
