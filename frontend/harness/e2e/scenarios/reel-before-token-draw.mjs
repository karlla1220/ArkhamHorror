// A card a token's effect draws comes after the token's reel, not instead of it.
// Some token effects draw while the test is still being decided (Harvey Walters' elder
// sign, "Lucky" Penny on a bless): the backend sends the draw (GameDrewCards) before the
// update that brings the next token. The draw takes uiLock as it plays (even when the
// draw spotlight is off for it: while it decodes); it used to take it before the test
// screen could, which folded the screen away and the new token's reel was never seen; and
// a draw this seat does not spotlight (any but an upkeep draw, by default) still folded the
// screen for as long as it took to decode.
// Roland controls "Lucky" Penny (2) and draws bless tokens. Each asks its forced coin
// flip; a bless makes him reveal another token, and on tails he draws 1 card, so the
// update after a flip can bring the draw and a new token together. Every token reels, and
// the test screen stays up throughout.
import { id, investigate } from '../steps.mjs'

export const fixture = 'gathering-3p.json'

const PENNY = id(62)

export async function setup({ engine, debug }) {
  for (const m of [
    debug.createCard(PENNY, '07224'), debug.placeCard('c01001', PENNY),
    // Bless tokens to draw (a forced draw picks from the bag), each a coin flip.
    ...[1, 2, 3].map(() => ({ tag: 'AddChaosTokenWith', contents: { addChaosTokenFace: 'BlessToken', addChaosTokenToCampaign: false } })),
    debug.forceTokens(['BlessToken', 'BlessToken', 'BlessToken', 'Zero']),
  ]) await engine.raw(m)
}

const FORCED = '.ftf-continue-btn, .skill-test-focus-wrapper .st-reaction-box button'

export const steps = [
  {
    name: 'Roland draws blesses with "Lucky" Penny → each token reels, the card a flip draws after',
    shot: 'after',
    run: async (c) => {
      const p = c.page('roland')
      const hand = async () => (await c.engine.get()).investigators.c01001.hand.length
      const handBefore = await hand()
      await investigate(c, 'roland')
      await c.until('draw button', async () => (await p.locator('.skill-test-focus-wrapper .st-primary-btn').count()) === 1)
      // In the page: count the discs that reeled (one element per token).
      await p.evaluate(() => {
        const discs = new Set()
        const seen = (window.__reel = { reels: 0, spinning: false, up: true, folds: 0 })
        new MutationObserver(() => {
          const now = document.querySelectorAll('.skill-test-focus-wrapper .st-disc--spinning')
          for (const d of now) discs.add(d)
          seen.reels = discs.size
          seen.spinning = now.length > 0
          // The screen gone while the test is still being decided (nothing here shows a spotlight).
          const up = !!document.querySelector('.skill-test-focus-wrapper')
          if (seen.up && !up) seen.folds++
          seen.up = up
        }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] })
      })
      await c.answer('roland', '.skill-test-focus-wrapper .st-primary-btn')
      // Each bless asks its coin flip, after its reel; answer until the test reaches its results.
      for (let i = 0; i < 6; i++) {
        const { next } = await c.until('a flip to answer or the results', async () => {
          if ((await p.locator('.skill-test-focus-wrapper .st-disc--spinning').count()) > 0) return 'reel turning'
          // A string means not yet (c.until); what is next comes back as an object.
          if ((await p.locator(FORCED).count()) > 0) return { next: 'flip' }
          if ((await c.engine.get()).skillTest?.step === 'DetermineSuccessOrFailureOfSkillTestStep') return { next: 'results' }
          return 'waiting'
        }, 20000)
        if (next === 'results') break
        await c.answer('roland', FORCED)
      }
      const eng = await c.engine.get()
      const drew = (await hand()) - handBefore
      const tokens = eng.skillTestChaosTokens.length
      if (drew < 1) throw new Error(`no flip drew a card (${tokens} tokens): the seed changed; add bless tokens`)
      // The last token's reel may still be on its way (behind the draw, or the flip's answer).
      await c.until('a reel for every token', async () => {
        const seen = await p.evaluate(() => window.__reel)
        return (seen.reels >= tokens && !seen.spinning) || `${seen.reels} of ${tokens} reels; folds: ${seen.folds}`
      }, 10000)
      const seen = await p.evaluate(() => window.__reel)
      if (seen.folds) throw new Error(`the test screen folded away ${seen.folds} time(s) during the test`)
      return `drew ${drew} card(s); ${tokens} tokens, ${seen.reels} reels`
    },
  },
]
