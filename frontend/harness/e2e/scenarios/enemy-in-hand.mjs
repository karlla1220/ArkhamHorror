// An enemy in an investigator's hand (Hidden, as Nyarlathotep's forms and Brown Jenkin go): it
// stands in the hand's fan as a hand card does (same layout width, its slot carrying the fan's
// style), with no ability button or menu on it. Pressed with a finger, it opens its card view, as
// a place does; nothing is lit when it offers nothing. Roland's reload shows the same.
// Ghoul Minion is drawn and engages Roland; then the engine is told to put it in his hand.
import { id } from '../steps.mjs'
import { debug } from '../engine.mjs'

export const fixture = 'gathering-3p.json'

const GHOUL = id(91)

export async function setup({ engine }) {
  await engine.raw(debug.createCard(GHOUL, '01160'))
  await engine.raw(debug.toEncounterTop(GHOUL))
}

const ghoul = async (c) => Object.values((await c.engine.get()).enemies).find((e) => e.cardId === GHOUL)

const inFan = (c) =>
  c.page('roland').evaluate((cardId) => {
    const slot = document.querySelector(`.hand-fan > .card-container[data-index="${cardId}"]`)
    if (!slot) return 'not in the fan'
    const card = slot.querySelector('.enemy .card, img.card')
    const other = document.querySelector('.hand-fan > .card-container .card.in-hand')
    if (!card || !other) return 'no enemy card or hand card'
    return {
      width: card.offsetWidth, handWidth: other.offsetWidth,
      fanStyle: (slot.getAttribute('style') ?? '').includes('--fan-dx'),
      lit: card.classList.contains('enemy--can-interact'),
      buttons: slot.querySelectorAll('.button, .abilities-menu').length,
    }
  }, GHOUL)

export const steps = [
  {
    name: "Roland's turn: every window names Roland",
    run: (c) => c.decides('roland'),
  },
  {
    name: 'Roland draws Ghoul Minion; the engine puts it hidden in his hand',
    run: async (c) => {
      await c.engine.raw(debug.drawEncounter('c01001'))
      await c.until('Ghoul Minion drawn', async () => !!(await ghoul(c)) || 'not yet', 20000)
      for (const n of c.names) {
        const ok = c.page(n).locator('.crf-backdrop .crf-continue-btn')
        await c.until(`${n}'s reveal`, async () => (await ok.count()) > 0 || 'no reveal', 20000)
        await c.press(ok.first())
        if (!c.touch) await c.page(n).mouse.move(2, 898)
      }
      const e = await ghoul(c)
      await c.engine.raw({ tag: 'PlaceEnemy', contents: [e.id, { tag: 'HiddenInHand', contents: 'c01001' }] })
      await c.until('Ghoul Minion hidden in Roland\'s hand', async () => {
        const p = (await ghoul(c))?.placement
        return (p?.tag === 'HiddenInHand' && p.contents === 'c01001') || JSON.stringify(p)
      })
      return c.decides('roland')
    },
  },
  {
    name: "It stands in Roland's fan as a hand card does: same width, the fan's style, no ability button, not lit",
    shot: 'in-hand',
    run: async (c) => {
      await c.until('the flight to the hand to end', async () =>
        !(await c.page('roland').evaluate(() => document.documentElement.matches(':active-view-transition'))) || 'in flight')
      const got = await c.until('Ghoul Minion in the fan', async () => {
        const f = await inFan(c)
        if (typeof f === 'string') return f
        return (Math.abs(f.width - f.handWidth) <= 2 && f.fanStyle && f.buttons === 0 && !f.lit) || JSON.stringify(f)
      }, 20000)
      return `width ${got.width} (a hand card ${got.handWidth}), fan style, nothing lit`
    },
  },
  {
    name: "Roland's reload shows the same",
    run: (c) => c.reloadSame('roland'),
  },
  {
    name: 'A finger: a press on it opens its card view, which closes with 닫기',
    run: async (c) => {
      if (!c.touch) return 'mouse: the hover overlay reads it'
      const p = c.page('roland')
      const card = (q) => q.locator(`.hand-fan > .card-container[data-index="${GHOUL}"] .enemy .card`).first()
      await c.press(card(p))
      const sheet = p.locator('[data-card-sheet]')
      await c.until('its card view', async () => (await sheet.count()) > 0 || 'no card view')
      await c.press(p.locator('[data-card-sheet] .card-sheet__close').first())
      await c.until('the card view closed', async () => (await sheet.count()) === 0 || 'still open')
      return 'card view opened and closed'
    },
  },
]
