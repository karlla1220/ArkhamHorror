// A search that picks several cards one at a time: Roland plays Backpack and its reaction
// searches the top 6 of his deck for up to 3 Items / Supplies. The engine asks again after each
// pick with one fewer, and the choice window says so in its heading, with what is searching:
// 배낭 on its source line above … (최대 3개 남음), then (최대 2개 남음). The picked card leaves the list (it is under
// Backpack now); the window's way out (완료) stands in its fixed foot.
import { id, answerCard } from '../steps.mjs'

export const fixture = 'gathering-3p.json'

const BACKPACK = id(71)
const ITEMS = [id(72), id(73), id(74)]

export async function setup({ engine, debug }) {
  await engine.raw(debug.createCard(BACKPACK, '04037'))
  await engine.raw(debug.toHand(BACKPACK, 'c01001'))
  // Flashlight, Magnifying Glass, Knife: Items for the search to find on top of the deck.
  for (const [cardId, code] of [[ITEMS[0], '01087'], [ITEMS[1], '01030'], [ITEMS[2], '01086']]) {
    await engine.raw(debug.createCard(cardId, code))
    await engine.raw({ tag: 'DebugMoveCard', contents: [cardId, { tag: 'DebugCardDeck', contents: [{ tag: 'InvestigatorDeck', contents: 'c01001' }, 'DebugDeckTop'] }] })
  }
  await engine.raw(debug.investigatorTokens('c01001', 'Resource', 5))
}

const heading = (c) => c.page('roland').evaluate(() => [...document.querySelectorAll('.choice-modal-stage .fs-eyebrow, .choice-modal-stage .fs-title')].map((e) => e.textContent.trim()).join(' · '))
const picks = (c) => c.page('roland').locator('.choice-modal-stage .searched-card')

export const steps = [
  {
    name: "Roland's turn: every window names Roland",
    run: (c) => c.decides('roland'),
  },
  {
    name: 'Roland plays Backpack and uses its reaction → the search, headed with Backpack and how many are left (최대 3개 남음)',
    shot: 'search',
    run: async (c) => {
      await answerCard(c, 'roland', (p) => p.locator('.hand .card[src*="04037"], .hand img[src*="04037"]').first())
      await c.answer('roland', (p) => p.locator('.trigger-window-stage .wide-tile', { hasText: '배낭' }).first())
      await c.until('the search heading', async () => {
        const h = await heading(c)
        return (h.includes('배낭') && h.includes('최대 3개 남음')) || `heading: ${h || '(none)'}`
      }, 20000)
      const done = await c.page('roland').locator('.choice-modal-stage .fs-actions .choice-modal-foot button').count()
      if (done !== 1) throw new Error(`${done} buttons in the foot`)
      return `${await heading(c)}; ${await picks(c).count()} cards; 완료 in the foot`
    },
  },
  {
    name: 'Roland picks a card (a click; a finger through its view) → asked again with one fewer (최대 2개 남음); the picked card has left the list',
    run: async (c) => {
      const before = await picks(c).count()
      // A click picks it; a tap opens the card's view (paged through the cards to pick), whose button does.
      await answerCard(c, 'roland', (p) => p.locator('.choice-modal-stage .searched-card .card--can-interact').first())
      await c.until('the next pick', async () => {
        const h = await heading(c)
        const n = await picks(c).count()
        return (h.includes('최대 2개 남음') && n === before - 1) || `heading: ${h}; ${n} of ${before - 1} cards`
      }, 20000)
      return `${await heading(c)}; ${before} → ${before - 1} cards`
    },
  },
]
