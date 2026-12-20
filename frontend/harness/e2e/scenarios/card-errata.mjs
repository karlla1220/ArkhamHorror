// A card's errata is read with its text, boxed, on every device: a mouse in the hover overlay,
// a finger in the card view. Endurance (12017) in Roland's hand has one (its print lacks the
// wild icon), whole in the window. Hunter's Instinct (12074) has one too, but the Korean print
// already reads corrected: nothing is said.
import { bringToFanFocus, id } from '../steps.mjs'

export const fixture = 'gathering-3p.json'
const CARDS = [[id(95), '12017'], [id(96), '12074']]

export async function setup({ engine, debug }) {
  for (const [card, code] of CARDS) for (const m of [debug.createCard(card, code), debug.toHand(card, 'c01001')]) await engine.raw(m)
}

const read = async (c, code) => {
  const p = c.page('roland')
  const card = p.locator(`img.card[src*="${code}"]`).first()
  await card.waitFor({ timeout: 20000 })
  if (c.touch) {
    await bringToFanFocus(p, card)
    await c.press(card)
    await p.waitForSelector('[data-card-sheet]')
  } else {
    await p.mouse.move(5, 5)
    await p.waitForSelector('.card-overlay', { state: 'hidden' })
    await card.hover()
    await p.waitForSelector('.card-overlay .card-svg')
  }
  await c.sleep(600)
  return p.locator(c.touch ? '[data-card-sheet] .card-note' : '.card-overlay .card-note')
}

export const steps = [
  {
    name: "Endurance's errata is boxed with its text, whole in the window",
    run: async (c) => {
      const p = c.page('roland')
      const note = await read(c, '12017')
      const text = await note.innerText({ timeout: 5000 })
      await p.screenshot({ path: `${c.outDir}/errata.png` })
      if (!/정오표/.test(text) || !/만능 아이콘/.test(text)) throw new Error(text)
      const box = await note.boundingBox()
      const { height } = p.viewportSize()
      if (box.y < 0 || box.y + box.height > height) throw new Error(`cut: ${Math.round(box.y)}-${Math.round(box.y + box.height)} of ${height}`)
      if (c.touch) await c.press(p.locator('.card-sheet__close').last())
      return text.replace(/\n/g, ' ')
    },
  },
  {
    name: "Hunter's Instinct, whose Korean print is already corrected, shows none",
    run: async (c) => {
      if (await (await read(c, '12074')).count()) throw new Error('an errata box')
    },
  },
]
