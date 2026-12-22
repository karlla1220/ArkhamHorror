// A target prompt picked on the map (targetsOnMap): after the act opens the house,
// Roland draws an Acolyte (Spawn – Empty location). Its spawn question offers only
// locations, so Roland's window dims the map's other cards, lights the three empty
// places, and asks from a bar across the map's top. The map shows all three, so no list; zoomed
// in until it cannot, the bar lists them, each row numbered as its place on the map is. Hovering
// a row lights its place; the bar minimises to a pill and opens again; the pick is made on the map.
import { steps as actAdvance } from './act-advance.mjs'

export const fixture = 'gathering-3p.json'
export { setup } from './act-advance.mjs'

const ACOLYTE = '00000000-0000-4000-8000-000000000971'
const PARLOR = '01115'

const bar = '.location-cards-container .target-prompt-bar'
const lit = '.location-cards .card-frame-inner.focus-target'

const view = (c, seat) =>
  c.page(seat).evaluate(([bar, lit]) => ({
    bar: !!document.querySelector(bar),
    dim: document.querySelector('#scenario')?.classList.contains('scenario--focus') ?? false,
    lit: document.querySelectorAll(lit).length,
    rows: [...document.querySelectorAll(`${bar} .wide-tile__title`)].map((e) => e.textContent.trim()),
    pill: [...document.querySelectorAll('#focus-pill-stack .minimized-pill__title')].map((e) => e.textContent.trim()),
    hovered: document.querySelectorAll('.location-cards .card-frame-inner.highlighted').length,
    // Every lit place whole in the map's view, under the bar.
    shown: [...document.querySelectorAll(lit)].every((e) => {
      const r = e.getBoundingClientRect(), v = document.querySelector('.location-cards-scroller').getBoundingClientRect()
      return r.left >= v.left && r.right <= v.right && r.bottom <= v.bottom && r.top >= (document.querySelector(bar)?.getBoundingClientRect().bottom ?? v.top)
    }),
    numbers: [...document.querySelectorAll(`${lit} .target-number`)].map((e) => e.textContent.trim()).sort().join(),
  }), [bar, lit])

export const steps = [
  ...actAdvance,
  {
    name: 'Roland draws an Acolyte, every seat closes its reveal → its spawn question is picked on the map: a bar over the map, no list, the map dims, the 3 empty places lit and in view; reload keeps it',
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
      const v = await c.until("Roland's spawn bar", async () => {
        const v = await view(c, 'roland')
        return (v.bar && v.dim && v.lit === 3 && v.rows.length === 0 && v.numbers === '' && v.shown) || JSON.stringify(v)
      })
      for (const n of ['daisy', 'wendy']) {
        const o = await view(c, n)
        if (o.bar || o.dim) throw new Error(`${n} is not asked, yet shows ${JSON.stringify(o)}`)
      }
      await c.reloadSame('roland')
      await c.until('the same after the reload', async () => {
        const v = await view(c, 'roland')
        return (v.bar && v.lit === 3 && v.rows.length === 0 && v.shown) || JSON.stringify(v)
      })
    },
  },
  {
    name: 'Zoomed in until the map cannot show all three, the bar lists them, numbered as the places are; hovering a row lights its place; the bar minimises to a pill and opens again',
    shot: 'hover',
    run: async (c) => {
      const p = c.page('roland')
      const slider = p.locator('.zoom-slider')
      if (await slider.isVisible()) await slider.fill('3')
      else {
        const box = await p.locator('.location-cards-scroller').boundingBox()
        await p.mouse.dblclick(box.x + box.width / 2, box.y + box.height - 20)
      }
      await c.until('three numbered rows', async () => {
        const v = await view(c, 'roland')
        return (v.rows.length === 3 && v.numbers === '1,2,3') || JSON.stringify(v)
      })
      await p.locator(`${bar} .wide-tile`).nth(1).hover()
      await c.until('one place lit by the hover', async () => (await view(c, 'roland')).hovered === 1 || JSON.stringify(await view(c, 'roland')))
      await p.locator(`${bar} .target-prompt-bar__minimize`).click()
      await c.until('the bar as a pill', async () => {
        const v = await view(c, 'roland')
        return (!v.bar && v.pill.length === 1 && v.dim) || JSON.stringify(v)
      })
      await p.locator('#focus-pill-stack .minimized-pill__btn').click()
      await c.until('the bar back', async () => (await view(c, 'roland')).bar || 'still a pill')
      await p.mouse.move(2, 898)
    },
  },
  {
    name: "A row's art wears a magnifier: pressing it opens the place's card view (2 / 3, its pick a button) and picks nothing; 닫기 leaves the list",
    run: async (c) => {
      const p = c.page('roland')
      await p.locator(`${bar} .wide-tile__zoom`).nth(1).click()
      const sheet = p.locator('[data-card-sheet]')
      await sheet.waitFor({ timeout: 10000 })
      const v = await sheet.evaluate((el) => ({ pos: el.textContent.match(/\d+ \/ \d+/)?.[0], acts: el.querySelectorAll('.card-sheet__action').length }))
      if (v.pos !== '2 / 3' || v.acts !== 1) throw new Error(`the card view shows ${JSON.stringify(v)}, not 2 / 3 with one pick`)
      await p.locator('.card-sheet__close').first().click()
      await c.until('the list back, nothing picked', async () => {
        const o = await view(c, 'roland')
        return (o.bar && o.rows.length === 3 && !(await p.locator('[data-card-sheet]').count())) || JSON.stringify(o)
      })
    },
  },
  {
    name: 'A press on the bare map, a lit place\'s own cell included, says a target comes first (PressHint)',
    run: async (c) => {
      const p = c.page('roland')
      const spot = await p.evaluate(() => {
        const r = document.querySelector('.location-cards-container').getBoundingClientRect()
        for (let y = r.bottom - 12; y > r.top; y -= 12)
          for (let x = r.left + 12; x < r.right; x += 12) {
            const el = document.elementFromPoint(x, y)
            if (el?.closest('.location-cell--can-interact') && !el.closest('img, .card-frame-inner, .card-frame')) return { x, y }
          }
        return null
      })
      if (!spot) return 'no bare spot in a lit cell at this size'
      if (c.touch) await p.touchscreen.tap(spot.x, spot.y)
      else await p.mouse.click(spot.x, spot.y)
      const hint = p.locator('.press-hint')
      await hint.waitFor({ timeout: 3000 })
      const text = (await hint.innerText()).trim()
      if (text !== '먼저 대상을 선택하세요') throw new Error(`the hint says "${text}"`)
      await c.until('the hint to go', async () => (await hint.count()) === 0, 4000)
      // Noted from here on: the pick itself must bring none.
      await p.evaluate(() => {
        window.__hints = 0
        new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach((n) => n.classList?.contains('press-hint') && window.__hints++))).observe(document.body, { childList: true })
      })
    },
  },
  {
    name: 'Roland clicks the Parlor on the map → the Acolyte spawns there; the dim and the list are gone',
    shot: 'spawned',
    run: async (c) => {
      const parlorId = Object.values((await c.engine.get()).locations).find((l) => l.cardCode === `c${PARLOR}`)?.id
      // Back out until it is whole again: the list, once there, stays (no flicker).
      const slider = c.page('roland').locator('.zoom-slider')
      if (await slider.isVisible()) await slider.fill('1')
      else {
        const box = await c.page('roland').locator('.location-cards-scroller').boundingBox()
        await c.page('roland').mouse.dblclick(box.x + box.width / 2, box.y + box.height - 20)
      }
      await c.sleep(600)
      await c.answer('roland', (p) => p.locator(`${lit} [data-id="${parlorId}"]`).first())
      const hints = await c.page('roland').evaluate(() => window.__hints ?? 0)
      if (hints) throw new Error('the pick itself was answered with a hint')
      const g = await c.engine.get()
      const acolyte = Object.values(g.enemies).find((e) => e.cardCode === 'c01169')
      const parlor = g.locations[parlorId]
      if (acolyte?.placement?.contents !== parlor?.id) throw new Error(`the Acolyte is at ${JSON.stringify(acolyte?.placement)}, not the Parlor ${parlor?.id}`)
      await c.until('no list and no dim', async () => {
        const v = await view(c, 'roland')
        return (!v.bar && !v.dim) || JSON.stringify(v)
      })
      return 'Acolyte at the Parlor'
    },
  },
]
