// An ability of a card in a discard pile: Moonstone (after it is discarded from the hand, play it
// from the discard). Its original is the pile: the discard list opens by itself and is the one
// screen (no choice window, no reaction dock), Moonstone lit in it with no ability button under
// it, the window's skip at the list's foot, and the same after a reload. A press on it opens its choices (a mouse: the action
// list beside it; a finger: the card view), and the reaction row plays it.
import { id } from '../steps.mjs'
import { debug } from '../engine.mjs'

export const fixture = 'gathering-3p.json'
const MOON = id(98)

export async function setup({ engine }) {
  await engine.raw(debug.createCard(MOON, '06203'))
  await engine.raw(debug.toHand(MOON, 'c01001'))
  await engine.raw(debug.investigatorTokens('c01001', 'Resource', 5))
}

const card = (p) => p.locator(`.card-row .card-container[data-index="${MOON}"] img.card`).first()
const rows = (c, p) => p.locator(c.touch ? '[data-card-sheet] .card-sheet__action' : '.action-picker-backdrop .wide-tile')

export const steps = [
  { name: "Roland's turn", run: (c) => c.decides('roland') },
  {
    name: 'Moonstone discarded from the hand → the discard list alone: Moonstone lit, no button under it, the skip at its foot',
    shot: 'list',
    run: async (c) => {
      await c.engine.raw({ tag: 'DiscardCard', contents: ['c01001', { tag: 'GameSource' }, MOON] })
      const p = c.page('roland')
      await c.until('the discard list', async () => (await card(p).count()) === 1 || 'no list', 20000)
      const s = (await c.read('roland')).surfaces.map((x) => x.kind)
      if (s.includes('choiceWindow') || s.includes('triggers')) throw new Error(`more than the list: ${s}`)
      if (!(await card(p).evaluate((el) => el.classList.contains('card--can-interact')))) throw new Error('Moonstone not lit')
      const buttons = await p.locator('.card-row .card-container .button').count()
      if (buttons) throw new Error(`${buttons} ability buttons in the list`)
      if (!(await p.locator('.card-row .discard-list-skip').count())) throw new Error('no skip at the foot')
      // A reload shows the same: the list opens from the question, not from having seen the discard.
      // (It also starts the recorder over: the window this debug discard interrupted comes back after it.)
      for (const n of c.names) await c.reloadSame(n)
      return `screens: ${s.join(', ') || 'the list'}; the same after each window's reload`
    },
  },
  {
    name: 'A press on Moonstone opens its choices; the reaction row plays it',
    shot: 'choices',
    run: async (c) => {
      const p = c.page('roland')
      await c.press(card(p))
      await c.until('its choices', async () => (await rows(c, p).count()) >= 1 || 'none')
      await c.answer('roland', () => rows(c, p).first())
      await c.until('Moonstone in play', async () => {
        const a = Object.values((await c.engine.get()).assets).find((x) => x.cardId === MOON)
        return (a && a.placement.tag === 'InPlayArea') || JSON.stringify(a?.placement ?? 'not in play')
      }, 20000)
      return 'played from the discard'
    },
  },
]
