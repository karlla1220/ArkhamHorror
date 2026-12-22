// Several reactions of one seat within a skill test, seen on every seat. Roland (Michael
// Leigh, Lucky Cigarette Case) investigates with Deduction committed and succeeds by 2 or more:
// both reactions come in one window. Every seat shows the committed cards small and the same
// two rows in the same place; only Roland's can be pressed. Answered, the cards grow back.
import { id, surface, everyWindow, investigate, answerCard } from '../steps.mjs'

export const fixture = 'gathering-3p.json'
const LEIGH = id(61)
const CASE = id(62)

export async function setup({ engine, debug }) {
  for (const m of [
    debug.createCard(LEIGH, '08086'), debug.placeCard('c01001', LEIGH),
    debug.createCard(CASE, '04107'), debug.placeCard('c01001', CASE),
    debug.forceTokens(['Zero']),
  ]) await engine.raw(m)
}

const W = '.skill-test-focus-wrapper'
const view = (p) =>
  p.evaluate((W) => {
    const q = (s) => [...document.querySelectorAll(`${W} ${s}`)]
    const top = (e) => e && Math.round(e.getBoundingClientRect().top)
    return {
      small: q('.st-committed-box--small').length === 1,
      card: Math.round(q('.st-commit-slot')[0]?.getBoundingClientRect().width ?? 0),
      rows: q('.st-reaction-list .wide-tile__title').map((e) => e.textContent.trim()),
      boxTop: top(q('.st-reaction-box, .st-waitbox')[0]),
      inert: q('.st-waitbox__triggers[inert]').length,
      doing: q('.st-waitbox__head').map((e) => e.textContent.replace(/\s+/g, ' ').trim()),
    }
  }, W)

export const steps = [
  {
    name: 'Roland investigates with Deduction in and succeeds → both reactions, on every seat, over small committed cards that shrank there',
    shot: 'two-reactions',
    run: async (c) => {
      await investigate(c, 'roland')
      await everyWindow(c, 'the test', (s) => surface(s, 'skillTest'))
      await answerCard(c, 'roland', (p) => p.locator(`${W} .st-commit-slot:has(img[src*="01039"]) .hybrid-card`).first())
      await c.until('Deduction in on every seat', async () => (await Promise.all(c.names.map((n) => c.page(n).locator(`${W} .st-commit-slot--in`).count()))).every((x) => x === 1))
      const before = await view(c.page('daisy'))
      // The widths the card is drawn at while it shrinks.
      for (const n of c.names) await c.page(n).evaluate((W) => {
        const seen = (window.__w = [])
        const tick = () => { const w = Math.round(document.querySelector(`${W} .st-commit-slot--in`)?.getBoundingClientRect().width ?? 0); if (seen.at(-1) !== w) seen.push(w); window.__raf = requestAnimationFrame(tick) }
        tick()
      }, W)
      await c.answer('roland', `${W} .st-primary-btn`)
      // The result played, 계속: the reactions to it.
      await c.until('계속', async () => (await c.page('roland').locator(`${W} .st-primary-btn`).count()) === 1 && (await c.page('roland').locator(`${W} .st-result-stamp`).count()) === 1, 20000)
      await c.answer('roland', `${W} .st-primary-btn`)
      await c.until('the same rows on every seat', async () => {
        const all = await Promise.all(c.names.map((n) => view(c.page(n))))
        return (all.every((v) => v.small && v.rows.length === 2 && v.rows.join() === all[0].rows.join())) || JSON.stringify(all)
      }, 30000)
      await c.sleep(700)
      const all = Object.fromEntries(await Promise.all(c.names.map(async (n) => [n, await view(c.page(n))])))
      if (all.roland.inert || !all.daisy.inert || !all.wendy.inert) throw new Error(`inert on the wrong seats: ${JSON.stringify(all)}`)
      if (Math.abs(all.roland.boxTop - all.daisy.boxTop) > 2) throw new Error(`the box stands apart: ${JSON.stringify(all)}`)
      if (all.daisy.card >= before.card) throw new Error('the card did not shrink')
      const steps = await Promise.all(c.names.map((n) => c.page(n).evaluate(() => { cancelAnimationFrame(window.__raf); return window.__w.length })))
      if (!c.reducedMotion && steps.some((n) => n < 4)) throw new Error(`the card jumped to small: ${steps} widths drawn`)
      return `${all.roland.rows.join(' / ')}; others read "${all.daisy.doing}"; ${before.card}px → ${all.daisy.card}px over ${steps} widths`
    },
  },
  {
    name: 'a reload of another seat shows the same',
    run: async (c) => {
      await c.reloadSame('daisy')
      await c.until('small, two rows', async () => { const v = await view(c.page('daisy')); return (v.small && v.rows.length === 2) || JSON.stringify(v) })
    },
  },
  {
    name: 'Roland uses one → one row left on every seat; then the other → the cards are back at size, or the test is over',
    shot: 'one-left',
    run: async (c) => {
      const row = (p) => p.locator(`${W} .st-reaction-box .wide-tile`).first()
      await c.answer('roland', row)
      await c.until('one row everywhere', async () => {
        const all = await Promise.all(c.names.map((n) => view(c.page(n))))
        return all.every((v) => v.rows.length === 1) || JSON.stringify(all)
      })
      await c.answer('roland', row)
      await c.until('no small cards', async () => (await Promise.all(c.names.map((n) => c.page(n).locator(`${W} .st-committed-box--small`).count()))).every((x) => x === 0))
    },
  },
]
