// A muted hand card on the board, outside any window: Roland holds Lucky!, muted. The card in
// his hand carries 🔕 and the HUD's 🔕 list names it; 다시 묻기 there turns it back on, the
// one way back (muting is done from the window's 🔕▾).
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
      if (c.phone) await c.press(p.locator('.hud-phone-toggle').first())
      const chip = p.locator('.investigator-hud-dock .muted-chip').first()
      await c.until('the HUD 🔕 chip', async () => ((await chip.isVisible()) ? true : 'no chip'), 5000)
      await p.screenshot({ path: `${c.outDir}/hand.png` })
      if (c.phone) await c.press(p.locator('.hud-phone-toggle').first())
      return 'marked and listed'
    },
  },
  {
    name: "turned back on from the HUD's 🔕 list (the one way back, on any device)",
    run: async (c) => {
      const p = c.page('roland')
      if (c.phone) await c.press(p.locator('.hud-phone-toggle').first())
      await c.press(p.locator('.investigator-hud-dock .muted-chip').first())
      const row = p.locator('.mute-list .mute-row', { hasText: '요행' })
      await c.until('Lucky! in the list', async () => ((await row.count()) ? true : 'not listed'), 5000)
      await p.screenshot({ path: `${c.outDir}/list.png` })
      // Muted the old way (uiMuted alone) it is muted in both situations: both bells turn it back on.
      await c.press(row.locator('.mute-scope[data-situation="test"]'))
      await c.until('one bell off', async () => ((await row.locator('.mute-scope[aria-pressed="true"]').count()) === 1 ? true : 'not yet'), 5000)
      await c.press(row.locator('.mute-scope[data-situation="outside"]'))
      if (c.phone) await c.press(p.locator('.hud-phone-toggle').first())
      await c.until('Lucky! asked again', async () => (!(await luckyMuted(c)) ? true : 'still muted'), 10000)
      await c.until('the mark gone', async () => ((await luckyInHand(p).locator('.hand-card-muted').count()) === 0 ? true : 'still marked'), 5000)
      return 'unmuted'
    },
  },
]
