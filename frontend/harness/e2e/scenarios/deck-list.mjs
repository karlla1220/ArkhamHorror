// A press on the deck opens its list, on a phone and a PC alike, and never draws by itself:
// drawing is offered at the list's foot (and in the action dock). The HUD has no deck button
// of its own any more, and a phone with no threat in play has no threat strip. The drawn card
// takes its place in the hand's fan. On PC a + on the deck's corner draws without the list; a
// phone has none (its row's draw button does it).
export const fixture = 'gathering-3p.json'

export async function setup() {}

const roland = async (c) => Object.values((await c.engine.get()).investigators).find((i) => i.id === 'c01001')

// The deck as the seat's own window draws it (on a phone, inside the portrait's sheet).
async function deck(c) {
  const p = c.page('roland')
  if (c.touch && !(await p.locator('.hud--phone-open').count())) await c.press(p.locator('.hud-phone-toggle').first())
  return p.locator('.bdd-player-piles .top-of-deck img.deck').first()
}

export const steps = [
  {
    name: "Roland's turn: every window names Roland",
    run: (c) => c.decides('roland'),
  },
  {
    name: 'No deck button in the HUD; on a phone, no threat strip while no threat is in play',
    run: async (c) => {
      const p = c.page('roland')
      const button = await p.locator('.hud-pile-btn--deck').count()
      if (button) throw new Error(`${button} deck buttons in the HUD`)
      if (!c.touch) return 'no deck button'
      const strip = await p.evaluate(() => {
        const s = document.querySelector('.left-hud-column .hud-threats-section')
        // --foot-strip is a sum of the strips (a calc), so it is read as the length it resolves to.
        const probe = document.createElement('div')
        probe.style.height = 'var(--foot-strip)'
        document.body.append(probe)
        const foot = getComputedStyle(probe).height
        probe.remove()
        return { shown: s ? getComputedStyle(s).display !== 'none' : false, foot }
      })
      if (strip.shown || strip.foot !== '0px') throw new Error(`threat strip ${JSON.stringify(strip)}`)
      return 'no deck button, no threat strip (--foot-strip 0px)'
    },
  },
  {
    name: 'Roland presses his deck → its list opens (every card left), nothing is drawn',
    shot: 'deck-list',
    run: async (c) => {
      const before = await roland(c)
      const p = c.page('roland')
      const cursor = await (await deck(c)).evaluate((el) => getComputedStyle(el).cursor)
      if (cursor !== 'pointer') throw new Error(`the deck's cursor is ${cursor}: nothing says it can be pressed`)
      await c.press(await deck(c))
      await c.until('the deck list', async () => {
        const n = await p.locator('.card-row .card-row-card').count()
        return n === before.deck.length || `${n} of ${before.deck.length} cards`
      })
      await c.sleep(800)
      const after = await roland(c)
      if (after.hand.length !== before.hand.length) throw new Error(`hand ${before.hand.length} → ${after.hand.length}`)
      return `${before.deck.length} cards listed, hand still ${after.hand.length}`
    },
  },
  {
    name: "Roland draws from the list's foot (카드 뽑기) → one card more in hand, the list closed",
    run: async (c) => {
      const before = await roland(c)
      await c.answer('roland', (p) => p.locator('.card-row .deck-list-draw').first())
      await c.until('the drawn card in hand', async () => {
        const after = await roland(c)
        return after.hand.length === before.hand.length + 1 || `hand ${before.hand.length} → ${after.hand.length}`
      })
      const open = await c.page('roland').locator('.card-row').count()
      if (open) throw new Error('the list is still open')
      // A card that enters the hand keeps its fan place: the enter animation once wiped the
      // card's whole style (the --fan-* variables), and nothing set it again until a later update.
      const had = new Set(before.hand.map((card) => card.contents.id))
      const drawn = (await roland(c)).hand.map((card) => card.contents.id).find((cid) => !had.has(cid))
      const card = c.page('roland').locator(`.hand-fan > .card-container[data-index="${drawn}"]`)
      await c.until('the drawn card in the fan', async () => (await card.count()) === 1 || 'not in the fan')
      await c.sleep(800)
      const style = (await card.getAttribute('style')) ?? ''
      if (!style.includes('--fan-dx')) throw new Error(`drawn card's style: "${style}"`)
      return `hand ${before.hand.length} → ${before.hand.length + 1}, the drawn card in its fan place`
    },
  },
  {
    name: "PC: the + on Roland's deck draws a card, no list; a phone has no +",
    run: async (c) => {
      const p = c.page('roland')
      const plus = p.locator('.bdd-player-piles .deck-draw-plus').first()
      if (c.touch) {
        await deck(c)
        if (await plus.isVisible()) throw new Error('a + on the phone')
        return 'no + on the phone'
      }
      const before = await roland(c)
      await c.answer('roland', () => plus)
      await c.until('the drawn card in hand', async () => {
        const after = await roland(c)
        return after.hand.length === before.hand.length + 1 || `hand ${before.hand.length} → ${after.hand.length}`
      })
      if (await p.locator('.card-row').count()) throw new Error('a list opened')
      return `hand ${before.hand.length} → ${before.hand.length + 1}`
    },
  },
]
