// A card to choose (AGENTS.md, Screen rules: one press): a tap opens its card view, then 선택
// there; a click, the mouse having read it by hovering, chooses at once, and does nothing on a card
// that cannot be chosen -- in a question's own card choices (13 of them: a grid under one line of filter), in a
// card pool (Joe Diamond's hunch deck) and in a discard pile. A searched card that cannot be chosen
// opens its view too, to read, with 닫기 alone; the ones that can stand first, and the rest fold
// when all are more than one screen (12). The questions are the engine's own shapes, asked
// raw (no decks in the fixture reach them), so each choice carries no messages.
import { id, answerCard } from '../steps.mjs'

export const fixture = 'gathering-3p.json'

const R = 'c01001'
const PFTW = id(971) // Prepared for the Worst: the top 9 cards, a Weapon to draw
const LIBRARIAN = id(972) // Research Librarian: a Tome from the whole deck
const TOMES = [[id(973), '01031'], [id(974), '01035']]
const CODES = ['01020', '01086', '01016', '01021', '01017', '01030', '01087', '01022', '01024', '01023', '01018', '01025', '01088']
const DISCARD = CODES.slice(0, 5).map((code, i) => [id(700 + i), code])

export async function setup({ engine, debug }) {
  await engine.raw(debug.createCard(PFTW, '02184'))
  await engine.raw(debug.toHand(PFTW, R))
  await engine.raw(debug.createCard(LIBRARIAN, '01032'))
  await engine.raw(debug.toHand(LIBRARIAN, R))
  for (const [cardId, code] of TOMES) {
    await engine.raw(debug.createCard(cardId, code))
    await engine.raw({ tag: 'DebugMoveCard', contents: [cardId, { tag: 'DebugCardDeck', contents: [{ tag: 'InvestigatorDeck', contents: R }, 'DebugDeckBottom'] }] })
  }
  await engine.raw(debug.investigatorTokens(R, 'Resource', 8))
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

let picked = null // the card the last view() was about: a mouse's choose clicks it

// Press a card: its view opens with exactly these buttons. Left open, or closed with 닫기. A mouse
// has no view: hovering shows the card whole, and clicking one that cannot be chosen does nothing.
async function view(c, name, selector, buttons, { close = true } = {}) {
  const p = c.page('roland')
  await p.locator(selector).first().waitFor({ timeout: 20000 })
  if (!c.touch) {
    await p.locator(selector).first().hover()
    await p.locator('.card-overlay').first().waitFor({ timeout: 5000 })
    await c.shot(`${name}-hover`, ['roland'])
    if (!buttons.includes('선택')) {
      const before = (await c.engine.get()).scenarioSteps
      await c.press(p.locator(selector).first())
      await c.sleep(600)
      if ((await p.locator('[data-card-sheet]').count()) || (await c.engine.get()).scenarioSteps !== before) throw new Error(`${name}: a click did something`)
    }
    picked = (q) => q.locator(selector).first()
    return `${name}: the hover overlay`
  }
  await c.press(p.locator(selector).first())
  await c.until(`${name}: the card view`, async () => (await p.locator('[data-card-sheet]').count()) === 1 || 'no view', 5000)
  const seen = await p.evaluate(() => [...document.querySelectorAll('[data-card-sheet] .card-sheet__actions button')].map((b) => b.innerText.trim()))
  if (JSON.stringify(seen) !== JSON.stringify(buttons)) throw new Error(`${name}: buttons ${JSON.stringify(seen)}`)
  const pos = await p.locator('[data-card-sheet] .card-sheet__pos').allTextContents()
  await c.shot(`${name}-view`, ['roland'])
  if (close) await c.press(p.locator('[data-card-sheet] .card-sheet__close'))
  return `${name}: ${seen.join(' / ')} ${pos}`
}
const choose = (c) => c.answer('roland', c.touch ? (p) => p.locator('[data-card-sheet] .card-sheet__action').first() : picked)

export const steps = [
  {
    name: 'A search: a card that cannot be chosen is read (닫기 alone), one that can has 선택; closing answers nothing',
    shot: 'search',
    run: async (c) => {
      await c.decides('roland')
      await answerCard(c, 'roland', (p) => p.locator('img.card--can-interact.in-hand[src*="02184"]').first())
      const before = (await c.engine.get()).scenarioSteps
      const p = c.page('roland')
      await p.locator('.group--rest .searched-card').first().waitFor({ timeout: 20000 })
      const chips = await p.locator('.searched-cards .group-chip').allInnerTexts()
      if (await p.locator('.rest-fold, .card-filter').count()) throw new Error('nine cards folded or filtered')
      const notes = [
        chips.join(' | ').replace(/\s+/g, ' '),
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
    name: 'A whole deck searched for 2 Tomes: they stand alone on top, the rest folded under them; unfolded, each can be read',
    run: async (c) => {
      const p = c.page('roland')
      await c.sleep(1500)
      await answerCard(c, 'roland', (q) => q.locator('img.card--can-interact.in-hand[src*="01032"]').first())
      await c.answer('roland', (q) => q.locator('.trigger-window-stage .wide-tile').first())
      await p.locator('.rest-fold').waitFor({ timeout: 20000 })
      await c.shot('deck', ['roland'])
      const cards = p.locator('.searched-card .card')
      const folded = await cards.count()
      if (folded !== 2 || (await p.locator('.searched-card .card--can-interact').count()) !== 2) throw new Error(`${folded} cards while folded`)
      // Three a row on a phone: the question's own rule for a card (10.71vw) must not reach these.
      const width = await cards.first().evaluate((e) => e.offsetWidth)
      if (width < 80) throw new Error(`a found card is ${width}px wide`)
      await c.press(p.locator('.rest-fold'))
      await c.shot('deck-unfolded', ['roland'])
      const all = await cards.count()
      if (all <= 12 || (await p.locator('.group--rest .card--can-interact').count())) throw new Error(`${all} cards unfolded, or one to choose among the rest`)
      const note = await view(c, 'deck-read', '.group--rest .card', ['닫기'])
      await view(c, 'deck-pick', '.group--choose .card', ['선택', '닫기'], { close: false })
      await choose(c)
      return [`2 of ${all}`, note]
    },
  },
  {
    name: '13 cards named by the question: one grid, one line of filter (type, name), a press opens the view',
    run: async (c) => {
      await ask(c, '$cards.label.eldritchBrand5.chooseCard', { tag: 'ChooseOne', choices: CODES.map((x) => ({ tag: 'CardLabel', cardCode: `c${x}`, flippable: false, messages: [] })) })
      const p = c.page('roland')
      await p.locator('.gc-card-grid').waitFor({ timeout: 20000 })
      await c.shot('labels', ['roland'])
      const n = await p.locator('.gc-card-grid > *').count()
      if (n !== CODES.length || (await p.locator('.card-picker').count())) throw new Error(`${n} cards, or the collection's picker`)
      const left = async () => p.locator('.gc-card-grid > *').count()
      const filter = p.locator('.card-filter button')
      await c.press(filter.filter({ hasText: '이벤트' }))
      const events = await left()
      await c.sleep(400)
      const on = await p.locator('.card-filter [aria-pressed="true"]').allInnerTexts()
      if (on.join() !== '이벤트') throw new Error(`lit: ${on}`)
      await c.shot('labels-events', ['roland'])
      await c.press(filter.filter({ hasText: '전체' }))
      await c.press(p.locator('.card-filter__search'))
      await p.locator('.card-filter input').fill('마체테')
      await c.until('one card by name', async () => (await left()) === 1 || `${await left()} cards`)
      await c.press(p.locator('.card-filter__search'))
      if (events !== 4 || (await left()) !== CODES.length) throw new Error(`${events} events; ${await left()} cards with the search closed`)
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
  {
    name: 'Cards in the hand asked for (the grid a mulligan is drawn in): a click chooses, a tap opens the view',
    run: async (c) => {
      const hand = (await roland(c)).hand.map((d) => d.contents?.id ?? d.id)
      await ask(c, '$label.chooseCard', { tag: 'ChooseOne', choices: hand.slice(0, 3).map(pick) })
      const note = await view(c, 'hand', '.target-card-grid .hybrid-card', ['선택', '닫기'], { close: false })
      await choose(c)
      await c.until('the question answered', async () => (await c.page('roland').locator('.target-card-grid').count()) === 0 || 'still asked')
      return note
    },
  },
]
