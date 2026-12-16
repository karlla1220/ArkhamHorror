// An ability of the scenario reference card itself: Boon of Athena (cancel an auto-fail token
// and draw another). Its original is the reference card (top left), whose abilities are rows of
// it (under the card in the panel on PC, in the card view on a phone), never a button on the card.
// Athena comes during a skill test, so the test screen owns it: a row of its reactions, and
// using it cancels the auto-fail.
import { investigate } from '../steps.mjs'
import { debug } from '../engine.mjs'

export const fixture = 'gathering-athena-3p.json'

export async function setup({ engine }) {
  await engine.raw(debug.forceTokens(['AutoFail', 'Zero']))
}

const rows = (c, p) => p.locator('.skill-test-focus-wrapper .wide-tile', { hasText: /Athe|아테나/ })
const reaction = async (c) => JSON.stringify((await c.engine.get()).question ?? {}).includes('BoonOfAthena')

export const steps = [
  { name: "Roland's turn", run: (c) => c.decides('roland') },
  {
    name: 'Roland investigates and the auto-fail comes up → Boon of Athena is offered',
    run: async (c) => {
      await investigate(c, 'roland')
      const p = c.page('roland')
      await c.until('the draw button', async () => (await p.locator('.skill-test-focus-wrapper .st-primary-btn').count()) === 1 || 'no draw button', 20000)
      await c.answer('roland', '.skill-test-focus-wrapper .st-primary-btn')
      await c.until('the Athena reaction', async () => (await reaction(c)) || 'not yet', 20000)
      return 'offered'
    },
  },
  {
    name: "The test screen lists it among its reactions; the reference card carries no ability button",
    shot: 'reaction',
    run: async (c) => {
      const p = c.page('roland')
      await c.until('the row', async () => (await rows(c, p).count()) >= 1 || 'no row', 20000)
      const buttons = await p.locator('#scenario-reference-slot .button').count()
      if (buttons) throw new Error(`${buttons} ability buttons on the reference card`)
      return (await rows(c, p).first().innerText()).replace(/\s+/g, ' ').trim()
    },
  },
  {
    name: 'Using the row cancels the auto-fail',
    run: async (c) => {
      await c.answer('roland', (p) => rows(c, p).first())
      await c.until('Athena used', async () => !(await reaction(c)) || 'still offered', 20000)
      return 'used'
    },
  },
]
