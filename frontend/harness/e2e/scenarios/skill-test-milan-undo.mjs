// A modifier source through an undo, and a test of another skill. Roland controls Dr. Milan
// Christopher (+1 intellect) and is engaged with the Ghoul Priest. He investigates: Milan
// stands in the source row. He draws, then undoes from the menu: back on the test (or his
// turn), Milan still stands there. Then he fights: a combat test, where Milan adds nothing,
// so he is no source; his +1 intellect stays a chip, large enough to read. In every test the skill number,
// the token (or its empty ring) and the difficulty sit on one line.
import { id, surface, enemy, thumb, everyWindow } from '../steps.mjs'
import { debug } from '../engine.mjs'

export const fixture = 'gathering-3p.json'

const MILAN = id(61)
const PRIEST = id(62)

export async function setup({ engine, debug }) {
  for (const m of [
    debug.createCard(MILAN, '01033'), debug.placeCard('c01001', MILAN),
    debug.forceTokens(['Zero', 'Zero', 'Zero']),
  ]) await engine.raw(m)
}

const milanSource = (p) => p.locator('.skill-test-focus-wrapper .st-source-mod:has(img[src*="01033"])')

// The vertical centres of the skill number, the middle (token or empty ring) and the
// difficulty number, in Roland's window; they must agree within 2px.
async function onOneLine(c, what) {
  const ys = await c.page('roland').evaluate(() => {
    const mid = (sel) => {
      const r = document.querySelector(`.skill-test-focus-wrapper ${sel}`)?.getBoundingClientRect()
      return r ? Math.round(r.top + r.height / 2) : null
    }
    return {
      skill: mid('.st-stat-number--skill'),
      centre: mid('.st-disc') ?? mid('.st-duel__empty'),
      difficulty: mid('.st-stat-number--diff'),
    }
  })
  const vals = Object.values(ys)
  if (vals.some((v) => v === null) || Math.max(...vals) - Math.min(...vals) > 2)
    throw new Error(`${what}: not on one line ${JSON.stringify(ys)}`)
  return `${what}: on one line at y=${ys.centre}`
}

export const steps = [
  {
    name: 'Roland investigates → Milan stands in the source row; skill, token ring and difficulty on one line',
    shot: 'investigate',
    run: async (c) => {
      await c.page('roland').click('[data-dock-category="investigate"]')
      await c.answer('roland', (p) => p.locator('.action-picker-backdrop .wide-tile', { hasText: '기본 조사' }))
      await everyWindow(c, 'the intellect test', (s) => surface(s, 'skillTest'))
      await c.until("Milan in Roland's source row", async () => (await milanSource(c.page('roland')).count()) === 1)
      return onOneLine(c, 'commit window')
    },
  },
  {
    name: 'Roland draws (0) → success; still on one line',
    shot: 'result',
    run: async (c) => {
      await c.answer('roland', '.skill-test-focus-wrapper .st-primary-btn')
      await everyWindow(c, 'the success stamp', (s) => s.testResult === 'success')
      await c.until('the playback to end', async () => !(await c.read('roland')).playback || 'playing')
      return onOneLine(c, 'result')
    },
  },
  {
    name: 'Roland undoes from the menu → on the intellect test again (investigating anew if the undo went further), Milan still there',
    shot: 'undo',
    run: async (c) => {
      const before = (await c.engine.get()).scenarioSteps
      const p = c.page('roland')
      const box = await p.getByRole('button', { name: '되돌리기' }).first().boundingBox()
      await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
      await p.locator('.menu-items button', { hasText: '되돌리기' }).first().click()
      await c.until('the undo to reach the engine', async () => (await c.engine.get()).scenarioSteps < before || 'not yet')
      await c.sleep(1500)
      let how = 'the undo left the test open'
      if (!surface(await c.read('roland'), 'skillTest')) {
        how = 'the undo went back to his turn; he investigated again'
        await p.click('[data-dock-category="investigate"]')
        await c.answer('roland', (q) => q.locator('.action-picker-backdrop .wide-tile', { hasText: '기본 조사' }))
        await everyWindow(c, 'the intellect test', (s) => surface(s, 'skillTest'))
      }
      await c.until("Milan in Roland's source row after the undo", async () => (await milanSource(p).count()) === 1 || 'no Milan')
      return `${how}; ${await onOneLine(c, 'after the undo')}`
    },
  },
  {
    name: "Roland draws and applies; then fights the Ghoul Priest → a combat test: Milan's +1 intellect a readable chip, not a source; on one line",
    shot: 'fight',
    run: async (c) => {
      const p = c.page('roland')
      await c.answer('roland', '.skill-test-focus-wrapper .st-primary-btn')
      await everyWindow(c, 'the success stamp', (s) => s.testResult === 'success')
      await c.until('the playback to end', async () => !(await c.read('roland')).playback || 'playing')
      await c.answer('roland', '.skill-test-focus-wrapper .st-primary-btn')
      // Milan's reaction (a resource after a successful investigation): take it.
      await c.answer('roland', (q) => q.locator('.skill-test-focus-wrapper .st-reaction-list .wide-tile', { hasText: '밀란' }))
      await everyWindow(c, 'no test screen', (s) => !surface(s, 'skillTest'))
      // The Ghoul Priest only now, engaged with Roland: earlier, his investigation would draw
      // an attack of opportunity first.
      for (const m of [debug.createCard(PRIEST, '01116'), debug.placeCard('c01001', PRIEST)]) await c.engine.raw(m)
      await c.until('the Ghoul Priest on the board', async () => (await enemy(c, '01116').catch(() => null)) !== null || 'not yet')
      // Its reveal: every seat closes its own with 계속.
      for (const n of c.names) {
        const go = c.page(n).getByRole('button', { name: /계속/ }).first()
        await go.waitFor({ timeout: 5000 }).then(() => go.click()).catch(() => {})
      }
      await c.sleep(800)
      await p.click('[data-dock-category="fight"]')
      await p.click(thumb((await enemy(c, '01116')).id))
      await p.locator('.action-picker-backdrop .wide-tile', { hasText: '기본 공격' }).click()
      await everyWindow(c, 'the combat test', (s) => surface(s, 'skillTest'))
      await c.sleep(500)
      if (await milanSource(p).count()) throw new Error('Milan stands as a source in a combat test')
      // Milan's +1 intellect stays as a chip: there, but not counting in a combat test.
      const chip = p.locator('.skill-test-focus-wrapper .st-modifier-pill:has(.intellect-icon)')
      if ((await chip.count()) !== 1) throw new Error("no intellect chip for Milan's +1 in the combat test")
      const size = await chip.evaluate((e) => parseFloat(getComputedStyle(e).fontSize))
      if (size < 16) throw new Error(`the chip is set at ${size}px`)
      return `Milan's +1 intellect as a chip at ${size}px; ${await onOneLine(c, 'combat test')}`
    },
  },
]
