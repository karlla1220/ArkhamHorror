// Tokens revealed one after another spin one after another; tokens revealed together spin together.
// Both draws come in one update. A bless makes the test reveal another token after it
// resolves (sequential): the skull's reel shows only after the bless has landed. Glimpse
// the Void makes the test reveal one more token with its own (MultiReveal): both reels
// turn at once. skillTest.revealStrategy is what tells them apart; the log rows are the same.
import { id, investigate } from '../steps.mjs'

export const fixture = 'gathering-3p.json'

const GLIMPSE = id(71)

export async function setup({ engine, debug }) {
  await engine.raw({ tag: 'AddChaosTokenWith', contents: { addChaosTokenFace: 'BlessToken', addChaosTokenToCampaign: false } })
  await engine.raw(debug.forceTokens(['BlessToken', 'Skull']))
}

// In the page: every (reels shown, reels turning) state the test screen goes through.
async function watchReels(p) {
  await p.evaluate(() => {
    const seen = (window.__reels = [])
    const look = () => {
      const s = `${document.querySelectorAll('.skill-test-focus-wrapper .st-disc').length}/${document.querySelectorAll('.skill-test-focus-wrapper .st-disc--spinning').length}`
      if (seen[seen.length - 1] !== s) seen.push(s)
    }
    new MutationObserver(look).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] })
  })
}

async function drawAndWatch(c) {
  const p = c.page('roland')
  await investigate(c, 'roland')
  await c.until('draw button', async () => (await p.locator('.skill-test-focus-wrapper .st-primary-btn').count()) === 1)
  await watchReels(p)
  await c.answer('roland', '.skill-test-focus-wrapper .st-primary-btn')
  await c.until('both tokens landed', async () =>
    (await p.locator('.skill-test-focus-wrapper .st-disc').count()) === 2 &&
    (await p.locator('.skill-test-focus-wrapper .st-disc--spinning').count()) === 0)
  return p.evaluate(() => window.__reels)
}

export const steps = [
  {
    name: 'Roland draws a bless, which reveals a skull → the skull spins only after the bless has landed',
    shot: 'sequential',
    run: async (c) => {
      const seen = await drawAndWatch(c)
      // One reel turning alone, then it lands before the second shows.
      const first = seen.indexOf('1/1')
      const landed = seen.indexOf('1/0', first)
      const second = seen.indexOf('2/1', landed)
      if (first < 0 || landed < 0 || second < 0 || seen.includes('2/2')) throw new Error(`reels went ${seen.join(' → ')}`)
      return seen.join(' → ')
    },
  },
  {
    name: 'Roland applies the results; with Glimpse the Void he draws two at once → both reels turn together',
    shot: 'together',
    run: async (c) => {
      const p = c.page('roland')
      await c.answer('roland', '.skill-test-focus-wrapper .st-primary-btn')
      await c.until('the test closes', async () => (await p.locator('.skill-test-focus-wrapper').count()) === 0)
      await c.engine.raw({ tag: 'CreateCard', contents: [GLIMPSE, '11010'] })
      await c.engine.raw({ tag: 'DebugPlaceCard', contents: ['c01001', GLIMPSE] })
      await c.engine.raw({ tag: 'ChaosBagMessage', contents: { tag: 'DebugSetForcedChaosTokenDraws_', contents: ['Skull', 'Tablet'] } })
      // Those updates arriving after the dock's 조사 would reset its pick: let the window take them.
      await c.settled('roland')
      const seen = await drawAndWatch(c)
      if (!seen.includes('2/2') || seen.includes('1/1')) throw new Error(`reels went ${seen.join(' → ')}`)
      return seen.join(' → ')
    },
  },
]
