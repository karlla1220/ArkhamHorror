// A drawn symbol token's effect row waits for its reel: the face isn't told before it lands.
// Roland investigates the Study and draws a skull; while the reel turns the test screen
// shows no effect row, and once it stops the skull's row is there.
import { surface, everyWindow } from '../steps.mjs'

export const fixture = 'gathering-3p.json'

export async function setup({ engine, debug }) {
  await engine.raw(debug.forceTokens(['Skull']))
}

export const steps = [
  {
    name: 'Roland investigates and draws a skull → no effect row while the reel turns; the skull row once it lands',
    shot: 'landed',
    run: async (c) => {
      const p = c.page('roland')
      await p.click('[data-dock-category="investigate"]')
      await c.answer('roland', (q) => q.locator('.action-picker-backdrop .wide-tile', { hasText: '기본 조사' }))
      await everyWindow(c, 'the intellect test', (s) => surface(s, 'skillTest'))
      await c.until('draw button', async () => (await p.locator('.skill-test-focus-wrapper .st-primary-btn').count()) === 1)
      // In the page: every mutation, note whether a reel turns and whether the effect row shows.
      await p.evaluate(() => {
        const seen = (window.__reel = { spun: false, early: false })
        new MutationObserver(() => {
          const spinning = !!document.querySelector('.skill-test-focus-wrapper .st-disc--spinning')
          if (spinning) seen.spun = true
          if (spinning && document.querySelector('.skill-test-focus-wrapper .st-token-effects')) seen.early = true
        }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] })
      })
      await c.answer('roland', '.skill-test-focus-wrapper .st-primary-btn')
      await c.until('the skull row', async () => (await p.locator('.skill-test-focus-wrapper .st-token-effects .st-token-effect-row').count()) > 0)
      const seen = await p.evaluate(() => window.__reel)
      if (!seen.spun) throw new Error('no reel turned')
      if (seen.early) throw new Error('the effect row showed while the reel turned')
      if (await p.locator('.skill-test-focus-wrapper .st-disc--spinning').count()) throw new Error('the row shows with a reel still turning')
      return 'reel turned with no effect row; the skull row after it landed'
    },
  },
]
