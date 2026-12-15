// Settings › Cards lists every card of the investigator worth a mute, ahead of any window (a
// mouse's only way to mute one beforehand). Roland has Lucky! muted and Guard Dog in hand. The
// HUD's 🔇 list links there; Guard Dog is checked (muted) and Lucky! unchecked, and the engine
// holds both.
import { id } from '../steps.mjs'

export const fixture = 'gathering-3p.json'
const LUCKY = id(995)
const DOG = id(996)
export async function setup({ engine, debug }) {
  for (const m of [
    debug.createCard(LUCKY, '01080'),
    debug.toHand(LUCKY, 'c01001'),
    debug.createCard(DOG, '01021'),
    debug.toHand(DOG, 'c01001'),
    { tag: 'SetCardOption', contents: ['c01001', 'c01080', 'uiMuted', true] }, // the frontend's own mute (MUTE_OPTION)
  ]) await engine.raw(m)
}

const muted = async (c, code) =>
  (await c.engine.get()).investigators.c01001.settings.perCardSettings?.[code]?.cardOptions?.uiMuted === true
const row = (p, name) => p.locator('.mute-settings__row', { hasText: name })

export const steps = [
  {
    name: "the HUD's 🔇 list links to Settings › Cards, which lists the deck's reactions and fast cards",
    run: async (c) => {
      const p = c.page('roland')
      if (c.touch) await c.press(p.locator('.hud-phone-toggle').first())
      const chip = p.locator('.investigator-hud-dock .muted-chip').first()
      await c.until('the HUD 🔇 chip', async () => ((await chip.isVisible()) ? true : 'no chip'), 15000)
      await c.press(chip)
      await c.press(p.locator('.muted-list__more').first())
      await c.until('the muted-cards settings', async () => ((await p.locator('.mute-settings').isVisible()) ? true : 'not shown'), 5000)
      await c.until('the 🔇 list closed', async () => ((await p.locator('.muted-list').count()) === 0 ? true : 'still open'), 3000)
      const names = await p.locator('.mute-settings__name').allInnerTexts()
      for (const n of ['요행', '경비견', '로랜드 뱅크스']) if (!names.includes(n)) throw new Error(`${n} not listed: ${names.join(', ')}`)
      await p.screenshot({ path: `${c.outDir}/settings.png` })
      return names.join(', ')
    },
  },
  {
    name: 'checking Guard Dog mutes it, unchecking Lucky! asks it again',
    run: async (c) => {
      const p = c.page('roland')
      await c.press(row(p, '경비견').locator('input'))
      await c.until('Guard Dog muted', async () => ((await muted(c, 'c01021')) ? true : 'not yet'), 10000)
      await c.press(row(p, '요행').locator('input'))
      await c.until('Lucky! asked again', async () => (!(await muted(c, 'c01080')) ? true : 'still muted'), 10000)
      return 'both written to the engine'
    },
  },
]
