// Muting from the window that asks (🔕▾ beside its skip, a menu of the window's cards), and turning it back on from the
// skill-test screen's list, where the hand is out of sight. Roland holds Lucky! (not muted);
// his Grasping Hands test fails by 2, so the engine offers Lucky! in its "would fail" window.
// He checks Lucky! in 🔕▾: Lucky! is muted, and this window stays (from the next one on) until his own skip.
// The header's 🔕 list then names Lucky!, and its bell there turns it back on; the list's first row,
// the engine's "skip unrelated triggers", turns on the same way.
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

const rolandsQuestion = async (c) => {
  const g = await c.engine.get()
  return g.question?.[g.investigators.c01001.playerId]
}
const luckyOffered = (q) => JSON.stringify(q ?? {}).includes('SkipTriggersButton') && JSON.stringify(q ?? {}).includes(LUCKY)
const luckyMuted = async (c) =>
  (await c.engine.get()).investigators.c01001.settings.perCardSettings?.c01080?.cardOptions?.uiMuted === true

export const steps = [
  {
    name: 'the Lucky! window: checking Lucky! in 🔕▾ mutes it, and the window stays until he skips',
    run: async (c) => {
      await everyWindow(c, 'the agility test', (s) => surface(s, 'skillTest'))
      const p = c.page('roland')
      await c.answer('roland', '.skill-test-focus-wrapper .st-primary-btn')
      await c.until('🔕▾ beside the skip', async () => ((await p.locator('.mute-skip-btn').count()) ? true : 'no button'), 15000)
      await c.sleep(400)
      await c.press(p.locator('.mute-skip-btn').first())
      const row = p.locator('.mute-list .mute-row', { hasText: '요행' })
      await c.until('the menu names Lucky!', async () => ((await row.count()) ? true : 'no row'), 5000)
      await c.press(row)
      await c.until('Lucky! muted in the engine', async () => ((await luckyMuted(c)) ? true : 'not yet'), 10000)
      await p.screenshot({ path: `${c.outDir}/window.png` })
      // "From the next window on": this one must not be pulled away by the click.
      await c.sleep(2500)
      if (!luckyOffered(await rolandsQuestion(c))) throw new Error('the window passed by itself after the mute')
      if (await p.locator('.muted-skip-toast, .st-pass-notice').count()) throw new Error('a pass toast for a window the player still holds')
      await p.keyboard.press('Escape')
      await c.answer('roland', '.skill-test-focus-wrapper .st-footer__skip')
      await everyWindow(c, 'the failure stamp', (s) => s.testResult === 'failure')
      return 'muted; the window stayed until his own skip'
    },
  },
  {
    name: "the skill-test header's 🔕 list names Lucky!; 다시 묻기 turns it back on",
    run: async (c) => {
      const p = c.page('roland')
      const chip = p.locator('.skill-test-focus-wrapper .muted-chip').first()
      // The header's tools may sit behind its ··· toggle.
      await c.until('the 🔕 chip', async () => {
        if (await chip.isVisible()) return true
        await p.locator('.skill-test-focus-wrapper .st-tools__toggle').first().click({ timeout: 300 }).catch(() => {})
        return 'no chip'
      }, 10000)
      await c.press(chip)
      const row = p.locator('.mute-list .mute-row', { hasText: '요행' })
      await c.until('Lucky! in the list', async () => ((await row.count()) ? true : 'not listed'), 5000)
      await p.screenshot({ path: `${c.outDir}/list.png` })
      await c.press(row.locator('.mute-row__check'))
      await c.until('Lucky! asked again', async () => (!(await luckyMuted(c)) ? true : 'still muted'), 10000)
      // The engine's "skip unrelated triggers" (on by default) is the list's first row, the same bell:
      // lit while on, and a press flips it; the chip's number counts cards only (none muted now: no number).
      const skips = async () => (await c.engine.get()).investigators.c01001.settings.globalSettings.ignoreUnrelatedSkillTestTriggers
      const unrelated = p.locator('.mute-list .mute-row', { hasText: '관련 없는' })
      const shows = async (on) =>
        (await unrelated.evaluate((el) => el.classList.contains('mute-row--on'))) === on &&
        !/\d/.test(await chip.innerText())
      if (!(await skips()) || !(await shows(true))) throw new Error('unrelated triggers not shown as on')
      await p.screenshot({ path: `${c.outDir}/list-unrelated.png` })
      await c.press(unrelated.locator('.mute-row__check'))
      await c.until('unrelated triggers asked again, on screen', async () =>
        !(await skips()) && (await shows(false)) ? true : 'not yet', 8000)
      await c.press(unrelated.locator('.mute-row__check'))
      await c.until('and skipped again', async () => ((await skips()) && (await shows(true)) ? true : 'not yet'), 8000)
      return 'unmuted; unrelated triggers flipped off and on from the same list'
    },
  },
]
