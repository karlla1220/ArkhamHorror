// A card muted (🔕▾) in a window passes the next one even when the two read word for word the
// same: Mind over Matter is offered before and after the token of every test. From a real game
// (신준/고은 - 던위치, steps 43-197): muted at the first window, it was asked in every test after.
// Roland mutes it in the window before the token, skips that one himself, draws; the window
// after the token passes on its own.
import { id, investigate } from '../steps.mjs'

export const fixture = 'gathering-3p.json'
const MIND = id(1013)
export async function setup({ engine, debug }) {
  for (const m of [
    debug.createCard(MIND, '01036'), debug.toHand(MIND, 'c01001'),
    debug.forceTokens(['Zero', 'Zero']),
  ]) await engine.raw(m)
}

const TEST = '.skill-test-focus-wrapper'
const rolandsQuestion = async (c) => {
  const g = await c.engine.get()
  return JSON.stringify(g.question?.[g.investigators.c01001.playerId] ?? {})
}
const mindWindow = (q) => q.includes('SkipTriggersButton') && q.includes(MIND)

export const steps = [
  {
    name: 'muted in the window before the token: that window stays until his own skip',
    run: async (c) => {
      const p = c.page('roland')
      await c.sleep(800)
      await investigate(c, 'roland')
      await c.until('🔕▾ beside the skip', async () => ((await p.locator('.mute-skip-btn').count()) ? true : 'no button'), 15000)
      await c.sleep(400)
      await c.press(p.locator('.mute-skip-btn').first())
      await c.press(p.locator('.mute-list .mute-row', { hasText: '정신력에 달린 문제' }))
      await c.until('muted in the engine', async () =>
        (await c.engine.get()).investigators.c01001.settings.perCardSettings?.c01036?.cardOptions?.uiMuted === true || 'not yet', 10000)
      await c.sleep(1500)
      if (!mindWindow(await rolandsQuestion(c))) throw new Error('the window passed by itself after the mute')
      await p.keyboard.press('Escape')
      await c.answer('roland', `${TEST} .st-footer__skip`)
      return 'stayed until his own skip'
    },
  },
  {
    name: 'the window after the token reads the same and passes on its own',
    run: async (c) => {
      const p = c.page('roland')
      await c.until('the draw on offer', async () => ((await p.locator(`${TEST} .st-primary-btn`).count()) ? true : 'not yet'), 10000)
      await c.sleep(1200) // a player's pace: a draw within a second of the test showing reads as a flicker to the recorder
      await c.answer('roland', `${TEST} .st-primary-btn`)
      await c.until('his turn back, with no skip of his', async () => {
        await p.locator(`${TEST} .fs-primary`, { hasText: '결과 적용' }).first().click({ timeout: 200 }).catch(() => {})
        return (await rolandsQuestion(c)).includes('EndTurnButton') || 'not yet'
      }, 20000)
      return 'passed'
    },
  },
]
