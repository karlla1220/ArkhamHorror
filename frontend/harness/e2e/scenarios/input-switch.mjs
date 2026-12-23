// A device with a finger and a mouse (a touch laptop, an iPad with a trackpad): each press is answered
// as what made it, whatever the device says it has. A finger's tap on a hand card opens its card view
// and leaves no card standing up; a mouse then hovers and plays it at once; a finger after it, the view
// again. The PC layout with touch only (--device tablet); the others skip.

export const fixture = 'gathering-3p.json'
export async function setup() {}

const FAN = '.hand-fan > .card-container'
const read = (p) =>
  p.evaluate((FAN) => ({
    view: !!document.querySelector('[data-card-sheet]'),
    // Turned level and larger: a card the hover stands up (the fan leans the rest).
    raised: [...document.querySelectorAll(FAN)].filter((e) => new DOMMatrix(getComputedStyle(e).transform).a > 1.04).length,
    hand: document.querySelectorAll(`${FAN} .card.in-hand`).length,
  }), FAN)

export const steps = [
  {
    name: 'a tap opens the card view and leaves no card raised; the mouse raises and plays; a tap opens the view again',
    run: async (c) => {
      if (!c.touch || c.phone) return 'the PC layout under a finger only: skipped'
      const p = c.page('roland')
      const card = p.locator(`${FAN} .card.in-hand.card--can-interact:visible`).first()
      await card.waitFor({ timeout: 20000 })
      const tapped = async (what) => {
        await card.tap()
        await c.sleep(300) // the fan at rest
        await c.until(`${what}: the card view, no card raised behind it`, async () => {
          const r = await read(p)
          return (r.view && r.raised === 0) || JSON.stringify(r)
        }, 5000)
        await p.locator('.card-sheet__close').last().tap()
        await c.until(`${what}: closed`, async () => !(await read(p)).view || 'still open', 5000)
      }
      await tapped('a finger first')
      const before = await read(p)

      const b = await card.boundingBox()
      await p.mouse.move(b.x + b.width / 2 - 30, b.y - 60)
      await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 4 })
      await c.until('the mouse raises it', async () => {
        const r = await read(p)
        return r.raised === 1 || JSON.stringify(r)
      }, 5000)
      await p.mouse.move(b.x + b.width / 2, 300, { steps: 4 })

      await tapped('a finger after the mouse')

      await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 4 })
      await p.mouse.down()
      await p.mouse.up()
      await c.until('the mouse plays it, no card view', async () => {
        const r = await read(p)
        return (!r.view && r.hand < before.hand) || (await c.read('roland')).surfaces.length > 0 || JSON.stringify(r)
      }, 15000)
      return JSON.stringify({ before, after: await read(p) })
    },
  },
]
