// A target prompt picked on the map (targetsOnMap): after the act opens the house,
// Roland draws an Acolyte (Spawn – Empty location). Its spawn question offers only
// locations, so Roland's window dims the map's other cards, lights the three empty
// places, and puts the list in the board's top-right stack. Hovering a row lights its
// place; the list minimises to a pill and opens again; the pick is made on the map.
import { surface } from '../steps.mjs'
import { steps as actAdvance } from './act-advance.mjs'

export const fixture = 'gathering-3p.json'
export { setup } from './act-advance.mjs'

const ACOLYTE = '00000000-0000-4000-8000-000000000971'
const PARLOR = '01115'

const stacked = '#focus-pill-stack .target-prompt-bar--stacked'
const lit = '.location-cards .card-frame-inner.focus-target'

/* A place the open list covers is dragged out from under it first, as a player would: the map
 * can always be dragged past its edges. Drags from an empty spot of the board. */
async function uncover(page, selector) {
  const plan = await page.evaluate((selector) => {
    const el = document.querySelector(selector)
    const list = document.querySelector('#focus-pill-stack')
    const board = document.querySelector('.location-cards-scroller')
    if (!el || !list || !board) return null
    const r = el.getBoundingClientRect()
    const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
    if (el.contains(hit)) return null
    const b = board.getBoundingClientRect()
    const empty = (x, y) => {
      const at = document.elementFromPoint(x, y)
      return at === board || at?.classList.contains('location-cards-stage') || at?.classList.contains('location-cards')
    }
    for (let y = b.top + 40; y < b.bottom - 40; y += 30) {
      for (let x = b.left + 40; x < b.right - 40; x += 30) {
        if (empty(x, y)) return { x, y, dx: list.getBoundingClientRect().left - r.right - 30 }
      }
    }
    return null
  }, selector)
  if (!plan) return
  await page.mouse.move(plan.x, plan.y)
  await page.mouse.down()
  await page.mouse.move(plan.x + plan.dx, plan.y, { steps: 10 })
  await page.mouse.up()
}

const view = (c, seat) =>
  c.page(seat).evaluate(([stacked, lit]) => ({
    stacked: !!document.querySelector(stacked),
    front: !!document.querySelector('.target-prompt-bar:not(.target-prompt-bar--stacked)'),
    dim: document.querySelector('#scenario')?.classList.contains('scenario--focus') ?? false,
    lit: document.querySelectorAll(lit).length,
    rows: [...document.querySelectorAll(`${stacked} .wide-tile__title`)].map((e) => e.textContent.trim()),
    pill: [...document.querySelectorAll('#focus-pill-stack .minimized-pill__title')].map((e) => e.textContent.trim()),
    hovered: document.querySelectorAll('.location-cards .card-frame-inner.highlighted').length,
  }), [stacked, lit])

export const steps = [
  ...actAdvance,
  {
    name: 'Roland draws an Acolyte, every seat closes its reveal → its spawn question is picked on the map: list in the top-right stack, the map dims, the 3 empty places lit; reload keeps it',
    shot: 'spawn',
    run: async (c) => {
      await c.engine.raw({ tag: 'CreateCard', contents: [ACOLYTE, '01169'] })
      await c.engine.raw({ tag: 'DebugPlaceCard', contents: ['c01001', ACOLYTE] })
      await c.decides('roland', 30000)
      // Every seat sees the reveal first and closes its own (계속).
      for (const n of c.names) {
        const btn = c.page(n).locator('.crf-backdrop .crf-continue-btn')
        await btn.waitFor({ timeout: 15000 })
        await btn.click()
      }
      const v = await c.until("Roland's spawn list in the stack", async () => {
        const v = await view(c, 'roland')
        return (v.stacked && !v.front && v.dim && v.lit === 3 && v.rows.length === 3) || JSON.stringify(v)
      })
      for (const n of ['daisy', 'wendy']) {
        const o = await view(c, n)
        if (o.stacked || o.dim) throw new Error(`${n} is not asked, yet shows ${JSON.stringify(o)}`)
      }
      await c.reloadSame('roland')
      if (!surface(await c.read('roland'), 'targetPrompt') && !(await view(c, 'roland')).stacked) throw new Error('after the reload the list is gone')
      return `rows ${(await view(c, 'roland')).rows.join(', ')}`
    },
  },
  {
    name: 'Hovering a row lights its place on the map; the list minimises to a pill and opens again',
    shot: 'hover',
    run: async (c) => {
      const p = c.page('roland')
      await p.locator(`${stacked} .wide-tile`).nth(1).hover()
      await c.until('one place lit by the hover', async () => (await view(c, 'roland')).hovered === 1 || JSON.stringify(await view(c, 'roland')))
      await p.locator(`${stacked} .target-prompt-bar__minimize`).click()
      await c.until('the list as a pill', async () => {
        const v = await view(c, 'roland')
        return (!v.stacked && v.pill.length === 1 && v.dim) || JSON.stringify(v)
      })
      await p.locator('#focus-pill-stack .minimized-pill__btn').click()
      await c.until('the list back', async () => (await view(c, 'roland')).stacked || 'still a pill')
      await p.mouse.move(2, 898)
    },
  },
  {
    name: "A row's art wears a magnifier: pressing it opens the place's card view (2 / 3, its pick a button) and picks nothing; 닫기 leaves the list",
    run: async (c) => {
      const p = c.page('roland')
      await p.locator(`${stacked} .wide-tile__zoom`).nth(1).click()
      const sheet = p.locator('[data-card-sheet]')
      await sheet.waitFor({ timeout: 10000 })
      const v = await sheet.evaluate((el) => ({ pos: el.textContent.match(/\d+ \/ \d+/)?.[0], acts: el.querySelectorAll('.card-sheet__action').length }))
      if (v.pos !== '2 / 3' || v.acts !== 1) throw new Error(`the card view shows ${JSON.stringify(v)}, not 2 / 3 with one pick`)
      await p.locator('.card-sheet__close').first().click()
      await c.until('the list back, nothing picked', async () => {
        const o = await view(c, 'roland')
        return (o.stacked && o.rows.length === 3 && !(await p.locator('[data-card-sheet]').count())) || JSON.stringify(o)
      })
    },
  },
  {
    name: 'Roland clicks the Parlor on the map → the Acolyte spawns there; the dim and the list are gone',
    shot: 'spawned',
    run: async (c) => {
      const parlorId = Object.values((await c.engine.get()).locations).find((l) => l.cardCode === `c${PARLOR}`)?.id
      await uncover(c.page('roland'), `${lit} [data-id="${parlorId}"]`)
      await c.answer('roland', (p) => p.locator(`${lit} [data-id="${parlorId}"]`).first())
      const g = await c.engine.get()
      const acolyte = Object.values(g.enemies).find((e) => e.cardCode === 'c01169')
      const parlor = g.locations[parlorId]
      if (acolyte?.placement?.contents !== parlor?.id) throw new Error(`the Acolyte is at ${JSON.stringify(acolyte?.placement)}, not the Parlor ${parlor?.id}`)
      await c.until('no list and no dim', async () => {
        const v = await view(c, 'roland')
        return (!v.stacked && !v.dim) || JSON.stringify(v)
      })
      return 'Acolyte at the Parlor'
    },
  },
]
