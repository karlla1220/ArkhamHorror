// "Only in tests" beside a muted card's bell (🔕▾ and the 🔕 list alike): dim and not pressable
// while the card is asked, pressable once the bell mutes it; a press sets it for the card, and
// the skill test screen's 🔕 list shows it set. Roland's Grasping Hands test fails by 2, so the
// engine offers Lucky! (as in mute-from-window).
import { id, surface, everyWindow } from '../steps.mjs'

export const fixture = 'gathering-3p.json'
const LUCKY = id(985)
const HANDS = id(986)
export async function setup({ engine, debug }) {
  for (const m of [
    debug.createCard(LUCKY, '01080'), debug.toHand(LUCKY, 'c01001'), debug.createCard(HANDS, '01162'),
    debug.forceTokens(['MinusOne']), debug.placeCard('c01001', HANDS),
  ]) await engine.raw(m)
}
const options = async (c) => (await c.engine.get()).investigators.c01001.settings.perCardSettings?.c01080?.cardOptions ?? {}

export const steps = [
  {
    name: "in the Lucky! window's 🔕▾: 테스트 중에만 is off until the bell mutes Lucky!, then sets it",
    shot: 'menu',
    run: async (c) => {
      await everyWindow(c, 'the agility test', (s) => surface(s, 'skillTest'))
      const p = c.page('roland')
      await c.answer('roland', '.skill-test-focus-wrapper .st-primary-btn')
      await c.until('🔕▾', async () => ((await p.locator('.mute-skip-btn').count()) ? true : 'no button'), 15000)
      await c.sleep(400)
      await c.press(p.locator('.mute-skip-btn').first())
      const row = p.locator('.mute-list .mute-row', { hasText: '요행' })
      const only = row.locator('.mute-row__tests')
      await only.waitFor({ timeout: 5000 })
      if (!(await only.isDisabled())) throw new Error('테스트 중에만 pressable before the bell')
      await c.press(row.locator('.mute-row__check'))
      await c.until('Lucky! muted', async () => ((await options(c)).uiMuted === true ? true : 'not yet'), 10000)
      await c.until('테스트 중에만 pressable', async () => (!(await only.isDisabled()) ? true : 'still off'), 5000)
      await c.press(only)
      await c.until('only in tests', async () => ((await options(c)).uiMutedInTestsOnly === true ? true : JSON.stringify(await options(c))), 10000)
      await c.until('the chip lit', async () => ((await only.getAttribute('aria-pressed')) === 'true' ? true : 'not lit'), 5000)
      await p.screenshot({ path: `${c.outDir}/menu.png` })
      await p.keyboard.press('Escape')
      return 'muted, only in tests'
    },
  },
  {
    name: "the test screen's 🔕 list shows it set; a press there turns it off",
    run: async (c) => {
      const p = c.page('roland')
      await c.answer('roland', '.skill-test-focus-wrapper .st-footer__skip')
      const chip = p.locator('.skill-test-focus-wrapper .muted-chip').first()
      await c.until('the 🔕 chip', async () => ((await chip.isVisible()) ? true : 'no chip'), 10000)
      await c.press(chip)
      const only = p.locator('.mute-list .mute-row', { hasText: '요행' }).locator('.mute-row__tests')
      await c.until('lit in the list', async () => ((await only.getAttribute('aria-pressed')) === 'true' ? true : 'not lit'), 5000)
      await c.press(only)
      await c.until('off again', async () => ((await options(c)).uiMutedInTestsOnly === false ? true : JSON.stringify(await options(c))), 10000)
      return 'set in the list, then off'
    },
  },
]
