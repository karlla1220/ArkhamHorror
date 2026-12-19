// A failed skill test and what it costs: Roland has drawn Grasping Hands on
// his first turn, the chaos bag gives the auto-fail token, every window shows
// the failure, and the failure's damage lands on Roland.
// The draw is made in setup, before any window opens: this scenario is about
// the failure, and the reveal is covered by gathering-regression.
import { id, surface, tokens, everyWindow, expectEngine, soak, agreeEverywhere } from '../steps.mjs'

export const fixture = 'gathering-3p.json'

const GRASPING_HANDS = id(21)

export async function setup({ engine, debug }) {
  for (const m of [
    debug.createCard(GRASPING_HANDS, '01162'),
    debug.forceTokens(['AutoFail']), // Roland's agility test (2 vs 3) fails whatever he has
    debug.placeCard('c01001', GRASPING_HANDS), // drawn by Roland: its revelation starts the test
  ]) await engine.raw(m)
}

export const steps = [
  {
    name: "Roland's Grasping Hands test: every window shows the agility test and agrees on who decides",
    run: async (c) => {
      await agreeEverywhere(c)
      await everyWindow(c, 'the agility test', (s) => surface(s, 'skillTest'))
    },
  },
  {
    name: 'Roland: start the test (forced auto-fail) → failure stamp in every window; reloads keep it',
    shot: 'failure',
    run: async (c) => {
      await c.answer('roland', '.skill-test-focus-wrapper .st-primary-btn')
      await everyWindow(c, 'the failure stamp', (s) => s.testResult === 'failure')
      await c.decides('roland')
      await c.reloadSame('roland')
      await c.reloadSame('wendy')
      // The tentacles are a canvas: after a reload too, it holds a picture, not a blank.
      await c.until('the tentacles drawn after the reload', () => c.page('roland').evaluate(() => {
        const g = document.querySelector('.skill-test-focus-wrapper canvas.grip')
        if (!g?.width) return 'no canvas'
        return g.getContext('2d').getImageData(0, 0, g.width, g.height).data.some((v) => v > 0) || 'blank'
      }))
    },
  },
  {
    name: 'Roland applies the result → the failure costs 3 damage (failed by 3): damage assignment for 3',
    run: async (c) => {
      await c.answer('roland', '.skill-test-focus-wrapper .st-primary-btn')
      await c.decides('roland')
      await c.until("damage assignment in Roland's window", async () => surface(await c.read('roland'), 'damageAssignment')?.label.includes('움켜쥐는 손') || JSON.stringify((await c.read('roland')).surfaces))
    },
  },
  {
    name: 'Roland takes the damage (one click: he is the only recipient) → back to his turn in every window, 3 damage on him',
    shot: 'after',
    run: async (c) => {
      // One recipient: the first point taken settles the rest.
      await soak(c, 'roland', [['investigator', 'damage']])
      await c.decides('roland')
      await everyWindow(c, 'no focus screen', (s) => s.surfaces.length === 0)
      const roland = (await c.engine.get()).investigators.c01001
      return expectEngine(c, 'Roland damage / actions left', `${tokens(roland, 'Damage')} / ${roland.remainingActions}`, '3 / 3')
    },
  },
]
