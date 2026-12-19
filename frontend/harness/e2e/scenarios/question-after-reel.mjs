// A question that comes with a drawn token waits for the token's reel to land.
// The engine asks some questions in the same update that reveals the token: Dexter Drake's
// elder sign (return an asset to hand?), or here "Hit me!" in Roland's hand (play it after
// you reveal a token?). Roland investigates the Study and draws the elder sign: while the
// reel turns, no question shows anywhere on his screen; once it lands, the question does.
import { id, investigate } from '../steps.mjs'

export const fixture = 'gathering-3p.json'

const HIT_ME = id(61)

export async function setup({ engine, debug }) {
  for (const m of [
    debug.createCard(HIT_ME, '08112'), debug.toHand(HIT_ME, 'c01001'),
    debug.forceTokens(['ElderSign']),
  ]) await engine.raw(m)
}

// Where a question can show: its own modal, the reaction stack, a target prompt, or
// inside the test screen.
const QUESTION = ['.gc-backdrop', '.st-reaction-box', '.st-footer__skip', '.reaction-stack-panel', '.trigger-window-stage', '.target-focus-tab', '.st-embedded-question button', '.st-abilities-row']

export const steps = [
  {
    name: 'Roland draws the elder sign with "Hit me!" in hand → nothing asked while the reel turns; the offer once it lands',
    shot: 'asked',
    run: async (c) => {
      const p = c.page('roland')
      await investigate(c, 'roland')
      await c.until('draw button', async () => (await p.locator('.skill-test-focus-wrapper .st-primary-btn').count()) === 1)
      // In the page: on every mutation, note whether a reel turns and what question shows meanwhile.
      await p.evaluate((sels) => {
        const seen = (window.__reel = { spun: false, early: [] })
        new MutationObserver(() => {
          if (!document.querySelector('.skill-test-focus-wrapper .st-disc--spinning')) return
          seen.spun = true
          for (const s of sels) if (document.querySelector(s) && !seen.early.includes(s)) seen.early.push(s)
        }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] })
      }, QUESTION)
      await c.answer('roland', '.skill-test-focus-wrapper .st-primary-btn')
      const engine = await c.engine.get()
      const asked = JSON.stringify(engine.question?.[Object.keys(engine.question)[0]] ?? null)
      if (!asked.includes('08112') && !asked.includes(HIT_ME)) throw new Error(`the engine does not offer "Hit me!" with the token: ${asked.slice(0, 300)}`)
      await c.until('the offer', async () => {
        if (await p.locator('.skill-test-focus-wrapper .st-disc--spinning').count()) return 'reel turning'
        for (const s of QUESTION) if (await p.locator(s).count()) return true
        return 'no question shown'
      })
      const seen = await p.evaluate(() => window.__reel)
      if (!seen.spun) throw new Error('no reel turned')
      if (seen.early.length) throw new Error(`asked while the reel turned: ${seen.early.join(', ')}`)
      return 'reel turned with nothing asked; the offer after it landed'
    },
  },
]
