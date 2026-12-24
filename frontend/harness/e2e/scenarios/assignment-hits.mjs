// A damage assignment's points land one by one (DamageSoakModal): a hit on the card each is put on,
// its token staying there where it fell through a reload and an undo, which play no hit; the last
// one is held to be seen, and an asset it put down falls on its own card before the screen folds.
import { id, soak, surface } from '../steps.mjs'

export const fixture = 'gathering-3p.json'
const COP = id(11)

export async function setup({ engine, debug }) {
  for (const m of [debug.createCard(COP, '01018'), debug.placeCard('c01001', COP)]) await engine.raw(m)
}

const open = (c) => c.until("the assignment in Roland's window", async () => !!surface(await c.read('roland'), 'damageAssignment'), 20000)
// The menu's 되돌리기, once the last hit has let the board go.
async function undo(c) {
  const p = c.page('roland')
  const before = (await c.engine.get()).scenarioSteps
  const box = await p.getByRole('button', { name: '되돌리기' }).first().boundingBox()
  await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await p.locator('.menu-items button', { hasText: '되돌리기' }).first().click()
  await c.until('the undo in', async () => (await c.engine.get()).scenarioSteps < before || 'not yet')
}

// Each recipient's tokens as [kind, place], by card.
const piles = (c) => c.page('roland').evaluate(() => Object.fromEntries(['investigator', 'asset'].map((who) => [who,
  [...document.querySelectorAll(`.recipient-card--${who} .playback-fx__split-tok`)].map((el) =>
    [el.className.includes('horror') ? 'horror' : 'damage', el.style.getPropertyValue('--tx'), el.style.getPropertyValue('--ty')].join(' ')),
])))

// Every hit (and fall) drawn in his window from now on: 'asset hit', 'map hit' (할당 전 재생)...
const watch = (c) => c.page('roland').evaluate(() => {
  window.__hits = []
  window.__watch?.disconnect()
  const seen = new WeakSet()
  const t0 = performance.now()
  const check = () => {
    for (const el of document.querySelectorAll('.playback-fx--hit, .recipient-card--fallen')) {
      if (seen.has(el)) continue
      seen.add(el)
      const card = el.closest('.recipient-card')
      const where = !card ? 'map' : card.classList.contains('recipient-card--asset') ? 'asset' : 'investigator'
      window.__hits.push([where, el.matches('.recipient-card--fallen') ? 'falls' : 'hit', Math.round(performance.now() - t0)])
    }
    if (!document.querySelector('.damage-soak-backdrop') && window.__closed === undefined) window.__closed = Math.round(performance.now() - t0)
  }
  window.__closed = undefined
  window.__watch = new MutationObserver(check)
  window.__watch.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] })
})
const seen = async (c) => (await c.page('roland').evaluate(() => window.__hits)).map(([where, what]) => `${where} ${what}`).join(', ')
const expect = (what, actual, wanted) => {
  if (JSON.stringify(actual) !== JSON.stringify(wanted)) throw new Error(`${what}: ${JSON.stringify(actual)}, expected ${JSON.stringify(wanted)}`)
}

export const steps = [
  {
    name: 'Two damage and one horror for Roland: each point he puts down is a hit on that card, its token staying on it',
    run: async (c) => {
      await c.engine.raw({ tag: 'InvestigatorMessage', contents: { tag: 'InvestigatorAssignDamage_', contents: ['c01001', { tag: 'GameSource' }, { tag: 'DamageAny' }, 2, 1] } })
      await open(c)
      await c.sleep(1200)
      await watch(c)
      await soak(c, 'roland', [['asset', 'damage']])
      await c.sleep(1000)
      const one = await piles(c)
      await soak(c, 'roland', [['investigator', 'horror']])
      await c.sleep(1000)
      const two = await piles(c)
      expect('hits', await seen(c), 'asset hit, investigator hit')
      expect('tokens', [two.asset.length, two.investigator.length], [1, 1])
      expect("the cop's token after the second", two.asset, one.asset)
      c.two = two
      return JSON.stringify(two)
    },
  },
  {
    name: 'A reload and an undo: the tokens that are left lie where they fell, and no hit plays, at the start either',
    run: async (c) => {
      const p = c.page('roland')
      await p.reload()
      await open(c)
      await watch(c)
      await c.sleep(800)
      expect('after a reload', await piles(c), c.two)
      await undo(c)
      await c.until('one token left', async () => (await piles(c)).investigator.length === 0 || 'two')
      expect('after one undo', (await piles(c)).asset, c.two.asset)
      await undo(c)
      await c.until('no token left', async () => (await piles(c)).asset.length === 0 || 'one')
      await c.sleep(1500)
      expect('hits', await seen(c), '')
    },
  },
  {
    name: 'Both damage on the cop, the last point: its hit, then it falls on its card, then the screen folds',
    run: async (c) => {
      await soak(c, 'roland', [['investigator', 'horror'], ['asset', 'damage']])
      await c.sleep(900)
      await watch(c)
      await soak(c, 'roland', [['asset', 'damage']])
      const p = c.page('roland')
      await p.waitForSelector('.recipient-card--fallen .recipient-card__epitaph', { timeout: 10000 })
      await c.sleep(500)
      await p.screenshot({ path: `${c.outDir}/fallen.png` })
      await p.waitForFunction(() => window.__closed !== undefined, null, { timeout: 10000 })
      const r = await p.evaluate(() => ({ hits: window.__hits, closed: window.__closed }))
      expect('hits', r.hits.slice(0, 2).map(([w, k]) => `${w} ${k}`), ['asset hit', 'asset falls'])
      const held = r.closed - r.hits[1][2]
      if (held < 1400 || held > 2400) throw new Error(`the fallen cop was held ${held} ms`)
      const g = await c.engine.get()
      if (Object.values(g.assets).some((a) => a.cardCode === 'c01018')) throw new Error('the cop is still in play')
      await c.sleep(2500)
      // Told on the modal: the log's rows of the same damage play no second hit.
      expect('hits after it folded', (await seen(c)), 'asset hit, asset falls')
      return `fell ${r.hits[1][2] - r.hits[0][2]} ms after its hit, held ${held} ms`
    },
  },
  {
    name: 'Undone back into it: the screen is back with both tokens, no hit',
    run: async (c) => {
      await watch(c)
      await undo(c)
      await open(c)
      await c.sleep(1200)
      const now = await piles(c)
      expect('tokens', [now.asset.length, now.investigator.length], [1, 1])
      expect('hits', await seen(c), '')
    },
  },
  {
    name: "Two assignments in a row: the first one's last point is held before the second one's own hit and question",
    run: async (c) => {
      await soak(c, 'roland', [['investigator', 'damage']])
      await c.until('the first assignment over', async () => !surface(await c.read('roland'), 'damageAssignment') || 'open')
      const deal = (n) => ({ tag: 'InvestigatorMessage', contents: { tag: 'InvestigatorAssignDamage_', contents: ['c01001', { tag: 'GameSource' }, { tag: 'DamageAny' }, n, 0] } })
      await c.engine.raw({ tag: 'Run', contents: [deal(1), deal(2)] })
      await open(c)
      await c.sleep(800)
      await watch(c)
      await soak(c, 'roland', [['investigator', 'damage']])
      await c.until('the second one asked', async () => (await c.page('roland').evaluate(() => window.__closed !== undefined)) || 'the first is still up')
      await open(c)
      expect('hits', await seen(c), 'investigator hit, map hit')
      expect('tokens of the second', (await piles(c)).investigator, [])
    },
  },
  {
    name: 'Set to what was taken (피해·공포 표시): a point fills a slot and counts up, and an undo empties it',
    run: async (c) => {
      const p = c.page('roland')
      await p.evaluate(() => localStorage.setItem('arkhamShowDamageTaken', 'true'))
      await p.reload()
      await open(c)
      await c.sleep(800)
      const health = () => p.evaluate(() => {
        const m = document.querySelector('.recipient-card--investigator .meter--health')
        return [...m.querySelector('.meter__left').innerText.split('/').map(Number), m.querySelectorAll('.meter__slot--full').length, m.querySelectorAll('.meter__slot').length]
      })
      const [taken, max, full, slots] = await health()
      expect('the slots', [full, slots], [taken, max])
      // Damage and horror in one box each (tokens.css): nine health in one row, the buttons' tokens in line.
      const looks = await p.evaluate(() => {
        const sizes = (sel) => new Set([...document.querySelectorAll(`.recipient-card--investigator ${sel}`)].map((e) => `${e.offsetWidth}x${e.offsetHeight}`)).size
        const rows = new Set([...document.querySelectorAll('.recipient-card--investigator .meter--health .meter__slot')].map((e) => e.offsetTop)).size
        return { rows, slots: sizes('.meter__slot'), buttons: sizes('.assign-btn img') }
      })
      expect('the tokens', looks, { rows: 1, slots: 1, buttons: 1 })
      await soak(c, 'roland', [['investigator', 'damage']])
      await p.waitForSelector('.meter__slot--land-dmg', { timeout: 3000 })
      await p.screenshot({ path: `${c.outDir}/landing.png` })
      await c.sleep(1200)
      expect('after a point', await health(), [taken + 1, max, taken + 1, max])
      await p.screenshot({ path: `${c.outDir}/taken.png` })
      await undo(c)
      await c.until('the point undone', async () => (await health())[0] === taken || 'not yet')
      expect('after the undo', await health(), [taken, max, taken, max])
      return `${taken}/${max}`
    },
  },
]
