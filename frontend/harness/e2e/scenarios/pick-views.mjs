// Every card to choose is pressed twice (AGENTS.md, Screen rules: one press): its card view, then
// 선택 there -- in a question's own card choices (13 of them: a plain grid, no filters), in a card
// pool (Joe Diamond's hunch deck) and in a discard pile. A searched card that cannot be chosen
// opens its view too, to read, with 닫기 alone. The questions are the engine's own shapes, asked
// raw (no decks in the fixture reach them), so each choice carries no messages.
import { id, answerCard } from '../steps.mjs'

export const fixture = 'gathering-3p.json'

const R = 'c01001'
const PFTW = id(971) // Prepared for the Worst: the top 9 cards, a Weapon to draw
const CODES = ['01020', '01086', '01016', '01021', '01017', '01030', '01087', '01022', '01024', '01023', '01018', '01025', '01088']
const DISCARD = CODES.slice(0, 5).map((code, i) => [id(700 + i), code])

export async function setup({ engine, debug }) {
  await engine.raw(debug.createCard(PFTW, '02184'))
  await engine.raw(debug.toHand(PFTW, R))
  await engine.raw(debug.investigatorTokens(R, 'Resource', 5))
}

const roland = async (c) => Object.values((await c.engine.get()).investigators).find((i) => i.id === R)
// A second either side: a question put right on the last answer, or answered at once, reads to the
// recorder as a flicker.
const ask = async (c, label, question) => {
  await c.sleep(1200)
  await c.engine.raw({ tag: 'Ask', contents: [(await roland(c)).playerId, { tag: 'QuestionLabel', label, card: null, question }] })
  await c.sleep(1200)
}
const pick = (cardId) => ({ tag: 'TargetLabel', target: { tag: 'CardIdTarget', contents: cardId }, messages: [] })

// Press a card: its view opens with exactly these buttons. Left open, or closed with 닫기.
async function view(c, name, selector, buttons, { close = true } = {}) {
  const p = c.page('roland')
  await p.locator(selector).first().waitFor({ timeout: 20000 })
  await c.press(p.locator(selector).first())
  await c.until(`${name}: the card view`, async () => (await p.locator('[data-card-sheet]').count()) === 1 || 'no view', 5000)
  const seen = await p.evaluate(() => [...document.querySelectorAll('[data-card-sheet] .card-sheet__actions button')].map((b) => b.innerText.trim()))
  if (JSON.stringify(seen) !== JSON.stringify(buttons)) throw new Error(`${name}: buttons ${JSON.stringify(seen)}`)
  const pos = await p.locator('[data-card-sheet] .card-sheet__pos').allTextContents()
  await c.shot(`${name}-view`, ['roland'])
  if (close) await c.press(p.locator('[data-card-sheet] .card-sheet__close'))
  return `${name}: ${seen.join(' / ')} ${pos}`
}
const choose = (c) => c.answer('roland', (p) => p.locator('[data-card-sheet] .card-sheet__action').first())

export const steps = [
  {
    name: 'A search: a card that cannot be chosen is read (닫기 alone), one that can has 선택; closing answers nothing',
    shot: 'search',
    run: async (c) => {
      await c.decides('roland')
      await answerCard(c, 'roland', (p) => p.locator('img.card--can-interact.in-hand[src*="02184"]').first())
      const before = (await c.engine.get()).scenarioSteps
      const notes = [
        await view(c, 'unpickable', '.searched-card .card:not(.card--can-interact)', ['닫기']),
        await view(c, 'pickable', '.searched-card .card--can-interact', ['선택', '닫기']),
      ]
      if ((await c.engine.get()).scenarioSteps !== before) throw new Error('closing a card view answered')
      await view(c, 'picked', '.searched-card .card--can-interact', ['선택', '닫기'], { close: false })
      await choose(c)
      return notes
    },
  },
  {
    name: '13 cards named by the question: one grid with no filters, a press opens the view',
    run: async (c) => {
      await ask(c, '$cards.label.eldritchBrand5.chooseCard', { tag: 'ChooseOne', choices: CODES.map((x) => ({ tag: 'CardLabel', cardCode: `c${x}`, flippable: false, messages: [] })) })
      const p = c.page('roland')
      await p.locator('.gc-card-grid').waitFor({ timeout: 20000 })
      await c.shot('labels', ['roland'])
      const n = await p.locator('.gc-card-grid > *').count()
      if (n !== CODES.length || (await p.locator('.card-picker').count())) throw new Error(`${n} cards, or the filtered picker`)
      const note = await view(c, 'label', '.gc-card-grid > *', ['선택', '닫기'], { close: false })
      await choose(c)
      return note
    },
  },
  {
    name: 'A card pool: a candidate goes in from its view, not on the press',
    run: async (c) => {
      const cards = (await roland(c)).deck.slice(0, 6).map((d) => (d.contents ? d : { tag: 'PlayerCard', contents: d }))
      await c.engine.raw({ tag: 'FocusCards', contents: cards })
      await ask(c, '$cards.label.joeDiamond.chooseHunchCards', { tag: 'ChooseN', amount: 3, choices: cards.map((d) => pick(d.contents.id)) })
      const p = c.page('roland')
      await p.locator('.pool-candidate .card').first().waitFor({ timeout: 20000 })
      await c.shot('pool', ['roland'])
      const squashed = await p.evaluate(() => [...document.querySelectorAll('.pool-candidate .card')].map((e) => e.offsetWidth / e.offsetHeight).filter((r) => r > 0.8))
      if (squashed.length) throw new Error(`squashed cards, width / height ${squashed}`)
      const note = await view(c, 'pool', '.pool-candidate .card', ['선택', '닫기'])
      if ((await p.locator('.pool-candidate').count()) !== 6) throw new Error('the press picked the card')
      await view(c, 'pool-picked', '.pool-candidate .card', ['선택', '닫기'], { close: false })
      await choose(c)
      await c.until('the pick taken', async () => (await p.locator('.pool-candidate').count()) === 5 || 'still 6 candidates')
      await c.engine.raw({ tag: 'UnfocusCards' })
      return note
    },
  },
  {
    name: 'A discard pile: a card to choose is chosen from its view; another is only read',
    run: async (c) => {
      for (const [cardId, code] of DISCARD) {
        await c.engine.raw({ tag: 'CreateCard', contents: [cardId, code] })
        await c.engine.raw({ tag: 'DebugMoveCard', contents: [cardId, { tag: 'DebugCardDiscard' }] })
      }
      await ask(c, '$investigator.discards', { tag: 'ChooseOne', choices: DISCARD.slice(0, 3).map(([cardId]) => pick(cardId)) })
      const notes = [
        await view(c, 'discard', '.card-row .card--can-interact', ['선택', '닫기']),
        await view(c, 'discard-read', '.card-row .discard .card', ['닫기']),
      ]
      await view(c, 'discard-picked', '.card-row .card--can-interact', ['선택', '닫기'], { close: false })
      await choose(c)
      await c.until('the question answered', async () => (await c.page('roland').locator('.card-row .card--can-interact').count()) === 0 || 'still asked')
      return notes
    },
  },
]
