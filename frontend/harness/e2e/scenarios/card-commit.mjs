// Committing cards to a skill test from several seats: Roland investigates the
// Study and commits Perception, Daisy helps with Deduction, Wendy commits
// Unexpected Courage and takes it back. Every window shows the same committed
// cards, and the result counts them: 3 + 2 + 1 − 2 (forced token) = 4 against
// shroud 2, where 3 − 2 alone would fail; on success Deduction adds a clue and
// Perception draws a card, so Roland orders the investigation and Perception (on the
// choice screen: the test screen steps aside once its results apply).
// (Perception and Unexpected Courage are "max 1 committed per skill test", so
// each seat commits a different card.)
import { id, surface, tokens, everyWindow, expectEngine, committedEverywhere, agreeEverywhere, investigate, answerCard } from '../steps.mjs'

export const fixture = 'gathering-3p.json'

// The card each seat commits, made in setup and put into that seat's hand.
const CARD = {
  roland: { id: id(41), code: '01090', inv: 'c01001' }, // Perception: 2 intellect
  daisy: { id: id(42), code: '01039', inv: 'c01002' }, // Deduction: 1 intellect, +1 clue on success
  wendy: { id: id(43), code: '01093', inv: 'c01005' }, // Unexpected Courage: 2 wild
}

export async function setup({ engine, debug }) {
  for (const { id: cardId, code, inv } of Object.values(CARD)) {
    await engine.raw(debug.createCard(cardId, code))
    await engine.raw(debug.toHand(cardId, inv))
  }
  await engine.raw(debug.forceTokens(['MinusTwo']))
}

// The seat's own card on its commit list (Daisy's starting hand holds Deductions
// too; any one of them is the same commit).
const commitTile = (seat) => (p) => p.locator(`.skill-test-focus-wrapper .st-commit-hand-list .hybrid-card:has(img[src*="${CARD[seat].code}"])`).first()

// Where the fixed parts of the test screen sit in one window: the title, the verdict's
// slot and the commit row. What comes and goes during the test must not move them.
const FIXED = ['.fs-title', '.st-cause-line', '.st-verdict-slot', '.st-committed-box']
const layoutOf = (c, seat) =>
  c.page(seat).evaluate((sels) => Object.fromEntries(sels.map((s) => {
    const el = document.querySelector(`.skill-test-focus-wrapper ${s}`)
    const r = el?.getBoundingClientRect()
    // Scroll taken out: a short screen scrolls the test, and a scroll clamped when the question
    // changes moves everything alike; what is checked is the layout.
    let scrolled = 0
    for (let a = el?.parentElement; a; a = a.parentElement) scrolled += a.scrollTop
    return [s, r ? [Math.round(r.left), Math.round(r.top + scrolled)] : null]
  })), FIXED)
let layoutAtCommit = null
// Where each card of the commit grid sits, by its image (the duplicate copy of a card gets its
// own entry by order), from the grid's corner: what must not move when one card goes in.
const slotPlaces = (c, seat) =>
  c.page(seat).evaluate(() => {
    const seen = {}
    return Object.fromEntries([...document.querySelectorAll('.skill-test-focus-wrapper .st-commit-slot')].map((el) => {
      const src = el.querySelector('img')?.getAttribute('src')?.match(/(\d{5}[a-z]?)/)?.[1] ?? '?'
      const n = (seen[src] = (seen[src] ?? 0) + 1)
      // Measured from the grid itself: a tap may scroll the screen, which moves the grid, not a card in it.
      const r = el.getBoundingClientRect()
      const g = el.parentElement.getBoundingClientRect()
      return [`${src}#${n}`, [Math.round(r.left - g.left), Math.round(r.top - g.top)]]
    }))
  })

export const steps = [
  {
    name: "Roland's turn: every window names Roland",
    run: (c) => c.decides('roland'),
  },
  {
    name: 'Roland: Investigate → basic investigation of the Study; the intellect test in every window, each seat offered its card',
    run: async (c) => {
      await investigate(c, 'roland')
      await everyWindow(c, 'the intellect test', (s) => surface(s, 'skillTest'))
      await agreeEverywhere(c)
      await c.until("each seat's card on its commit list", async () => {
        const counts = await Promise.all(c.names.map((n) => commitTile(n)(c.page(n)).count()))
        return counts.every((k) => k === 1) || JSON.stringify(counts)
      })
    },
  },
  {
    name: 'Roland commits Perception → every window shows it committed; in his window no card of the grid moved (AGENTS.md, Screen rules: no shift)',
    run: async (c) => {
      const before = await slotPlaces(c, 'roland')
      await answerCard(c, 'roland', commitTile('roland'))
      await committedEverywhere(c, ['01090'])
      const after = await slotPlaces(c, 'roland')
      const moved = Object.keys(before).filter((k) => after[k] && JSON.stringify(after[k]) !== JSON.stringify(before[k]))
      if (moved.length) throw new Error(`commit grid moved: ${moved.map((k) => `${k} ${JSON.stringify(before[k])} → ${JSON.stringify(after[k])}`).join(', ')}`)
      return `${Object.keys(before).length} cards, none moved`
    },
  },
  {
    name: "Daisy commits Deduction to Roland's test → both in every window; Daisy's reload keeps both",
    shot: 'two-committed',
    run: async (c) => {
      await answerCard(c, 'daisy', commitTile('daisy'))
      await committedEverywhere(c, ['01090', '01039'])
      await c.reloadSame('daisy')
      await committedEverywhere(c, ['01090', '01039'])
    },
  },
  {
    name: 'Wendy commits Unexpected Courage → three everywhere; she takes it back → two everywhere, skill value 6 (3 + 2 + 1) in every window',
    run: async (c) => {
      await answerCard(c, 'wendy', commitTile('wendy'))
      await committedEverywhere(c, ['01090', '01039', '01093'])
      await answerCard(c, 'wendy', (p) => p.locator('.skill-test-focus-wrapper .st-commit-slot--removable .hybrid-card').first())
      await committedEverywhere(c, ['01090', '01039'])
      // The skill value counts what is committed: 3 + 2 (Perception) + 1 (Deduction).
      await c.until('skill value 6 in every window', async () => {
        const v = await Promise.all(c.names.map((n) => c.page(n).locator('.skill-test-focus-wrapper .st-stat-number--skill').innerText()))
        return v.every((x) => x.trim() === '6') || JSON.stringify(v)
      })
      const wendy = (await c.engine.get()).investigators.c01005
      return expectEngine(c, 'Unexpected Courage back in Wendy\'s hand', wendy.hand.some((h) => (h.contents?.id ?? h.id) === CARD.wendy.id), true)
    },
  },
  {
    name: "The test shows no bag, only the odds on request (the head's ⋯ menu); Roland asks → the chance shows in his window only",
    run: async (c) => {
      const bags = await Promise.all(c.names.map((n) => c.page(n).locator('.skill-test-focus-wrapper .token-preview').count()))
      if (bags.some(Boolean)) throw new Error(`the bag's tokens show in the test: ${JSON.stringify(bags)}`)
      const chip = (n) => c.page(n).locator('.skill-test-focus-wrapper .st-odds-chip')
      // The odds are in the head's ⋯ menu: open it in every window to read the chip there.
      for (const n of c.names) await c.press(c.page(n).locator('.skill-test-focus-wrapper .st-tools__toggle'))
      await chip('roland').click()
      await c.until("the odds in Roland's window only", async () => {
        const texts = await Promise.all(c.names.map((n) => chip(n).innerText()))
        const shown = texts.map((x) => /성공 확률 \d+%/.test(x))
        return shown.every((v, i) => v === (c.names[i] === 'roland')) || JSON.stringify(texts)
      })
      const odds = (await chip('roland').innerText()).trim()
      // Shut the menus again: an open menu lies over the cause sentence.
      for (const n of c.names) await c.press(c.page(n).locator('.skill-test-focus-wrapper .st-tools__toggle'))
      layoutAtCommit = Object.fromEntries(await Promise.all(c.names.map(async (n) => [n, await layoutOf(c, n)])))
      return odds
    },
  },
  {
    name: 'Roland starts the test (forced −2): 3 + 2 + 1 − 2 = 4 vs 2 → success stamp by 2 in every window',
    shot: 'result',
    run: async (c) => {
      await c.answer('roland', '.skill-test-focus-wrapper .st-primary-btn')
      await everyWindow(c, 'the success stamp', (s) => s.testResult === 'success')
      const margins = await Promise.all(c.names.map((n) => c.page(n).locator('.st-result-stamp__margin').innerText()))
      if (margins.some((m) => !m.includes('2'))) throw new Error(`the stamp's margin does not say 2 everywhere: ${JSON.stringify(margins)}`)
      // The commit window closed (hand cards gone), the token and the verdict came: the
      // title, the verdict's slot and the commit row stay where they were.
      for (const n of c.names) {
        const now = await layoutOf(c, n)
        const moved = FIXED.filter((s) => JSON.stringify(now[s]) !== JSON.stringify(layoutAtCommit[n][s]))
        if (moved.length) throw new Error(`${n}: moved ${moved.map((s) => `${s} ${JSON.stringify(layoutAtCommit[n][s])} → ${JSON.stringify(now[s])}`).join(', ')}`)
      }
      return `margin: ${margins[0].replace(/\s+/g, ' ')}; title, verdict slot and commit row unmoved in every window`
    },
  },
  {
    // Ordering what the results set off is asked once they apply (ST.7), where the test
    // screen has stepped aside: on the plain choice screen, as outside a test.
    name: 'Roland applies it → the test screen steps aside and he orders the investigation before Perception\'s draw on the choice screen',
    run: async (c) => {
      const hand = (await c.engine.get()).investigators.c01001.hand.length
      await c.answer('roland', '.skill-test-focus-wrapper .st-primary-btn')
      const option = (p) => p.locator('.fs button', { hasText: '단서 발견' })
      await c.until("the result order on Roland's choice screen", async () => (await option(c.page('roland')).count()) === 1 || 'not offered')
      const shown = await c.read('roland')
      if (surface(shown, 'skillTest')) throw new Error('the test screen is still up while its results apply')
      await c.answer('roland', option)
      return `Roland's hand before: ${hand}`
    },
  },
  {
    name: 'Roland has 2 clues (Deduction adds one) and drew a card (Perception); the committed cards are discarded; every window is back on his turn',
    shot: 'after',
    run: async (c) => {
      const g = await c.until('the engine to finish the test', async () => {
        const g = await c.engine.get()
        return g.skillTest == null ? g : `test still on; asked: ${JSON.stringify(g.question).slice(0, 300)}`
      }, 30000)
      await c.decides('roland', 30000)
      for (const n of c.names) await c.until(`${n} to settle with no focus screen`, async () => (await c.settled(n)).surfaces.length === 0 || 'a focus screen is up', 30000)
      const discarded = (seat) => g.investigators[CARD[seat].inv].discard.some((d) => d.cardCode === `c${CARD[seat].code}`)
      return expectEngine(c, 'Roland clues, hand / discarded: Perception, Deduction, Unexpected Courage',
        `${tokens(g.investigators.c01001, 'Clue')}, ${g.investigators.c01001.hand.length} / ${discarded('roland')}, ${discarded('daisy')}, ${discarded('wendy')}`, '2, 6 / true, true, false')
    },
  },
]
