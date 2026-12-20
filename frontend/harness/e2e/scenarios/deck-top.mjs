// The deck's revealed top card (Norman Withers, Montmartre 209: here a debug effect gives Roland
// "the top card of your deck is revealed" and "you may play it"). Its original is the deck: the
// deck rings and carries no Play or ability button; a press lists the deck with the top card
// pinned at its head (the rest sorted, read only, without it), and a press on that card
// plays it (a click at once; a tap opens its card view, whose 플레이 does).
import { id } from '../steps.mjs'
import { debug } from '../engine.mjs'

export const fixture = 'gathering-3p.json'
const FLASH = id(99)
const mod = (type) => ({ source: { tag: 'GameSource' }, type, activeDuringSetup: false, card: null })

export async function setup({ engine }) {
  await engine.raw(debug.createCard(FLASH, '01087'))
  await engine.raw({ tag: 'DebugMoveCard', contents: [FLASH, { tag: 'DebugCardDeck', contents: [{ tag: 'InvestigatorDeck', contents: 'c01001' }, 'DebugDeckTop'] }] })
  await engine.raw({
    tag: 'CreateWindowModifierEffect',
    contents: [
      { tag: 'EffectPhaseWindow' },
      { tag: 'EffectModifiers', contents: [mod({ tag: 'TopCardOfDeckIsRevealed' }), mod({ tag: 'CanPlayTopOfDeck', contents: { tag: 'AnyCard' } })] },
      { tag: 'GameSource' },
      { tag: 'InvestigatorTarget', contents: 'c01001' },
    ],
  })
  await engine.raw(debug.investigatorTokens('c01001', 'Resource', 5))
}

// The deck as the seat's own window draws it (on a phone, inside the portrait's sheet).
async function deck(c) {
  const p = c.page('roland')
  if (c.touch && !(await p.locator('.hud--phone-open').count())) await c.press(p.locator('.hud-phone-toggle').first())
  return p.locator('.bdd-player-piles .top-of-deck img.deck').first()
}
const pinned = (p) => p.locator(`.card-row-pinned .card-container[data-index="${FLASH}"] img.card`).first()

export const steps = [
  { name: "Roland's turn", run: (c) => c.decides('roland') },
  {
    name: 'The deck rings, with no Play or ability button on it; a press lists it with Flashlight pinned on top, lit',
    shot: 'list',
    run: async (c) => {
      const p = c.page('roland')
      const d = await deck(c)
      await c.until('the deck to ring', async () => (await d.evaluate((el) => el.classList.contains('deck--can-interact'))) || 'not lit')
      const buttons = await p.locator('.bdd-player-piles .top-of-deck button:not(.deck-draw-plus), .bdd-player-piles .top-of-deck .button').count()
      if (buttons) throw new Error(`${buttons} buttons on the deck`)
      await c.press(d)
      await c.until('the pinned top card', async () => (await pinned(p).count()) === 1 || 'not pinned')
      if (!(await pinned(p).evaluate((el) => el.classList.contains('card--can-interact')))) throw new Error('the top card is not lit')
      const twice = await p.locator(`.card-row-cards .card-container[data-index="${FLASH}"]`).count()
      if (twice) throw new Error('the pinned card is listed again below')
      await c.sleep(600) // the list fades in over the sheet
      return (await p.locator('.card-row-pinned__label').innerText()).trim()
    },
  },
  {
    name: 'A press on the pinned card plays Flashlight from the top of the deck (a finger through its card view: 플레이)',
    run: async (c) => {
      if (c.touch) {
        const p = c.page('roland')
        await c.press(pinned(p))
        const action = p.locator('[data-card-sheet] .card-sheet__action')
        await action.first().waitFor({ timeout: 5000 })
        const buttons = (await action.allInnerTexts()).map((b) => b.trim())
        if (buttons.length !== 1 || !buttons[0].startsWith('플레이')) throw new Error(`the card view offers ${JSON.stringify(buttons)}`)
        await c.answer('roland', () => action.first())
      } else await c.answer('roland', pinned)
      await c.until('Flashlight in play', async () => {
        const a = Object.values((await c.engine.get()).assets).find((x) => x.cardId === FLASH)
        return (a && a.placement.tag === 'InPlayArea') || JSON.stringify(a?.placement ?? 'not in play')
      }, 20000)
      return 'played from the top of the deck'
    },
  },
]
