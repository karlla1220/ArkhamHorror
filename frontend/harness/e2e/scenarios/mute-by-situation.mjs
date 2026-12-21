// A mute is for the situation it is set in. The window's 🔕▾ is titled by it (a skill test is
// open: 테스트 중에 묻지 않기) and its bell mutes Lucky! there only. The test screen's 🔕 list keeps
// both, a bell each with the same name: 테스트 중 lit, 테스트 밖 not; a press on 테스트 밖 mutes it
// outside tests too, and a press on 테스트 중 then leaves it muted outside only. Roland's Grasping
// Hands test fails by 2, so the engine offers Lucky! (as in mute-from-window).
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
const expectOptions = (c, what, want) =>
  c.until(what, async () => {
    const o = await options(c)
    return (o.uiMuted === want.uiMuted && (o.uiMuteScope ?? '') === want.scope) || JSON.stringify(o)
  }, 10000)

export const steps = [
  {
    name: "in a test, the Lucky! window's 🔕▾ is 테스트 중에 묻지 않기, and its bell mutes Lucky! in tests only",
    shot: 'menu',
    run: async (c) => {
      await everyWindow(c, 'the agility test', (s) => surface(s, 'skillTest'))
      const p = c.page('roland')
      await c.answer('roland', '.skill-test-focus-wrapper .st-primary-btn')
      await c.until('🔕▾', async () => ((await p.locator('.mute-skip-btn').count()) ? true : 'no button'), 15000)
      await c.sleep(400)
      await c.press(p.locator('.mute-skip-btn').first())
      const titleEl = p.locator('.mute-list__title').first()
      let title = ''
      await c.until('the title', async () => (title = await titleEl.innerText()).includes('테스트 중에 묻지 않기') || title, 5000)
      await c.press(p.locator('.mute-list .mute-row', { hasText: '요행' }).locator('.mute-row__check'))
      await expectOptions(c, 'Lucky! muted in tests', { uiMuted: true, scope: 'test' })
      await p.screenshot({ path: `${c.outDir}/menu.png` })
      await p.keyboard.press('Escape')
      return title
    },
  },
  {
    name: "the test screen's 🔕 list: 테스트 중 lit, 테스트 밖 not; 테스트 밖 adds outside, 테스트 중 then takes tests away",
    shot: 'list',
    run: async (c) => {
      const p = c.page('roland')
      await c.answer('roland', '.skill-test-focus-wrapper .st-footer__skip')
      const chip = p.locator('.skill-test-focus-wrapper .muted-chip').first()
      await c.until('the 🔕 chip', async () => ((await chip.isVisible()) ? true : 'no chip'), 10000)
      await c.press(chip)
      const bell = (s) => p.locator('.mute-list .mute-row', { hasText: '요행' }).locator(`.mute-scope[data-situation="${s}"]`)
      const lit = async () => [await bell('test').getAttribute('aria-pressed'), await bell('outside').getAttribute('aria-pressed')].join()
      await c.until('테스트 중 lit only', async () => ((await lit()) === 'true,false' ? true : await lit()), 5000)
      await c.press(bell('outside'))
      await expectOptions(c, 'muted in both', { uiMuted: true, scope: '' })
      await c.until('both lit', async () => ((await lit()) === 'true,true' ? true : await lit()), 5000)
      await p.screenshot({ path: `${c.outDir}/list.png` })
      await c.press(bell('test'))
      await expectOptions(c, 'muted outside only', { uiMuted: true, scope: 'outside' })
      await c.press(bell('outside'))
      await expectOptions(c, 'asked again', { uiMuted: false, scope: 'outside' })
      return 'test → both → outside → none'
    },
  },
]
