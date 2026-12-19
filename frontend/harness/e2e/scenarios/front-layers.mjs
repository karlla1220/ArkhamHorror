// Three layouts that broke in a player's games on a fold and a phone (2026-12-19, The Path to Carcosa):
// - The test's cause line with a long weapon and a long enemy is one line where the head is wide
//   enough for it (a fold, a desktop; a phone wraps it) and never lies over what is under the head.
// - A bystander's asset under an enemy at the same place (The Last King): the enemy does not cover it.
// - More cards at one place than three cards' height: the column stays that high, every card's top is
//   in view over the one above, and a mouse over the column moves nothing.
// - Tough Crowd stands next to the agenda; at the round's end its forced ability asks on its own
//   screen, and the popover of the agenda's strip does not open over it.
import { closeReveals, id, enemy, fight, everyWindow, surface } from '../steps.mjs'
import { DEVICES } from '../devices.mjs'
import { debug } from '../engine.mjs'

export const fixture = 'gathering-3p.json'
const [CROWD, MAN, GUN, DIANNE, CONSTANCE] = [981, 982, 983, 984, 985].map(id)

export async function setup({ engine }) {
  for (const [cid, code] of [[MAN, '03059'], [GUN, '01006'], [CONSTANCE, '03076a'], [DIANNE, '03081'], [CROWD, '03083']]) {
    await engine.raw(debug.createCard(cid, code))
    await engine.raw(debug.placeCard('c01001', cid))
  }
  const g = await engine.get()
  const at = { tag: 'AtLocation', contents: Object.values(g.locations).find((l) => l.cardCode === 'c01111').id }
  const asset = Object.values(g.assets).find((a) => a.cardCode === 'c03076a')
  const dianne = Object.values(g.enemies).find((e) => e.cardCode === 'c03081')
  await engine.raw({ tag: 'PlaceAsset', contents: [asset.id, at] })
  await engine.raw({ tag: 'PlaceEnemy', contents: [dianne.id, at] })
  const man = Object.values(g.enemies).find((e) => e.cardCode === 'c03059') // aloof: engaged by hand
  await engine.raw({ tag: 'EngageMessage', contents: { tag: 'EngageEnemy_', contents: ['c01001', man.id, null, false] } })
}

const COLUMN = '.location-asset-column:has(.asset--outer)'
// The column's cards, top to bottom: where each stands, and whether the middle of its top edge is its own.
const column = (p) =>
  p.locator(COLUMN).first().evaluate((el) => ({
    height: el.getBoundingClientRect().height / (el.getBoundingClientRect().width / el.offsetWidth),
    max: parseFloat(getComputedStyle(el).maxHeight),
    cards: [...el.children].map((k) => {
      const r = k.querySelector('img.card').getBoundingClientRect()
      return { y: Math.round(r.top), own: k.contains(document.elementFromPoint(r.left + r.width / 2, r.top + 4)) }
    }),
  }))

const box = (p, sel) => p.locator(sel).first().evaluate((el) => { const r = el.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right } })
const modal = (p) => p.locator('.forced-trigger-stage')

export const steps = [
  { name: "Roland's turn", run: (c) => c.decides('roland') },
  {
    name: 'the asset under an enemy stands clear of it',
    shot: 'mixed-column',
    run: async (c) => {
      const p = c.page('roland')
      const asset = await box(p, `${COLUMN} .asset--outer img.card`)
      const face = await box(p, `${COLUMN} .enemy--outer img.card--scene`)
      if (asset.top < face.bottom) throw new Error(`the enemy ends at ${face.bottom}, over the asset from ${asset.top}`)
      return `gap ${Math.round(asset.top - face.bottom)}px`
    },
  },
  {
    name: 'four more assets there: the column stays within its height, each card shows its top',
    run: async (c) => {
      const g = await c.engine.get()
      const at = { tag: 'AtLocation', contents: Object.values(g.locations).find((l) => l.cardCode === 'c01111').id }
      for (const [i, code] of ['03077', '03078', '03079', '03080'].entries()) {
        await c.engine.raw(debug.createCard(id(990 + i), code))
        await c.engine.raw(debug.placeCard('c01001', id(990 + i)))
        const asset = Object.values((await c.engine.get()).assets).find((a) => a.cardCode === `c${code}`)
        await c.engine.raw({ tag: 'PlaceAsset', contents: [asset.id, at] })
      }
      const p = c.page('roland')
      await c.until('the cards there', async () => ((await p.locator(`${COLUMN} .asset--outer`).count()) === 5 ? true : 'not yet'))
      await c.sleep(1000)
      const before = await column(p)
      if (before.height > before.max + 1) throw new Error(`the column is ${before.height}px, over ${before.max}px`)
      const hidden = before.cards.filter((k) => !k.own).length
      if (hidden) throw new Error(`${hidden} card(s) with their top covered: ${JSON.stringify(before.cards)}`)
      if (!c.touch) {
        // The bare mouse: a locator's hover() may scroll the map to its target.
        const last = await box(p, `${COLUMN} > :last-child img.card`)
        await p.mouse.move((last.left + last.right) / 2, last.top + 20)
        await c.sleep(500)
        const after = await column(p)
        if (after.cards.some((k, i) => k.y !== before.cards[i].y)) throw new Error(`a hover moved the cards: ${JSON.stringify(after.cards)}`)
        await p.mouse.move(5, 5)
        await c.sleep(300)
      }
      await c.shot('full-column', ['roland'])
      return `${Math.round(before.height)}px of ${before.max}px`
    },
  },
  {
    name: 'the cause line of a long weapon against a long enemy stays in the head',
    run: async (c) => {
      await fight(c, 'roland', (await enemy(c, '03059')).id, '38구경')
      await everyWindow(c, 'the combat test', (s) => surface(s, 'skillTest'))
      await c.sleep(1500) // past the intro
      const p = c.page('roland')
      await c.shot('cause-line', ['roland'])
      const line = await box(p, '.st-cause-line')
      const under = await box(p, '.skill-test-focus-wrapper .fs-body')
      if (line.bottom > under.top + 1) throw new Error(`the cause line ends at ${line.bottom}, over the body from ${under.top}`)
      const lines = await p.locator('.st-cause-line').evaluate((el) => Math.round(el.clientHeight / parseFloat(getComputedStyle(el).lineHeight)))
      const wide = p.viewportSize().width >= DEVICES.fold.viewport.width
      if (wide && lines !== 1) throw new Error(`${lines} lines`)
      // Forget the test: the round's end comes next.
      await c.engine.raw({ tag: 'SkillTestMessage', contents: { tag: 'FailSkillTest_' } })
      await c.until('the test over', async () => {
        const go = p.locator('.skill-test-focus-wrapper .st-primary-btn')
        if (await go.count()) await go.first().click({ timeout: 300 }).catch(() => {})
        return (await c.engine.get()).skillTest ? 'still open' : true
      }, 12000)
      return `${lines} line(s)`
    },
  },
  {
    name: "the round's end: Tough Crowd's forced screen, with no popover over it, after a reload too",
    run: async (c) => {
      const stop = closeReveals(c)
      await c.engine.raw({ tag: 'Begin', contents: 'UpkeepPhase' })
      let seat // each seat may be the one asked
      await c.until('the forced screen', async () => {
        for (const n of c.names) if (await modal(c.page(n)).count()) seat = n
        return seat ? true : 'none'
      }, 20000)
      await stop()
      const p = c.page(seat)
      await c.sleep(1200)
      await c.shot('forced', [seat])
      const noPopover = async (when) => {
        const open = await p.locator('.banner-hanger-popover:visible').count()
        if (open) throw new Error(`${open} popover(s) over the forced screen ${when}`)
      }
      await noPopover('as it comes')
      await p.reload()
      await modal(p).waitFor({ timeout: 15000 })
      await c.sleep(1200)
      await noPopover('after a reload')
      return seat
    },
  },
]
