// A muted hand card on the board, outside any window: Roland holds Lucky!, muted. The card in
// his hand carries 🔕 and the HUD's 🔕 list names it. A finger opens the card's view and
// turns it back on there (다시 묻기); a mouse does it from the HUD's list.
import { id } from '../steps.mjs'

export const fixture = 'gathering-3p.json'
const LUCKY = id(991)
export async function setup({ engine, debug }) {
  for (const m of [
    debug.createCard(LUCKY, '01080'),
    debug.toHand(LUCKY, 'c01001'),
    { tag: 'SetCardOption', contents: ['c01001', 'c01080', 'uiMuted', true] }, // the frontend's own mute (MUTE_OPTION)
  ]) await engine.raw(m)
}

const luckyMuted = async (c) =>
  (await c.engine.get()).investigators.c01001.settings.perCardSettings?.c01080?.cardOptions?.uiMuted === true
const luckyInHand = (p) => p.locator(`.card-container[data-index="${LUCKY}"]`).first()

export const steps = [
  {
    name: 'the muted card carries 🔕 in the hand, and the HUD lists it',
    run: async (c) => {
      const p = c.page('roland')
      await c.until('Lucky! marked in the hand', async () => ((await luckyInHand(p).locator('.hand-card-muted').count()) ? true : 'no mark'), 15000)
      if (c.touch) await c.press(p.locator('.hud-phone-toggle').first())
      const chip = p.locator('.investigator-hud-dock .muted-chip').first()
      await c.until('the HUD 🔕 chip', async () => ((await chip.isVisible()) ? true : 'no chip'), 5000)
      await p.screenshot({ path: `${c.outDir}/hand.png` })
      if (c.touch) await c.press(p.locator('.hud-phone-toggle').first())
      return 'marked and listed'
    },
  },
  {
    name: 'turned back on: from the card view on touch, from the HUD list with a mouse',
    run: async (c) => {
      const p = c.page('roland')
      if (c.touch) {
        await c.press(luckyInHand(p).locator('img.card'))
        const btn = p.locator('[data-card-sheet] .card-sheet__action', { hasText: '다시 묻기' })
        await c.until('다시 묻기 in the card view', async () => ((await btn.count()) ? true : 'no button'), 5000)
        await p.screenshot({ path: `${c.outDir}/sheet.png` })
        await c.press(btn)
      } else {
        await c.press(p.locator('.investigator-hud-dock .muted-chip').first())
        const row = p.locator('.muted-list__row', { hasText: '요행' })
        await c.until('Lucky! in the list', async () => ((await row.count()) ? true : 'not listed'), 5000)
        await p.screenshot({ path: `${c.outDir}/list.png` })
        await c.press(row.locator('.muted-list__unmute'))
      }
      await c.until('Lucky! asked again', async () => (!(await luckyMuted(c)) ? true : 'still muted'), 10000)
      await c.until('the mark gone', async () => ((await luckyInHand(p).locator('.hand-card-muted').count()) === 0 ? true : 'still marked'), 5000)
      return 'unmuted'
    },
  },
]
