// A hand card that offers something besides being played: Hand Hook fights from the hand by
// discarding itself. A press on it opens its card view on a finger and the action list beside it
// on a mouse, playing it and its fight each a row of their own; no ability button sits on the card. A card with nothing
// but its play is still played by a mouse's press (search-picks: Backpack).
import { id, bringToFanFocus } from '../steps.mjs'
import { debug } from '../engine.mjs'

export const fixture = 'gathering-3p.json'

const HOOK = id(95)
const PRIEST = id(96)

export async function setup({ engine }) {
  await engine.raw(debug.createCard(HOOK, '11082'))
  await engine.raw(debug.toHand(HOOK, 'c01001'))
  await engine.raw(debug.investigatorTokens('c01001', 'Resource', 5))
  // Something to fight: the Ghoul Priest spawns engaged with Roland.
  await engine.raw(debug.createCard(PRIEST, '01116'))
  await engine.raw(debug.placeCard('c01001', PRIEST))
}

const card = (p) => p.locator(`.hand-fan > .card-container[data-index="${HOOK}"] .card.in-hand`)
// A finger's press opens the card view; a mouse's, the action list beside the card (the 대상 시트).
const rows = (c, p) => p.locator(c.touch ? '[data-card-sheet] .card-sheet__action' : '.action-picker-backdrop .wide-tile')

export const steps = [
  {
    name: "Roland's turn: every window names Roland",
    run: (c) => c.decides('roland'),
  },
  {
    name: 'Hand Hook is lit, carries no ability button, and a press opens its choices (a finger: the card view; a mouse: the action list beside it): playing it and its fight, two rows',
    shot: 'card-view',
    run: async (c) => {
      const p = c.page('roland')
      const slot = p.locator(`.hand-fan > .card-container[data-index="${HOOK}"]`)
      const buttons = await slot.locator('.button').count()
      if (buttons) throw new Error(`${buttons} ability buttons on the card`)
      if (!(await card(p).evaluate((el) => el.classList.contains('card--can-interact')))) throw new Error('not lit')
      const steps = (await c.engine.get()).scenarioSteps
      if (c.touch) await bringToFanFocus(p, card(p))
      await c.press(card(p))
      await c.until('its card view', async () => (await rows(c, p).count()) === 2 || `${await rows(c, p).count()} rows`)
      if ((await c.engine.get()).scenarioSteps !== steps) throw new Error('the press acted on its own')
      if (!c.touch && !(await p.locator('.action-picker-backdrop--anchored').count())) throw new Error('the action list is not beside the card')
      const labels = await rows(c, p).allInnerTexts()
      return labels.map((l) => l.replace(/\s+/g, ' ').trim()).join(' | ')
    },
  },
  {
    name: "Its fight row (전투) is its fight: the engine asks Roland which enemy Hand Hook attacks",
    run: async (c) => {
      const p = c.page('roland')
      await c.answer('roland', () => rows(c, p).filter({ hasText: '전투' }).first())
      await c.until('the attack target bar', async () => {
        const s = (await c.read('roland')).surfaces
        return s.some((x) => x.kind === 'targetPrompt' && x.label.includes('주먹 갈고리')) || JSON.stringify(s)
      }, 20000)
      return 'asked for the enemy Hand Hook attacks'
    },
  },
]

