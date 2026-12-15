// Muting from the window that asks (🔕▾ beside its skip, a menu of the window's cards), and turning it back on from the
// skill-test screen's list, where the hand is out of sight. Roland holds Lucky! (not muted);
// his Grasping Hands test fails by 2, so the engine offers Lucky! in its "would fail" window.
// He picks Lucky! from 🔕▾: Lucky! is muted in the engine and the window passes without another click.
// The header's 🔕 list then names Lucky!, and 다시 묻기 there turns it back on.
import { id, surface, everyWindow } from '../steps.mjs'

export const fixture = 'gathering-3p.json'
const LUCKY = id(985)
const HANDS = id(986)
export async function setup({ engine, debug }) {
  for (const m of [
    debug.createCard(LUCKY, '01080'),
    debug.toHand(LUCKY, 'c01001'),
    debug.createCard(HANDS, '01162'),
    debug.forceTokens(['MinusOne']), // agility 2 - 1 vs 3: fails by 2, which Lucky! (+2) would save
    debug.placeCard('c01001', HANDS),
  ]) await engine.raw(m)
}

const luckyMuted = async (c) =>
  (await c.engine.get()).investigators.c01001.settings.perCardSettings?.c01080?.cardOptions?.uiMuted === true

export const steps = [
  {
    name: 'the Lucky! window: Lucky! picked from 🔕▾ beside the skip is muted and the window passes',
    run: async (c) => {
      await everyWindow(c, 'the agility test', (s) => surface(s, 'skillTest'))
      const p = c.page('roland')
      await c.answer('roland', '.skill-test-focus-wrapper .st-primary-btn')
      await c.until('🔕▾ beside the skip', async () => ((await p.locator('.mute-skip-btn').count()) ? true : 'no button'), 15000)
      await c.sleep(400)
      await c.press(p.locator('.mute-skip-btn').first())
      const item = p.locator('.mute-menu__item', { hasText: '요행' })
      await c.until('the menu names Lucky!', async () => ((await item.count()) ? true : 'no item'), 5000)
      await p.screenshot({ path: `${c.outDir}/window.png` })
      await c.press(item)
      await c.until('Lucky! muted in the engine', async () => ((await luckyMuted(c)) ? true : 'not yet'), 10000)
      await c.until('the toast', async () => ((await p.locator('.toast', { hasText: '🔕' }).count()) ? true : 'no toast'), 10000)
      await everyWindow(c, 'the failure stamp', (s) => s.testResult === 'failure')
      return 'muted and passed'
    },
  },
  {
    name: "the skill-test header's 🔕 list names Lucky!; 다시 묻기 turns it back on",
    run: async (c) => {
      const p = c.page('roland')
      const chip = p.locator('.skill-test-focus-wrapper .muted-chip').first()
      await c.until('the 🔕 chip', async () => ((await chip.count()) ? true : 'no chip'), 10000)
      await c.press(chip)
      const row = p.locator('.muted-list__row', { hasText: '요행' })
      await c.until('Lucky! in the list', async () => ((await row.count()) ? true : 'not listed'), 5000)
      await p.screenshot({ path: `${c.outDir}/list.png` })
      await c.press(row.locator('.muted-list__unmute'))
      await c.until('Lucky! asked again', async () => (!(await luckyMuted(c)) ? true : 'still muted'), 10000)
      return 'unmuted'
    },
  },
]
